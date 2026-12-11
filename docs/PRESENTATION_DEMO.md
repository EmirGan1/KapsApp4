# Presentation demo — isolation candidate

This is an independently served **demonstration workspace**, not a clone of the entire production KapsApp. It offers temporary aliases, live general chat and accepted-friend DMs, friends, multiple-choice practice from the bundled KapsGerman A1–B1 curriculum, synthetic notes/text sharing, chess and XOX. It deliberately excludes production course uploads, personal German lists, all other game implementations, voice/location, administration, Minecraft, AI/cloud integrations, and scheduled production tasks.

## Boundary

- Dedicated HTTPS origin: https://demo.kapsapp.online (DNS and TLS are operator prerequisites).
- Separate process, Socket.IO instance, SQLite :memory: database, bounded in-process state, no production DB connection, no production environment or assets copied, no user-supplied disk files. Storage consists of bounded text records in the ephemeral database.
- systemd DynamicUser, read-only installation, private network with AF_UNIX only, inaccessible production data, root-only control socket, resource limits. Nginx forwards only to the public Unix socket and discards cookies. Production's existing origin stays unchanged.
- Production control routes default to disabled; require KAPSAPP_PRESENTATION_DEMO_ENABLED=1 and an actual valid Emirgan bearer session, not a username header or generic admin role.
- Service starts inactive and expires after two hours. Stop closes sockets and disposes the database; fresh processes cannot restore accounts or sessions. Demo credentials use their own random namespace and are never sent to the production host. Browser demo state is kept in its origin-specific session storage, removed on logout/stop/failed status checks.
- Bounded temporary accounts, request and registration rates, chat length/history, materials, active games, sessions and sockets. No arbitrary file uploads, HTML rendering, outbound connections or production jobs.

## Validation and release gate

Run npm ci, npm run lint, npm run build, npm run build:presentation-demo, npm run test:presentation-demo, npx playwright install chromium, npm run test:presentation-demo:browser, npm run check:db-guard, npm run test:db, npm run test:minecraft. The integration test uses a synthetic production database fixture and checks the byte checksum and records before/after the demo lifecycle. Browser tests cover the actual React login banner and Emirgan controls, plus two demo visitors including mobile viewport, live chat, friend acceptance, German, materials, a game and session invalidation. A separate CI-only test runs the built service in its real systemd sandbox on a disposable Ubuntu VM, checks denied production-path and IP socket access, private control socket permissions, and byte-identical synthetic database/world files across stop, restart, and SIGKILL recovery. Never run the CI fixture script on the VDS. These are **not** evidence that the real VDS is isolated until host-level staging checks are completed.

Do not merge/deploy if any gate fails. Validate the service on a staging host with identical permissions and Nginx settings; verify both Unix sockets and their ownership, ensure the demo UID cannot read the production DB or Minecraft files, confirm TCP/UDP egress is denied, confirm a restart resets active state, check HTTPS/WS and normal production login/admin behavior, and verify no writes to a read-only production fixture. Verify that the actual Emirgan panel can access the control socket (current production PM2 user is root; a non-root deployment must explicitly establish a narrow control group instead of loosening the socket to public access).

Only after all checks pass, an authorized operator may build and explicitly install the isolated service with scripts/install-presentation-demo.sh, provision the separate DNS/TLS and Nginx virtual host in deploy/presentation-demo/nginx.conf, run nginx -t and reload Nginx, and set KAPSAPP_PRESENTATION_DEMO_ENABLED=1 in the production environment. Never replace production Nginx configuration or start/restart Minecraft. This installer does not modify production files, PM2, backup jobs or Minecraft. Rollback: disable the flag, stop the dedicated service, and remove only the demo vhost. Normal registration remains approval-based at all times.

No production host or real user data has been used for development tests.
