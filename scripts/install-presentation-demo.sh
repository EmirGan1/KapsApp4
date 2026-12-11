#!/bin/bash
# Explicit staging/install step. Does not modify Nginx, production .env, PM2, DB or Minecraft.
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(id -u)" = "0" || { echo "Run as root."; exit 1; }
/usr/bin/node -e "require('node:sqlite'); if (Number(process.versions.node.split('.')[0])<22) process.exit(1)"
for f in server.cjs demo.js index.html demo.css; do test -s "dist-presentation-demo/$f"; done
if systemctl is-active --quiet kapsapp-presentation-demo.service; then
  echo "Stop the existing demonstration service explicitly before updating it."
  exit 1
fi
install -d -o root -g root -m 0755 /opt/kapsapp-presentation-demo
for f in server.cjs demo.js index.html demo.css; do
  install -o root -g root -m 0644 "dist-presentation-demo/$f" "/opt/kapsapp-presentation-demo/$f"
done
install -o root -g root -m 0644 deploy/presentation-demo/kapsapp-presentation-demo.service /etc/systemd/system/kapsapp-presentation-demo.service
systemctl daemon-reload
systemctl enable --now kapsapp-presentation-demo.service
echo "Demo service installed; it starts inactive. Verify sandbox, DNS and TLS before enabling production control."
