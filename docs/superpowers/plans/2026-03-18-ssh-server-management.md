# SSH Server Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add SSH as a transport layer to the existing server model, enabling remote file system operations from the Dashboard UI and AI Agents via Tailscale/SSH.

**Architecture:** SSH becomes an optional access method on any server type. A new `ssh_remote` type covers general-purpose remote servers. An `SshConnector` (spawning local `ssh`/`sftp` binaries) provides file system operations. Agents access remote servers through the existing allocation system.

**Tech Stack:** Node.js child_process (spawn), ssh/sftp CLI binaries, Zod 4 validation, Express 5 routes, React 19, TailwindCSS 4, Vitest

**Spec:** `docs/superpowers/specs/2026-03-18-ssh-server-management-design.md`

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `server/modules/workflow/ssh/types.ts` | SshConfig, FileEntry, FileStat Zod schemas and TS types |
| `server/modules/workflow/ssh/command-allowlist.ts` | Default allowlist, command parsing, validation algorithm |
| `server/modules/workflow/ssh/ssh-connector.ts` | SSH/SFTP operations via child_process spawn |
| `server/modules/routes/ops/server-ssh.ts` | Express routes for SSH/FS endpoints |
| `server/test/workflow/ssh/command-allowlist.test.ts` | Unit tests for command validation |
| `server/test/workflow/ssh/ssh-connector.test.ts` | Unit tests for connector (mocked spawn) |
| `server/test/routes/server-ssh.test.ts` | Unit tests for SSH route handlers |
| `src/api/server-ssh.ts` | Frontend API client for SSH/FS endpoints |
| `src/components/ServerFileBrowser.tsx` | Remote file browser component |
| `src/components/DashboardQuickActions.tsx` | Dashboard folder creation modal |

### Modified files

| File | Change |
|------|--------|
| `server/modules/bootstrap/schema/task-schema-migrations.ts:336-451` | Add `ssh_config_json` column, migrate CHECK constraint for `ssh_remote` |
| `server/modules/workflow/orchestration/server-allocation.ts:11,54-58,445-520` | Add `ssh_remote` to SERVER_TYPES, update normalizeServerType(), SSH health checks |
| `server/modules/routes/ops/servers.ts:51-53,108-159,161-238` | Add `ssh_remote` preset, handle `ssh_config_json` in create/update |
| `src/types/index.ts:96,100-118` | Add `ssh_remote` to ServerType, `ssh_config_json` to ServerNode |
| `src/components/ServerConfigPanel.tsx:52-416` | Add SSH configuration section |
| `src/components/Dashboard.tsx:15-24` | Mount DashboardQuickActions button |
| `src/components/ProjectManagerContent.tsx:56-80` | Add remote server toggle in project creation |
| `server/modules/routes/core/projects.ts:242+` | Handle `remote_server_id`/`remote_path` in project CRUD |
| `src/api/organization-projects.ts:220-249` | Add `ssh_config_json` to server create/update payloads |
| `server/modules/routes/ops.ts:16,91` | Register SSH routes alongside server management routes |
| `server/modules/workflow/packs/execution-guidance.ts` | Add SSH tool guidance to agent prompts |

---

## Task 1: SSH Types & Zod Schemas

**Files:**
- Create: `server/modules/workflow/ssh/types.ts`
- Test: `server/test/workflow/ssh/command-allowlist.test.ts` (partial — schema tests)

- [ ] **Step 1: Write failing tests for Zod schemas**

```ts
// server/test/workflow/ssh/command-allowlist.test.ts
import { describe, it, expect } from "vitest";
import { SshConfigSchema, FileEntrySchema, FileStatSchema } from "../../modules/workflow/ssh/types.ts";

describe("SshConfigSchema", () => {
  it("parses valid config", () => {
    const result = SshConfigSchema.safeParse({
      host: "100.64.0.1",
      port: 22,
      user: "adminis",
      private_key_path: "/home/adminis/.ssh/id_ed25519",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.known_hosts_policy).toBe("accept");
    }
  });

  it("rejects empty host", () => {
    const result = SshConfigSchema.safeParse({ host: "", user: "a", private_key_path: "/k" });
    expect(result.success).toBe(false);
  });

  it("applies default port", () => {
    const result = SshConfigSchema.safeParse({
      host: "10.0.0.1",
      user: "u",
      private_key_path: "/k",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.port).toBe(22);
  });

  it("accepts allowed_commands array", () => {
    const result = SshConfigSchema.safeParse({
      host: "10.0.0.1",
      user: "u",
      private_key_path: "/k",
      allowed_commands: ["docker", "systemctl"],
    });
    expect(result.success).toBe(true);
  });
});

describe("FileEntrySchema", () => {
  it("parses valid entry", () => {
    const result = FileEntrySchema.safeParse({
      name: "src",
      path: "/home/adminis/src",
      type: "directory",
      size: 4096,
      modified: "2026-03-18T10:00:00Z",
      permissions: "drwxr-xr-x",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid type", () => {
    const result = FileEntrySchema.safeParse({
      name: "x",
      path: "/x",
      type: "socket",
      size: 0,
      modified: "2026-01-01",
      permissions: "-",
    });
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- --run server/test/workflow/ssh/command-allowlist.test.ts`
Expected: FAIL — cannot find module `../../modules/workflow/ssh/types.ts`

- [ ] **Step 3: Implement types**

```ts
// server/modules/workflow/ssh/types.ts
import { z } from "zod/v4";

export const SshConfigSchema = z.object({
  host: z.string().min(1),
  port: z.number().default(22),
  user: z.string().min(1),
  private_key_path: z.string().min(1),
  known_hosts_policy: z.enum(["accept", "strict"]).default("accept"),
  allowed_commands: z.array(z.string()).optional(),
});

export type SshConfig = z.infer<typeof SshConfigSchema>;

export const FileEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  type: z.enum(["file", "directory", "symlink"]),
  size: z.number(),
  modified: z.string(),
  permissions: z.string(),
});

export type FileEntry = z.infer<typeof FileEntrySchema>;

export const FileStatSchema = z.object({
  type: z.enum(["file", "directory", "symlink"]),
  size: z.number(),
  modified: z.string(),
  permissions: z.string(),
  owner: z.string(),
  group: z.string(),
});

export type FileStat = z.infer<typeof FileStatSchema>;

export interface SshExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- --run server/test/workflow/ssh/command-allowlist.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/ssh/types.ts server/test/workflow/ssh/command-allowlist.test.ts
git commit -m "feat(ssh): add SSH config and file entry Zod schemas"
```

---

## Task 2: Command Allowlist & Validation

**Files:**
- Create: `server/modules/workflow/ssh/command-allowlist.ts`
- Modify test: `server/test/workflow/ssh/command-allowlist.test.ts`

- [ ] **Step 1: Write failing tests for command validation**

Append to `server/test/workflow/ssh/command-allowlist.test.ts`:

```ts
import { validateCommand, parseCommandArgv, DEFAULT_ALLOWED_COMMANDS } from "../../modules/workflow/ssh/command-allowlist.ts";

describe("parseCommandArgv", () => {
  it("splits simple command", () => {
    expect(parseCommandArgv("ls -la /home")).toEqual(["ls", "-la", "/home"]);
  });

  it("handles quoted strings", () => {
    expect(parseCommandArgv('cat "file with spaces.txt"')).toEqual(["cat", "file with spaces.txt"]);
  });

  it("handles single quotes", () => {
    expect(parseCommandArgv("cat 'file name.txt'")).toEqual(["cat", "file name.txt"]);
  });
});

describe("validateCommand", () => {
  it("allows simple ls", () => {
    const result = validateCommand("ls -la /home/adminis");
    expect(result.allowed).toBe(true);
  });

  it("allows mkdir", () => {
    const result = validateCommand("mkdir -p /home/adminis/projects/new");
    expect(result.allowed).toBe(true);
  });

  it("allows git status", () => {
    const result = validateCommand("git status");
    expect(result.allowed).toBe(true);
  });

  it("rejects sudo", () => {
    const result = validateCommand("sudo rm -rf /");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("not in allowlist");
  });

  it("rejects shell metachar semicolon", () => {
    const result = validateCommand("ls; rm -rf /");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("metacharacter");
  });

  it("rejects pipe", () => {
    const result = validateCommand("cat file | bash");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("metacharacter");
  });

  it("rejects command substitution", () => {
    const result = validateCommand("ls $(whoami)");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("metacharacter");
  });

  it("rejects backtick substitution", () => {
    const result = validateCommand("ls `whoami`");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("metacharacter");
  });

  it("rejects redirect", () => {
    const result = validateCommand("echo hack > /etc/passwd");
    expect(result.allowed).toBe(false);
  });

  it("rejects && chaining", () => {
    const result = validateCommand("ls && rm -rf /");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("metacharacter");
  });

  it("rejects python -c", () => {
    const result = validateCommand("python -c 'import os; os.system(\"rm -rf /\")'");
    expect(result.allowed).toBe(false);
  });

  it("rejects find -exec", () => {
    const result = validateCommand("find / -exec rm {} ;");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("-exec");
  });

  it("rejects find -execdir", () => {
    const result = validateCommand("find / -execdir rm {} ;");
    expect(result.allowed).toBe(false);
  });

  it("rejects find -delete", () => {
    const result = validateCommand("find / -delete");
    expect(result.allowed).toBe(false);
  });

  it("allows extra commands from server config", () => {
    const result = validateCommand("docker ps", ["docker"]);
    expect(result.allowed).toBe(true);
  });

  it("rejects unknown command even with extras", () => {
    const result = validateCommand("curl http://evil.com", ["docker"]);
    expect(result.allowed).toBe(false);
  });

  it("rejects path traversal in arguments", () => {
    const result = validateCommand("cat ../../../etc/passwd");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("traversal");
  });

  it("rejects rm -rf /", () => {
    const result = validateCommand("rm -rf /");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("root");
  });

  it("rejects rm -rf with bare slash path", () => {
    const result = validateCommand("rm -rf /var");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("top-level");
  });

  it("allows rm on specific files", () => {
    const result = validateCommand("rm /home/adminis/projects/temp/file.txt");
    expect(result.allowed).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- --run server/test/workflow/ssh/command-allowlist.test.ts`
Expected: FAIL — cannot find `validateCommand`

- [ ] **Step 3: Implement command allowlist**

```ts
// server/modules/workflow/ssh/command-allowlist.ts

export const DEFAULT_ALLOWED_COMMANDS = [
  "mkdir", "ls", "cat", "cp", "mv", "rm", "find",
  "git", "df", "du", "head", "tail", "wc", "stat", "readlink",
] as const;

const BLOCKED_COMMANDS = new Set([
  "sudo", "curl", "wget", "bash", "sh", "zsh", "fish",
  "python", "python3", "perl", "ruby", "node",
  "env", "xargs", "exec", "chmod", "chown", "chroot", "nohup",
]);

const SHELL_METACHAR_PATTERN = /[;|&`$()<>\n]/;

const FIND_DANGEROUS_FLAGS = new Set(["-exec", "-execdir", "-delete"]);

export interface CommandValidation {
  allowed: boolean;
  reason?: string;
  argv?: string[];
}

export function parseCommandArgv(command: string): string[] {
  const argv: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === " " && !inSingle && !inDouble) {
      if (current.length > 0) {
        argv.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) argv.push(current);
  return argv;
}

export function validateCommand(command: string, extraAllowed: string[] = []): CommandValidation {
  // Step 1: Check for shell metacharacters in the raw command
  if (SHELL_METACHAR_PATTERN.test(command)) {
    return { allowed: false, reason: "Command contains shell metacharacter" };
  }

  // Step 2: Parse into argv
  const argv = parseCommandArgv(command);
  if (argv.length === 0) {
    return { allowed: false, reason: "Empty command" };
  }

  const cmd = argv[0];

  // Step 3: Check blocked list first
  if (BLOCKED_COMMANDS.has(cmd)) {
    return { allowed: false, reason: `Command "${cmd}" is blocked` };
  }

  // Step 4: Check allowed list
  const allowed = new Set<string>([...DEFAULT_ALLOWED_COMMANDS, ...extraAllowed]);
  if (!allowed.has(cmd)) {
    return { allowed: false, reason: `Command "${cmd}" is not in allowlist` };
  }

  // Step 5: find-specific flag checks
  if (cmd === "find") {
    for (const arg of argv.slice(1)) {
      if (FIND_DANGEROUS_FLAGS.has(arg)) {
        return { allowed: false, reason: `find flag "${arg}" is not allowed` };
      }
    }
  }

  // Step 5b: rm safety checks
  if (cmd === "rm") {
    const pathArgs = argv.slice(1).filter((a) => !a.startsWith("-"));
    const hasRecursive = argv.some((a) => a.includes("r") && a.startsWith("-"));
    for (const p of pathArgs) {
      if (p === "/") {
        return { allowed: false, reason: "rm on root path is not allowed" };
      }
      // Reject top-level directories (e.g. /var, /home, /etc)
      const segments = p.split("/").filter(Boolean);
      if (hasRecursive && segments.length <= 1) {
        return { allowed: false, reason: `rm -r on top-level path "${p}" is not allowed` };
      }
    }
  }

  // Step 6: Path traversal check on all arguments
  for (const arg of argv.slice(1)) {
    if (arg.startsWith("-")) continue; // skip flags
    if (arg.includes("..")) {
      return { allowed: false, reason: `Path traversal ("..") detected in argument` };
    }
  }

  return { allowed: true, argv };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- --run server/test/workflow/ssh/command-allowlist.test.ts`
Expected: ALL PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/ssh/command-allowlist.ts server/test/workflow/ssh/command-allowlist.test.ts
git commit -m "feat(ssh): add command allowlist with validation and parsing"
```

---

## Task 3: SSH Connector

**Files:**
- Create: `server/modules/workflow/ssh/ssh-connector.ts`
- Create: `server/test/workflow/ssh/ssh-connector.test.ts`

- [ ] **Step 1: Write failing tests for SshConnector**

```ts
// server/test/workflow/ssh/ssh-connector.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SshConfig } from "../../modules/workflow/ssh/types.ts";

// We'll mock child_process spawn
vi.mock("node:child_process", () => ({
  spawn: vi.fn(),
}));

import { spawn } from "node:child_process";
import { createSshConnector } from "../../modules/workflow/ssh/ssh-connector.ts";

const TEST_CONFIG: SshConfig = {
  host: "100.64.0.1",
  port: 22,
  user: "adminis",
  private_key_path: "/home/adminis/.ssh/id_ed25519",
  known_hosts_policy: "accept",
};

function mockSpawnSuccess(stdout: string, stderr = "") {
  const mockProc = {
    stdout: { on: vi.fn((event: string, cb: (data: Buffer) => void) => {
      if (event === "data") setTimeout(() => cb(Buffer.from(stdout)), 0);
    }) },
    stderr: { on: vi.fn((event: string, cb: (data: Buffer) => void) => {
      if (event === "data" && stderr) setTimeout(() => cb(Buffer.from(stderr)), 0);
    }) },
    on: vi.fn((event: string, cb: (code: number) => void) => {
      if (event === "close") setTimeout(() => cb(0), 1);
    }),
  };
  (spawn as ReturnType<typeof vi.fn>).mockReturnValue(mockProc);
  return mockProc;
}

function mockSpawnFailure(exitCode: number, stderr: string) {
  const mockProc = {
    stdout: { on: vi.fn() },
    stderr: { on: vi.fn((event: string, cb: (data: Buffer) => void) => {
      if (event === "data") setTimeout(() => cb(Buffer.from(stderr)), 0);
    }) },
    on: vi.fn((event: string, cb: (code: number) => void) => {
      if (event === "close") setTimeout(() => cb(exitCode), 1);
    }),
  };
  (spawn as ReturnType<typeof vi.fn>).mockReturnValue(mockProc);
  return mockProc;
}

describe("SshConnector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("testConnection spawns ssh with correct args", async () => {
    mockSpawnSuccess("");
    const connector = createSshConnector(TEST_CONFIG);
    const result = await connector.testConnection();
    expect(result).toBe(true);
    expect(spawn).toHaveBeenCalledWith("ssh", expect.arrayContaining([
      "-o", "ConnectTimeout=5",
      "adminis@100.64.0.1",
    ]), expect.any(Object));
  });

  it("testConnection returns false on failure", async () => {
    mockSpawnFailure(255, "Connection refused");
    const connector = createSshConnector(TEST_CONFIG);
    const result = await connector.testConnection();
    expect(result).toBe(false);
  });

  it("exec runs command via ssh", async () => {
    mockSpawnSuccess("file1\nfile2\n");
    const connector = createSshConnector(TEST_CONFIG);
    const result = await connector.exec("ls /home");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("file1");
  });

  it("exec rejects disallowed commands", async () => {
    const connector = createSshConnector(TEST_CONFIG);
    await expect(connector.exec("sudo rm -rf /")).rejects.toThrow("not allowed");
  });

  it("createDirectory runs mkdir -p via ssh", async () => {
    mockSpawnSuccess("");
    const connector = createSshConnector(TEST_CONFIG);
    await connector.createDirectory("/home/adminis/newdir");
    expect(spawn).toHaveBeenCalledWith("ssh", expect.arrayContaining([
      "adminis@100.64.0.1",
    ]), expect.any(Object));
  });

  it("listDirectory parses ls output", async () => {
    const lsOutput = [
      "drwxr-xr-x 2 adminis adminis 4096 2026-03-18 10:00 src",
      "-rw-r--r-- 1 adminis adminis 1234 2026-03-18 09:00 file.ts",
    ].join("\n");
    mockSpawnSuccess(lsOutput);
    const connector = createSshConnector(TEST_CONFIG);
    const entries = await connector.listDirectory("/home/adminis");
    expect(entries).toHaveLength(2);
    expect(entries[0].type).toBe("directory");
    expect(entries[0].name).toBe("src");
    expect(entries[1].type).toBe("file");
    expect(entries[1].name).toBe("file.ts");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- --run server/test/workflow/ssh/ssh-connector.test.ts`
Expected: FAIL — cannot find module

- [ ] **Step 3: Implement SSH connector**

```ts
// server/modules/workflow/ssh/ssh-connector.ts
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { SshConfig, FileEntry, FileStat, SshExecResult } from "./types.ts";
import { validateCommand } from "./command-allowlist.ts";

const COMMAND_TIMEOUT_MS = 30_000;
const MAX_READ_SIZE = 1_048_576; // 1MB
const MAX_WRITE_SIZE = 5_242_880; // 5MB

function ensureControlDir(): string {
  const dir = join(homedir(), ".ssh", "controlmasters");
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch {
    /* already exists */
  }
  return dir;
}

function buildSshArgs(config: SshConfig, command?: string): string[] {
  const controlDir = ensureControlDir();
  const args = [
    "-o", `StrictHostKeyChecking=${config.known_hosts_policy === "strict" ? "yes" : "no"}`,
    "-o", "ConnectTimeout=5",
    "-o", "ControlMaster=auto",
    "-o", `ControlPath=${controlDir}/octooffice-%h-%p-%r`,
    "-o", "ControlPersist=300",
    "-p", String(config.port),
    "-i", config.private_key_path,
    `${config.user}@${config.host}`,
  ];
  if (command) args.push(command);
  return args;
}

function spawnSsh(args: string[], timeoutMs = COMMAND_TIMEOUT_MS): Promise<SshExecResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn("ssh", args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      proc.kill("SIGTERM");
      reject(new Error(`SSH command timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    proc.stdout.on("data", (data: Buffer) => { stdout += data.toString(); });
    proc.stderr.on("data", (data: Buffer) => { stderr += data.toString(); });
    proc.on("close", (code: number | null) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code ?? 1 });
    });
    proc.on("error", (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function spawnSftp(config: SshConfig, batchCommands: string[], timeoutMs = COMMAND_TIMEOUT_MS): Promise<SshExecResult> {
  const controlDir = ensureControlDir();
  return new Promise((resolve, reject) => {
    const args = [
      "-o", `StrictHostKeyChecking=${config.known_hosts_policy === "strict" ? "yes" : "no"}`,
      "-o", "ConnectTimeout=5",
      "-o", "ControlMaster=auto",
      "-o", `ControlPath=${controlDir}/octooffice-%h-%p-%r`,
      "-o", "ControlPersist=300",
      "-P", String(config.port),
      "-i", config.private_key_path,
      "-b", "-", // read batch from stdin
      `${config.user}@${config.host}`,
    ];
    const proc = spawn("sftp", args, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      proc.kill("SIGTERM");
      reject(new Error("SFTP command timed out"));
    }, timeoutMs);

    proc.stdout.on("data", (data: Buffer) => { stdout += data.toString(); });
    proc.stderr.on("data", (data: Buffer) => { stderr += data.toString(); });
    proc.on("close", (code: number | null) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code ?? 1 });
    });
    proc.on("error", (err: Error) => {
      clearTimeout(timer);
      reject(err);
    });

    proc.stdin.write(batchCommands.join("\n") + "\n");
    proc.stdin.end();
  });
}

function parseLsOutput(raw: string, basePath: string): FileEntry[] {
  const entries: FileEntry[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("total")) continue;
    // Format: permissions links owner group size date time name
    const parts = trimmed.split(/\s+/);
    if (parts.length < 8) continue;
    const permissions = parts[0];
    const size = parseInt(parts[4], 10) || 0;
    const dateStr = `${parts[5]} ${parts[6]}`;
    const name = parts.slice(7).join(" ");
    if (name === "." || name === "..") continue;

    let type: "file" | "directory" | "symlink" = "file";
    if (permissions.startsWith("d")) type = "directory";
    else if (permissions.startsWith("l")) type = "symlink";

    entries.push({
      name,
      path: basePath.endsWith("/") ? basePath + name : basePath + "/" + name,
      type,
      size,
      modified: dateStr,
      permissions,
    });
  }
  return entries;
}

export interface SshConnectorInterface {
  testConnection(): Promise<boolean>;
  exec(command: string): Promise<SshExecResult>;
  listDirectory(path: string): Promise<FileEntry[]>;
  createDirectory(path: string): Promise<void>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  deleteFile(path: string): Promise<void>;
  stat(path: string): Promise<FileStat>;
  uploadFile(localPath: string, remotePath: string): Promise<void>;
  downloadFile(remotePath: string, localPath: string): Promise<void>;
}

export function createSshConnector(config: SshConfig): SshConnectorInterface {
  const extraAllowed = config.allowed_commands ?? [];

  return {
    async testConnection(): Promise<boolean> {
      try {
        const result = await spawnSsh(buildSshArgs(config, "echo ok"), 5000);
        return result.exitCode === 0;
      } catch {
        return false;
      }
    },

    async exec(command: string): Promise<SshExecResult> {
      const validation = validateCommand(command, extraAllowed);
      if (!validation.allowed) {
        throw new Error(`Command not allowed: ${validation.reason}`);
      }
      return spawnSsh(buildSshArgs(config, command));
    },

    async listDirectory(path: string): Promise<FileEntry[]> {
      const result = await spawnSsh(buildSshArgs(config, `ls -la ${path}`));
      if (result.exitCode !== 0) {
        throw new Error(`Failed to list directory: ${result.stderr}`);
      }
      return parseLsOutput(result.stdout, path);
    },

    async createDirectory(path: string): Promise<void> {
      const result = await spawnSsh(buildSshArgs(config, `mkdir -p ${path}`));
      if (result.exitCode !== 0) {
        throw new Error(`Failed to create directory: ${result.stderr}`);
      }
    },

    async readFile(path: string): Promise<string> {
      // Check size first
      const sizeResult = await spawnSsh(buildSshArgs(config, `stat --format=%s ${path}`));
      const size = parseInt(sizeResult.stdout.trim(), 10);
      if (size > MAX_READ_SIZE) {
        throw new Error(`File too large (${size} bytes, max ${MAX_READ_SIZE})`);
      }
      const result = await spawnSsh(buildSshArgs(config, `cat ${path}`));
      if (result.exitCode !== 0) {
        throw new Error(`Failed to read file: ${result.stderr}`);
      }
      return result.stdout;
    },

    async writeFile(path: string, content: string): Promise<void> {
      if (content.length > MAX_WRITE_SIZE) {
        throw new Error(`Content too large (${content.length} bytes, max ${MAX_WRITE_SIZE})`);
      }
      // Write content to a temp file, sftp put, then clean up
      const { writeFileSync, unlinkSync } = await import("node:fs");
      const { tmpdir } = await import("node:os");
      const { join: pathJoin } = await import("node:path");
      const tmpFile = pathJoin(tmpdir(), `octooffice-ssh-write-${Date.now()}`);
      try {
        writeFileSync(tmpFile, content, "utf-8");
        const result = await spawnSftp(config, [`put ${tmpFile} ${path}`]);
        if (result.exitCode !== 0) {
          throw new Error(`Failed to write file: ${result.stderr}`);
        }
      } finally {
        try { unlinkSync(tmpFile); } catch { /* cleanup best-effort */ }
      }
    },

    async deleteFile(path: string): Promise<void> {
      const result = await spawnSsh(buildSshArgs(config, `rm -f ${path}`));
      if (result.exitCode !== 0) {
        throw new Error(`Failed to delete: ${result.stderr}`);
      }
    },

    async stat(path: string): Promise<FileStat> {
      const result = await spawnSsh(
        buildSshArgs(config, `stat --format='%F|%s|%Y|%A|%U|%G' ${path}`),
      );
      if (result.exitCode !== 0) {
        throw new Error(`Failed to stat: ${result.stderr}`);
      }
      const parts = result.stdout.trim().split("|");
      const rawType = parts[0] || "";
      let type: "file" | "directory" | "symlink" = "file";
      if (rawType.includes("directory")) type = "directory";
      else if (rawType.includes("link")) type = "symlink";
      return {
        type,
        size: parseInt(parts[1], 10) || 0,
        modified: new Date(parseInt(parts[2], 10) * 1000).toISOString(),
        permissions: parts[3] || "",
        owner: parts[4] || "",
        group: parts[5] || "",
      };
    },

    async uploadFile(localPath: string, remotePath: string): Promise<void> {
      const result = await spawnSftp(config, [`put ${localPath} ${remotePath}`]);
      if (result.exitCode !== 0) {
        throw new Error(`Upload failed: ${result.stderr}`);
      }
    },

    async downloadFile(remotePath: string, localPath: string): Promise<void> {
      const result = await spawnSftp(config, [`get ${remotePath} ${localPath}`]);
      if (result.exitCode !== 0) {
        throw new Error(`Download failed: ${result.stderr}`);
      }
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:api -- --run server/test/workflow/ssh/ssh-connector.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/ssh/ssh-connector.ts server/test/workflow/ssh/ssh-connector.test.ts
git commit -m "feat(ssh): add SshConnector with exec, fs ops, and sftp transfer"
```

---

## Task 4: Database Migration

**Files:**
- Modify: `server/modules/bootstrap/schema/task-schema-migrations.ts:336-451`
- Modify: `server/modules/bootstrap/schema/base-schema.ts:373-389`

- [ ] **Step 1: Add ssh_config_json column migration**

In `server/modules/bootstrap/schema/task-schema-migrations.ts`, append these try/catch blocks inside `ensureServerManagementSchema()`, after the existing `last_health_error` migration (line 374) and before the `CREATE INDEX` block (line 376):

```ts
  // SSH support: add ssh_config_json column
  try {
    db.exec("ALTER TABLE servers ADD COLUMN ssh_config_json TEXT DEFAULT NULL");
  } catch {
    /* already exists */
  }
```

- [ ] **Step 2: Update CHECK constraint for ssh_remote**

The CHECK constraint on `servers.type` prevents `ssh_remote`. Since SQLite cannot ALTER constraints, we use application-level validation only. In `task-schema-migrations.ts`, after the `ssh_config_json` migration, add a table recreation that drops the CHECK:

```ts
  // Migrate servers table to support ssh_remote type (drop CHECK, validate in app)
  try {
    const hasSshRemote = db.prepare(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='servers'"
    ).get() as { sql: string } | undefined;
    if (hasSshRemote?.sql?.includes("'file_storage')") && !hasSshRemote.sql.includes("'ssh_remote'")) {
      db.exec(`
        CREATE TABLE servers_new (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL,
          endpoint_url TEXT,
          auth_config_json TEXT,
          ssh_config_json TEXT,
          max_concurrent_jobs INTEGER NOT NULL DEFAULT 1,
          current_jobs INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'offline' CHECK(status IN ('online','offline','busy','idle')),
          enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
          department_id TEXT REFERENCES departments(id),
          metadata_json TEXT,
          last_health_check_at INTEGER,
          last_health_error TEXT,
          created_at INTEGER DEFAULT (unixepoch()*1000),
          updated_at INTEGER DEFAULT (unixepoch()*1000)
        )
      `);
      db.exec("INSERT INTO servers_new SELECT id, name, type, endpoint_url, auth_config_json, NULL, max_concurrent_jobs, current_jobs, status, enabled, department_id, metadata_json, last_health_check_at, last_health_error, created_at, updated_at FROM servers");
      db.exec("DROP TABLE servers");
      db.exec("ALTER TABLE servers_new RENAME TO servers");
      // Recreate index
      db.exec("CREATE INDEX IF NOT EXISTS idx_servers_type_status ON servers(type, status, enabled, updated_at DESC)");
    }
  } catch {
    /* migration already applied or not needed */
  }
```

- [ ] **Step 3: Also update the CHECK on server_allocations.requested_server_type**

Append inside `ensureServerManagementSchema()`:

```ts
  // Migrate server_allocations to support ssh_remote requested type
  try {
    const allocSql = db.prepare(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='server_allocations'"
    ).get() as { sql: string } | undefined;
    if (allocSql?.sql?.includes("'file_storage')") && !allocSql.sql.includes("'ssh_remote'")) {
      db.exec(`
        CREATE TABLE server_allocations_new (
          id TEXT PRIMARY KEY,
          server_id TEXT REFERENCES servers(id) ON DELETE SET NULL,
          task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
          agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
          requested_server_type TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','active','released')),
          queue_reason TEXT,
          released_reason TEXT,
          requested_at INTEGER NOT NULL,
          started_at INTEGER,
          released_at INTEGER
        )
      `);
      db.exec("INSERT INTO server_allocations_new SELECT * FROM server_allocations");
      db.exec("DROP TABLE server_allocations");
      db.exec("ALTER TABLE server_allocations_new RENAME TO server_allocations");
      db.exec("CREATE INDEX IF NOT EXISTS idx_server_allocations_server ON server_allocations(server_id, status, requested_at ASC)");
      db.exec("CREATE INDEX IF NOT EXISTS idx_server_allocations_task ON server_allocations(task_id, status, requested_at ASC)");
      db.exec("CREATE INDEX IF NOT EXISTS idx_server_allocations_queue ON server_allocations(requested_server_type, status, requested_at ASC)");
    }
  } catch {
    /* migration already applied */
  }
```

- [ ] **Step 4: Add remote_server_id and remote_path to projects table**

Append inside `ensureServerManagementSchema()` or whichever function handles project schema:

```ts
  // Projects: add remote server support
  try {
    db.exec("ALTER TABLE projects ADD COLUMN remote_server_id TEXT DEFAULT NULL");
  } catch {
    /* already exists */
  }
  try {
    db.exec("ALTER TABLE projects ADD COLUMN remote_path TEXT DEFAULT NULL");
  } catch {
    /* already exists */
  }
```

- [ ] **Step 5: Update base-schema.ts to match**

In `server/modules/bootstrap/schema/base-schema.ts`, update the `servers` CREATE TABLE (line 373-389) to remove the CHECK on `type` and add `ssh_config_json`. This ensures fresh installs get the correct schema:

Replace the `type` line:
```sql
type TEXT NOT NULL CHECK(type IN ('comfyui','llm_api','database','file_storage')),
```
with:
```sql
type TEXT NOT NULL,
ssh_config_json TEXT,
```

And in the projects table, add after `updated_at`:
```sql
remote_server_id TEXT DEFAULT NULL,
remote_path TEXT DEFAULT NULL,
```

- [ ] **Step 6: Run the app to verify migration works**

Run: `pnpm dev`
Expected: Server starts without SQLite errors. Check console for no migration failures.

- [ ] **Step 7: Commit**

```bash
git add server/modules/bootstrap/schema/task-schema-migrations.ts server/modules/bootstrap/schema/base-schema.ts
git commit -m "feat(ssh): migrate DB schema for ssh_config_json and ssh_remote type"
```

---

## Task 5: Server Allocation Updates

**Files:**
- Modify: `server/modules/workflow/orchestration/server-allocation.ts:11,54-58,445-520`

- [ ] **Step 1: Add ssh_remote to SERVER_TYPES**

At line 11, change:
```ts
export const SERVER_TYPES = ["comfyui", "llm_api", "database", "file_storage"] as const;
```
to:
```ts
export const SERVER_TYPES = ["comfyui", "llm_api", "database", "file_storage", "ssh_remote"] as const;
```

- [ ] **Step 2: Update health check to support SSH**

In `runServerHealthChecks()` (around line 445-520), add SSH health check path. After fetching server rows, for servers with `ssh_config_json` and no `endpoint_url` (or type `ssh_remote`), use SSH test instead of HTTP:

```ts
// Inside the health check loop, before the existing fetch-based check:
import { createSshConnector } from "../ssh/ssh-connector.ts";
import { SshConfigSchema } from "../ssh/types.ts";

// For each server row:
const sshRaw = row.ssh_config_json ? JSON.parse(row.ssh_config_json) : null;
const sshConfig = sshRaw ? SshConfigSchema.safeParse(sshRaw) : null;

if (sshConfig?.success && (!row.endpoint_url || row.type === "ssh_remote")) {
  // SSH-based health check
  const connector = createSshConnector(sshConfig.data);
  const ok = await connector.testConnection();
  // Update status based on result
  newStatus = ok ? (row.current_jobs > 0 ? "busy" : "idle") : "offline";
  lastError = ok ? null : "SSH connection failed";
} else if (row.endpoint_url) {
  // Existing HTTP health check...
}
```

- [ ] **Step 3: Update health check SELECT query**

The existing SELECT in `runServerHealthChecks()` (around line 455-484) does not include `ssh_config_json`. Add it to the column list so that `row.ssh_config_json` is available at runtime:

```ts
// In the SELECT statement that fetches servers for health checks, add ssh_config_json:
const rows = db.prepare(`
  SELECT id, name, type, endpoint_url, ssh_config_json, status, current_jobs, max_concurrent_jobs, ...
  FROM servers WHERE enabled = 1 ...
`).all();
```

- [ ] **Step 4: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add server/modules/workflow/orchestration/server-allocation.ts
git commit -m "feat(ssh): add ssh_remote to SERVER_TYPES and SSH health checks"
```

---

## Task 6: Server CRUD Routes — SSH Support

**Files:**
- Modify: `server/modules/routes/ops/servers.ts:51-53,108-159,161-238`

- [ ] **Step 1: Add ssh_remote to presets**

At the presets endpoint (line 51-53), add:
```ts
{ type: "ssh_remote", label: "SSH Remote", description: "General-purpose remote server (SSH/Tailscale)", examples: ["100.64.0.1", "myserver.tailnet"] },
```

- [ ] **Step 2: Handle ssh_config_json in POST create**

In the create handler (around line 108-159), after `auth_config_json` handling, add:
```ts
const sshConfigRaw = body.ssh_config_json;
let sshConfigStr: string | null = null;
if (sshConfigRaw) {
  const parsed = typeof sshConfigRaw === "string" ? JSON.parse(sshConfigRaw) : sshConfigRaw;
  const validation = SshConfigSchema.safeParse(parsed);
  if (!validation.success) {
    return res.status(400).json({ error: "invalid_ssh_config", details: validation.error.message });
  }
  sshConfigStr = JSON.stringify(validation.data);
}
```

Add `ssh_config_json` to the INSERT statement.

For `ssh_remote` type: validate that `ssh_config_json` is provided:
```ts
if (serverType === "ssh_remote" && !sshConfigStr) {
  return res.status(400).json({ error: "ssh_config_required", message: "ssh_remote servers require SSH configuration" });
}
```

- [ ] **Step 3: Handle ssh_config_json in PATCH update**

In the update handler (around line 161-238), add `ssh_config_json` to the conditional SET clause builder, with the same validation as create.

- [ ] **Step 4: Include ssh_config_json in GET responses**

Verify that the SELECT queries in GET handlers include `ssh_config_json`. Add it to the column list if not already using `SELECT *`.

- [ ] **Step 5: Run type check and test**

Run: `pnpm exec tsc --noEmit && pnpm test:api`
Expected: All pass

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/servers.ts
git commit -m "feat(ssh): add ssh_remote preset and ssh_config_json to server CRUD"
```

---

## Task 7: SSH API Routes

**Files:**
- Create: `server/modules/routes/ops/server-ssh.ts`
- Create: `server/test/routes/server-ssh.test.ts`

- [ ] **Step 1: Write failing tests for SSH routes**

```ts
// server/test/routes/server-ssh.test.ts
import { describe, it, expect, vi } from "vitest";

// Test the route handler logic in isolation (mock db, mock connector)
// Pattern follows server/test/routes/validation.test.ts

describe("server-ssh route helpers", () => {
  it("rejects request when server has no ssh_config_json", () => {
    // Mock server row with ssh_config_json = null
    // Expect 400 response
  });

  it("validates path parameter is not empty", () => {
    // Expect 400 for missing path
  });

  it("rejects exec with disallowed command", () => {
    // Expect 403 for blocked command
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:api -- --run server/test/routes/server-ssh.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement SSH routes**

```ts
// server/modules/routes/ops/server-ssh.ts
import type { RuntimeContext } from "../../../types/runtime-context.ts";
import { createSshConnector } from "../../workflow/ssh/ssh-connector.ts";
import { SshConfigSchema } from "../../workflow/ssh/types.ts";

export function registerServerSshRoutes(ctx: RuntimeContext): void {
  const { app, db } = ctx;

  // Helper: resolve server + create SSH connector
  function loadSshConnector(serverId: string) {
    const row = db.prepare("SELECT * FROM servers WHERE id = ?").get(serverId) as Record<string, unknown> | undefined;
    if (!row) return { error: "server_not_found", status: 404 } as const;
    if (!row.ssh_config_json) return { error: "no_ssh_config", status: 400 } as const;
    const parsed = SshConfigSchema.safeParse(JSON.parse(row.ssh_config_json as string));
    if (!parsed.success) return { error: "invalid_ssh_config", status: 500 } as const;
    return { connector: createSshConnector(parsed.data), row };
  }

  // GET /api/ops/servers/:id/ssh/status
  app.get("/api/ops/servers/:id/ssh/status", async (req, res) => {
    const result = loadSshConnector(req.params.id);
    if ("error" in result) return res.status(result.status).json({ error: result.error });
    const start = Date.now();
    const connected = await result.connector.testConnection();
    res.json({ connected, latency_ms: Date.now() - start });
  });

  // POST /api/ops/servers/:id/ssh/test
  app.post("/api/ops/servers/:id/ssh/test", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    try {
      const ok = await r.connector.testConnection();
      res.json({ success: ok, error: ok ? undefined : "Connection failed" });
    } catch (err) {
      res.json({ success: false, error: String(err) });
    }
  });

  // All remaining endpoints follow the same pattern — call loadSshConnector,
  // check for error, then use r.connector. Shown in abbreviated form:

  // GET /api/ops/servers/:id/fs/list
  app.get("/api/ops/servers/:id/fs/list", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const path = (req.query.path as string) || "~";
    try {
      const entries = await r.connector.listDirectory(path);
      res.json({ entries, path });
    } catch (err) {
      res.status(500).json({ error: "list_failed", message: String(err) });
    }
  });

  // POST /api/ops/servers/:id/fs/mkdir
  app.post("/api/ops/servers/:id/fs/mkdir", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const { path } = req.body;
    if (!path) return res.status(400).json({ error: "path_required" });
    try {
      await r.connector.createDirectory(path);
      res.json({ success: true, path });
    } catch (err) {
      res.status(500).json({ error: "mkdir_failed", message: String(err) });
    }
  });

  // GET /api/ops/servers/:id/fs/read
  app.get("/api/ops/servers/:id/fs/read", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const path = req.query.path as string;
    if (!path) return res.status(400).json({ error: "path_required" });
    try {
      const [content, stat] = await Promise.all([
        r.connector.readFile(path),
        r.connector.stat(path),
      ]);
      res.json({ content, stat });
    } catch (err) {
      res.status(500).json({ error: "read_failed", message: String(err) });
    }
  });

  // PUT /api/ops/servers/:id/fs/write
  app.put("/api/ops/servers/:id/fs/write", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const { path, content } = req.body;
    if (!path || content === undefined) return res.status(400).json({ error: "path_and_content_required" });
    try {
      await r.connector.writeFile(path, content);
      res.json({ success: true, path });
    } catch (err) {
      res.status(500).json({ error: "write_failed", message: String(err) });
    }
  });

  // DELETE /api/ops/servers/:id/fs/delete
  app.delete("/api/ops/servers/:id/fs/delete", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const path = req.query.path as string;
    if (!path) return res.status(400).json({ error: "path_required" });
    try {
      await r.connector.deleteFile(path);
      res.json({ success: true, path });
    } catch (err) {
      res.status(500).json({ error: "delete_failed", message: String(err) });
    }
  });

  // GET /api/ops/servers/:id/fs/stat
  app.get("/api/ops/servers/:id/fs/stat", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const path = req.query.path as string;
    if (!path) return res.status(400).json({ error: "path_required" });
    try {
      const stat = await r.connector.stat(path);
      res.json(stat);
    } catch (err) {
      res.status(500).json({ error: "stat_failed", message: String(err) });
    }
  });

  // POST /api/ops/servers/:id/ssh/exec
  app.post("/api/ops/servers/:id/ssh/exec", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const { command } = req.body;
    if (!command) return res.status(400).json({ error: "command_required" });
    try {
      const result = await r.connector.exec(command);
      res.json(result);
    } catch (err) {
      res.status(403).json({ error: "command_rejected", message: String(err) });
    }
  });

  // GET /api/ops/servers/:id/ssh/download?path=
  app.get("/api/ops/servers/:id/ssh/download", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const remotePath = req.query.path as string;
    if (!remotePath) return res.status(400).json({ error: "path_required" });
    try {
      const { tmpdir } = await import("node:os");
      const { join } = await import("node:path");
      const { createReadStream, unlinkSync } = await import("node:fs");
      const localTmp = join(tmpdir(), `octooffice-dl-${Date.now()}`);
      await r.connector.downloadFile(remotePath, localTmp);
      const filename = remotePath.split("/").pop() || "download";
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      const stream = createReadStream(localTmp);
      stream.pipe(res);
      stream.on("end", () => { try { unlinkSync(localTmp); } catch { /* best effort */ } });
    } catch (err) {
      res.status(500).json({ error: "download_failed", message: String(err) });
    }
  });

  // POST /api/ops/servers/:id/ssh/upload (multipart — requires multer or similar)
  // Note: Full multipart upload requires a middleware like multer.
  // For now, accept base64-encoded content in JSON body as a simpler alternative.
  app.post("/api/ops/servers/:id/ssh/upload", async (req, res) => {
    const r = loadSshConnector(req.params.id);
    if ("error" in r) return res.status(r.status).json({ error: r.error });
    const { remote_path, content_base64 } = req.body;
    if (!remote_path || !content_base64) return res.status(400).json({ error: "remote_path_and_content_base64_required" });
    try {
      const { writeFileSync, unlinkSync } = await import("node:fs");
      const { tmpdir } = await import("node:os");
      const { join } = await import("node:path");
      const localTmp = join(tmpdir(), `octooffice-ul-${Date.now()}`);
      writeFileSync(localTmp, Buffer.from(content_base64, "base64"));
      await r.connector.uploadFile(localTmp, remote_path);
      try { unlinkSync(localTmp); } catch { /* best effort */ }
      res.json({ success: true, path: remote_path });
    } catch (err) {
      res.status(500).json({ error: "upload_failed", message: String(err) });
    }
  });
}
```

- [ ] **Step 4: Register routes in server startup**

In `server/modules/routes/ops.ts` (line 16), add import:
```ts
import { registerServerSshRoutes } from "./ops/server-ssh.ts";
```

At line 91 (inside the registration function, after `registerServerManagementRoutes`), add:
```ts
registerServerSshRoutes(ctx);
```

- [ ] **Step 5: Run tests and type check**

Run: `pnpm exec tsc --noEmit && pnpm test:api`
Expected: All pass

- [ ] **Step 6: Commit**

```bash
git add server/modules/routes/ops/server-ssh.ts server/test/routes/server-ssh.test.ts
git commit -m "feat(ssh): add SSH/FS API routes for remote file operations"
```

---

## Task 8: Frontend Types

**Files:**
- Modify: `src/types/index.ts:96,100-118`

- [ ] **Step 1: Add ssh_remote to ServerType**

At line 96, change:
```ts
export type ServerType = "comfyui" | "llm_api" | "database" | "file_storage";
```
to:
```ts
export type ServerType = "comfyui" | "llm_api" | "database" | "file_storage" | "ssh_remote";
```

- [ ] **Step 2: Add ssh_config_json to ServerNode**

In the `ServerNode` interface (lines 100-118), add after `auth_config_json`:
```ts
ssh_config_json?: string | null;
```

- [ ] **Step 3: Add SSH-related types**

```ts
export interface SshConfig {
  host: string;
  port: number;
  user: string;
  private_key_path: string;
  known_hosts_policy: "accept" | "strict";
  allowed_commands?: string[];
}

export interface RemoteFileEntry {
  name: string;
  path: string;
  type: "file" | "directory" | "symlink";
  size: number;
  modified: string;
  permissions: string;
}

export interface RemoteFileStat {
  type: "file" | "directory" | "symlink";
  size: number;
  modified: string;
  permissions: string;
  owner: string;
  group: string;
}
```

- [ ] **Step 4: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add src/types/index.ts
git commit -m "feat(ssh): add SSH types to frontend type definitions"
```

---

## Task 9: Frontend API Client

**Files:**
- Create: `src/api/server-ssh.ts`
- Modify: `src/api/organization-projects.ts:220-249`

- [ ] **Step 1: Create SSH API client**

```ts
// src/api/server-ssh.ts
import { request, post, del } from "./core.ts";
import type { RemoteFileEntry, RemoteFileStat } from "../types/index.ts";

export async function testSshConnection(serverId: string): Promise<{ success: boolean; error?: string }> {
  return post(`/api/ops/servers/${serverId}/ssh/test`, {});
}

export async function getSshStatus(serverId: string): Promise<{ connected: boolean; latency_ms: number }> {
  return request(`/api/ops/servers/${serverId}/ssh/status`);
}

export async function listRemoteDirectory(serverId: string, path = "~"): Promise<{ entries: RemoteFileEntry[]; path: string }> {
  return request(`/api/ops/servers/${serverId}/fs/list?path=${encodeURIComponent(path)}`);
}

export async function createRemoteDirectory(serverId: string, path: string): Promise<{ success: boolean; path: string }> {
  return post(`/api/ops/servers/${serverId}/fs/mkdir`, { path });
}

export async function readRemoteFile(serverId: string, path: string): Promise<{ content: string; stat: RemoteFileStat }> {
  return request(`/api/ops/servers/${serverId}/fs/read?path=${encodeURIComponent(path)}`);
}

export async function writeRemoteFile(serverId: string, path: string, content: string): Promise<{ success: boolean }> {
  return request(`/api/ops/servers/${serverId}/fs/write`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, content }),
  });
}

export async function deleteRemoteFile(serverId: string, path: string): Promise<{ success: boolean }> {
  return del(`/api/ops/servers/${serverId}/fs/delete?path=${encodeURIComponent(path)}`);
}

export async function statRemoteFile(serverId: string, path: string): Promise<RemoteFileStat> {
  return request(`/api/ops/servers/${serverId}/fs/stat?path=${encodeURIComponent(path)}`);
}

export async function execRemoteCommand(serverId: string, command: string): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return post(`/api/ops/servers/${serverId}/ssh/exec`, { command });
}
```

- [ ] **Step 2: Update server create/update in organization-projects.ts**

In `createServer()` (line 220-231), add `ssh_config_json` to the accepted input fields and request body.

In `updateServer()` (line 233-249), add `ssh_config_json` to the patch fields.

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add src/api/server-ssh.ts src/api/organization-projects.ts
git commit -m "feat(ssh): add frontend SSH API client"
```

---

## Task 10: Server Config Panel — SSH Section

**Files:**
- Modify: `src/components/ServerConfigPanel.tsx:52-416`

- [ ] **Step 1: Add SSH state hooks**

After the existing auth state hooks (around line 52-65), add:

```ts
const [sshEnabled, setSshEnabled] = useState(false);
const [sshHost, setSshHost] = useState("");
const [sshPort, setSshPort] = useState(22);
const [sshUser, setSshUser] = useState("");
const [sshKeyPath, setSshKeyPath] = useState("");
const [sshKnownHostsPolicy, setSshKnownHostsPolicy] = useState<"accept" | "strict">("accept");
const [sshAllowedCommands, setSshAllowedCommands] = useState<string[]>([]);
const [sshTestResult, setSshTestResult] = useState<{ success: boolean; error?: string } | null>(null);
const [sshTesting, setSshTesting] = useState(false);
```

Initialize from `server.ssh_config_json` in the useEffect that loads server data.

- [ ] **Step 2: Add SSH config section to the form**

After the auth config section, add a collapsible SSH section:

```tsx
{/* SSH Configuration */}
<div className="border border-empire-700 rounded-lg p-4 mt-4">
  <div className="flex items-center justify-between mb-3">
    <h3 className="text-sm font-medium text-empire-300">SSH Configuration</h3>
    <label className="flex items-center gap-2 text-xs">
      <input type="checkbox" checked={sshEnabled} onChange={(e) => setSshEnabled(e.target.checked)} />
      <span className="text-empire-400">Enable SSH</span>
    </label>
  </div>
  {sshEnabled && (
    <div className="space-y-3">
      <input placeholder="Host (Tailscale IP)" value={sshHost} onChange={...} />
      <input type="number" placeholder="Port" value={sshPort} onChange={...} />
      <input placeholder="User" value={sshUser} onChange={...} />
      <input placeholder="Private Key Path" value={sshKeyPath} onChange={...} />
      <select value={sshKnownHostsPolicy} onChange={...}>
        <option value="accept">Accept unknown hosts</option>
        <option value="strict">Strict host checking</option>
      </select>
      <button onClick={handleSshTest} disabled={sshTesting}>
        {sshTesting ? "Testing..." : "Test Connection"}
      </button>
      {sshTestResult && (
        <span className={sshTestResult.success ? "text-green-400" : "text-red-400"}>
          {sshTestResult.success ? "Connected" : sshTestResult.error}
        </span>
      )}
    </div>
  )}
</div>
```

- [ ] **Step 3: Include ssh_config_json in save handler**

In the save/update function, build the `ssh_config_json` from the SSH state fields:

```ts
const sshConfig = sshEnabled ? JSON.stringify({
  host: sshHost,
  port: sshPort,
  user: sshUser,
  private_key_path: sshKeyPath,
  known_hosts_policy: sshKnownHostsPolicy,
  allowed_commands: sshAllowedCommands.length > 0 ? sshAllowedCommands : undefined,
}) : null;
```

Pass `ssh_config_json: sshConfig` to `createServer()` or `updateServer()`.

- [ ] **Step 4: Add ssh_remote to type dropdown**

Add `ssh_remote` option to the server type selector. When `ssh_remote` is selected, auto-enable SSH and make the SSH section non-collapsible.

- [ ] **Step 5: Run type check and dev server**

Run: `pnpm exec tsc --noEmit`
Run: `pnpm dev` — verify the SSH section renders correctly in the UI

- [ ] **Step 6: Commit**

```bash
git add src/components/ServerConfigPanel.tsx
git commit -m "feat(ssh): add SSH configuration section to ServerConfigPanel"
```

---

## Task 11: Server File Browser Component

**Files:**
- Create: `src/components/ServerFileBrowser.tsx`

- [ ] **Step 1: Implement ServerFileBrowser**

```tsx
// src/components/ServerFileBrowser.tsx
import { useState, useEffect, useCallback } from "react";
import { listRemoteDirectory, createRemoteDirectory, readRemoteFile, deleteRemoteFile } from "../api/server-ssh.ts";
import type { RemoteFileEntry } from "../types/index.ts";

interface Props {
  serverId: string;
  initialPath?: string;
  compact?: boolean; // picker mode for project creation
  onSelectPath?: (path: string) => void;
}

export function ServerFileBrowser({ serverId, initialPath = "~", compact = false, onSelectPath }: Props) {
  const [currentPath, setCurrentPath] = useState(initialPath);
  const [entries, setEntries] = useState<RemoteFileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [previewContent, setPreviewContent] = useState<string | null>(null);
  const [previewPath, setPreviewPath] = useState<string | null>(null);

  const loadDirectory = useCallback(async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await listRemoteDirectory(serverId, path);
      setEntries(result.entries);
      setCurrentPath(result.path);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [serverId]);

  useEffect(() => { loadDirectory(currentPath); }, [loadDirectory, currentPath]);

  const breadcrumbs = currentPath.split("/").filter(Boolean);

  const handleNavigate = (entry: RemoteFileEntry) => {
    if (entry.type === "directory") {
      setCurrentPath(entry.path);
      onSelectPath?.(entry.path);
    } else {
      // Preview file
      readRemoteFile(serverId, entry.path).then(({ content }) => {
        setPreviewContent(content);
        setPreviewPath(entry.path);
      });
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    const newPath = `${currentPath}/${newFolderName.trim()}`;
    await createRemoteDirectory(serverId, newPath);
    setNewFolderName("");
    setShowNewFolder(false);
    loadDirectory(currentPath);
  };

  const handleDelete = async (entry: RemoteFileEntry) => {
    if (!confirm(`Delete ${entry.name}?`)) return;
    await deleteRemoteFile(serverId, entry.path);
    loadDirectory(currentPath);
  };

  const navigateToBreadcrumb = (index: number) => {
    const path = "/" + breadcrumbs.slice(0, index + 1).join("/");
    setCurrentPath(path);
    onSelectPath?.(path);
  };

  // Render breadcrumbs, entry list, toolbar, preview modal
  // Use TailwindCSS with empire palette, glass morphism style
  // ... (full JSX implementation with proper styling)
}
```

- [ ] **Step 2: Integrate into server detail view**

Find where the server detail / `ServerConfigPanel` is mounted. Add a tab or section that renders `<ServerFileBrowser serverId={server.id} />` when the server has SSH config.

- [ ] **Step 3: Verify in browser**

Run: `pnpm dev`
Navigate to a server with SSH config → verify file browser loads and navigates

- [ ] **Step 4: Commit**

```bash
git add src/components/ServerFileBrowser.tsx
git commit -m "feat(ssh): add ServerFileBrowser component for remote file browsing"
```

---

## Task 12: Dashboard Quick Actions

**Files:**
- Create: `src/components/DashboardQuickActions.tsx`
- Modify: `src/components/Dashboard.tsx:15-24`

- [ ] **Step 1: Implement DashboardQuickActions**

```tsx
// src/components/DashboardQuickActions.tsx
import { useState } from "react";
import { createRemoteDirectory } from "../api/server-ssh.ts";
import type { ServerNode } from "../types/index.ts";
import { useI18n } from "../i18n";

interface Props {
  servers: ServerNode[];
}

export function DashboardQuickActions({ servers }: Props) {
  const { t } = useI18n();
  const [showModal, setShowModal] = useState(false);
  const [target, setTarget] = useState<"local" | string>("local"); // "local" or server ID
  const [path, setPath] = useState("");
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const sshServers = servers.filter((s) => s.ssh_config_json);

  const handleCreate = async () => {
    if (!path.trim()) return;
    setCreating(true);
    setResult(null);
    try {
      if (target === "local") {
        // Local: call existing path creation endpoint
        const res = await fetch("/api/projects/path-check?" + new URLSearchParams({ path: path.trim() }));
        // Then mkdir via a POST if needed
        // ... simplified: use existing project path infrastructure
      } else {
        await createRemoteDirectory(target, path.trim());
      }
      setResult({ success: true, message: `Created: ${path.trim()}` });
      setPath("");
    } catch (err) {
      setResult({ success: false, message: String(err) });
    } finally {
      setCreating(false);
    }
  };

  // Render: button + modal with target dropdown, path input, create button
  // ... (full JSX with empire palette styling)
}
```

- [ ] **Step 2: Mount in Dashboard**

In `src/components/Dashboard.tsx`, import and render `DashboardQuickActions`:

```tsx
import { DashboardQuickActions } from "./DashboardQuickActions.tsx";

// Inside the dashboard header/HUD area:
<DashboardQuickActions servers={servers} />
```

- [ ] **Step 3: Verify in browser**

Run: `pnpm dev`
Navigate to Dashboard → verify the quick action button appears and modal works

- [ ] **Step 4: Commit**

```bash
git add src/components/DashboardQuickActions.tsx src/components/Dashboard.tsx
git commit -m "feat(ssh): add DashboardQuickActions for local/remote folder creation"
```

---

## Task 13: Project Creation — Remote Server Support

**Files:**
- Modify: `src/components/ProjectManagerContent.tsx:56-80`
- Modify: `server/modules/routes/core/projects.ts:242+`

- [ ] **Step 1: Add remote server toggle to project form**

In `ProjectManagerContent.tsx`, add state:
```ts
const [projectLocation, setProjectLocation] = useState<"local" | "remote">("local");
const [remoteServerId, setRemoteServerId] = useState<string | null>(null);
const [remotePath, setRemotePath] = useState("");
```

Add a toggle ("Local" / "Remote Server") before the path input. When "Remote" selected:
- Show server dropdown (filter to SSH-enabled servers)
- Show `<ServerFileBrowser serverId={remoteServerId} compact onSelectPath={setRemotePath} />`
- Use `remotePath` instead of `projectPath`

- [ ] **Step 2: Update project save handler**

Include `remote_server_id` and `remote_path` in the POST body when location is "remote".

- [ ] **Step 3: Update backend project creation**

In `server/modules/routes/core/projects.ts`, in the POST handler (line 242+):
- Accept optional `remote_server_id` and `remote_path` from body
- If provided, validate server exists and has SSH config
- Store in the new columns
- For remote projects, skip local path validation

- [ ] **Step 4: Verify in browser**

Run: `pnpm dev`
Create a project with "Remote Server" → verify it saves correctly with server reference

- [ ] **Step 5: Commit**

```bash
git add src/components/ProjectManagerContent.tsx server/modules/routes/core/projects.ts
git commit -m "feat(ssh): support remote server paths in project creation"
```

---

## Task 14: Agent Integration — SSH Execution Guidance

**Files:**
- Modify: `server/modules/workflow/packs/execution-guidance.ts`

- [ ] **Step 1: Find the execution guidance builder**

In `server/modules/workflow/packs/execution-guidance.ts`, find where agent prompts are assembled. Look for functions like `buildExecutionGuidance()` or similar that inject tool availability info into agent prompts.

- [ ] **Step 2: Add SSH tool guidance**

When an agent has an active server allocation and the allocated server has `ssh_config_json`, inject SSH tool guidance into the prompt:

```ts
// Inside the guidance builder, after checking for server allocation:
if (allocatedServer?.ssh_config_json) {
  const sshConfig = JSON.parse(allocatedServer.ssh_config_json);
  guidance += `\n\n## SSH File System Access\n`;
  guidance += `You have SSH access to server "${allocatedServer.name}" (${sshConfig.host}).\n`;
  guidance += `Available operations via the OctoOffice API:\n`;
  guidance += `- List directory: GET /api/ops/servers/${allocatedServer.id}/fs/list?path=<path>\n`;
  guidance += `- Create directory: POST /api/ops/servers/${allocatedServer.id}/fs/mkdir { path }\n`;
  guidance += `- Read file: GET /api/ops/servers/${allocatedServer.id}/fs/read?path=<path>\n`;
  guidance += `- Write file: PUT /api/ops/servers/${allocatedServer.id}/fs/write { path, content }\n`;
  guidance += `- Delete file: DELETE /api/ops/servers/${allocatedServer.id}/fs/delete?path=<path>\n`;
  guidance += `- Execute command: POST /api/ops/servers/${allocatedServer.id}/ssh/exec { command }\n`;
  guidance += `Allowed commands: ${[...DEFAULT_ALLOWED_COMMANDS, ...(sshConfig.allowed_commands || [])].join(", ")}\n`;
}
```

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add server/modules/workflow/packs/execution-guidance.ts
git commit -m "feat(ssh): add SSH tool guidance to agent execution prompts"
```

---

## Task 15: Integration Testing & Cleanup

**Files:**
- All modified files

- [ ] **Step 1: Run full test suite**

Run: `pnpm test`
Expected: All tests pass (existing + new)

- [ ] **Step 2: Run linting**

Run: `pnpm lint:fix && pnpm format`
Fix any issues

- [ ] **Step 3: Run type check**

Run: `pnpm exec tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Manual smoke test**

1. Start dev server: `pnpm dev`
2. Create a new server with type `ssh_remote` + SSH config
3. Test connection from config panel
4. Browse remote file system in the file browser
5. Create a folder on the remote server
6. Use Dashboard quick action to create a folder
7. Create a project with remote server path
8. Verify existing server types still work

- [ ] **Step 5: Commit any fixes**

```bash
git add -A
git commit -m "chore: lint, format, and integration fixes for SSH server management"
```

---

## Task Summary

| Task | Description | Est. Complexity |
|------|------------|----------------|
| 1 | SSH Types & Zod Schemas | Low |
| 2 | Command Allowlist & Validation | Medium |
| 3 | SSH Connector | Medium |
| 4 | Database Migration | Medium (table recreation) |
| 5 | Server Allocation Updates | Low |
| 6 | Server CRUD — SSH Support | Low |
| 7 | SSH API Routes | Medium |
| 8 | Frontend Types | Low |
| 9 | Frontend API Client | Low |
| 10 | Server Config Panel — SSH Section | Medium |
| 11 | Server File Browser Component | High |
| 12 | Dashboard Quick Actions | Medium |
| 13 | Project Creation — Remote Support | Medium |
| 14 | Agent Integration — SSH Execution Guidance | Low |
| 15 | Integration Testing & Cleanup | Low |

**Dependency order:** Tasks 1→2→3 (core SSH), then 4→5→6→7 (backend), then 8→9→10→11→12→13 (frontend), 14 (agent integration, after task 7), then 15 (integration). Tasks within each group are sequential. Backend and frontend groups can be parallelized after task 3.

**Follow-up tasks (not in this plan):**
- i18n: Translate all new UI strings to ko, ja, zh, de
- OpenAPI: Add SSH/FS endpoints to OpenAPI spec
