#!/bin/sh
# Ensure the node user can write to bind-mounted /workspaces and /data
# (host UID may differ from container node UID 1000)
chown -R node:node /workspaces 2>/dev/null || true
chown -R node:node /data 2>/dev/null || true

# Drop to node user and exec the original command
exec gosu node "$@"
