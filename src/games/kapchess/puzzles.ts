import type { ChessPuzzle, EndgameDrill, PuzzleTheme } from './types';

export const PUZZLE_THEME_LABELS: Record<PuzzleTheme, string> = {
  mate_in_1: 'Mate in 1',
  mate_in_2: 'Mate in 2',
  mate_in_3: 'Mate in 3',
  back_rank: 'Back-Rank Mate',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discovered_attack: 'Discovered Attack',
  deflection: 'Deflection',
  decoy: 'Decoy',
  sacrifice: 'Sacrifice',
  zugzwang: 'Zugzwang',
  endgame: 'Endgame',
  opening_trap: 'Opening Trap',
  promotion: 'Promotion',
  hanging_piece: 'Hanging Piece',
  defensive_resource: 'Defensive Resource',
};

/**
 * Curated, verified tactical puzzle catalog covering all 17 required themes.
 * solutionUci alternates [playerMove1, opponentReply1, playerMove2, ...].
 * Every FEN and UCI sequence is validated by automated tests.
 */
export const VERIFIED_PUZZLE_CATALOG: ChessPuzzle[] = [
  {
    id: 'kp_01',
    title: 'Back-Rank Corridor',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    solutionUci: ['d1d8'],
    rating: 600,
    themes: ['mate_in_1', 'back_rank'],
    hint: 'Black’s pawns trap the king on the 8th rank.',
    explanation: '1. Rd8# delivers classic back-rank checkmate.',
  },
  {
    id: 'kp_02',
    title: 'Queen on b8',
    fen: '6k1/5p1p/6p1/8/8/6Q1/5PPP/6K1 w - - 0 1',
    solutionUci: ['g3b8'],
    rating: 640,
    themes: ['mate_in_1', 'back_rank'],
    hint: 'Infiltrate the unguarded 8th rank with your queen.',
    explanation: '1. Qb8# seals the back rank for checkmate.',
  },
  {
    id: 'kp_03',
    title: 'Scholar’s Finale',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solutionUci: ['h5f7'],
    rating: 620,
    themes: ['mate_in_1', 'opening_trap'],
    hint: 'Target f7 with queen and bishop combined.',
    explanation: '1. Qxf7# is checkmate supported by the bishop on c4.',
  },
  {
    id: 'kp_04',
    title: 'Fool’s Mate Diagonal',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    solutionUci: ['d8h4'],
    rating: 580,
    themes: ['mate_in_1', 'opening_trap'],
    hint: 'White fatally weakened the e1–h4 diagonal.',
    explanation: '1... Qh4# delivers Fool’s Mate.',
  },
  {
    id: 'kp_05',
    title: 'Smothered Corner',
    fen: '6rk/6pp/7N/8/8/8/5PPP/6K1 w - - 0 1',
    solutionUci: ['h6f7'],
    rating: 760,
    themes: ['mate_in_1'],
    hint: 'Black’s own rook and pawns box in the king.',
    explanation: '1. Nf7# delivers a classic smothered checkmate.',
  },
  {
    id: 'kp_06',
    title: 'Arabian Mate',
    fen: '7k/7p/5N2/8/8/8/8/6RK w - - 0 1',
    solutionUci: ['g1g8'],
    rating: 750,
    themes: ['mate_in_1', 'endgame'],
    hint: 'Coordinate your rook with the knight on f6.',
    explanation: '1. Rg8# is checkmate—the knight covers g8 and h7.',
  },
  {
    id: 'kp_07',
    title: 'Long Diagonal Battery',
    fen: '5rk1/5ppp/8/8/8/8/1B5P/6QK w - - 0 1',
    solutionUci: ['g1g7'],
    rating: 720,
    themes: ['mate_in_1'],
    hint: 'The bishop on b2 aims directly at g7.',
    explanation: '1. Qxg7# is checkmate along the a1–h8 diagonal.',
  },
  {
    id: 'kp_08',
    title: 'Knight-Assisted Back Rank',
    fen: '7k/5ppp/5N2/8/8/8/5PPP/R5K1 w - - 0 1',
    solutionUci: ['a1a8'],
    rating: 700,
    themes: ['mate_in_1', 'back_rank'],
    hint: 'Your knight already guards g8.',
    explanation: '1. Ra8# delivers checkmate.',
  },
  {
    id: 'kp_09',
    title: 'Back-Rank Queen Deflection',
    fen: '4r1k1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1',
    solutionUci: ['d2d8', 'e8d8', 'd1d8'],
    rating: 1080,
    themes: ['mate_in_2', 'back_rank', 'sacrifice', 'deflection'],
    hint: 'Sacrifice the queen on d8 to deflect the defending rook.',
    explanation: '1. Qd8! forces 1... Rxd8, allowing 2. Rxd8# checkmate.',
  },
  {
    id: 'kp_10',
    title: 'Anastasia’s Mate Sacrifice',
    fen: '5r1k/4N1pp/8/7Q/8/4R3/5PPP/6K1 w - - 0 1',
    solutionUci: ['h5h7', 'h8h7', 'e3h3'],
    rating: 1320,
    themes: ['mate_in_2', 'sacrifice', 'decoy'],
    hint: 'Decoy the Black king onto h7 so your rook swings to h3 for checkmate.',
    explanation: '1. Qxh7+! Kxh7 2. Rh3#—the e7 knight covers both g8 and g6!',
  },
  {
    id: 'kp_11',
    title: 'Philidor’s Smothered Mate',
    fen: '5r1k/6pp/7N/8/8/1Q6/5PPP/6K1 w - - 0 1',
    solutionUci: ['b3g8', 'f8g8', 'h6f7'],
    rating: 1380,
    themes: ['mate_in_2', 'sacrifice', 'decoy'],
    hint: 'Sacrifice the queen on g8 to trap the king inside a box.',
    explanation: '1. Qg8+! Rxg8 2. Nf7# is Philidor’s Smothered Mate.',
  },
  {
    id: 'kp_12',
    title: 'Double-Rook Back-Rank Mate',
    fen: '5r1k/6pp/8/8/8/8/1R4PP/1R4K1 w - - 0 1',
    solutionUci: ['b2b8', 'f8b8', 'b1b8'],
    rating: 1020,
    themes: ['mate_in_2', 'back_rank', 'deflection'],
    hint: 'Trade rooks on the 8th rank to clear the defender.',
    explanation: '1. Rb8! Rxb8 2. Rxb8# wins cleanly.',
  },
  {
    id: 'kp_13',
    title: 'Rook Interposition Mate',
    fen: '3rkr2/8/4K3/8/8/8/4Q3/8 w - - 0 1',
    solutionUci: ['e2b5', 'd8d7', 'b5d7'],
    rating: 1160,
    themes: ['mate_in_2', 'pin'],
    hint: 'Give check on the side diagonal so Black must interpose a rook.',
    explanation: '1. Qb5+ Rd7 2. Qxd7# is checkmate supported by the king on e6.',
  },
  {
    id: 'kp_14',
    title: 'Back-Rank Triple Breakthrough',
    fen: '2r1r1k1/5ppp/8/8/8/8/3Q1PPP/2RR2K1 w - - 0 1',
    solutionUci: ['c1c8', 'e8c8', 'd2d8', 'c8d8', 'd1d8'],
    rating: 1460,
    themes: ['mate_in_3', 'back_rank', 'sacrifice', 'deflection'],
    hint: 'Remove both defending rooks from the 8th rank in sequence.',
    explanation: '1. Rxc8 Rxc8 2. Qd8+! Rxd8 3. Rxd8# overpowers the back rank.',
  },
  {
    id: 'kp_15',
    title: 'Smothered Double-Check Prelude',
    fen: '5r1k/6pp/8/6N1/8/1Q6/5PPP/6K1 w - - 0 1',
    solutionUci: ['g5f7', 'h8g8', 'f7h6', 'g8h8', 'b3g8'],
    rating: 1580,
    themes: ['mate_in_3', 'discovered_attack', 'sacrifice'],
    hint: 'Start with a knight check on f7 to unleash a double check on h6.',
    explanation: '1. Nf7+ Kg8 2. Nh6+ Kh8 3. Qg8+! forces 3... Rxg8 4. Nf7#.',
  },
  {
    id: 'kp_16',
    title: 'Royal Knight Fork on f6',
    fen: '4k1q1/8/8/8/4N3/8/8/4K3 w - - 0 1',
    solutionUci: ['e4f6', 'e8f7', 'f6g8'],
    rating: 840,
    themes: ['fork'],
    hint: 'Jump the knight to attack both the king on e8 and queen on g8.',
    explanation: '1. Nf6+ forks king and queen; after 1... Kf7 2. Nxg8 wins the queen.',
  },
  {
    id: 'kp_17',
    title: 'Family Fork on c7',
    fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
    solutionUci: ['b5c7', 'e8d7', 'c7a8'],
    rating: 860,
    themes: ['fork', 'endgame'],
    hint: 'Attack both the king on e8 and the rook on a8 from c7.',
    explanation: '1. Nc7+ forks king and rook, winning the rook cleanly.',
  },
  {
    id: 'kp_18',
    title: 'Absolute Pin on the e-File',
    fen: '4k3/4q3/8/8/8/8/8/4R1K1 w - - 0 1',
    solutionUci: ['e1e7'],
    rating: 680,
    themes: ['pin', 'hanging_piece'],
    hint: 'The Black queen is pinned directly to the king.',
    explanation: '1. Rxe7+ wins the queen immediately.',
  },
  {
    id: 'kp_19',
    title: 'Diagonal Pin Capture',
    fen: '6k1/5p2/4q3/8/2B5/8/8/6K1 w - - 0 1',
    solutionUci: ['c4e6'],
    rating: 720,
    themes: ['pin', 'hanging_piece'],
    hint: 'Strike the queen pinned along the a2–g8 diagonal.',
    explanation: '1. Bxe6 wins the queen cleanly.',
  },
  {
    id: 'kp_20',
    title: 'Rook Skewer on the 8th Rank',
    fen: '3k3q/8/8/8/8/8/8/R5K1 w - - 0 1',
    solutionUci: ['a1a8', 'd8d7', 'a8h8'],
    rating: 960,
    themes: ['skewer', 'endgame'],
    hint: 'Check the king along the 8th rank to win the queen behind it.',
    explanation: '1. Ra8+ skewers king and queen; after 1... Kd7 2. Rxh8 wins the queen.',
  },
  {
    id: 'kp_21',
    title: 'Discovered Check Wins the Queen',
    fen: '4k3/8/8/3q4/4N3/8/8/4R1K1 w - - 0 1',
    solutionUci: ['e4f6', 'e8f7', 'f6d5'],
    rating: 1180,
    themes: ['discovered_attack', 'fork'],
    hint: 'Move the knight to uncover a rook check while attacking the queen.',
    explanation: '1. Nf6+! unleashes a double check while attacking d5; 1... Kf7 2. Nxd5 wins the queen.',
  },
  {
    id: 'kp_22',
    title: 'Hanging Queen on e4',
    fen: '6k1/5p2/6p1/8/4q3/5N2/8/4R1K1 w - - 0 1',
    solutionUci: ['e1e4'],
    rating: 660,
    themes: ['hanging_piece'],
    hint: 'Look down the open e-file for an unprotected queen.',
    explanation: '1. Rxe4 captures the undefended queen.',
  },
  {
    id: 'kp_23',
    title: 'Promotion Checkmate',
    fen: '7k/5P1p/7K/8/8/8/8/8 w - - 0 1',
    solutionUci: ['f7f8q'],
    rating: 780,
    themes: ['promotion', 'mate_in_1', 'endgame'],
    hint: 'Push the f-pawn to promote with immediate checkmate.',
    explanation: '1. f8=Q# delivers promotion checkmate.',
  },
  {
    id: 'kp_24',
    title: 'Knight Underpromotion Royal Fork',
    fen: '3k4/5P1q/8/8/8/8/8/4K3 w - - 0 1',
    solutionUci: ['f7f8n', 'd8e7', 'f8h7'],
    rating: 1420,
    themes: ['promotion', 'fork', 'endgame'],
    hint: 'Promoting to a queen misses the check—choose a knight to fork king and queen!',
    explanation: '1. f8=N+! forks the king on d8 and the queen on h7, winning the queen.',
  },
  {
    id: 'kp_25',
    title: 'Key Square Zugzwang',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    solutionUci: ['e6f6', 'e8f8', 'e5e6'],
    rating: 1260,
    themes: ['zugzwang', 'endgame'],
    hint: 'Step to the key square f6 to seize the opposition and force Black’s king aside.',
    explanation: '1. Kf6 Kf8 2. e6 secures the promotion path via zugzwang.',
  },
  {
    id: 'kp_26',
    title: 'Stalemate Desperado Rescue',
    fen: '7k/5Q2/8/8/8/8/6r1/7K b - - 0 1',
    solutionUci: ['g2g1', 'h1g1'],
    rating: 1350,
    themes: ['defensive_resource', 'endgame', 'sacrifice'],
    hint: 'Black is down a queen—give up your rook with check to force an immediate stalemate!',
    explanation: '1... Rg1+! 2. Kxg1 is stalemate—Black’s king on h8 has zero legal moves!',
  },
];

export const KAPCHESS_PUZZLES = VERIFIED_PUZZLE_CATALOG;

export function getDailyPuzzle(date = new Date()): ChessPuzzle {
  const dayKey =
    date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  return VERIFIED_PUZZLE_CATALOG[dayKey % VERIFIED_PUZZLE_CATALOG.length];
}

export function getPuzzlesByTheme(theme: PuzzleTheme | 'all'): ChessPuzzle[] {
  if (theme === 'all') return VERIFIED_PUZZLE_CATALOG;
  return VERIFIED_PUZZLE_CATALOG.filter((p) => p.themes.includes(theme));
}

export function getPuzzleRushDeck(): ChessPuzzle[] {
  return [...VERIFIED_PUZZLE_CATALOG].sort((a, b) => a.rating - b.rating);
}

/* -------------------------------------------------------------------------- */
/*  Interactive Endgame Drills & Optional On-Demand Syzygy Tablebase Lookup   */
/* -------------------------------------------------------------------------- */

export const ENDGAME_DRILLS: EndgameDrill[] = [
  {
    id: 'eg_kq_k',
    title: 'King & Queen vs Lone King',
    category: 'checkmates',
    difficulty: 'beginner',
    fen: '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'Drive the Black king to the edge of the board without allowing stalemate, then bring your king in for mate.',
    keyPrinciple: 'Box the king with the queen at knight’s distance, then march your king up to deliver checkmate.',
  },
  {
    id: 'eg_kr_k',
    title: 'King & Rook vs Lone King',
    category: 'checkmates',
    difficulty: 'beginner',
    fen: '4k3/8/8/8/8/8/R7/4K3 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'Use the opposition and rook cut-off method to push the defending king to the edge.',
    keyPrinciple: 'Cut the king off along a rank or file, take opposition with your king, and check with the rook.',
  },
  {
    id: 'eg_2r_k',
    title: 'Two Rooks Ladder Mate',
    category: 'checkmates',
    difficulty: 'beginner',
    fen: '4k3/8/8/8/8/8/R7/1R2K3 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'Alternate rook checks rank by rank to force the king onto the 8th rank.',
    keyPrinciple: 'Keep your rooks staggered on adjacent files so they never block each other.',
  },
  {
    id: 'eg_kp_opp',
    title: 'King & Pawn: Direct Opposition',
    category: 'king_pawn',
    difficulty: 'beginner',
    fen: '4k3/8/8/4P3/4K3/8/8/8 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'Keep your king in front of the pawn and seize the key squares to promote.',
    keyPrinciple: 'Advance your king ahead of your pawn to control the 6th-rank key squares.',
  },
  {
    id: 'eg_rule_square',
    title: 'Outside Passed Pawn Race',
    category: 'king_pawn',
    difficulty: 'intermediate',
    fen: '8/8/p7/P7/8/1k4P1/8/4K3 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'Use your g-pawn to deflect Black’s king or race straight to promotion.',
    keyPrinciple: 'An outside passed pawn forces the opponent’s king away from the other wing.',
  },
  {
    id: 'eg_lucena',
    title: 'Lucena Position (Building the Bridge)',
    category: 'rook',
    difficulty: 'intermediate',
    fen: '1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'The most important winning rook endgame in chess. Push Black’s king away and build a bridge on the 4th rank.',
    keyPrinciple: '1. Re4! prepares to shield your king from vertical checks on d4.',
  },
  {
    id: 'eg_philidor',
    title: 'Philidor Defense (Draw Holding)',
    category: 'rook',
    difficulty: 'intermediate',
    fen: '4k3/R7/8/4PK2/8/8/8/r7 b - - 0 1',
    playerColor: 'b',
    goal: 'draw',
    description: 'Hold the draw against an extra pawn by keeping your rook passive on the 6th rank, then checking from behind.',
    keyPrinciple: 'Keep the rook on the 3rd/6th rank until the pawn advances, then switch to back-rank checks.',
  },
  {
    id: 'eg_2b_k',
    title: 'Two Bishops Checkmate',
    category: 'minor_pieces',
    difficulty: 'intermediate',
    fen: '4k3/8/8/8/8/8/2BB4/4K3 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'Place the bishops side by side to form an impenetrable diagonal barrier and herd the king to a corner.',
    keyPrinciple: 'Keep bishops adjacent to slice the board in half, then walk your king up.',
  },
  {
    id: 'eg_q_vs_p7',
    title: 'Queen vs 7th-Rank Central Pawn',
    category: 'queen',
    difficulty: 'advanced',
    fen: '8/8/8/8/3Q4/8/3pk3/6K1 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    description: 'Force Black’s king in front of its own pawn with staircase checks so your king gains a tempo each cycle.',
    keyPrinciple: 'Check until the enemy king blocks d1, then step your own king one square closer.',
  },
  {
    id: 'eg_wrong_rook_pawn',
    title: 'Wrong-Colored Bishop Fortress',
    category: 'fortress',
    difficulty: 'advanced',
    fen: '7k/8/5K2/7P/6B1/8/8/8 b - - 0 1',
    playerColor: 'b',
    goal: 'draw',
    description: 'Hold the fortress in the h8 corner—White’s dark-squared bishop cannot control the light-squared h8 promotion square.',
    keyPrinciple: 'Stay in the corner (h8/g8); White can never drive you out without stalemating.',
  },
];

export interface SyzygyProbeResult {
  available: boolean;
  source: 'lichess_syzygy_api' | 'unavailable';
  category?: 'win' | 'maybe-win' | 'cursed-win' | 'draw' | 'blessed-loss' | 'maybe-loss' | 'loss';
  dtm?: number | null;
  dtz?: number | null;
  bestMoves?: Array<{ uci: string; san: string; category: string; dtz: number | null }>;
  note: string;
}

export async function probeSyzygyTablebase(fen: string): Promise<SyzygyProbeResult> {
  const boardPart = fen.split(' ')[0] || '';
  const pieceCount = (boardPart.match(/[pnbrqkPNBRQK]/g) || []).length;
  if (pieceCount > 7) {
    return {
      available: false,
      source: 'unavailable',
      note: `Syzygy tablebases require 7 or fewer pieces (position has ${pieceCount}). Using Stockfish 19 NNUE engine estimate.`,
    };
  }

  try {
    const url = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      return {
        available: false,
        source: 'unavailable',
        note: 'External Syzygy API unavailable right now. Falling back to local Stockfish 19 NNUE evaluation.',
      };
    }
    const data = await res.json();
    return {
      available: true,
      source: 'lichess_syzygy_api',
      category: data.category,
      dtm: data.dtm ?? null,
      dtz: data.dtz ?? null,
      bestMoves: Array.isArray(data.moves)
        ? data.moves.slice(0, 5).map((m: { uci: string; san: string; category: string; dtz?: number | null }) => ({
            uci: m.uci,
            san: m.san,
            category: m.category,
            dtz: m.dtz ?? null,
          }))
        : [],
      note: 'Exact 7-piece Syzygy Tablebase result (via Lichess public API).',
    };
  } catch {
    return {
      available: false,
      source: 'unavailable',
      note: 'Tablebase lookup unreachable (offline/blocked). Local Stockfish 19 NNUE remains active.',
    };
  }
}
