#!/usr/bin/env bash
# Safe routine production deployment script for KapsApp.
#
# Guarantees:
#   - Never modifies, overwrites, resets, deletes, or auto-restores the production DB.
#   - Verifies the production SQLite database exists OUTSIDE the Git repository.
#   - Refuses to proceed if tracked runtime SQLite files appear in the repo.
#   - Performs fast-forward git pull, clean build, PM2 reload/restart, and health check.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

# Load .env values without overriding already-exported shell vars
if [ -f "$APP_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$APP_DIR/.env"
  set +a
fi

TARGET_DATA_DIR="${KAPSAPP_DATA_DIR:-/var/lib/kapsapp}"
TARGET_DB="${DATABASE_PATH:-${KAPSAPP_DB_PATH:-${TARGET_DATA_DIR}/kapsapp.db}}"

echo "[DEPLOY] App directory: $APP_DIR"
echo "[DEPLOY] Configured production DB: $TARGET_DB"

# Ensure production DB is outside the Git working directory (unless remote Turso/LibSQL is used)
if [ -z "${TURSO_DATABASE_URL:-}" ] && [ -z "${LIBSQL_URL:-}" ]; then
  case "$TARGET_DB" in
    "$APP_DIR"/*)
      echo "[DEPLOY ABORTED] Production DB ($TARGET_DB) is inside the Git working directory ($APP_DIR)." >&2
      echo "Run the one-time migration first: see docs/PRODUCTION_DB_MIGRATION.md" >&2
      exit 1
      ;;
  esac

  if [ ! -s "$TARGET_DB" ]; then
    echo "[DEPLOY ABORTED] Expected migrated production DB at $TARGET_DB does not exist or is empty." >&2
    echo "Refusing to start with an empty database or auto-restore any backup." >&2
    echo "Run the one-time migration first: see docs/PRODUCTION_DB_MIGRATION.md" >&2
    exit 1
  fi
fi

# Prefer the installed system Node.js when an older local binary shadows it.
# Do not change the host's global PATH or remove any existing installation.
node_supported() {
  "$1" -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)' >/dev/null 2>&1
}

if ! node_supported node; then
  if [ -x /usr/bin/node ] && [ -x /usr/bin/npm ] && node_supported /usr/bin/node; then
    export PATH="/usr/bin:$PATH"
    hash -r
  else
    echo "[DEPLOY ABORTED] Node.js >=22.12.0 is required. Install a compatible runtime before deploying." >&2
    exit 1
  fi
fi
echo "[DEPLOY] Node.js: $(node -v) ($(command -v node)); npm: $(npm -v)"

# Verify no tracked SQLite files are present in Git
node scripts/check-no-tracked-db.mjs --strict-git

# Fast-forward pull only (never hard-reset or clean untracked user uploads/data)
git fetch origin main
git pull --ff-only origin main

# PM2's production environment overrides the development PORT in .env.
# Resolve the same port from the current ecosystem configuration after pulling.
PORT_CHECK="$(node -e '
  const app = require("./ecosystem.config.cjs").apps.find(a => a.name === "kapsapp-production");
  if (!app) throw new Error("Missing kapsapp-production PM2 configuration");
  const port = Number(app.env_production?.PORT ?? app.env?.PORT ?? process.env.PORT ?? 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid production port");
  process.stdout.write(String(port));
')"

# Install dependencies & build
npm ci
npm run build

# Restart PM2 with updated env
pm2 restart ecosystem.config.cjs --env production --update-env

# Verify health endpoint responds 200 OK
echo "[DEPLOY] Waiting for http://127.0.0.1:${PORT_CHECK}/api/health ..."
for i in $(seq 1 30); do
  if curl -fsS --connect-timeout 1 --max-time 2 "http://127.0.0.1:${PORT_CHECK}/api/health" >/dev/null 2>&1; then
    echo "[DEPLOY OK] KapsApp is healthy on port ${PORT_CHECK}. Production DB untouched: ${TARGET_DB}"
    exit 0
  fi
  sleep 1
done

echo "[DEPLOY ERROR] Health check failed on port ${PORT_CHECK}. Inspect: pm2 logs kapsapp-production --lines 100" >&2
exit 1
