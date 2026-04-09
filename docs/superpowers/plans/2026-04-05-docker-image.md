# Docker Image Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a production-ready Docker setup for OctoOffice with dev/prod profiles, all CLI providers pre-installed, and SQLite volume persistence.

**Architecture:** Multi-stage Dockerfile (base → deps → dev | builder → production) with a single `compose.yaml` using Docker Compose profiles. The `base` stage installs system deps (Chromium for Remotion) and all 5 CLI provider binaries via npm. Dev target mounts host source for hot-reload; production target serves the built frontend + API from a single Express process.

**Tech Stack:** Docker, Docker Compose, node:22-bookworm, pnpm, Chromium, Remotion

**Spec:** `docs/superpowers/specs/2026-04-05-docker-image-design.md`

---

## File Structure

| File | Purpose |
|------|---------|
| **Create:** `Dockerfile` | Multi-stage build with `base`, `deps`, `dev`, `builder`, `production` stages |
| **Create:** `compose.yaml` | Two profiles (`dev`, `prod`), volume definitions, env config |
| **Create:** `.dockerignore` | Exclude node_modules, dist, .git, .sqlite, .env, logs from build context |

---

### Task 1: Create .dockerignore

**Files:**
- Create: `.dockerignore`

- [ ] **Step 1: Create .dockerignore file**

```
node_modules/
dist/
.tmp/
*.sqlite
logs/
.env
.env.*
!.env.example
.git/
.octooffice-worktrees/
tools/playwright-mcp/
```

- [ ] **Step 2: Verify it works**

Run: `ls -la .dockerignore`
Expected: File exists with correct content.

- [ ] **Step 3: Commit**

```bash
git add .dockerignore
git commit -m "chore: add .dockerignore for Docker build context"
```

---

### Task 2: Create the Dockerfile

**Files:**
- Create: `Dockerfile`

**Important runtime notes discovered during research:**
- `pnpm start` runs `tsx server/index.ts` — `tsx` is a devDependency, so the production stage must include it. We solve this by copying node_modules from the `deps` stage (which has all deps including dev) rather than doing a separate `pnpm install --prod`.
- The server defaults to `HOST=127.0.0.1` — must set `HOST=0.0.0.0` for Docker networking.
- Production mode activates when `VITE_DEV` is unset AND `dist/index.html` exists.
- Health endpoint: `GET /health` returns `{ "ok": true, ... }`.

- [ ] **Step 1: Write the base stage**

This stage installs system dependencies, CLI providers, and enables pnpm via corepack.

```dockerfile
FROM node:22-bookworm AS base

# System deps: Chromium for Remotion, curl for healthcheck
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
      chromium \
      curl \
    && rm -rf /var/lib/apt/lists/*

# Tell Remotion/Playwright to use system Chromium
ENV CHROME_PATH=/usr/bin/chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

# Enable pnpm via corepack (pinned version from package.json)
RUN corepack enable && corepack prepare pnpm@10.30.1 --activate

# Install all CLI providers globally
RUN npm i -g \
    @anthropic-ai/claude-code \
    @openai/codex \
    @google/gemini-cli \
    opencode \
    openclaw

WORKDIR /app
```

- [ ] **Step 2: Write the deps stage**

Copies package manifests and installs all dependencies (including devDependencies, since `tsx` is needed at runtime).

```dockerfile
# ---- deps: install all dependencies (cached layer) ----
FROM base AS deps

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
```

- [ ] **Step 3: Write the dev target**

The dev target is used with source-mounted volumes for hot-reload development.

```dockerfile
# ---- dev: hot-reload development target ----
FROM deps AS dev

ENV HOST=0.0.0.0

# Source is mounted at runtime via compose volume, node_modules via named volume.
# Copy source as fallback (overridden by bind mount in compose).
COPY . .

EXPOSE 8800 8790

CMD ["pnpm", "dev"]
```

- [ ] **Step 4: Write the builder stage**

Builds the frontend (vite) and runs type checking (tsc). Also ensures Remotion browser is available.

```dockerfile
# ---- builder: compile frontend + prepare Remotion ----
FROM deps AS builder

COPY . .

# Build frontend (tsc type-check + vite build)
RUN pnpm build

# Pre-download Remotion Chromium runtime
RUN pnpm exec remotion browser ensure
```

- [ ] **Step 5: Write the production stage**

The final production image. Copies built assets and all node_modules from deps.

```dockerfile
# ---- production: final runtime image ----
FROM base AS production

ENV NODE_ENV=production
ENV HOST=0.0.0.0

# Create data directory for SQLite + logs
RUN mkdir -p /data && chown node:node /data

# Copy node_modules (includes tsx needed for pnpm start)
COPY --from=deps /app/node_modules ./node_modules

# Copy built frontend
COPY --from=builder /app/dist ./dist

# Copy server source (tsx runs TypeScript directly)
COPY --from=builder /app/server ./server

# Copy package.json (needed for pnpm start script)
COPY --from=builder /app/package.json ./

# Copy Remotion browser cache from builder
COPY --from=builder /root/.cache/remotion /home/node/.cache/remotion

# Copy remaining config files needed at runtime
COPY --from=builder /app/tsconfig.json /app/tsconfig.node.json ./
COPY --from=builder /app/scripts/auto-apply-v1.0.5.mjs /app/scripts/ensure-remotion-runtime.mjs ./scripts/
COPY --from=builder /app/AGENTS.md /app/templates ./templates/

# Copy pack definitions (needed for workflow registry)
COPY --from=builder /app/server/packs ./server/packs

# Public assets are baked into dist/ by vite build, but also needed for
# any direct references. They're already in dist/ so no extra copy needed.

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:8790/health || exit 1

USER node

EXPOSE 8790

CMD ["pnpm", "start"]
```

- [ ] **Step 6: Assemble the complete Dockerfile**

Combine all stages into a single `Dockerfile` at the project root. The complete file is all the blocks from steps 1-5 concatenated in order.

- [ ] **Step 7: Test Docker build (production target)**

Run: `docker build -t octooffice:test --target production .`
Expected: Build completes successfully through all stages.

- [ ] **Step 8: Test Docker build (dev target)**

Run: `docker build -t octooffice:dev --target dev .`
Expected: Build completes successfully.

- [ ] **Step 9: Commit**

```bash
git add Dockerfile
git commit -m "feat: add multi-stage Dockerfile with dev and production targets"
```

---

### Task 3: Create compose.yaml

**Files:**
- Create: `compose.yaml`

- [ ] **Step 1: Write compose.yaml**

```yaml
# OctoOffice Docker Compose
# Usage:
#   Production: docker compose --profile prod up --build
#   Development: docker compose --profile dev up --build

services:
  octooffice:
    build:
      context: .
      target: production
    profiles: [prod]
    ports:
      - "8790:8790"
    volumes:
      - octooffice-data:/data
    env_file: .env
    environment:
      DB_PATH: /data/octooffice.sqlite
      LOGS_DIR: /data/logs
      HOST: "0.0.0.0"
    restart: unless-stopped

  octooffice-dev:
    build:
      context: .
      target: dev
    profiles: [dev]
    ports:
      - "8800:8800"
      - "8790:8790"
    volumes:
      - .:/app
      - dev-node-modules:/app/node_modules
      - octooffice-data:/data
    env_file: .env
    environment:
      DB_PATH: /data/octooffice.sqlite
      LOGS_DIR: /data/logs
      VITE_DEV: "1"
      HOST: "0.0.0.0"

volumes:
  octooffice-data:
  dev-node-modules:
```

- [ ] **Step 2: Test production profile**

Run: `docker compose --profile prod up --build -d`
Expected: Container starts, healthcheck passes after ~15s.

Verify: `docker compose --profile prod ps`
Expected: `octooffice` service is `Up (healthy)`.

Verify: `curl http://localhost:8790/health`
Expected: `{"ok":true,"version":"2.0.1",...}`

Teardown: `docker compose --profile prod down`

- [ ] **Step 3: Test dev profile**

Run: `docker compose --profile dev up --build -d`
Expected: Container starts with Vite dev server + API server.

Verify: `curl http://localhost:8800`
Expected: HTML response from Vite dev server.

Verify: `curl http://localhost:8790/health`
Expected: `{"ok":true,...}`

Teardown: `docker compose --profile dev down`

- [ ] **Step 4: Commit**

```bash
git add compose.yaml
git commit -m "feat: add Docker Compose with dev and prod profiles"
```

---

### Task 4: Verify and fix production runtime

**Files:**
- Modify: `Dockerfile` (if needed based on test results)

This task addresses issues that are likely to surface during first real builds. These are common Docker pitfalls for Node.js/pnpm projects.

- [ ] **Step 1: Verify pnpm start works in production container**

Run: `docker compose --profile prod up --build`
Watch logs for errors. Common issues:
- `tsx` not found → verify node_modules copy includes `.bin/tsx`
- Missing `tsconfig.json` → ensure it's copied in production stage
- `AGENTS.md` not found → check if server references it at startup
- `packs/` directory missing → verify pack files are copied

- [ ] **Step 2: Verify all CLI providers are accessible**

Run: `docker compose --profile prod exec octooffice claude --version`
Run: `docker compose --profile prod exec octooffice codex --version`
Run: `docker compose --profile prod exec octooffice gemini --version`
Run: `docker compose --profile prod exec octooffice opencode --version`
Run: `docker compose --profile prod exec octooffice openclaw --version`

Expected: Each command prints a version string without errors.

- [ ] **Step 3: Verify SQLite persistence**

Run:
```bash
docker compose --profile prod up -d
curl http://localhost:8790/health   # creates DB
docker compose --profile prod down
docker compose --profile prod up -d
curl http://localhost:8790/health   # DB should still exist
docker compose --profile prod down
```

Expected: Second startup uses existing DB (no schema re-creation messages).

- [ ] **Step 4: Fix any issues found and commit**

If issues were found in steps 1-3, fix them in the Dockerfile or compose.yaml, rebuild, and re-test.

```bash
git add Dockerfile compose.yaml
git commit -m "fix: resolve Docker runtime issues from integration testing"
```

---

### Task 5: Final cleanup and documentation commit

**Files:**
- Modify: `docs/superpowers/specs/2026-04-05-docker-image-design.md` (update status)

- [ ] **Step 1: Update spec status**

Change the status line in the spec from `Approved` to `Implemented`.

- [ ] **Step 2: Run a clean end-to-end test**

```bash
# Clean slate
docker compose --profile prod down -v
docker compose --profile prod up --build -d

# Wait for healthy
sleep 20
docker compose --profile prod ps

# Verify health
curl -f http://localhost:8790/health

# Teardown
docker compose --profile prod down
```

- [ ] **Step 3: Commit all remaining changes**

```bash
git add -A
git commit -m "docs: mark Docker image spec as implemented"
```
