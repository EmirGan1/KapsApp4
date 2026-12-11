#!/bin/bash
# Destructive fixture setup is allowed ONLY on a disposable GitHub-hosted Linux VM.
# Never run on a VPS or an existing KapsApp/Minecraft installation.
set -Eeuo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "$(id -u)" == 0 ]] || { echo "CI sandbox test only"; exit 1; }
NODE="$1"
[[ -x "$NODE" ]] || exit 1
BASE=/opt/kapsapp-presentation-demo
UNIT=/etc/systemd/system/kapsapp-presentation-demo.service
DIR=/run/kapsapp-presentation-demo
for p in "$BASE" "$UNIT" "$DIR" /var/lib/kapsapp /var/www/KapsApp /opt/minecraft /run/kapsapp-presentation-demo-host-fixture; do
  [[ ! -e "$p" && ! -L "$p" ]] || { echo "Refusing to overwrite existing path: $p"; exit 1; }
done
cleanup() {
  systemctl stop kapsapp-presentation-demo.service 2>/dev/null || true
  journalctl -u kapsapp-presentation-demo.service -n 60 --no-pager || true
  rm -f -- "$UNIT" /run/kapsapp-presentation-demo-host-fixture
  systemctl daemon-reload || true
  rm -rf -- "$BASE" /var/lib/kapsapp /var/www/KapsApp /opt/minecraft
}
trap cleanup EXIT
install -d -m 0755 "$BASE" /var/lib/kapsapp /var/www/KapsApp /opt/minecraft
"$NODE" -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/var/lib/kapsapp/presentation-demo-fixture.db');db.exec(\"CREATE TABLE private_data(secret TEXT);INSERT INTO private_data VALUES('PRODUCTION_SENTINEL')\");db.close()"
printf 'PRIVATE FILE\n' > /var/www/KapsApp/presentation-demo-fixture
printf 'PRIVATE WORLD\n' > /opt/minecraft/presentation-demo-fixture
printf 'HOST SOCKET NAMESPACE SENTINEL\n' > /run/kapsapp-presentation-demo-host-fixture
chmod 0644 /var/lib/kapsapp/presentation-demo-fixture.db /var/www/KapsApp/presentation-demo-fixture /opt/minecraft/presentation-demo-fixture /run/kapsapp-presentation-demo-host-fixture
sha() { sha256sum /var/lib/kapsapp/presentation-demo-fixture.db /var/www/KapsApp/presentation-demo-fixture /opt/minecraft/presentation-demo-fixture /run/kapsapp-presentation-demo-host-fixture; }
BEFORE="$(sha)"
for f in server.cjs worker.cjs package.json package-lock.json; do install -m 0644 "dist-presentation-demo/$f" "$BASE/$f"; done
cp -a dist-presentation-demo/dist "$BASE/dist"
cp -a node_modules "$BASE/node_modules"
chmod -R a+rX "$BASE"
install -m 0644 tests/presentationDemo.sandbox.cjs "$BASE/probe.cjs"
sed -e "s|ExecStart=/usr/bin/node|ExecStart=$NODE|" -e "/^ExecStart=/i ExecStartPre=$NODE $BASE/probe.cjs" deploy/presentation-demo/kapsapp-presentation-demo.service > "$UNIT"
systemctl daemon-reload
systemctl start kapsapp-presentation-demo.service
control() { curl --max-time 60 -fsS --unix-socket "$DIR/control.sock" "$@"; }
public() { curl --max-time 3 -fsS --unix-socket "$DIR/public.sock" -H 'Host: demo.kapsapp.online' "$@"; }
ready() {
  for i in $(seq 1 30); do
    if control http://localhost/status >/dev/null 2>&1; then return; fi
    sleep 1
  done
  journalctl -u kapsapp-presentation-demo.service --no-pager
  return 1
}
active() { python3 -c 'import sys,json; assert json.load(sys.stdin)["active"] is (sys.argv[1]=="true")' "$1"; }
ready
control http://localhost/status | active false
[[ "$(stat -c '%a' "$DIR/control.sock")" == 600 ]]
[[ "$(stat -c '%a' "$DIR/public.sock")" == 666 ]]
if runuser -u nobody -- curl --max-time 60 -fsS --unix-socket "$DIR/control.sock" http://localhost/status; then echo "Unauthorized control socket access"; exit 1; fi
[[ "$(runuser -u nobody -- curl --max-time 3 -s -o /dev/null -w '%{http_code}' --unix-socket "$DIR/public.sock" http://localhost/api/presentation-demo/session)" == 503 ]]
control -X POST http://localhost/start | active true
public -H 'Content-Type: application/json' -d '{"username":"FixtureGuest","password":"fixturepass123","termsAccepted":true}' http://localhost/api/register | python3 -c 'import sys,json;assert json.load(sys.stdin)["message"]=="DEMO_ACCOUNT_READY"'
TOKEN="$(public -H 'Content-Type: application/json' -d '{"username":"FixtureGuest","password":"fixturepass123"}' http://localhost/api/login | python3 -c 'import sys,json; t=json.load(sys.stdin)["token"];assert t.startswith("kapsdemo_");print(t)')"
public -H "Authorization: Bearer $TOKEN" http://localhost/api/roles | python3 -c 'import sys,json;assert len(json.load(sys.stdin))>0'
[[ "$(sha)" == "$BEFORE" ]]
control -X POST http://localhost/stop | active false
control -X POST http://localhost/start | active true
CODE="$(curl -X POST --max-time 3 -s -o /dev/null -w '%{http_code}' --unix-socket "$DIR/public.sock" -H 'Host: demo.kapsapp.online' -H "Authorization: Bearer $TOKEN" http://localhost/api/chips/refill)"
[[ "$CODE" == 404 || "$CODE" == 401 ]]
systemctl restart kapsapp-presentation-demo.service
ready
control http://localhost/status | active false
control -X POST http://localhost/start | active true
OLD_PID="$(systemctl show -p MainPID --value kapsapp-presentation-demo.service)"
systemctl kill --signal=SIGKILL --kill-whom=main kapsapp-presentation-demo.service
for i in $(seq 1 30); do
  PID="$(systemctl show -p MainPID --value kapsapp-presentation-demo.service)"
  [[ "$PID" != 0 && "$PID" != "$OLD_PID" ]] && break
  sleep 1
done
[[ "$PID" != 0 && "$PID" != "$OLD_PID" ]]
ready
control http://localhost/status | active false
[[ "$(sha)" == "$BEFORE" ]]
echo "SANDBOX LIFECYCLE SUCCESS: private data and world fixtures byte-identical after stop, restart and forced process failure."
