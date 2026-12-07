import type {
  BotPersonality,
  ChessVariantId,
  EngineEvalUpdate,
  EngineLine,
  PieceColor,
  PieceType,
  VariantExtraState,
  VariantMove,
} from './types';
import {
  applyMove,
  evaluatePositionStatus,
  findKing,
  getLegalMoves,
  parseFen,
  pvUciToSan,
} from './rules';

export const STOCKFISH_WORKER_PATH = '/engines/stockfish/stockfish-19-lite-single.js';

export interface SearchOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
  skillLevel?: number;
  isChess960?: boolean;
  onUpdate?: (update: EngineEvalUpdate) => void;
}

export interface SearchResult {
  bestMove: string | null;
  ponder?: string;
  lines: EngineLine[];
  depth: number;
  engineName: string;
  isFallback: boolean;
}

/**
 * Parse a UCI `info` line from Stockfish 19 into a structured EngineLine.
 */
export function parseUciInfoLine(line: string, fen: string, turn: PieceColor): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const tokens = line.split(/\s+/);
  let depth = 0;
  let seldepth: number | undefined;
  let multipv = 1;
  let nodes: number | undefined;
  let nps: number | undefined;
  let scoreCp: number | null = null;
  let mate: number | null = null;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'depth' && tokens[i + 1]) depth = parseInt(tokens[++i], 10);
    else if (t === 'seldepth' && tokens[i + 1]) seldepth = parseInt(tokens[++i], 10);
    else if (t === 'multipv' && tokens[i + 1]) multipv = parseInt(tokens[++i], 10);
    else if (t === 'nodes' && tokens[i + 1]) nodes = parseInt(tokens[++i], 10);
    else if (t === 'nps' && tokens[i + 1]) nps = parseInt(tokens[++i], 10);
    else if (t === 'score' && tokens[i + 2]) {
      const kind = tokens[++i];
      const val = parseInt(tokens[++i], 10);
      // Convert side-to-move score to White's perspective (+ = White better, - = Black better)
      const sign = turn === 'w' ? 1 : -1;
      if (kind === 'cp') {
        scoreCp = val * sign;
        mate = null;
      } else if (kind === 'mate') {
        mate = val * sign;
        scoreCp = null;
      }
    } else if (t === 'pv') {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (pv.length === 0) return null;
  return {
    multipv,
    depth,
    seldepth,
    nodes,
    nps,
    scoreCp,
    mate,
    pv,
    pvSan: pvUciToSan(fen, pv, 8),
    bestMove: pv[0],
  };
}

/**
 * Browser Web Worker UCI Controller for Stockfish 19 WASM NNUE.
 * - Never blocks the main UI thread
 * - Supports cancellation (`stop()`), MultiPV, Skill Level, depth/movetime limits
 * - Automatically cleans up via `terminate()` on unmount
 */
export class StockfishWorkerEngine {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<boolean> | null = null;
  private engineName = 'Stockfish 19 NNUE';
  private activeJob: {
    id: number;
    fen: string;
    turn: PieceColor;
    lines: Map<number, EngineLine>;
    onUpdate?: (u: EngineEvalUpdate) => void;
    resolve: (res: SearchResult) => void;
    timeoutId?: ReturnType<typeof setTimeout>;
  } | null = null;
  private jobCounter = 0;
  private currentMultiPv = 1;
  private currentSkill = 20;
  private currentChess960 = false;

  public async init(): Promise<boolean> {
    if (this.ready && this.worker) return true;
    if (this.initPromise) return this.initPromise;

    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      return false;
    }

    this.initPromise = new Promise<boolean>((resolve) => {
      try {
        const w = new Worker(STOCKFISH_WORKER_PATH);
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          this.ready = ok;
          if (!ok) {
            try {
              w.terminate();
            } catch {
              // ignore
            }
            this.worker = null;
          }
          resolve(ok);
        };

        const bootTimeout = setTimeout(() => finish(false), 8000);

        w.onerror = () => {
          clearTimeout(bootTimeout);
          finish(false);
        };

        w.onmessage = (ev: MessageEvent) => {
          const raw = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
          const lines = raw.split(/\r?\n/);
          for (const line of lines) {
            if (!line) continue;
            if (line.startsWith('id name ')) {
              this.engineName = line.slice(8).trim();
            } else if (line === 'uciok') {
              w.postMessage('setoption name Hash value 32');
              w.postMessage('isready');
            } else if (line === 'readyok' && !settled) {
              clearTimeout(bootTimeout);
              this.worker = w;
              finish(true);
            } else {
              this.handleEngineLine(line);
            }
          }
        };

        w.postMessage('uci');
      } catch {
        resolve(false);
      }
    });

    return this.initPromise;
  }

  private handleEngineLine(line: string): void {
    const job = this.activeJob;
    if (!job) return;

    if (line.startsWith('info ')) {
      const parsed = parseUciInfoLine(line, job.fen, job.turn);
      if (parsed) {
        job.lines.set(parsed.multipv, parsed);
        const sorted = Array.from(job.lines.values()).sort((a, b) => a.multipv - b.multipv);
        job.onUpdate?.({
          fen: job.fen,
          depth: Math.max(...sorted.map((l) => l.depth), 0),
          lines: sorted,
          bestMove: sorted[0]?.bestMove,
          engineName: this.engineName,
          isFallback: false,
        });
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      const parts = line.split(/\s+/);
      const best = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
      const ponderIdx = parts.indexOf('ponder');
      const ponder = ponderIdx !== -1 ? parts[ponderIdx + 1] : undefined;
      const sorted = Array.from(job.lines.values()).sort((a, b) => a.multipv - b.multipv);
      if (job.timeoutId) clearTimeout(job.timeoutId);
      this.activeJob = null;
      job.resolve({
        bestMove: best,
        ponder,
        lines: sorted,
        depth: Math.max(...sorted.map((l) => l.depth), 0),
        engineName: this.engineName,
        isFallback: false,
      });
    }
  }

  public stop(): void {
    if (this.worker && this.activeJob) {
      try {
        this.worker.postMessage('stop');
      } catch {
        // ignore
      }
    }
    if (this.activeJob) {
      const job = this.activeJob;
      if (job.timeoutId) clearTimeout(job.timeoutId);
      const sorted = Array.from(job.lines.values()).sort((a, b) => a.multipv - b.multipv);
      this.activeJob = null;
      job.resolve({
        bestMove: sorted[0]?.bestMove ?? null,
        lines: sorted,
        depth: Math.max(...sorted.map((l) => l.depth), 0),
        engineName: this.engineName,
        isFallback: false,
      });
    }
  }

  public async search(fen: string, options: SearchOptions = {}): Promise<SearchResult> {
    const ok = await this.init();
    if (!ok || !this.worker) {
      return fallbackSearchPosition(fen, 'standard', undefined, options);
    }

    this.stop();

    const multiPv = Math.max(1, Math.min(5, options.multiPv ?? 1));
    const skillLevel = Math.max(0, Math.min(20, options.skillLevel ?? 20));
    const is960 = Boolean(options.isChess960);

    if (multiPv !== this.currentMultiPv) {
      this.worker.postMessage(`setoption name MultiPV value ${multiPv}`);
      this.currentMultiPv = multiPv;
    }
    if (skillLevel !== this.currentSkill) {
      this.worker.postMessage(`setoption name Skill Level value ${skillLevel}`);
      this.currentSkill = skillLevel;
    }
    if (is960 !== this.currentChess960) {
      this.worker.postMessage(`setoption name UCI_Chess960 value ${is960 ? 'true' : 'false'}`);
      this.currentChess960 = is960;
    }

    const turn: PieceColor = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
    const jobId = ++this.jobCounter;

    return new Promise<SearchResult>((resolve) => {
      const maxWait = (options.movetimeMs ?? 2500) + 4500;
      const timeoutId = setTimeout(() => {
        if (this.activeJob?.id === jobId) {
          this.stop();
        }
      }, maxWait);

      this.activeJob = {
        id: jobId,
        fen,
        turn,
        lines: new Map(),
        onUpdate: options.onUpdate,
        resolve,
        timeoutId,
      };

      this.worker!.postMessage(`position fen ${fen}`);
      if (options.depth && options.movetimeMs) {
        this.worker!.postMessage(`go depth ${options.depth} movetime ${options.movetimeMs}`);
      } else if (options.depth) {
        this.worker!.postMessage(`go depth ${options.depth}`);
      } else {
        this.worker!.postMessage(`go movetime ${options.movetimeMs ?? 600}`);
      }
    });
  }

  public terminate(): void {
    this.stop();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.ready = false;
    this.initPromise = null;
  }

  public getEngineName(): string {
    return this.engineName;
  }
}

/* -------------------------------------------------------------------------- */
/*  Deterministic Alpha-Beta Engine (Fallback + Non-Stockfish Variants)       */
/* -------------------------------------------------------------------------- */

const PIECE_CP: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const CENTER_BONUS = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [5, 10, 10, 10, 10, 10, 10, 5],
  [5, 10, 20, 25, 25, 20, 10, 5],
  [5, 10, 25, 40, 40, 25, 10, 5],
  [5, 10, 25, 40, 40, 25, 10, 5],
  [5, 10, 20, 25, 25, 20, 10, 5],
  [5, 10, 10, 10, 10, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

/**
 * Static evaluation from White's perspective in centipawns.
 */
export function evaluateBoardStatic(
  fen: string,
  variant: ChessVariantId,
  variantState?: VariantExtraState
): number {
  const parsed = parseFen(fen);
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = parsed.board[r][c];
      if (!p) continue;
      const sign = p.color === 'w' ? 1 : -1;
      let val = PIECE_CP[p.type];

      if (p.type === 'p') {
        const adv = p.color === 'w' ? 6 - r : r - 1;
        val += adv * 12;
      } else if (p.type !== 'k') {
        val += CENTER_BONUS[r][c];
      }

      if (variant === 'king_of_the_hill' && p.type === 'k') {
        const dist = Math.abs(r - 3.5) + Math.abs(c - 3.5);
        val += Math.round((7 - dist) * 55);
      }

      if (variant === 'racing_kings' && p.type === 'k') {
        val += (7 - r) * 140;
      }

      score += sign * val;
    }
  }

  if (variant === 'three_check' && variantState) {
    score += (variantState.checksGiven.w - variantState.checksGiven.b) * 280;
  }

  if (variant === 'crazyhouse' && variantState) {
    for (const pt of ['p', 'n', 'b', 'r', 'q'] as const) {
      score += (variantState.pockets.w[pt] - variantState.pockets.b[pt]) * Math.round(PIECE_CP[pt] * 0.85);
    }
  }

  // Antichess wants LESS material!
  if (variant === 'antichess') {
    score = -score;
  }

  return score;
}

function orderMoves(moves: VariantMove[]): VariantMove[] {
  return [...moves].sort((a, b) => {
    const scoreA = (a.captured ? PIECE_CP[a.captured] * 10 - PIECE_CP[a.piece] : 0) + (a.promotion ? 800 : 0);
    const scoreB = (b.captured ? PIECE_CP[b.captured] * 10 - PIECE_CP[b.piece] : 0) + (b.promotion ? 800 : 0);
    return scoreB - scoreA;
  });
}

function alphabeta(
  fen: string,
  variant: ChessVariantId,
  variantState: VariantExtraState | undefined,
  depth: number,
  alpha: number,
  beta: number,
  deadlineMs: number
): number {
  const parsed = parseFen(fen);
  const turnSign = parsed.turn === 'w' ? 1 : -1;

  if (depth <= 0 || Date.now() > deadlineMs) {
    return turnSign * evaluateBoardStatic(fen, variant, variantState);
  }

  const moves = orderMoves(getLegalMoves(fen, variant, variantState));
  if (moves.length === 0) {
    const st = evaluatePositionStatus(fen, variant, variantState ?? {
      checksGiven: { w: 0, b: 0 },
      pockets: { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } },
      doubleMovesLeft: 1,
    });
    if (st.winner) {
      return st.winner === parsed.turn ? 20000 + depth : -(20000 + depth);
    }
    return 0;
  }

  let best = -Infinity;
  for (const mv of moves.slice(0, 32)) {
    const applied = applyMove(fen, mv.uci, variant, variantState);
    if (!applied) continue;

    let val: number;
    if (applied.status === 'completed') {
      if (!applied.winner) val = 0;
      else val = applied.winner === parsed.turn ? 20000 + depth : -(20000 + depth);
    } else {
      const nextTurn = parseFen(applied.fen).turn;
      if (nextTurn === parsed.turn) {
        // Double Chess same-side continuation
        val = alphabeta(applied.fen, variant, applied.variantState, depth - 1, alpha, beta, deadlineMs);
      } else {
        val = -alphabeta(applied.fen, variant, applied.variantState, depth - 1, -beta, -alpha, deadlineMs);
      }
    }

    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
    if (Date.now() > deadlineMs) break;
  }

  return best === -Infinity ? 0 : best;
}

/**
 * Deterministic alpha-beta search for variants that standard Stockfish 19 doesn't natively support,
 * or as a graceful fallback if WASM fails to initialize.
 */
export function fallbackSearchPosition(
  fen: string,
  variant: ChessVariantId,
  variantState?: VariantExtraState,
  options: SearchOptions = {}
): SearchResult {
  const legal = orderMoves(getLegalMoves(fen, variant, variantState));
  const engineName = variant === 'standard' || variant === 'chess960'
    ? 'KapChess Fallback Engine'
    : `KapChess Variant Engine (${variant})`;

  if (legal.length === 0) {
    return { bestMove: null, lines: [], depth: 0, engineName, isFallback: true };
  }

  const parsed = parseFen(fen);
  const turnSign = parsed.turn === 'w' ? 1 : -1;
  const searchDepth = Math.min(3, Math.max(1, options.depth ? Math.min(options.depth, 3) : 2));
  const deadline = Date.now() + Math.min(options.movetimeMs ?? 450, 750);

  const scored: Array<{ mv: VariantMove; whiteCp: number; mate: number | null }> = [];
  for (const mv of legal.slice(0, 40)) {
    const applied = applyMove(fen, mv.uci, variant, variantState);
    if (!applied) continue;
    let sideScore: number;
    let mate: number | null = null;
    if (applied.status === 'completed') {
      if (!applied.winner) sideScore = 0;
      else if (applied.winner === parsed.turn) {
        sideScore = 25000;
        mate = turnSign;
      } else {
        sideScore = -25000;
        mate = -turnSign;
      }
    } else {
      const nextTurn = parseFen(applied.fen).turn;
      if (nextTurn === parsed.turn) {
        sideScore = alphabeta(applied.fen, variant, applied.variantState, searchDepth - 1, -30000, 30000, deadline);
      } else {
        sideScore = -alphabeta(applied.fen, variant, applied.variantState, searchDepth - 1, -30000, 30000, deadline);
      }
    }
    scored.push({ mv, whiteCp: sideScore * turnSign, mate });
    if (Date.now() > deadline && scored.length >= 3) break;
  }

  scored.sort((a, b) => (parsed.turn === 'w' ? b.whiteCp - a.whiteCp : a.whiteCp - b.whiteCp));

  const multiPv = Math.max(1, Math.min(5, options.multiPv ?? 1));
  const lines: EngineLine[] = scored.slice(0, multiPv).map((entry, idx) => ({
    multipv: idx + 1,
    depth: searchDepth,
    scoreCp: entry.mate !== null ? null : Math.round(entry.whiteCp),
    mate: entry.mate,
    pv: [entry.mv.uci],
    pvSan: [entry.mv.san],
    bestMove: entry.mv.uci,
  }));

  options.onUpdate?.({
    fen,
    depth: searchDepth,
    lines,
    bestMove: lines[0]?.bestMove,
    engineName,
    isFallback: true,
  });

  return {
    bestMove: lines[0]?.bestMove ?? legal[0].uci,
    lines,
    depth: searchDepth,
    engineName,
    isFallback: true,
  };
}

/**
 * Choose a move for a KapChess computer personality.
 * - Uses real Stockfish 19 WASM NNUE for Standard & Chess960.
 * - Uses KapChess Variant Engine for non-Stockfish variants (never misrepresenting support).
 * - Applies human-like candidate sampling ONLY for lower-tier bots; Kapstreme plays pure top Stockfish move.
 */
export async function selectBotMove(
  engine: StockfishWorkerEngine | null,
  fen: string,
  variant: ChessVariantId,
  bot: BotPersonality,
  variantState?: VariantExtraState
): Promise<{ uci: string | null; engineName: string; isBlunder: boolean; evalCp?: number }> {
  const legal = getLegalMoves(fen, variant, variantState);
  if (legal.length === 0) {
    return { uci: null, engineName: 'None', isBlunder: false };
  }

  const useStockfish = Boolean(engine) && (variant === 'standard' || variant === 'chess960');
  const wantCandidates = !bot.isFlagship && bot.blunderRate > 0.02;

  let res: SearchResult;
  if (useStockfish && engine) {
    res = await engine.search(fen, {
      depth: bot.depth,
      movetimeMs: bot.movetimeMs,
      skillLevel: bot.skillLevel,
      multiPv: wantCandidates ? 4 : 1,
      isChess960: variant === 'chess960',
    });
  } else {
    res = fallbackSearchPosition(fen, variant, variantState, {
      depth: Math.min(3, Math.max(1, Math.ceil(bot.depth / 5))),
      movetimeMs: Math.min(600, bot.movetimeMs),
      multiPv: wantCandidates ? 4 : 1,
    });
  }

  // Flagship Kapstreme or zero-blunder bots always play the absolute best move
  if (bot.isFlagship || bot.blunderRate <= 0 || legal.length === 1) {
    const uci = res.bestMove && legal.some((m) => m.uci === res.bestMove) ? res.bestMove : legal[0].uci;
    return {
      uci,
      engineName: res.engineName,
      isBlunder: false,
      evalCp: res.lines[0]?.scoreCp ?? undefined,
    };
  }

  // Human-like strength calibration for lower tiers
  const roll = Math.random();
  if (roll < bot.blunderRate) {
    if (bot.elo <= 600 && roll < bot.blunderRate * 0.45) {
      // Beginner occasional random legal move (preferring non-losing-king moves)
      const pick = legal[Math.floor(Math.random() * legal.length)];
      return { uci: pick.uci, engineName: res.engineName, isBlunder: true };
    }
    if (res.lines.length > 1) {
      const idx = Math.min(res.lines.length - 1, 1 + Math.floor(Math.random() * (res.lines.length - 1)));
      const candidate = res.lines[idx]?.bestMove;
      if (candidate && legal.some((m) => m.uci === candidate)) {
        return {
          uci: candidate,
          engineName: res.engineName,
          isBlunder: idx >= 2,
          evalCp: res.lines[idx]?.scoreCp ?? undefined,
        };
      }
    }
  }

  const bestUci = res.bestMove && legal.some((m) => m.uci === res.bestMove) ? res.bestMove : legal[0].uci;
  return {
    uci: bestUci,
    engineName: res.engineName,
    isBlunder: false,
    evalCp: res.lines[0]?.scoreCp ?? undefined,
  };
}

// Helper exported for tests
export function hasKingsPresent(fen: string): boolean {
  const { board } = parseFen(fen);
  return Boolean(findKing(board, 'w') && findKing(board, 'b'));
}
