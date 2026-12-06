# Upload and playback performance fix

## Cause found in code

Single, multiple and course uploads synchronously read each file and created an entire base64 string on the HTTP/socket thread. The multiple-upload path ran up to 50 such operations concurrently. Files up to 25 MiB were written as single large values to the same database used by messaging. This can create large memory spikes, long writes and PM2 memory restarts. Production OOM/restart logs were not available, so that specific crash cause is not claimed as observed.

The custom Range implementation also rejected suffix requests (for example bytes=-65536), and media validators were stripped globally. Offscreen chat/feed/gallery videos could load/decode/autoplay simultaneously.

## Change and preserved behaviour

- The original file remains on disk without any transcode, resize or quality change. The 300 MiB per-file and 50-file multipart limits remain unchanged.
- Upload rows contain metadata; payload backup encoding, chunk I/O and legacy restore run in a single bounded worker. Only paths and job metadata cross the worker boundary.
- Existing backup eligibility (up to 25 MiB) is preserved. New backups use 384 KiB chunks and completion markers in media_backups / media_backup_chunks in the SAME configured database; existing database backup jobs still include them. Large files remain on disk as before; include uploads in filesystem backups as usual. No new database location, credentials or storage service is required.
- Concurrent backup jobs serialize, short write windows allow messages to proceed, and queued restores take priority. Concurrent cold reads of a single filename share one restoration. Restore writes to a temporary file then renames atomically. Existing uploaded_files.data legacy backups remain readable in bounded slices; none are erased or automatically migrated.
- Playback streams directly from disk with Express/send Range, suffix/open Range, HEAD and conditional request handling. Media avoids redundant compression. Unique upload URLs use the existing seven-day cache duration with immutable caching, while mutation/API headers keep their previous behaviour.
- Offscreen videos release their source/decoder and reactivate near the viewport. Original URLs, autoplay/mute/loop/fullscreen behaviour and visible playback are preserved; finite-duration videos resume their saved playhead when returning.
- Shutdown terminates the worker before the primary database closes. Existing chat records are never reset, replaced or restored from an old database snapshot.

## Verification

`node --import tsx --test tests/mediaPerformance.test.ts tests/contentDeletion.test.ts tests/dbConfigAndMigration.test.ts` passes 16 tests: concurrent byte-identical backup/restore, legacy restore/single-flight/deletion, Range/HEAD/416/304/If-Range, real multipart upload while messages/health remain available, existing deletion and database safety/integrity regressions.

The local streamed 20 MiB multipart upload + backup test completed 74 message writes while uploading/backing up; the maximum combined message/health latency was 30ms in that run. This is a local measurement, not a production latency guarantee. Test DB quick_check remained ok.

`node --import tsx tests/mediaViewport.browser.ts` passes at 390px and 1280px: visible original video autoplays; offscreen items do not request data; scrolling activates the original source and releases the previous decoder. The browser fixture generates its own solid-colour WebM using ffmpeg (test-only requirement).

TypeScript and production build pass. Runtime uses existing dependencies; no npm package change is needed. Deploy via the existing panel/update flow. New backup tables are created lazily by the worker. A production PM2 log/RSS/SQLite review and an actual-user upload after deployment are still needed to confirm the live incident is resolved; do not delete or replace the production database.
