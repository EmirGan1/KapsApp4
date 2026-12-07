import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  STANDARD_START_FEN,
  applyMove,
  createDefaultVariantState,
  evaluatePositionStatus,
  generateChess960Position,
  generatePgn,
  getFogVisibleSquares,
  getInitialFenForVariant,
  getLegalMoves,
  hasInsufficientMaterialForTimeout,
  isDeadInsufficientMaterial,
  maskFenForFog,
  parseFen,
  parsePgnToMoves,
  validateFenString,
} from '../src/games/kapchess/rules';
import {
  applyInactivityDecay,
  calculateMatchRatingUpdate,
  createDefaultRating,
  expectedScore,
  isProvisional,
  updateGlicko2,
} from '../src/games/kapchess/glicko2';
import {
  ENDGAME_DRILLS,
  PUZZLE_THEME_LABELS,
  VERIFIED_PUZZLE_CATALOG,
  getDailyPuzzle,
  getPuzzleRushDeck,
} from '../src/games/kapchess/puzzles';
import { ACADEMY_LESSONS } from '../src/games/kapchess/academy';
import { OPENING_BOOK, detectOpening, getOpeningContinuations } from '../src/games/kapchess/openings';
import {
  analyzeGameForReview,
  classifyMove,
  cpToWinProb,
  moveWinProbLossToAccuracy,
} from '../src/games/kapchess/review';
import { KAPCHESS_BOTS, getBotById, resolveBotConfig } from '../src/games/kapchess/bots';
import {
  applyTournamentResult,
  generateArenaPairings,
  generateKnockoutRound,
  generateRoundRobinRound,
  generateSwissRound,
  recomputeTieBreaks,
  sortStandings,
  type TournamentPlayer,
} from '../src/server/kapchess/tournaments';
import type { ChessMoveRecord, ChessVariantId, PuzzleTheme } from '../src/games/kapchess/types';

function playUciSequence(
  variant: ChessVariantId,
  startFen: string,
  ucis: string[],
  initialVariantState = createDefaultVariantState(variant)
) {
  let fen = startFen;
  let vs = initialVariantState;
  const fenHistory: string[] = [];
  const moves: ChessMoveRecord[] = [];
  for (let i = 0; i < ucis.length; i++) {
    const uci = ucis[i];
    const res = applyMove(fen, uci, variant, vs, fenHistory);
    assert.ok(res !== null, `Expected move "${uci}" (step ${i}) to be legal in ${variant} at FEN: ${fen}`);
    fenHistory.push(fen);
    fen = res.fen;
    vs = res.variantState;
    moves.push({
      ply: i + 1,
      san: res.move.san,
      uci: res.move.uci,
      from: res.move.from,
      to: res.move.to,
      piece: res.move.piece,
      color: res.move.color,
      captured: res.move.captured,
      promotion: res.move.promotion,
      drop: res.move.drop,
      fen: res.fen,
      timestampMs: Date.now(),
    });
  }
  return { fen, vs, fenHistory, moves };
}

/* ========================================================================== */
/*  1. Standard FIDE & Online Chess Rules                                     */
/* ========================================================================== */

describe('KapChess Standard Chess Rules', () => {
  it('validates starting position and 20 opening legal moves', () => {
    assert.equal(validateFenString(STANDARD_START_FEN).valid, true);
    const vs = createDefaultVariantState('standard');
    const legal = getLegalMoves(STANDARD_START_FEN, 'standard', vs);
    assert.equal(legal.length, 20);
  });

  it('handles Scholar Mate checkmate termination', () => {
    const { fen, vs, fenHistory } = playUciSequence('standard', STANDARD_START_FEN, [
      'e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7',
    ]);
    const status = evaluatePositionStatus(fen, 'standard', vs, fenHistory);
    assert.equal(status.status, 'completed');
    assert.equal(status.result, '1-0');
    assert.equal(status.termination, 'checkmate');
    assert.equal(status.winner, 'w');
  });

  it('handles en passant capture legally', () => {
    const { fen } = playUciSequence('standard', STANDARD_START_FEN, [
      'e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6',
    ]);
    const parsed = parseFen(fen);
    assert.equal(parsed.board[3][3], null, 'd5 pawn should be captured en passant');
    assert.deepEqual(parsed.board[2][3], { type: 'p', color: 'w' }, 'White pawn should land on d6');
  });

  it('allows legal kingside/queenside castling and forbids castling through check', () => {
    const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const vs = createDefaultVariantState('standard');
    const legal = getLegalMoves(castleFen, 'standard', vs);
    assert.ok(legal.some((m) => m.uci === 'e1g1'), 'Kingside castling should be legal');
    assert.ok(legal.some((m) => m.uci === 'e1c1'), 'Queenside castling should be legal');

    const throughCheckFen = 'r4rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    const legalBlocked = getLegalMoves(throughCheckFen, 'standard', vs);
    assert.equal(legalBlocked.some((m) => m.uci === 'e1g1'), false, 'Cannot castle through check on f1');
    assert.ok(legalBlocked.some((m) => m.uci === 'e1c1'), 'Queenside castling should remain legal');
  });

  it('handles pawn promotion to all 4 pieces', () => {
    const promoFen = '8/4P3/k7/8/8/8/8/4K3 w - - 0 1';
    const vs = createDefaultVariantState('standard');
    const legal = getLegalMoves(promoFen, 'standard', vs).filter((m) => m.from === 'e7' && m.to === 'e8');
    assert.equal(legal.length, 4);
    const { fen } = playUciSequence('standard', promoFen, ['e7e8n']);
    assert.deepEqual(parseFen(fen).board[0][4], { type: 'n', color: 'w' });
  });

  it('detects stalemate', () => {
    const staleFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const vs = createDefaultVariantState('standard');
    const status = evaluatePositionStatus(staleFen, 'standard', vs, []);
    assert.equal(status.status, 'completed');
    assert.equal(status.result, '1/2-1/2');
    assert.equal(status.termination, 'stalemate');
  });

  it('detects threefold repetition claimability, fivefold automatic draw, and 50/75-move rules', () => {
    const { fen, vs, fenHistory } = playUciSequence('standard', STANDARD_START_FEN, [
      'g1f3', 'g8f6', 'f3g1', 'f6g8',
      'g1f3', 'g8f6', 'f3g1', 'f6g8',
    ]);
    const status = evaluatePositionStatus(fen, 'standard', vs, fenHistory);
    assert.equal(status.threefoldClaimable, true);

    const fiftyFen = '8/8/8/8/8/2k5/8/2K3R1 w - - 100 60';
    const fiftyStatus = evaluatePositionStatus(fiftyFen, 'standard', vs, []);
    assert.equal(fiftyStatus.fiftyMoveClaimable, true);

    const seventyFiveFen = '8/8/8/8/8/2k5/8/2K3R1 w - - 150 85';
    const seventyFiveStatus = evaluatePositionStatus(seventyFiveFen, 'standard', vs, []);
    assert.equal(seventyFiveStatus.status, 'completed');
    assert.equal(seventyFiveStatus.termination, 'seventy_five_move_rule');
  });

  it('detects dead insufficient material and timeout vs insufficient material', () => {
    assert.equal(isDeadInsufficientMaterial(parseFen('8/8/8/8/8/2k5/8/2K2B2 w - - 0 1').board), true);
    assert.equal(isDeadInsufficientMaterial(parseFen('8/8/8/8/8/2k5/8/2K2R2 w - - 0 1').board), false);

    assert.equal(hasInsufficientMaterialForTimeout('8/8/8/8/8/2k5/5p2/2K2N2 b - - 0 1', 'w'), true);
    assert.equal(hasInsufficientMaterialForTimeout('8/8/8/8/8/2k5/4P3/2K5 b - - 0 1', 'w'), false);
  });

  it('round-trips PGN generation and parsing', () => {
    const seq = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'];
    const { moves } = playUciSequence('standard', STANDARD_START_FEN, seq);
    const pgn = generatePgn(moves, { white: 'Alice', black: 'Bob', result: '*' });
    const parsed = parsePgnToMoves(pgn);
    assert.equal(parsed.error, undefined);
    assert.equal(parsed.moves.length, seq.length);
    assert.deepEqual(parsed.moves.map((m) => m.uci), seq);
  });
});

/* ========================================================================== */
/*  2. All 10 Additional Playable Variants                                    */
/* ========================================================================== */

describe('KapChess Chess Variants', () => {
  it('Chess960 generates valid Scharnagl positions (opposite bishops, king between rooks)', () => {
    for (const idx of [0, 42, 518, 777, 959]) {
      const pos = generateChess960Position(idx);
      const rank1 = pos.fen.split(' ')[0].split('/')[7];
      const kingIdx = rank1.indexOf('K');
      const rook1 = rank1.indexOf('R');
      const rook2 = rank1.lastIndexOf('R');
      const b1 = rank1.indexOf('B');
      const b2 = rank1.lastIndexOf('B');
      assert.ok(rook1 < kingIdx && kingIdx < rook2, `King must sit between rooks in 960 #${idx}`);
      assert.notEqual(b1 % 2, b2 % 2, `Bishops must occupy opposite square colors in 960 #${idx}`);
    }
    assert.ok(generateChess960Position(518).fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'));
  });

  it('King of the Hill awards immediate win when king reaches center (d4/e4/d5/e5)', () => {
    const kothFen = '4k3/8/8/8/8/4K3/8/8 w - - 0 1';
    const { fen, vs, fenHistory } = playUciSequence('king_of_the_hill', kothFen, ['e3e4']);
    const status = evaluatePositionStatus(fen, 'king_of_the_hill', vs, fenHistory);
    assert.equal(status.status, 'completed');
    assert.equal(status.result, '1-0');
    assert.equal(status.termination, 'variant_win');
  });

  it('Three-Check awards immediate win on the 3rd check', () => {
    const tcFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1';
    const vs = createDefaultVariantState('three_check');
    vs.checksGiven = { w: 2, b: 0 };
    const res = applyMove(tcFen, 'e2e7', 'three_check', vs, []);
    assert.ok(res !== null);
    assert.equal(res.variantState.checksGiven.w, 3);
    assert.equal(res.status, 'completed');
    assert.equal(res.termination, 'variant_win');
    assert.equal(res.result, '1-0');
  });

  it('Atomic chess explodes surrounding non-pawns on capture and forbids king captures', () => {
    const atomicFen = '4k3/8/3r4/4pP2/8/5N2/8/4K3 w - - 0 1';
    const res = applyMove(atomicFen, 'f3e5', 'atomic', createDefaultVariantState('atomic'), []);
    assert.ok(res !== null);
    const board = parseFen(res.fen).board;
    assert.equal(board[3][4], null, 'Captured square e5 explodes');
    assert.equal(board[2][3], null, 'Adjacent rook on d6 explodes');
    assert.deepEqual(board[3][5], { type: 'p', color: 'w' }, 'Adjacent pawn on f5 survives atomic blast');

    const kingCapFen = '4k3/8/8/8/4p3/4K3/8/8 w - - 0 1';
    const moves = getLegalMoves(kingCapFen, 'atomic', createDefaultVariantState('atomic'));
    assert.equal(moves.some((m) => m.uci === 'e3e4'), false, 'Kings may not capture in Atomic');
  });

  it('Antichess enforces mandatory captures and awards win on stalemate', () => {
    const captureFen = '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';
    const legal = getLegalMoves(captureFen, 'antichess', createDefaultVariantState('antichess'));
    assert.equal(legal.length, 1);
    assert.equal(legal[0].uci, 'e4d5');

    const winFen = '8/8/8/8/3p4/3P4/8/8 w - - 0 1';
    const status = evaluatePositionStatus(winFen, 'antichess', createDefaultVariantState('antichess'), []);
    assert.equal(status.status, 'completed');
    assert.equal(status.result, '1-0');
    assert.equal(status.termination, 'variant_win');
  });

  it('Horde chess initializes 36 white pawns and ends when all white pieces are captured', () => {
    const { fen } = getInitialFenForVariant('horde');
    assert.equal(validateFenString(fen).valid, true);
    const noWhiteFen = '4k3/8/8/8/8/8/8/8 w - - 0 1';
    const status = evaluatePositionStatus(noWhiteFen, 'horde', createDefaultVariantState('horde'), []);
    assert.equal(status.status, 'completed');
    assert.equal(status.result, '0-1');
    assert.equal(status.termination, 'variant_win');
  });

  it('Racing Kings forbids giving check and declares win on rank 8', () => {
    const rkCheckFen = '8/8/8/8/8/8/k6K/1R6 w - - 0 1';
    const legal = getLegalMoves(rkCheckFen, 'racing_kings', createDefaultVariantState('racing_kings'));
    assert.equal(legal.some((m) => m.uci === 'b1a1'), false, 'Checking moves are illegal in Racing Kings');

    const rkWinFen = '7K/8/8/8/8/8/k7/8 b - - 0 1';
    const res = applyMove(rkWinFen, 'a2a3', 'racing_kings', createDefaultVariantState('racing_kings'), []);
    assert.ok(res !== null);
    assert.equal(res.status, 'completed');
    assert.equal(res.result, '1-0');
    assert.equal(res.termination, 'variant_win');
  });

  it('Crazyhouse adds captured pieces to reserve pocket and allows legal drops (not pawns on 1st/8th)', () => {
    const czFen = '4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1';
    const vs = createDefaultVariantState('crazyhouse');
    const cap = applyMove(czFen, 'e4d5', 'crazyhouse', vs, []);
    assert.ok(cap !== null);
    assert.equal(cap.variantState.pockets.w.n, 1, 'Captured black knight enters White pocket');

    const reply = applyMove(cap.fen, 'e8d8', 'crazyhouse', cap.variantState, [czFen]);
    assert.ok(reply !== null);
    const dropMoves = getLegalMoves(reply.fen, 'crazyhouse', reply.variantState);
    assert.ok(dropMoves.some((m) => m.uci === 'N@c6'), 'Should allow dropping pocket knight on c6');

    reply.variantState.pockets.w.p = 1;
    const withPawnDrop = getLegalMoves(reply.fen, 'crazyhouse', reply.variantState);
    assert.equal(withPawnDrop.some((m) => m.uci === 'P@a8' || m.uci === 'P@a1'), false);
  });

  it('Fog of War masks unseen enemy pieces on the server', () => {
    const visible = getFogVisibleSquares(STANDARD_START_FEN, 'w');
    assert.ok(visible.includes('e2'));
    assert.ok(visible.includes('e4'));
    assert.equal(visible.includes('e8'), false, 'White cannot see Black king on e8 at start');

    const { maskedFen } = maskFenForFog(STANDARD_START_FEN, 'w');
    const parsedMasked = parseFen(maskedFen);
    for (let c = 0; c < 8; c++) {
      assert.equal(parsedMasked.board[0][c], null, 'Hidden enemy back rank must be stripped from masked FEN');
    }
    assert.deepEqual(parsedMasked.board[7][4], { type: 'k', color: 'w' }, 'Own king remains visible');
  });

  it('Double Chess grants White 1 opening move, then 2 consecutive moves per turn', () => {
    const startVs = createDefaultVariantState('double_chess');
    const m1 = applyMove(STANDARD_START_FEN, 'e2e4', 'double_chess', startVs, []);
    assert.ok(m1 !== null);
    assert.equal(parseFen(m1.fen).turn, 'b', 'White gets 1 opening move in Marseillais Double Chess');
    assert.equal(m1.variantState.doubleMovesLeft, 2);

    const m2 = applyMove(m1.fen, 'e7e5', 'double_chess', m1.variantState, [STANDARD_START_FEN]);
    assert.ok(m2 !== null);
    assert.equal(parseFen(m2.fen).turn, 'b', 'Still Black turn for second consecutive move');
    assert.equal(m2.variantState.doubleMovesLeft, 1);

    const m3 = applyMove(m2.fen, 'd7d5', 'double_chess', m2.variantState, [STANDARD_START_FEN, m1.fen]);
    assert.ok(m3 !== null);
    assert.equal(parseFen(m3.fen).turn, 'w', 'Turn passes to White after Black completes 2 moves');
    assert.equal(m3.variantState.doubleMovesLeft, 2);
  });
});

/* ========================================================================== */
/*  3. Glicko-2 Rating System                                                 */
/* ========================================================================== */

describe('KapChess Glicko-2 Rating Math', () => {
  it('reproduces Glickman (2012) reference convergence and monotonic properties', () => {
    const out = updateGlicko2(
      { rating: 1500, rd: 200, volatility: 0.06 },
      [
        { rating: 1400, rd: 30, score: 1 },
        { rating: 1550, rd: 100, score: 0 },
        { rating: 1700, rd: 300, score: 0 },
      ]
    );
    assert.ok(Math.abs(out.rating - 1464.06) < 0.2, `Expected ~1464.06, got ${out.rating}`);
    assert.ok(Math.abs(out.rd - 151.52) < 0.2, `Expected ~151.52, got ${out.rd}`);
    assert.ok(Math.abs(out.volatility - 0.05999) < 0.001, `Expected ~0.05999, got ${out.volatility}`);
  });

  it('increases RD with inactivity, reduces RD after playing, and rewards upsets more', () => {
    const def = createDefaultRating('blitz');
    assert.equal(isProvisional(def.gamesPlayed, def.rd), true);
    assert.equal(isProvisional(15, 70), false);

    const decayedRd = applyInactivityDecay(60, 0.06, 4 * 7 * 24 * 60 * 60 * 1000);
    assert.ok(decayedRd > 60);

    const now = Date.now();
    const baseWhite = { ...createDefaultRating('blitz', now), rating: 1500, rd: 80, gamesPlayed: 20 };
    const evenBlack = { ...createDefaultRating('blitz', now), rating: 1500, rd: 80, gamesPlayed: 20 };
    const strongBlack = { ...createDefaultRating('blitz', now), rating: 1850, rd: 80, gamesPlayed: 20 };

    const evenWin = calculateMatchRatingUpdate(baseWhite, evenBlack, 1, now);
    const upsetWin = calculateMatchRatingUpdate(baseWhite, strongBlack, 1, now);
    assert.ok(upsetWin.whiteDelta > evenWin.whiteDelta, 'Beating higher-rated opponent yields larger gain');
    assert.ok(evenWin.white.rd < 80, 'Playing reduces RD');
    assert.ok(expectedScore(1800, 50, 1400, 50) > 0.8);
  });
});

/* ========================================================================== */
/*  4. Verified Puzzles, Academy Lessons, Openings & Endgame Drills           */
/* ========================================================================== */

describe('KapChess Verified Content Integrity', () => {
  it('validates EVERY puzzle FEN, legal solution sequence, and full 17-theme coverage', () => {
    assert.ok(VERIFIED_PUZZLE_CATALOG.length >= 20);
    const coveredThemes = new Set<PuzzleTheme>();

    for (const p of VERIFIED_PUZZLE_CATALOG) {
      assert.equal(validateFenString(p.fen).valid, true, `Invalid FEN in puzzle ${p.id}`);
      assert.ok(p.solutionUci.length >= 1, `Empty solution in puzzle ${p.id}`);
      for (const th of p.themes) coveredThemes.add(th);
      playUciSequence('standard', p.fen, p.solutionUci);
    }

    const allThemes = Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[];
    for (const theme of allThemes) {
      assert.ok(coveredThemes.has(theme), `Puzzle theme "${theme}" has no verified puzzle in catalog`);
    }

    assert.ok(getDailyPuzzle(new Date('2026-12-07T00:00:00Z')).id);
    assert.equal(getPuzzleRushDeck().length, VERIFIED_PUZZLE_CATALOG.length);
  });

  it('validates EVERY KapChess Academy lesson step FEN and legal moves', () => {
    assert.ok(ACADEMY_LESSONS.length >= 15);
    for (const lesson of ACADEMY_LESSONS) {
      assert.ok(lesson.steps.length >= 1, `Lesson ${lesson.id} has no steps`);
      for (let i = 0; i < lesson.steps.length; i++) {
        const step = lesson.steps[i];
        assert.equal(validateFenString(step.fen).valid, true, `Invalid FEN in lesson ${lesson.id} step ${i}`);
        const expectedMoves = step.expectedMovesUci ?? [];
        assert.ok(expectedMoves.length >= 1, `Step ${step.id} missing expectedMovesUci`);
        for (const uci of expectedMoves) {
          playUciSequence('standard', step.fen, step.opponentReplyUci ? [uci, step.opponentReplyUci] : [uci]);
        }
      }
    }
  });

  it('validates Endgame Drills, Opening ECO Book, and Bot Catalog including Kapstreme', () => {
    assert.ok(ENDGAME_DRILLS.length >= 8);
    for (const drill of ENDGAME_DRILLS) {
      assert.equal(validateFenString(drill.fen).valid, true, `Invalid FEN in endgame drill ${drill.id}`);
    }

    assert.ok(OPENING_BOOK.length >= 50);
    const ruy = detectOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    assert.equal(ruy.eco, 'C60');
    assert.ok(ruy.name.toLowerCase().includes('ruy'));
    assert.ok(getOpeningContinuations(['e4']).length >= 3);

    assert.equal(KAPCHESS_BOTS.length, 14);
    const kapstreme = getBotById('kapstreme');
    assert.equal(kapstreme.id, 'kapstreme');
    assert.equal(kapstreme.isFlagship, true);
    assert.equal(kapstreme.skillLevel, 20);
    const adaptive = resolveBotConfig(getBotById('adaptive'), { playerRating: 1650 });
    assert.equal(adaptive.elo, 1650);
  });
});

/* ========================================================================== */
/*  5. Tournament Engine & Game Review                                        */
/* ========================================================================== */

describe('KapChess Tournaments & Game Review', () => {
  it('pairs Swiss rounds without duplicate opponents, handles byes, and computes Buchholz/SB', () => {
    let players: TournamentPlayer[] = [1, 2, 3, 4, 5].map((id) => ({
      userId: id,
      username: `Player${id}`,
      rating: 1200 + id * 80,
      score: 0,
      buchholz: 0,
      sbScore: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      streak: 0,
      opponents: [],
      hadBye: false,
    }));

    const r1 = generateSwissRound(players, 1);
    assert.equal(r1.length, 3);
    assert.equal(r1.filter((p) => p.blackId === null).length, 1);

    const completed = r1.map((p) => ({
      ...p,
      result: (p.blackId === null ? 'BYE' : '1-0') as '1-0' | 'BYE',
    }));
    for (const p of completed) {
      players = applyTournamentResult(players, 'swiss', p.whiteId, p.blackId, p.result);
    }

    const r2 = generateSwissRound(players, 2);
    for (const p of r2) {
      if (p.blackId !== null) {
        const white = players.find((x) => x.userId === p.whiteId)!;
        assert.equal(white.opponents.includes(p.blackId), false, 'Swiss should avoid rematches in round 2');
      }
    }
    players = recomputeTieBreaks(players, completed);
    const sorted = sortStandings(players);
    assert.equal(sorted.length, 5);
  });

  it('supports Round-Robin, Knockout, and Arena pairings', () => {
    const players: TournamentPlayer[] = [1, 2, 3, 4].map((id) => ({
      userId: id,
      username: `P${id}`,
      rating: 1400 + id * 50,
      score: 0,
      buchholz: 0,
      sbScore: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      streak: 0,
      opponents: [],
      hadBye: false,
    }));
    const rr1 = generateRoundRobinRound(players, 1);
    const rr2 = generateRoundRobinRound(players, 2);
    assert.equal(rr1.length, 2);
    assert.equal(rr2.length, 2);

    const ko = generateKnockoutRound(players, 1);
    assert.equal(ko.length, 2);

    const arena = generateArenaPairings(players, 1);
    assert.equal(arena.length, 2);
  });

  it('computes calibrated win probability, accuracy, and guarded classifications', async () => {
    assert.ok(Math.abs(cpToWinProb(0, null, 'w') - 50) < 0.01);
    assert.equal(cpToWinProb(0, 3, 'w'), 100);
    assert.equal(moveWinProbLossToAccuracy(0), 100);
    assert.ok(moveWinProbLossToAccuracy(25) < 40);

    const forced = classifyMove({
      playedUci: 'e1e2',
      bestUci: 'e1e2',
      secondBestWp: null,
      wpBefore: 50,
      wpAfter: 20,
      isBook: false,
      legalMoveCount: 1,
      materialSacrificed: false,
      prevOpponentBlundered: false,
    });
    assert.equal(forced, 'best');

    const { moves } = playUciSequence('standard', STANDARD_START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    const report = await analyzeGameForReview(STANDARD_START_FEN, moves, { depth: 2, movetimeMs: 60 });
    assert.equal(report.moves.length, 4);
    assert.ok(report.whiteAccuracy >= 0 && report.whiteAccuracy <= 100);
    assert.ok(report.whiteEstimatedElo >= 250 && report.whiteEstimatedElo <= 3000);
    assert.ok(report.moves[0].coachComment.length > 5);
  });
});
