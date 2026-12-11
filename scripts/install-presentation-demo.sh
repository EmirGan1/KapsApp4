#!/bin/bash
# Explicit staging/install step. Does not modify Nginx, production .env, PM2, DB or Minecraft.
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(id -u)" = "0" || { echo "Run as root."; exit 1; }
/usr/bin/node -e "if (Number(process.versions.node.split('.')[0])<22) process.exit(1)"
for f in server.cjs worker.cjs package.json package-lock.json; do test -s "dist-presentation-demo/$f"; done
if systemctl is-active --quiet kapsapp-presentation-demo.service; then
  systemctl stop kapsapp-presentation-demo.service
fi
install -d -o root -g root -m 0755 /opt/kapsapp-presentation-demo
for f in server.cjs worker.cjs package.json package-lock.json; do
  install -o root -g root -m 0644 "dist-presentation-demo/$f" "/opt/kapsapp-presentation-demo/$f"
done
# Install dependencies separately: never expose the production checkout or its .env.
cp -a dist-presentation-demo/dist /opt/kapsapp-presentation-demo/
(cd /opt/kapsapp-presentation-demo && npm ci --omit=dev --ignore-scripts --no-audit)
chmod -R a+rX /opt/kapsapp-presentation-demo
install -o root -g root -m 0644 deploy/presentation-demo/kapsapp-presentation-demo.service /etc/systemd/system/kapsapp-presentation-demo.service
systemctl daemon-reload
systemctl enable --now kapsapp-presentation-demo.service
echo "Demo service installed; it starts inactive. Verify sandbox and same-site proxy before enabling production control."
