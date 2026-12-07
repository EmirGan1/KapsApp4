# KapChess — Architecture, Rule Specification & Chess.com Feature-Parity Matrix

> **Brand:** KapChess — *Play, compete, learn, and master chess.*
> **Integration:** Native strategy platform inside KapsApp (`/src/components/games/kapchess`, `/src/games/kapchess`, `/src/server/kapchess`, `/public/engines/stockfish`).

---

## 1. Chess.com Feature-Parity Matrix

| Domain | Feature | Status | Implementation Notes |
| --- | --- | --- | --- |
| **Live Chess** | Bullet, Blitz, Rapid, Classical + Custom Clocks | Implemented | Server-authoritative clocks, Fischer increments, expanding-window matchmaking (`serverManager.ts`). |
| **Live Chess** | Challenges (Friend, Username, Invite Link, Rematch) | Implemented | Direct friend challenge, open challenge lobby, shareable `?oyun=kapchess&room=<id>` links, one-click rematch. |
| **Live Chess** | Premoves, Abort, Draw Offers, Resign, Takeback (Unrated) | Implemented | Client premove queue executed on opponent move; server-validated abort (≤ 2 plies), draw offer/accept, resign, takeback. |
| **Daily Chess** | Correspondence (1d / 2d / 3d / 7d per move) | Implemented | Persistent SQLite/LibSQL storage (`kapchess_games`), move notifications via KapsApp Socket.IO + DB, conditional premoves. |
| **Chess Variants** | Chess960 (Fischer Random) | Implemented | Full Scharnagl 0–959 generator, FRC castling (`king-takes-rook` / target squares), Stockfish `UCI_Chess960`. |
| **Chess Variants** | King of the Hill, Three-Check, Atomic, Antichess, Horde, Racing Kings, Crazyhouse, Fog of War, Double Chess | Implemented | Complete legal-move & termination engine (`rules.ts`) + **server-enforced Fog of War masking** (`maskFenForFog`). |
| **Chess Variants** | Bughouse & 4-Player Chess | Architectural Roadmap | Multi-board partner relay & 14×14 4-player geometry documented below in §7 as isolated extension modules. |
| **Computer / Bots** | 14 Original Bots (350–2400 Elo + Adaptive + Custom) | Implemented | Original KapChess personalities (`Pip` through `Atlas`, `Adaptive`, `Custom`) with bot victory star tracking. |
| **Computer / Bots** | Flagship **Kapstreme** (Max Stockfish 19 NNUE) | Implemented | Dedicated maximum-strength Stockfish 19 WASM NNUE profile (`Skill Level 20`, deep search, full tactical strength). |
| **Puzzles** | Rated & Unrated Tactics + 17 Theme Filters | Implemented | Verified puzzle catalog (`VERIFIED_PUZZLE_CATALOG`) covering all 17 tactical & endgame motifs; Glicko-2 puzzle rating. |
| **Puzzles** | Daily Puzzle, Puzzle Rush (3m / 5m / Survival) | Implemented | Deterministic UTC Daily Puzzle, timed/3-strike Puzzle Rush with persisted personal bests. |
| **Puzzles** | Real-Time PvP Puzzle Battle | Implemented | Server-synchronized 3-minute head-to-head tactical sprints via Socket.IO (`kapchess:puzzle_battle_*`). |
| **Learn** | KapChess Academy (Beginner / Intermediate / Advanced) | Implemented | 18 structured interactive board-challenge lessons (`ACADEMY_LESSONS`) with spaced-repetition progress tracking. |
| **Learn** | Openings Explorer & Repertoire Trainer | Implemented | 60+ ECO A00–E99 openings, live continuation explorer, custom White/Black repertoire lines + spaced-repetition drill mode. |
| **Learn** | Endgame Drills & Tablebase Probe | Implemented | 10 curated practical endgame drills vs engine + optional on-demand Lichess Syzygy 7-piece tablebase probe (`<= 7` pieces). |
| **Analysis** | MultiPV Stockfish 19 Analysis Board | Implemented | Real-time WDL/centipawn Eval Bar, 1–5 PV lines in SAN, arrows, FEN/PGN import & export, Board Editor, Saved Studies. |
| **Game Review** | Post-Game Accuracy, Classification & Coach | Implemented | Documented KapChess Accuracy (0–100), Brilliant/Great/Best/Excellent/Good/Book/Inaccuracy/Mistake/Miss/Blunder, Eval Graph, Retry Mistakes, engine-grounded Coach commentary. |
| **Community** | Tournaments (Swiss, Arena, Round-Robin, Knockout) | Implemented | Verified pairing engine (`tournaments.ts`) with bye handling, Arena streak points, Buchholz & Sonneborn-Berger tie-breaks. |
| **Community** | Weekly Leagues, Clubs & Vote Chess, Leaderboards | Implemented | 8-tier Weekly Leagues (Bronze → Kapstreme), Clubs with Vote Chess tallying, real database Leaderboards across all pools. |
| **Community** | Watch Live, Friends, Archive, Profile/Insights, Achievements | Implemented | Real live-game spectator stream, KapsApp Friends integration, searchable PGN Archive with bookmarks, Glicko-2 rating history graphs, accuracy insights, and earned achievements. |
| **UX & Accessibility** | Themes, Piece Sets, Sound, Keyboard & Screen Reader | Implemented | 6 board themes, 4 original SVG piece sets, optional 3D tilt, right-click arrows/highlights, synthesized audio, keyboard navigation, and `aria-live` move announcements. |

---

## 2. FIDE vs Online Rule Differences

KapChess implements full FIDE chess rules with explicit, standard online-chess adjustments:

| Rule Area | FIDE OTB Standard | KapChess Online Rule |
| --- | --- | --- |
| **Insufficient Material (Dead Position)** | Immediate draw for K vs K, K+B vs K, K+N vs K, and same-colored K+B vs K+B. | Identical automatic draw (`isDeadInsufficientMaterial`). |
| **Timeout vs Insufficient Material** | Draw only if *no legal sequence of moves* could ever mate the flagged player (even via helpmate). | Online standard (`hasInsufficientMaterialForTimeout`): if the player with time remaining has only `K`, `K+N`, `K+B`, or `K+N+N` (no pawns, rooks, or queens), timeout results in a **Draw** instead of a loss. |
| **Threefold / Fivefold Repetition** | 3-fold requires a claim; 5-fold is automatic draw. | Automatic draw on 3-fold repetition (`evaluatePositionStatus`) and 5-fold repetition, matching Chess.com / Lichess live play. |
| **50-Move / 75-Move Rule** | 50-move requires a claim; 75-move is automatic draw. | Automatic draw when `halfmoveClock >= 100` (50 full moves without pawn move or capture). |
| **Aborted Games** | Not applicable OTB. | Allowed before both sides have completed move 1 (`moves.length < 2`) with zero rating change. |
| **Fog of War Visibility** | Not a FIDE format. | **Server-enforced:** `serializeGameForViewer()` calls `maskFenForFog()` before transmitting state over Socket.IO or REST so hidden opponent pieces never reach the client. |
| **Chess960 Castling** | Castling destination is always `g1/f1` (O-O) or `c1/d1` (O-O-O) regardless of king/rook starting files. | Identical FIDE/FRC rules; supports clicking king-onto-rook or destination square. |

---

## 3. Mathematical Specification: Glicko-2 Rating System

Implemented in `/src/games/kapchess/glicko2.ts` directly from Mark Glickman's 2012 paper (*Example of the Glicko-2 system*).

- **Independent Pools (8):** `bullet`, `blitz`, `rapid`, `classical`, `daily`, `chess960`, `variants`, `puzzles`.
- **Defaults:** Rating $r_0 = 1200$, Rating Deviation $RD_0 = 350$, Volatility $\sigma_0 = 0.06$, System Constant $\tau = 0.5$, Convergence Tolerance $\varepsilon = 10^{-6}$, Scale $S = 173.7178$.
- **Scale Conversion:**
  $$\mu = \frac{r - 1500}{173.7178}, \quad \phi = \frac{RD}{173.7178}$$
- **Expected Score & Variance:**
  $$g(\phi_j) = \frac{1}{\sqrt{1 + \frac{3\phi_j^2}{\pi^2}}}, \quad E(\mu, \mu_j, \phi_j) = \frac{1}{1 + \exp(-g(\phi_j)(\mu - \mu_j))}$$
  $$v = \left[\sum_j g(\phi_j)^2 E_j (1 - E_j)\right]^{-1}, \quad \Delta = v \sum_j g(\phi_j)(s_j - E_j)$$
- **Volatility Update ($\sigma'$):** Solved via the Illinois root-finding algorithm on $f(x) = \frac{e^x(\Delta^2 - \phi^2 - v - e^x)}{2(\phi^2 + v + e^x)^2} - \frac{x - \ln(\sigma^2)}{\tau^2}$ until $|B - A| \le \varepsilon$.
- **Inactivity Decay:** Before each match, $RD$ expands smoothly with elapsed rating periods (1 week per period):
  $$\phi^* = \sqrt{\phi^2 + \sigma^2 \cdot \Delta t_{\text{periods}}}, \quad RD = \min(350, 173.7178 \cdot \phi^*)$$
- **Provisional Status:** Marked provisional when `gamesPlayed < 10 || rd > 110`.
- **Anti-Farming Safeguards:** Rated updates require non-bot accounts, distinct users, completed non-aborted games (`moves.length >= 2`), and rate-limited rapid rematch damping against the same opponent.

---

## 4. Mathematical Specification: KapChess Accuracy & Move Classification

Implemented in `/src/games/kapchess/review.ts`.

1. **Centipawn → Win Probability** (logistic mapping calibrated to match empirical chess win rates):
   $$W(cp) = \frac{100}{1 + \exp(-0.00368208 \cdot cp)}$$
   Mate scores map to $W = 100$ (winning mate) or $W = 0$ (getting mated).
2. **Per-Move Accuracy:** Let $\Delta W = \max(0, W_{\text{before}} - W_{\text{after}})$ from the mover's perspective:
   $$\text{Acc}_{\text{move}} = \text{clamp}_{[0, 100]}\!\left(103.1668 \cdot \exp(-0.04354 \cdot \Delta W) - 3.1669\right)$$
3. **Game Accuracy:** Arithmetic mean of non-book per-move accuracies for each side.
4. **Move Classification Guardrails:**
   - **Book:** Matches ECO opening book prefix (`OPENING_BOOK`).
   - **Forced-Move Guard:** When only one legal move exists, it is classified as `best` without penalizing unavoidable eval drops.
   - **Already-Lost Guard:** If `winProbBefore <= 10%` and the move keeps a reasonable defensive try, it is prevented from falsely inflating `blunder` counts unless throwing away a drawn/winning resource.
   - **Brilliant (`!!`)**: Material sacrifice that preserves or improves winning probability ($\Delta W \le 2.0$, position not already trivially winning by +700cp).
   - **Great (`!`)**: Only move that maintains the evaluation while the second-best MultiPV candidate drops $\ge 15\%$ win probability.
   - **Blunder (`??`) / Mistake (`?`) / Inaccuracy (`?!`) / Miss**: Calibrated strictly on win-probability drop thresholds ($\Delta W \ge 20\%$, $\ge 10\%$, $\ge 5\%$, or missing a mate/decisive tactical gain).

---

## 5. Stockfish 19 WASM NNUE Engine & GPL-3.0 Compliance

- **Runtime Engine:** Stockfish 19 Lite Single-Threaded WASM (`stockfish-19-lite-single.js` + `stockfish-19-lite-single.wasm`) served locally from `/public/engines/stockfish/`.
- **Why Single-Threaded Lite WASM:** Operates inside a standard browser Web Worker (`src/games/kapchess/engine.ts`) without requiring `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` (`SharedArrayBuffer`), guaranteeing full compatibility inside KapsApp and iframe preview environments.
- **License & Source Compliance:**
  - Full GNU General Public License v3.0 text is bundled at `/public/engines/stockfish/Copying.txt`.
  - Attribution and upstream source links (`https://github.com/official-stockfish/Stockfish` and `https://github.com/nmrugg/stockfish.js`) are published in `/public/engines/stockfish/NOTICE.txt` and surfaced directly inside the KapChess Settings panel.
- **Fallback Engine:** For variants outside Stockfish's UCI ruleset (e.g., Atomic, Antichess, Horde, Racing Kings, Crazyhouse, Fog of War, Double Chess) or headless tests, `fallbackSearchPosition()` provides a deterministic material + positional alpha-beta search using KapChess's exact variant `getLegalMoves` / `applyMove` engine.

---

## 6. Security, Data Isolation & Integrity

- **Isolated Schema:** All 17 tables are strictly prefixed `kapchess_*` (`src/server/kapchess/schema.ts`), with zero destructive mutations to existing KapsApp tables.
- **Strict Authentication & Authorization:** Every `/api/kapchess/*` endpoint and `kapchess:*` socket event verifies the active KapsApp session (`authenticateToken` / `socket.data.user`). Ownership and participant checks are enforced on resign, draw, move, study deletion, repertoire deletion, and vote casting.
- **Parameterized Queries Only:** All LibSQL/SQLite reads and writes use bound `{ sql, args }` placeholders.
- **Server Authority:** Move legality, turn ownership, clock deductions, timeout vs insufficient material draws, rating deltas, tournament pairings, and Fog of War piece masking are computed exclusively on the server.
- **Zero Fake Data:** Leaderboards, archives, clubs, tournaments, live watch games, and insights reflect only real database records.

---

## 7. Architectural Roadmap: Bughouse & 4-Player Chess

While 11 complete variants are playable end-to-end today, the following two multi-player formats are cleanly scoped as future modular extensions:

1. **Bughouse (2v2 Partner Chess):**
   - Extends `CrazyhousePocket` (`rules.ts`) across a paired room `(boardA, boardB)` where captures by `boardA.white` transfer into `boardB.black`'s reserve pocket in real time over Socket.IO.
   - Requires a 4-seat lobby coordinator and synchronized dual-clock expiration (match ends when either teammate is mated or flags).
2. **4-Player Chess (14×14 Cross Board):**
   - Requires a dedicated `Board14x14` coordinate and piece-vector module (36 removed corner squares, 4 turn states `R → B → Y → G`, Teams and Free-for-All scoring modes) plus a dedicated 4-orientation SVG board renderer.
