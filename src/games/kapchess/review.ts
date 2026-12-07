import type {
  ChessMoveRecord,
  GameReviewReport,
  MoveClassification,
  PieceColor,
  ReviewedMove,
} from './types';
import { StockfishWorkerEngine, fallbackSearchPosition } from './engine';
import { getLegalMoves, parseFen, pvUciToSan } from './rules';
import { detectOpening } from './openings';

/**
 * KapChess Accuracy & Move Classification System
 *
 * 1. Centipawn -> Win Probability (from side-to-move perspective, 0..100):
 *      WP(cp) = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
 *    Mate for mover -> 100, Mate against mover -> 0.
 *
 * 2. Move Accuracy (0..100):
 *      wpLoss = max(0, wpBefore - wpAfter)
 *      accuracy = clamp(103.1668 * exp(-0.04354 * wpLoss) - 3.1669, 0, 100)
 *
 * 3. Move Classification with guards:
 *    - Forced single legal move -> never Brilliant/Great/Blunder
 *    - Already completely lost position (wpBefore <= 6) -> never flagged Blunder
 *    - Verified engine PV used for all Coach explanations (never fabricated!)
 */

export function cpToWinProb(cp: number, mate: number | null, perspective: PieceColor): number {
  const sign = perspective === 'w' ? 1 : -1;
  if (mate !== null) {
    return mate * sign > 0 ? 100 : 0;
  }
  const sideCp = Math.max(-1500, Math.min(1500, cp * sign));
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * sideCp)) - 1);
  return Math.max(0, Math.min(100, raw));
}

export function moveWinProbLossToAccuracy(wpLoss: number): number {
  const loss = Math.max(0, wpLoss);
  if (loss <= 0.05) return 100;
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

function countNonKingMaterial(fen: string): number {
  const { board } = parseFen(fen);
  const vals: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let sum = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p) sum += vals[p.type] || 0;
    }
  }
  return sum;
}

function classifyPhase(ply: number, fen: string): 'opening' | 'middlegame' | 'endgame' {
  if (ply <= 16) return 'opening';
  const mat = countNonKingMaterial(fen);
  if (mat <= 24) return 'endgame';
  return 'middlegame';
}

function pieceMaterialValue(fen: string, color: PieceColor): number {
  const { board } = parseFen(fen);
  const vals: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let sum = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color) sum += vals[p.type] || 0;
    }
  }
  return sum;
}

export function classifyMove(params: {
  playedUci: string;
  bestUci: string;
  secondBestWp: number | null;
  wpBefore: number;
  wpAfter: number;
  isBook: boolean;
  legalMoveCount: number;
  materialSacrificed: boolean;
  prevOpponentBlundered: boolean;
}): MoveClassification {
  const {
    playedUci,
    bestUci,
    secondBestWp,
    wpBefore,
    wpAfter,
    isBook,
    legalMoveCount,
    materialSacrificed,
    prevOpponentBlundered,
  } = params;

  const wpLoss = Math.max(0, wpBefore - wpAfter);

  if (isBook && wpLoss <= 4) return 'book';
  if (legalMoveCount <= 1) return 'best';

  // Brilliant: genuine non-forced sacrifice that keeps strong winning/turning advantage
  if (materialSacrificed && playedUci === bestUci && wpLoss <= 2.2 && wpAfter >= 60 && wpBefore <= 92) {
    return 'brilliant';
  }

  // Great: only move that holds/wins (gap >= 16% WP over 2nd best)
  if (
    playedUci === bestUci &&
    secondBestWp !== null &&
    wpAfter - secondBestWp >= 16 &&
    wpAfter >= 45 &&
    wpLoss <= 2
  ) {
    return 'great';
  }

  if (playedUci === bestUci || wpLoss <= 1.5) return 'best';
  if (wpLoss <= 3.8) return 'excellent';
  if (wpLoss <= 7.5) return 'good';

  // Already completely lost guard: don't over-penalize hopeless positions as blunders
  if (wpBefore <= 6) {
    return wpLoss > 14 ? 'inaccuracy' : 'good';
  }

  // Miss: opponent just gave a big chance and player missed punishment
  if (prevOpponentBlundered && wpBefore >= 72 && wpLoss >= 14) {
    return 'miss';
  }

  if (wpLoss <= 13.5) return 'inaccuracy';
  if (wpLoss <= 22.5) return 'mistake';
  return 'blunder';
}

function buildCoachComment(
  classification: MoveClassification,
  san: string,
  bestSan: string,
  pvSan: string[],
  evalAfterCp: number,
  mateAfter: number | null
): string {
  const pvText = pvSan.length > 0 ? pvSan.slice(0, 4).join(' ') : bestSan;
  const evalText =
    mateAfter !== null
      ? `Mate in ${Math.abs(mateAfter)}`
      : `${evalAfterCp >= 0 ? '+' : ''}${(evalAfterCp / 100).toFixed(2)}`;

  switch (classification) {
    case 'book':
      return `${san} follows established opening theory (${evalText}).`;
    case 'brilliant':
      return `Brilliant! ${san} sacrifices material for a concrete engine-verified advantage (${evalText}).`;
    case 'great':
      return `Great find! ${san} was the sole move maintaining the position’s edge (${evalText}).`;
    case 'best':
      return `${san} matches the engine’s top choice (${evalText}).`;
    case 'excellent':
      return `${san} is a strong, accurate move (${evalText}).`;
    case 'good':
      return `${san} is playable; ${bestSan} was slightly sharper (${pvText}).`;
    case 'inaccuracy':
      return `${san} is a slight inaccuracy. ${bestSan} kept better control (${pvText}).`;
    case 'mistake':
      return `${san} loses momentum. Better was ${bestSan} (${pvText}).`;
    case 'miss':
      return `${san} missed a tactical chance! ${bestSan} capitalized cleanly (${pvText}).`;
    case 'blunder':
      return `${san} is a serious mistake allowing counterplay. ${bestSan} was needed (${pvText}).`;
  }
}

function emptyCounts(): Record<MoveClassification, number> {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

function estimateRatingFromAccuracy(accuracy: number, avgOpponentRating = 1400): number {
  const clamped = Math.max(10, Math.min(100, accuracy));
  const perf = Math.round(avgOpponentRating - 420 + clamped * 11.5);
  return Math.max(250, Math.min(2950, perf));
}

export interface ReviewProgress {
  completedPlies: number;
  totalPlies: number;
}

/**
 * Run a full move-by-move Game Review using Stockfish 19 WASM (or fallback in headless environments).
 */
export async function analyzeGameForReview(
  initialFen: string,
  moves: ChessMoveRecord[],
  options: {
    engine?: StockfishWorkerEngine | null;
    depth?: number;
    movetimeMs?: number;
    gameId?: string;
    onProgress?: (p: ReviewProgress) => void;
  } = {}
): Promise<GameReviewReport> {
  const depth = options.depth ?? 11;
  const movetimeMs = options.movetimeMs ?? 180;
  const opening = detectOpening(moves.map((m) => m.san));
  const counts = { w: emptyCounts(), b: emptyCounts() };
  const reviewed: ReviewedMove[] = [];

  let engineName = 'Stockfish 19 NNUE';
  let prevOpponentBlundered = false;

  // Evaluate each position before the move (multiPV 2 to detect "Great" only-moves) and after
  const fens: string[] = [initialFen, ...moves.map((m) => m.fen)];
  const evals: Array<{
    cp: number;
    mate: number | null;
    bestUci: string;
    secondBestCp: number | null;
    secondBestMate: number | null;
    pv: string[];
  }> = [];

  for (let i = 0; i < fens.length; i++) {
    const fen = fens[i];
    const searchRes = options.engine
      ? await options.engine.search(fen, { depth, movetimeMs, multiPv: 2 })
      : fallbackSearchPosition(fen, 'standard', undefined, { depth: 2, movetimeMs: 120, multiPv: 2 });
    engineName = searchRes.engineName;
    const top = searchRes.lines[0];
    const second = searchRes.lines[1];
    evals.push({
      cp: top?.scoreCp ?? 0,
      mate: top?.mate ?? null,
      bestUci: searchRes.bestMove ?? top?.bestMove ?? '',
      secondBestCp: second?.scoreCp ?? null,
      secondBestMate: second?.mate ?? null,
      pv: top?.pv ?? [],
    });
    options.onProgress?.({ completedPlies: i, totalPlies: moves.length });
  }

  for (let i = 0; i < moves.length; i++) {
    const mv = moves[i];
    const before = evals[i];
    const after = evals[i + 1];
    const color = mv.color;

    const wpBefore = cpToWinProb(before.cp, before.mate, color);
    const wpAfter = cpToWinProb(after.cp, after.mate, color);
    const wpLoss = Math.max(0, wpBefore - wpAfter);
    const accuracy = moveWinProbLossToAccuracy(wpLoss);

    const secondBestWp =
      before.secondBestCp !== null || before.secondBestMate !== null
        ? cpToWinProb(before.secondBestCp ?? 0, before.secondBestMate, color)
        : null;

    const legalCount = getLegalMoves(fens[i], 'standard').length;
    const isBook = i < opening.matchedPlies && i < 12;

    // Detect non-trivial material sacrifice (player's net material dropped by >= 2 points)
    const matBefore = pieceMaterialValue(fens[i], color) - pieceMaterialValue(fens[i], color === 'w' ? 'b' : 'w');
    const matAfter = pieceMaterialValue(fens[i + 1], color) - pieceMaterialValue(fens[i + 1], color === 'w' ? 'b' : 'w');
    const materialSacrificed = matBefore - matAfter >= 2;

    const classification = classifyMove({
      playedUci: mv.uci,
      bestUci: before.bestUci,
      secondBestWp,
      wpBefore,
      wpAfter,
      isBook,
      legalMoveCount: legalCount,
      materialSacrificed,
      prevOpponentBlundered,
    });

    counts[color][classification]++;
    prevOpponentBlundered = classification === 'blunder' || classification === 'mistake';

    const pvSan = pvUciToSan(fens[i], before.pv, 6);
    const bestSan = pvSan[0] || before.bestUci || mv.san;
    const phase = classifyPhase(mv.ply, fens[i]);

    reviewed.push({
      ply: mv.ply,
      moveNumber: Math.floor(i / 2) + 1,
      color,
      san: mv.san,
      uci: mv.uci,
      fenBefore: fens[i],
      fenAfter: fens[i + 1],
      bestMoveUci: before.bestUci || mv.uci,
      bestMoveSan: bestSan,
      evalBeforeCp: before.cp,
      evalAfterCp: after.cp,
      mateBefore: before.mate,
      mateAfter: after.mate,
      winProbBefore: Math.round(wpBefore * 10) / 10,
      winProbAfter: Math.round(wpAfter * 10) / 10,
      winProbLoss: Math.round(wpLoss * 10) / 10,
      accuracy,
      classification,
      coachComment: buildCoachComment(classification, mv.san, bestSan, pvSan, after.cp, after.mate),
      pvSan,
      phase,
    });
  }

  const avgAcc = (list: ReviewedMove[]) => {
    if (list.length === 0) return 100;
    const sum = list.reduce((acc, m) => acc + m.accuracy, 0);
    return Math.round((sum / list.length) * 10) / 10;
  };

  const wMoves = reviewed.filter((m) => m.color === 'w');
  const bMoves = reviewed.filter((m) => m.color === 'b');
  const whiteAccuracy = avgAcc(wMoves);
  const blackAccuracy = avgAcc(bMoves);

  const phaseAcc = (list: ReviewedMove[]) => ({
    opening: avgAcc(list.filter((m) => m.phase === 'opening')),
    middlegame: avgAcc(list.filter((m) => m.phase === 'middlegame')),
    endgame: avgAcc(list.filter((m) => m.phase === 'endgame')),
  });

  const keyMoments = reviewed.filter(
    (m) =>
      m.classification === 'brilliant' ||
      m.classification === 'great' ||
      m.classification === 'blunder' ||
      m.classification === 'miss' ||
      m.classification === 'mistake'
  ).slice(0, 12);

  return {
    gameId: options.gameId,
    whiteAccuracy,
    blackAccuracy,
    whiteEstimatedElo: estimateRatingFromAccuracy(whiteAccuracy),
    blackEstimatedElo: estimateRatingFromAccuracy(blackAccuracy),
    whitePhaseAccuracy: phaseAcc(wMoves),
    blackPhaseAccuracy: phaseAcc(bMoves),
    counts,
    moves: reviewed,
    keyMoments,
    openingEco: opening.eco,
    openingName: opening.name,
    engineName,
    depthUsed: depth,
  };
}
