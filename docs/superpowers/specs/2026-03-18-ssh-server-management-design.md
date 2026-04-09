# SSH Server Management & Remote File Operations

**Date:** 2026-03-18
**Status:** Draft

## Summary

Add SSH as a transport layer to the existing server model, introduce a new `ssh_remote` server type for general-purpose remote servers, and enable both the Dashboard UI and Agents to perform file system operations on remote servers via Tailscale/SSH.

## Goals

1. Any server type can optionally have SSH credentials for remote access
2. New server type `ssh_remote` for servers without a specific service
3. File browser UI for remote servers
4. Dashboard quick-action for creating folders (local + remote)
5. Agents can use SSH file operations via the existing server allocation system
6. Project creation supports remote server paths

## Non-Goals

- Process management (systemctl, service start/stop)
- Provisioning (package install, Docker, config management)
- Agent runtime on remote servers (agents stay local)
- SSH key generation or management (user provides existing keys)
- Passphrase-protected keys (keys must be unencrypted or loaded via ssh-agent)

---

## 1. Data Model

### Server table: new column

```sql
ALTER TABLE servers ADD COLUMN ssh_config_json TEXT DEFAULT NULL;
```

### SSH Config schema

```json
{
  "host": "100.x.x.x",
  "port": 22,
  "user": "adminis",
  "private_key_path": "/home/adminis/.ssh/id_ed25519",
  "known_hosts_policy": "accept",
  "allowed_commands": []
}
```

Zod validation:

```ts
const SshConfigSchema = z.object({
  host: z.string().min(1),
  port: z.number().default(22),
  user: z.string().min(1),
  private_key_path: z.string().min(1),
  known_hosts_policy: z.enum(["accept", "strict"]).default("accept"),
  allowed_commands: z.array(z.string()).optional(),
});
```

- Private keys are NOT stored in the DB — only the local path to the key file
- `allowed_commands` is **additive** — extends the default allowlist with additional commands per server. Cannot remove defaults (safety invariant).
- Keys must be unencrypted or pre-loaded into ssh-agent. Passphrase prompts will hang the process.

### Server type enum extended

**Note:** The `servers` table has a CHECK constraint in `base-schema.ts` (line 376) and `task-schema-migrations.ts` (line 342) that restricts `type` values. Migration must recreate the table with the updated CHECK constraint, or drop the CHECK and rely on application-level validation via `normalizeServerType()` in `server-allocation.ts`. Recommended: drop CHECK, validate in application layer (simpler, already the pattern for other fields).

```ts
type ServerType = "comfyui" | "llm_api" | "database" | "file_storage" | "ssh_remote";
```

Usage matrix:

| Type | endpoint_url | ssh_config_json | Use case |
|------|-------------|-----------------|----------|
| `comfyui` | required | optional | ComfyUI with optional SSH |
| `llm_api` | required | optional | LLM API with optional SSH |
| `database` | required | optional | DB server with optional SSH |
| `file_storage` | required | optional | File storage with optional SSH |
| `ssh_remote` | optional | required | General remote server (SSH only) |

### Projects table: new columns

```sql
ALTER TABLE projects ADD COLUMN remote_server_id INTEGER DEFAULT NULL REFERENCES servers(id);
ALTER TABLE projects ADD COLUMN remote_path TEXT DEFAULT NULL;
```

---

## 2. SSH Connector

**File:** `server/modules/workflow/ssh/ssh-connector.ts`

Uses `node:child_process` (spawn) with local `ssh`/`scp` binaries. No additional npm dependency.

### Interface

```ts
interface SshConnector {
  // File system
  listDirectory(path: string): Promise<FileEntry[]>;
  createDirectory(path: string): Promise<void>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  stat(path: string): Promise<FileStat>;

  // File transfer
  uploadFile(localPath: string, remotePath: string): Promise<void>;
  downloadFile(remotePath: string, localPath: string): Promise<void>;

  // General
  exec(command: string): Promise<{ stdout: string; stderr: string; exitCode: number }>;
  testConnection(): Promise<boolean>;
}

interface FileEntry {
  name: string;
  path: string;
  type: "file" | "directory" | "symlink";
  size: number;
  modified: string;
  permissions: string;
}

interface FileStat {
  type: "file" | "directory" | "symlink";
  size: number;
  modified: string;
  permissions: string;
  owner: string;
  group: string;
}
```

### Security

**Command allowlist** (default): `mkdir`, `ls`, `cat`, `cp`, `mv`, `rm`, `find`, `git`, `df`, `du`, `head`, `tail`, `wc`, `stat`, `readlink`

**Blocked**: `sudo`, `curl`, `wget`, `bash`, `sh`, `python`, `perl`, `ruby`, `node`, `env`, `xargs`, `exec`, `chmod`, `chown`, `chroot`, `nohup`

**Command validation algorithm:**
1. Parse command string into argv array (split on whitespace, respecting quotes)
2. **Reject** if command contains shell metacharacters: `;`, `|`, `&&`, `||`, `` ` ``, `$()`, `>`, `<`, `\n`
3. Extract first token (the command name) — must be in the allowlist
4. **Reject** if any argument contains shell metacharacters (prevents injection via args)
5. For `rm`: reject `-rf /`, reject paths outside allowed roots, no recursive delete on directories with >100 entries
6. For `find`: reject `-exec`, `-execdir`, `-delete` flags
7. All path arguments are resolved (no `..` traversal) and checked against allowed root directories

**Additional limits:**
- Per-server allowlist extension via `ssh_config_json.allowed_commands` (additive only)
- Path traversal validation: all paths resolved and checked against allowed roots
- Command timeout: 30s default
- Max file read size: 1MB
- Max file write size: 5MB
- Max recursive delete: directories with <=100 entries only

### Connection pooling

- SSH `ControlMaster`/`ControlPath` for connection reuse
- ControlPath: `~/.ssh/controlmasters/octooffice-%h-%p-%r` (user-owned, not world-readable `/tmp`)
- Auto-cleanup after 5min idle (`ControlPersist=300`)
- Create `~/.ssh/controlmasters/` with mode 700 on first use

### SSH command construction

```ts
function buildSshArgs(config: SshConfig): string[] {
  return [
    "-o", "StrictHostKeyChecking=" + (config.known_hosts_policy === "strict" ? "yes" : "no"),
    "-o", "ConnectTimeout=5",
    "-o", "ControlMaster=auto",
    "-o", `ControlPath=${homedir}/.ssh/controlmasters/octooffice-%h-%p-%r`,
    "-o", "ControlPersist=300",
    "-p", String(config.port),
    "-i", config.private_key_path,
    `${config.user}@${config.host}`,
  ];
}
```

---

## 3. API Endpoints

**File:** `server/modules/routes/ops/server-ssh.ts`

All endpoints require:
1. Server exists and has `ssh_config_json` set
2. Valid session or agent with active server allocation

### Connection

```
GET    /api/ops/servers/:id/ssh/status     → { connected: bool, latency_ms: number }
POST   /api/ops/servers/:id/ssh/test       → { success: bool, error?: string }
```

### File system

```
GET    /api/ops/servers/:id/fs/list?path=  → { entries: FileEntry[] }
POST   /api/ops/servers/:id/fs/mkdir       → { path: string } body
GET    /api/ops/servers/:id/fs/read?path=  → { content: string, stat: FileStat }
PUT    /api/ops/servers/:id/fs/write       → { path: string, content: string } body
DELETE /api/ops/servers/:id/fs/delete?path= → confirmation required
GET    /api/ops/servers/:id/fs/stat?path=  → FileStat
```

### Command execution

```
POST   /api/ops/servers/:id/ssh/exec       → { command: string } body
                                            → { stdout, stderr, exitCode }
```

Command is validated against allowlist before execution.

### File transfer

```
POST   /api/ops/servers/:id/ssh/upload     → multipart file upload
GET    /api/ops/servers/:id/ssh/download?path= → file stream
```

---

## 4. Frontend UI

### 4a. Server Config Panel changes (`ServerConfigPanel.tsx`)

- New server type `ssh_remote` in preset dropdown
- Collapsible **SSH Configuration** section (visible when any server type has SSH enabled):
  - Host input (placeholder: Tailscale IP)
  - Port input (default 22)
  - User input
  - Private Key Path input (local filesystem path)
  - Known Hosts Policy toggle (accept / strict)
  - Allowed Commands tag-input (optional overrides)
  - "Test Connection" button with inline status (green checkmark / red X + error)

### 4b. Server File Browser (`ServerFileBrowser.tsx`)

New component, accessible from server detail view as a "File System" tab.

- Breadcrumb navigation (clickable path segments)
- List view with columns: Name, Type (icon), Size, Modified, Permissions
- Actions per entry:
  - Directory: click to navigate
  - File: click to preview (text content in modal, max 1MB)
  - Delete: context menu with confirmation dialog
- Toolbar:
  - "New Folder" button → inline input row
  - "Upload" button → native file picker
  - "Download" button (on file selection)
  - Path input for direct navigation
- Start path: SSH user's home directory (`~`)
- Loading states and error handling for connection issues

### 4c. Dashboard Quick-Action

New button in Dashboard HUD or header area: **"New Folder"**

Opens compact modal:
- Target selector: dropdown with "Local" + all SSH-enabled servers
- Path input with breadcrumb/autocomplete
  - Local: uses existing path browser
  - Remote: fetches directory listing from server
- "Create" button
- Success/error feedback inline

### 4d. Project Creation extension

In the "New Project" flow (`ProjectManagerContent.tsx`):
- New toggle: "Local" / "Remote Server"
- When "Remote Server" selected:
  - Server dropdown (only SSH-enabled servers)
  - Remote path browser (reuses `ServerFileBrowser` in compact/picker mode)
  - "Create directory" option if path doesn't exist
- Project saved with `remote_server_id` + `remote_path`

---

## 5. Agent Integration

### SSH as Agent Tool

When an agent has an active server allocation and the server has SSH config:

1. Execution guidance prompt includes server info:
   ```
   You have SSH access to server "{name}" ({host}).
   Available operations: list, mkdir, read, write, delete, exec (restricted).
   Use the ssh_fs tool to perform file system operations.
   ```

2. Agent calls SSH endpoints through the OctoOffice API (same as ComfyUI workflow)

3. No new CLI provider needed — agents run locally, SSH is a tool

### Allocation flow

Unchanged from existing pattern:
1. Task needs server → allocation requested (`server_allocations`)
2. Allocation granted → agent gets SSH tool in prompt
3. Task complete → allocation released

### Allowlist management

- Default allowlist hardcoded in `ssh-connector.ts`
- Per-server extensions via `ssh_config_json.allowed_commands`
- Frontend: tag-input in SSH settings section

---

## 6. Migration

Follows existing idempotent try/catch ALTER TABLE pattern in `task-schema-migrations.ts` (no separate migration directory):

1. `ALTER TABLE servers ADD COLUMN ssh_config_json TEXT DEFAULT NULL`
2. Drop CHECK constraint on `servers.type` — recreate table without CHECK, copy data (SQLite limitation: cannot ALTER CONSTRAINT). Alternatively, keep CHECK and add `ssh_remote` to the allowed values during table recreation.
3. `ALTER TABLE projects ADD COLUMN remote_server_id INTEGER DEFAULT NULL`
4. `ALTER TABLE projects ADD COLUMN remote_path TEXT DEFAULT NULL`
5. Update `SERVER_TYPES` array in `server-allocation.ts` to include `ssh_remote`
6. Update `normalizeServerType()` to accept `ssh_remote`

### Health checks for SSH servers

Extend `runServerHealthChecks()` in `server-allocation.ts`: for servers with `ssh_config_json`, use `SshConnector.testConnection()` instead of HTTP ping. For `ssh_remote` servers without `endpoint_url`, this is the only health check path.

---

## 7. File Map

### New files

| File | Purpose |
|------|---------|
| `server/modules/workflow/ssh/ssh-connector.ts` | SSH connector (exec, fs ops, sftp) |
| `server/modules/workflow/ssh/types.ts` | SshConfig, FileEntry, FileStat types |
| `server/modules/workflow/ssh/command-allowlist.ts` | Default allowlist + validation/parsing logic |
| `server/modules/routes/ops/server-ssh.ts` | API routes for SSH/FS operations |
| `src/components/ServerFileBrowser.tsx` | Remote file browser component |
| `src/components/DashboardQuickActions.tsx` | Dashboard folder creation modal |
| `src/api/server-ssh.ts` | Frontend API client for SSH endpoints |

### Modified files

| File | Change |
|------|--------|
| `server/modules/bootstrap/schema/base-schema.ts` | Drop/update CHECK constraint for server type |
| `server/modules/bootstrap/schema/task-schema-migrations.ts` | Add ssh_config_json, remote_server_id, remote_path migrations |
| `server/modules/workflow/orchestration/server-allocation.ts` | Add `ssh_remote` to SERVER_TYPES, update normalizeServerType(), SSH health checks |
| `server/modules/routes/ops/servers.ts` | Handle ssh_config_json in CRUD, add ssh_remote preset |
| `src/types/index.ts` | Add `ssh_remote` to ServerType, add ssh_config_json to ServerNode |
| `src/components/ServerConfigPanel.tsx` | SSH config section, ssh_remote preset |
| `src/components/ProjectManagerContent.tsx` | Remote server toggle in project creation |
| `server/modules/routes/core/projects.ts` | Handle remote_server_id/remote_path |
| `src/components/Dashboard.tsx` | Mount DashboardQuickActions button |

---

## 8. Additional Considerations

### i18n

All new UI strings (ServerFileBrowser, DashboardQuickActions, SSH config labels) need translations in all 5 supported languages (ko, en, ja, zh, de).

### OpenAPI

New SSH/FS endpoints must be added to the OpenAPI spec or `pnpm run openapi:check` will fail in CI.

### File transfer: sftp over scp

Use `sftp` instead of `scp` for file transfers. `scp`'s legacy protocol is deprecated since OpenSSH 9.0; `sftp` supports resume and is the recommended replacement.

---

## 9. Testing

- **Unit**: SshConnector (mock child_process spawn), command allowlist validation, path sanitization
- **Unit**: API route handlers (mock connector)
- **Integration**: Connection test against a local SSH server (if available in CI)
- **E2E**: Server creation with SSH config, file browser navigation, folder creation
