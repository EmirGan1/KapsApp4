# KapsMC list icon, world import and member status

## Access

The existing Emirgan / ROOT server-side guard protects all admin endpoints, including icon uploads, world imports and the dedicated private chunk-upload prefix. Members get only GET /api/minecraft/status through the normal authenticated-session guard. Its allowlisted snapshot contains public address, MOTD, service state, online player names, capacity, whitelist mode, icon and check time. It excludes logs, RCON config/errors/secrets, paths, memory/process data and administration lists. Read snapshots are single-flight cached for five seconds; the member UI polls every ten seconds while visible. Unknown player data is shown as unknown, not zero. The sidebar links to /kapsmc for members.

Set the existing MC_PUBLIC_ADDRESS environment variable to the address players should use if it is not already configured. No private bind address is guessed or exposed as a public hostname.

## Icon

Emirgan → MC panel → Ayarlar accepts an image, centre-crops it to 64×64 PNG in the browser, previews it and saves it as server-icon.png. The backend independently verifies dimensions, PNG structure/CRCs and bounded decompression. The previous icon is kept in the private panel storage. Existing symlinks are rejected. Saving does not restart a live server; restart through the existing power controls for Minecraft’s server-list cache to reload the icon. The KapsMC status snapshot updates within its short cache interval.

## World ZIP workflow

Emirgan → MC panel → Dünyalar → Yedekle ve dünyayı değiştir. The owner must type DÜNYAYI DEĞİŞTİR. Uploads up to the existing 300 MiB file limit are supported; larger-than-chunk files use the dedicated /api/admin/minecraft/staged-world prefix and PRIVATE panel imports directory, never the public uploads directory.

1. Python 3 (stdlib only) validates and extracts the ZIP in a separate process before stopping the server. Supports a Java save with level.dat at ZIP root or under one world folder, plus named legacy Paper sibling _nether / _the_end folders. Existing modern dimensions trees remain intact. It checks gzip Java NBT, paths, duplicate entries, encryption, symlinks/device entries, file count, expanded sizes, compression ratios and disk space. Invalid archives do not stop a running server.
2. A running server gets save-all flush when RCON is available, a systemd stop request, and a wait for a fully stopped state. A timeout does not modify the world tree.
3. A full cold backup is completed BEFORE any active-world folder is moved. Temporary/retained .panel-world-* directories are excluded from new full backups.
4. The current level-name remains unchanged. Current main/Nether/End folders move into a retained hidden recovery tree; new folders move into their places. A partially failed swap rolls installed folders back and restores the originals. Backup failure prevents replacement. File ownership matches the previous active world/server directory.
5. The server remains STOPPED. The owner verifies Minecraft/save compatibility and presses Başlat. New ZIPs without Nether/End do not inherit old-world dimensions: they are created from the new save on startup by the server. Previous worlds and the full backup are retained for recovery, not automatically deleted.

Paper/Vanilla storage and version migrations differ, especially across Paper 26.1. This feature installs compatible Java world archives; it does not convert Bedrock saves, client-required mods, or incompatible/newer save versions. Reference checked: https://docs.papermc.io/paper/migration/

## Runtime requirements and verification

Existing Minecraft directory/service permissions and tar/du utilities remain required. ZIP import additionally requires python3 on the VDS; no pip packages or npm dependencies are added. If Python or filesystem/systemd permissions are missing, the operation fails with the original world preserved. Incomplete imports are never automatically started.

17 tests passed with `node --import tsx --test tests/minecraft.test.ts tests/minecraftFeatures.test.ts tests/stagedUploads.test.ts`: existing management/RCON safety, PNG validation/history/symlinks, cold backup and dimension replacement, rollback with injected disk error, backup failure preventing replacement, invalid ZIPs leaving the running state untouched, member read-only ACL/data minimization, actual private staged HTTP import and existing media staging compatibility.

`tests/minecraft.browser.ts` passed at 390/768/1440px; `tests/minecraftFeatures.browser.ts` passed at 390/1280px for member view, 64px PNG crop/upload, typed world confirmation, private chunk-upload routing and layout. TypeScript and production build passed. Service/systemd/RCON in tests are stubbed; no live VDS world was replaced or actual Minecraft boot/version compatibility verified in this task.
