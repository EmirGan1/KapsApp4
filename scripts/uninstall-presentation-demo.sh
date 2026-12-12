#!/usr/bin/env bash
# One-time cleanup of the retired presentation runtime on the production host.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(id -u) == 0 ]] || { echo "Run with sudo bash scripts/uninstall-presentation-demo.sh"; exit 1; }

if systemctl cat kapsapp-presentation-demo.service >/dev/null 2>&1; then
  systemctl disable --now kapsapp-presentation-demo.service
fi
rm -f -- /etc/systemd/system/kapsapp-presentation-demo.service
systemctl daemon-reload
rm -rf -- /opt/kapsapp-presentation-demo /run/kapsapp-presentation-demo ./dist-presentation-demo

# Preserve private settings and existing ports/TLS; back up every edited file.
python3 - <<'PY'
from pathlib import Path
import re, shutil, time
backup = Path('/var/backups/kapsapp-demo-removal') / str(time.time_ns())
changed = []
def save(path, content):
    if content == path.read_text():
        return
    target = backup / str(path.resolve()).lstrip('/')
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(path, target)
    path.write_text(content)
    changed.append((path, target))
for path in Path.cwd().glob('.env*'):
    if path.is_file():
        save(path, re.sub(r'^\s*(?:export\s+)?KAPSAPP_(?:PRESENTATION_[A-Z_]+|DEMO_PUBLIC_SOCKET)\s*=.*\n?', '', path.read_text(), flags=re.M))
seen = set()
for folder in ['/etc/nginx/sites-enabled', '/etc/nginx/sites-available', '/etc/nginx/conf.d']:
    for candidate in Path(folder).glob('*'):
        path = candidate.resolve()
        if not path.is_file() or path in seen:
            continue
        seen.add(path)
        content = path.read_text()
        # The installed prefix block has no nested location/if blocks.
        content = re.sub(r'^[ \t]*location\s+\^~\s+/presentation-demo/\s*\{[^{}]*\}\s*\n?', '', content, flags=re.M)
        # Remove only standalone server blocks for the dedicated demo hostname.
        content = re.sub(r'\bserver\s*\{[^{}]*\bserver_name\s+demo\.kapsapp\.online\s*;[^{}]*\}', '', content)
        save(path, content)
if changed:
    import subprocess
    result = subprocess.run(['nginx', '-t'])
    if result.returncode:
        for path, original in reversed(changed):
            shutil.copy2(original, path)
        raise SystemExit('Configuration validation failed; edited files restored.')
    subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
    print(f'Configuration backups: {backup}')
PY
echo "Presentation service and files removed. Rebuild and restart the main application next."
