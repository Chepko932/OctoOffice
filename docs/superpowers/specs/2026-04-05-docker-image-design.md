# Docker Image Design — OctoOffice v2.0.1

**Date:** 2026-04-05
**Status:** Implemented

## Goal

Provide a complete, ready-to-use Docker setup so anyone can run OctoOffice with a single `docker compose up` — both for development (hot-reload) and production. All CLI providers are pre-installed; no external dependencies required.

## Architecture

### Multi-Stage Dockerfile

```
base (node:22-bookworm)
├── System deps: Chromium (Remotion), curl (healthcheck)
├── CLI providers: claude, codex, gemini, opencode, openclaw (global install)
└── pnpm via corepack enable
    │
    deps
    ├── COPY package.json + pnpm-lock.yaml
    └── pnpm install (full, with devDependencies)
        │
        ├── dev (target: dev)
        │   ├── Mount source from host
        │   ├── Separate node_modules volume
        │   └── CMD: pnpm dev
        │
        └── builder
            ├── COPY source code
            ├── pnpm build (tsc -b && vite build)
            └── remotion browser ensure
                │
                production (default target)
                ├── pnpm install --prod (clean prod deps)
                ├── COPY dist/ from builder
                ├── COPY server/ from builder
                ├── Non-root user (node)
                └── CMD: pnpm start
```

### CLI Provider Installation (base stage)

| Provider | Install Method | Binary |
|----------|---------------|--------|
| claude | `npm i -g @anthropic-ai/claude-code` | `claude` |
| codex | `npm i -g @openai/codex` | `codex` |
| gemini | `npm i -g @google/gemini-cli` | `gemini` |
| opencode | `npm i -g opencode-ai` | `opencode` |
| openclaw | `npm i -g openclaw` | `openclaw` |

HTTP-only providers (Copilot, Antigravity) need no binary — they use outbound HTTPS.

### Docker Compose

Single `compose.yaml` with two profiles:

```yaml
services:
  octooffice:
    profiles: [prod]
    build:
      context: .
      target: production
    ports: ["8790:8790"]
    volumes: [octooffice-data:/data]
    env_file: .env
    environment:
      DB_PATH: /data/octooffice.sqlite
      LOGS_DIR: /data/logs
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8790/health"]
      interval: 30s
      timeout: 5s

  octooffice-dev:
    profiles: [dev]
    build:
      context: .
      target: dev
    ports: ["8800:8800", "8790:8790"]
    volumes:
      - .:/app
      - node_modules:/app/node_modules
      - octooffice-data:/data
    env_file: .env
    environment:
      DB_PATH: /data/octooffice.sqlite
      LOGS_DIR: /data/logs

volumes:
  octooffice-data:
  node_modules:
```

**Usage:**
- `docker compose --profile prod up --build`
- `docker compose --profile dev up --build`

## Persistence

| Data | Location in Container | Mechanism |
|------|-----------------------|-----------|
| SQLite DB | `/data/octooffice.sqlite` | Docker volume `octooffice-data` |
| Logs | `/data/logs/` | Same volume |
| CLI provider configs | `/home/node/` | Writable home dir |

The DB is auto-created on first start via OctoOffice's existing schema bootstrap. No `setup.mjs` needed.

## Security

- **Non-root in production:** `USER node` (built into Node base images)
- `/data` directory gets `chown node:node` at build time
- **Dev stage runs as root** for simplified host mount permissions
- **No secrets in image:** All sensitive values via `.env` file (`env_file:` in Compose)
- Required secrets: `OAUTH_ENCRYPTION_SECRET`, `INBOX_WEBHOOK_SECRET`
- Optional: `OAUTH_GITHUB_CLIENT_ID/SECRET`, `OAUTH_GOOGLE_CLIENT_ID/SECRET`, provider API keys

## .dockerignore

```
node_modules/
dist/
.tmp/
*.sqlite
logs/
.env
.git/
.octooffice-worktrees/
tools/playwright-mcp/
```

## Healthcheck

```dockerfile
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:8790/health || exit 1
```

## Files to Create

| File | Purpose |
|------|---------|
| `Dockerfile` | Multi-stage build (base → deps → dev / builder → production) |
| `compose.yaml` | Dev + prod profiles, volumes, env |
| `.dockerignore` | Keep build context clean |

## Out of Scope

- Kubernetes manifests / Helm charts
- Reverse proxy / TLS termination (user's responsibility)
- Multi-container setup (DB is embedded SQLite, not a separate service)
- Automated CI image publishing (can be added later)
