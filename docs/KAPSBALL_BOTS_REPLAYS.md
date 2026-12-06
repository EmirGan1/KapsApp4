# KapsBall bot roles, difficulty and goal replays

## Behaviour

- Hosts/admins choose General, Goalkeeper, Defender or Attacker for each stable bot slot, in match settings or the team roster. Settings pass through the existing server authorization and sanitization path and appear in room snapshots.
- General is an outfield role and never automatically becomes goalkeeper. Defenders hold a covering line; attackers seek attacking positions; general players spread into support lanes when a teammate is closer.
- Difficulty affects prediction horizon, steering precision, movement response gaps, shooting cadence and goalkeeping range. All levels use the same acceleration, speed, collision and kick equations as human players. No difficulty-specific speed or kick-power multiplier is added.
- Goalkeepers compare estimated arrival times against opponents, including closing velocity, before pursuing loose balls beyond the former fixed 115-unit trigger. Otherwise they reduce the shooting angle or anticipate the goal-line crossing of an incoming shot. Pro is more proactive than Normal/Easy. Keepers start near their own goal and remain there during an opposing kickoff.
- Editing roles preserves bot identities, positions and match statistics. Increasing/decreasing bot count only adds/removes the corresponding stable slots.
- Touch deadzone is 4.5px; the digital input still uses the same physics as keyboard movement. Solo catch-up supports up to 100ms/frame, fixing simulation slowdown at 10–20 FPS without speeding up the mobile player.
- Goal announcement lasts 850ms, then a 750ms slide transition holds TEKRAR stationary for most of its duration, followed by the existing 3-second goal replay. Celebration has a short timing margin before live play resumes. Reduced-motion preferences continue to suppress automatic playback.
- The result screen offers all recorded goals in sequence and each goal individually, alongside the last-position replay. Every goal clip is 3 seconds. Goal records reset on a new match/room. Recording is client-local: goals before joining, while the page was suspended, or after leaving/reloading cannot be reconstructed. The UI describes this scope. No server video/archive is implied.

## Verification

- `node --import tsx --test tests/haxball*.test.ts`: 29 passing tests, including original kickoff/collision/kick/scoring/report tests, role settings and authorization, shot anticipation/races, difficulty response and full-goal archive/reset.
- `node --import tsx tests/haxballBots.browser.ts`: 390px and 1280px room controls, role edits, no overflow/errors; mobile simulation retains 60Hz physics when rendering is deliberately limited to ~15 FPS.
- `node --import tsx tests/haxballJoystick.browser.ts`: real Chromium touch events, diagonal reversals, simultaneous movement/shooting, release/cancel.
- `node --import tsx tests/haxballReplay.browser.ts`: 390px/768px/1280px, goal announcements/transitions, all-goal and individual playback, skip/automatic completion, reduced-motion mode and rematch reset.
- `tsc --noEmit` and production build passed.
- Deterministic 1v1 smoke comparison over Classic/Small/Big/Futsal with both team assignments: Pro–Easy goals 70–32; Pro–Normal 79–69. This is a regression sample, not a guarantee that Pro wins every match.

KapsBall remains a custom HaxBall-style implementation. These changes preserve its existing input/physics model; they do not establish bit-for-bit equivalence with the official HaxBall engine. Official model reference: https://github.com/haxball/haxball-issues/wiki/Stadium-(.hbs)-File
