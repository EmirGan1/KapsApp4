# Full KapsApp presentation mode

Presentation users open **https://kapsapp.online/presentation-demo/**. This is the identical React application and assets used by the main site, with its normal navigation and all game interfaces. Document routes use the current main-site frontend build. The isolated backend may continue running across frontend updates without serving an old HTML/asset manifest. There is no separate miniature frontend or separate demo website. The optional old hostname redirects here.

## Shared application, isolated state

The supervisor starts the real bundled `server.ts` in a separate process for each presentation. All guests in that presentation use the same in-memory SQLite database and the same existing Socket.IO/game managers. They can sign up without approval, see one another, add friends, exchange global/private/group messages, share their own materials, learn German and create/join game rooms. Kapsball, KapsStrike, chess and other game implementations are the actual main-site implementations. Tests exercise real sockets and a two-player Kapsball match.

Guests have normal user permissions, including all academic course roles. They do not gain owner/admin privileges. Existing private users, messages, uploads, German lists and records are not copied from production. Public curriculum and repository seed content initialize the empty presentation database. Data added by presentation users remains shared until the session ends.

Production infrastructure controls, cloud-account linking, AI services and push delivery are disabled in presentation mode. Their navigation pages remain part of the full app; operations that require real services return an explicit demo restriction. The sandbox cannot contact Minecraft, production database services or cloud accounts. Public browser-side assets and public weather sources can still load independently of the database.

## Isolation boundaries

- The database resolver checks `KAPSAPP_PRESENTATION_WORKER=1` **before** every remote URL, authentication token and filesystem database setting, forcing `file::memory:` without credentials.
- The supervisor forks with an environment allowlist. It passes no `.env`, production DB path, cloud secret or inherited Node loader options. The worker does not load dotenv.
- A new private working directory contains temporary uploads, German caches and resource files. The only symlink is to the installed, read-only frontend build. Stop, expiry and process failure remove the working directory.
- The hardened systemd unit has a dynamic UID, read-only installation, private network, AF_UNIX-only networking and inaccessible production data/world directories. The owner control socket remains mode 0600; only the public request socket is reachable by the web backend.
- Requests under `/presentation-demo/` are streamed through the main backend gateway before body parsers. Socket.IO has its own prefixed path, including polling fallback. Cookies and production Authorization headers are not forwarded. Failures return an error, never a production fallback.
- Production HTTP and Socket.IO reject `kapsdemo_` sessions before normal database access. The worker also rejects non-demo socket tokens. IDs, game rooms, caches and broadcasts live in the separate worker process.
- The frontend installs a tab-local storage adapter **before importing App**. It uses sessionStorage keyed by the presentation generation. Real localStorage, owner login and other real tabs are unchanged. Fetch, XHR, media and download paths route to the presentation prefix. Hardware identity persistence and push subscription changes are disabled in demo tabs.
- Stopping the presentation disconnects participants, unmounts their UI and invalidates their temporary credentials. Restarting creates a new generation and empty database. Sessions automatically expire after two hours.

## Deployment

Node 22.12+ is required. The normal `npm run build` also generates `dist-presentation-demo`, containing the matching worker, supervisor and full frontend build. `npm run build:presentation-demo` can rebuild this output after an existing production build.

After updating the checkout/build, update the existing isolated service once:

```bash
sudo bash scripts/install-presentation-demo.sh
```

This resets any active presentation, installs isolated runtime dependencies under `/opt/kapsapp-presentation-demo`, updates the service unit and starts the supervisor inactive. It does not modify production database files, `.env`, PM2, Minecraft or Nginx. Keep the existing production feature flag `KAPSAPP_PRESENTATION_DEMO_ENABLED=1` enabled.

The main Nginx server should proxy `/presentation-demo/` to the same backend as `/socket.io/`, with WebSocket upgrades enabled. Updated examples are included in `nginx.kapsapp.conf`, `nginx.conf` and `nginx-sites-available-kapsapp.conf`. Existing configurations that forward all paths to Node continue to work over Socket.IO polling; the prefix block enables WebSocket upgrades too. Do not copy an entire example over an existing production configuration without preserving its ports/TLS settings. Validate with `nginx -t` before reload. No additional hostname, DNS or TLS certificate is required.

Then use **Emirgan panel → Denemeyi Başlat**. The login banner links to the full application on the same website. **Denemeyi Bitir** restores the ordinary entry experience; real accounts were never moved into the presentation.

## Verification

```bash
npm ci
npm run lint
npm run build
npm run test:presentation-demo
npx playwright install --with-deps chromium
npm run test:presentation-demo:browser
npm run test:db
npm run check:db-guard
```

`tests/presentationDemo.test.ts` checks real registration/login, owner-only lifecycle, chat/friends/DMs, WebSocket and polling transports, shared Kapsball rooms/match start, wrong-environment credentials and restart isolation. Browser tests use the full production build, verify separate demo tabs with untouched real login/preferences, exercise live chat and all game menus, reload and closure. An explicit test-only TCP transport supports development environments that deny Unix sockets; the installed service never enables it.

The CI sandbox script runs only in a disposable GitHub-hosted VM. It runs the actual installed service under the exact Linux sandbox, verifies unreadable production files/network denial, registration/login and stop/restart/crash isolation, and checks production sentinel file hashes. It refuses to run on a VDS or existing installation.
