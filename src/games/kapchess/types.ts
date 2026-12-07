export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type ChessVariantId =
  | 'standard'
  | 'chess960'
  | 'king_of_the_hill'
  | 'three_check'
  | 'atomic'
  | 'antichess'
  | 'horde'
  | 'racing_kings'
  | 'crazyhouse'
  | 'fog_of_war'
  | 'double_chess';

export type RatingCategory =
  | 'bullet'
  | 'blitz'
  | 'rapid'
  | 'classical'
  | 'daily'
  | 'chess960'
  | 'variants'
  | 'puzzles';

export type TimeControlCategory = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily';

export type GameMode = 'online' | 'computer' | 'daily' | 'tournament' | 'club' | 'local';

export type GameStatus =
  | 'waiting'
  | 'active'
  | 'completed'
  | 'aborted';

export type GameTermination =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fivefold_repetition'
  | 'fifty_move_rule'
  | 'seventy_five_move_rule'
  | 'agreement'
  | 'timeout_vs_insufficient'
  | 'abandonment'
  | 'abort'
  | 'variant_win'
  | 'variant_draw';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface TimeControlPreset {
  id: string;
  label: string;
  category: TimeControlCategory;
  initialMs: number;
  incrementMs: number;
  daysPerMove?: number;
}

export interface Glicko2Rating {
  category: RatingCategory;
  rating: number;
  rd: number;
  volatility: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  peakRating: number;
  lowestRating: number;
  provisional: boolean;
  lastUpdatedAt: number;
}

export interface ChessMoveRecord {
  ply: number;
  uci: string;
  san: string;
  from: string;
  to: string;
  piece: PieceType;
  color: PieceColor;
  captured?: PieceType;
  promotion?: PieceType;
  drop?: PieceType;
  fen: string;
  timestampMs: number;
  timeRemainingMs?: number;
  evalCp?: number;
  evalMate?: number | null;
}

export interface CrazyhousePocket {
  w: Record<'p' | 'n' | 'b' | 'r' | 'q', number>;
  b: Record<'p' | 'n' | 'b' | 'r' | 'q', number>;
}

export interface VariantExtraState {
  checksGiven: { w: number; b: number };
  pockets: CrazyhousePocket;
  doubleMovesLeft: number; // for double_chess (1 or 2)
  chess960Index?: number;
  castlingRookFiles?: {
    w: { k: number | null; q: number | null };
    b: { k: number | null; q: number | null };
  };
}

export interface BoardPiece {
  type: PieceType;
  color: PieceColor;
}

export interface VariantMove {
  from: string; // square like 'e2' or drop like '@p'
  to: string;
  piece: PieceType;
  color: PieceColor;
  promotion?: PieceType;
  drop?: PieceType;
  captured?: PieceType;
  uci: string;
  san: string;
  isCastle?: 'k' | 'q';
  isEnPassant?: boolean;
}

export interface KapChessPlayerSummary {
  id: number | null;
  username: string;
  avatar?: string | null;
  rating: number;
  provisional?: boolean;
  isBot?: boolean;
  botId?: string;
  title?: string;
  connected?: boolean;
}

export interface KapChessGameState {
  id: string;
  mode: GameMode;
  variant: ChessVariantId;
  rated: boolean;
  status: GameStatus;
  result: GameResult;
  termination?: GameTermination;
  winner?: PieceColor | null;
  timeControl: TimeControlPreset;
  initialFen: string;
  fen: string;
  turn: PieceColor;
  white: KapChessPlayerSummary;
  black: KapChessPlayerSummary;
  whiteTimeMs: number;
  blackTimeMs: number;
  lastMoveAt: number;
  createdAt: number;
  completedAt?: number | null;
  moves: ChessMoveRecord[];
  variantState: VariantExtraState;
  drawOfferFrom?: PieceColor | null;
  takebackOfferFrom?: PieceColor | null;
  rematchOfferFrom?: PieceColor | null;
  rematchGameId?: string | null;
  spectatorCount: number;
  spectatorDelayMs?: number;
  openingEco?: string;
  openingName?: string;
  tournamentId?: string | null;
  clubMatchId?: string | null;
  visibleSquares?: string[] | null; // populated for fog_of_war viewers
  isMaskedForFog?: boolean;
  pgn?: string;
  whiteRatingDelta?: number | null;
  blackRatingDelta?: number | null;
  chat?: Array<{
    id: string;
    senderId: number | null;
    senderName: string;
    text: string;
    createdAt: number;
  }>;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  nodes?: number;
  nps?: number;
  scoreCp: number | null;
  mate: number | null;
  pv: string[];
  pvSan?: string[];
  bestMove?: string;
}

export interface EngineEvalUpdate {
  fen: string;
  depth: number;
  lines: EngineLine[];
  bestMove?: string;
  ponder?: string;
  engineName: string;
  isFallback?: boolean;
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface ReviewedMove {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  bestMoveUci: string;
  bestMoveSan: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  mateBefore: number | null;
  mateAfter: number | null;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
  accuracy: number;
  classification: MoveClassification;
  coachComment: string;
  pvSan: string[];
  phase: 'opening' | 'middlegame' | 'endgame';
}

export interface GameReviewReport {
  gameId?: string;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteEstimatedElo: number;
  blackEstimatedElo: number;
  whitePhaseAccuracy: { opening: number; middlegame: number; endgame: number };
  blackPhaseAccuracy: { opening: number; middlegame: number; endgame: number };
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  moves: ReviewedMove[];
  keyMoments: ReviewedMove[];
  openingEco: string;
  openingName: string;
  engineName: string;
  depthUsed: number;
}

export type BotDifficultyTier =
  | 'beginner'
  | 'casual'
  | 'club'
  | 'tactical'
  | 'positional'
  | 'master'
  | 'adaptive'
  | 'custom'
  | 'flagship';

export interface BotPersonality {
  id: string;
  name: string;
  title: string;
  elo: number;
  tier: BotDifficultyTier;
  tagline: string;
  styleDescription: string;
  accentColor: string;
  emblem: 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'crown' | 'spark' | 'shield' | 'flame';
  skillLevel: number; // Stockfish UCI Skill Level 0..20
  depth: number;
  movetimeMs: number;
  blunderRate: number; // 0..1 probability of suboptimal human-like move at lower tiers
  contempt: number;
  preferredOpenings: string[];
  isFlagship?: boolean;
  isAdaptive?: boolean;
  isCustom?: boolean;
  lines: {
    greeting: string[];
    goodMove: string[];
    blunder: string[];
    playerGood: string[];
    win: string[];
    loss: string[];
    draw: string[];
  };
}

export type PuzzleTheme =
  | 'mate_in_1'
  | 'mate_in_2'
  | 'mate_in_3'
  | 'back_rank'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'discovered_attack'
  | 'deflection'
  | 'decoy'
  | 'sacrifice'
  | 'zugzwang'
  | 'endgame'
  | 'opening_trap'
  | 'promotion'
  | 'hanging_piece'
  | 'defensive_resource';

export interface ChessPuzzle {
  id: string;
  title: string;
  fen: string;
  solutionUci: string[]; // starts with player's move (or setup already played)
  rating: number;
  themes: PuzzleTheme[];
  hint: string;
  explanation: string;
}

export interface AcademyLessonStep {
  id: string;
  title: string;
  explanation: string;
  fen: string;
  prompt?: string;
  expectedMovesUci?: string[]; // if interactive step
  opponentReplyUci?: string;
  highlightSquares?: string[];
  arrows?: Array<{ from: string; to: string; color?: string }>;
  hint?: string;
}

export interface AcademyLesson {
  id: string;
  track: 'beginner' | 'intermediate' | 'advanced';
  order: number;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  concepts: string[];
  steps: AcademyLessonStep[];
}

export interface OpeningEntry {
  eco: string;
  name: string;
  movesSan: string[];
  fen: string;
  family: string;
  ideas: string;
  trap?: string;
  forColor: PieceColor;
}

export interface EndgameDrill {
  id: string;
  title: string;
  category: 'checkmates' | 'king_pawn' | 'rook' | 'minor_pieces' | 'queen' | 'fortress';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  fen: string;
  playerColor: PieceColor;
  goal: 'win' | 'draw';
  description: string;
  keyPrinciple: string;
}

export type BoardThemeId = 'classic_green' | 'walnut' | 'slate' | 'midnight' | 'sand' | 'emerald';
export type PieceStyleId = 'classic' | 'neo' | 'wood' | 'minimal';

export interface KapChessSettings {
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  soundEnabled: boolean;
  soundVolume: number;
  showCoordinates: boolean;
  highlightLegalMoves: boolean;
  highlightLastMove: boolean;
  enablePremoves: boolean;
  autoQueen: boolean;
  confirmMove: boolean;
  animationSpeed: 'fast' | 'normal' | 'none';
  view3D: boolean;
  focusMode: boolean;
  showCapturedMaterial: boolean;
  showEvalBarInAnalysis: boolean;
  engineDepth: number;
  engineMultiPv: number;
  zenMode: boolean;
}

export const DEFAULT_KAPCHESS_SETTINGS: KapChessSettings = {
  boardTheme: 'classic_green',
  pieceStyle: 'neo',
  soundEnabled: true,
  soundVolume: 0.7,
  showCoordinates: true,
  highlightLegalMoves: true,
  highlightLastMove: true,
  enablePremoves: true,
  autoQueen: false,
  confirmMove: false,
  animationSpeed: 'normal',
  view3D: false,
  focusMode: false,
  showCapturedMaterial: true,
  showEvalBarInAnalysis: true,
  engineDepth: 16,
  engineMultiPv: 3,
  zenMode: false,
};

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  { id: 'bullet_1_0', label: '1+0', category: 'bullet', initialMs: 60_000, incrementMs: 0 },
  { id: 'bullet_1_1', label: '1+1', category: 'bullet', initialMs: 60_000, incrementMs: 1_000 },
  { id: 'bullet_2_1', label: '2+1', category: 'bullet', initialMs: 120_000, incrementMs: 1_000 },
  { id: 'blitz_3_0', label: '3+0', category: 'blitz', initialMs: 180_000, incrementMs: 0 },
  { id: 'blitz_3_2', label: '3+2', category: 'blitz', initialMs: 180_000, incrementMs: 2_000 },
  { id: 'blitz_5_0', label: '5+0', category: 'blitz', initialMs: 300_000, incrementMs: 0 },
  { id: 'blitz_5_3', label: '5+3', category: 'blitz', initialMs: 300_000, incrementMs: 3_000 },
  { id: 'rapid_10_0', label: '10+0', category: 'rapid', initialMs: 600_000, incrementMs: 0 },
  { id: 'rapid_10_5', label: '10+5', category: 'rapid', initialMs: 600_000, incrementMs: 5_000 },
  { id: 'rapid_15_10', label: '15+10', category: 'rapid', initialMs: 900_000, incrementMs: 10_000 },
  { id: 'rapid_20_0', label: '20+0', category: 'rapid', initialMs: 1_200_000, incrementMs: 0 },
  { id: 'rapid_30_0', label: '30+0', category: 'rapid', initialMs: 1_800_000, incrementMs: 0 },
  { id: 'classical_45_0', label: '45+0', category: 'classical', initialMs: 2_700_000, incrementMs: 0 },
  { id: 'classical_60_0', label: '60+0', category: 'classical', initialMs: 3_600_000, incrementMs: 0 },
  { id: 'daily_1d', label: '1 Day', category: 'daily', initialMs: 86_400_000, incrementMs: 0, daysPerMove: 1 },
  { id: 'daily_2d', label: '2 Days', category: 'daily', initialMs: 172_800_000, incrementMs: 0, daysPerMove: 2 },
  { id: 'daily_3d', label: '3 Days', category: 'daily', initialMs: 259_200_000, incrementMs: 0, daysPerMove: 3 },
  { id: 'daily_7d', label: '7 Days', category: 'daily', initialMs: 604_800_000, incrementMs: 0, daysPerMove: 7 },
  { id: 'daily_14d', label: '14 Days', category: 'daily', initialMs: 1_209_600_000, incrementMs: 0, daysPerMove: 14 },
];

export function classifyTimeControl(initialMs: number, incrementMs: number, daysPerMove?: number): TimeControlCategory {
  if (daysPerMove && daysPerMove > 0) return 'daily';
  const estimatedSeconds = initialMs / 1000 + 40 * (incrementMs / 1000);
  if (estimatedSeconds < 180) return 'bullet';
  if (estimatedSeconds < 600) return 'blitz';
  if (estimatedSeconds < 2400) return 'rapid';
  return 'classical';
}

export function getRatingCategoryForGame(variant: ChessVariantId, tc: TimeControlPreset): RatingCategory {
  if (variant === 'chess960') return 'chess960';
  if (variant !== 'standard') return 'variants';
  return tc.category;
}

export interface VariantMeta {
  id: ChessVariantId;
  name: string;
  shortName: string;
  tagline: string;
  rulesSummary: string;
  stockfishNative: boolean;
  isFeatured?: boolean;
}

export const CHESS_VARIANTS: VariantMeta[] = [
  {
    id: 'standard',
    name: 'Standard Chess',
    shortName: 'Standard',
    tagline: 'Classical FIDE rules with online time controls.',
    rulesSummary: 'Checkmate the opponent king. Full castling, en passant, promotions, repetition, and 50/75-move rules.',
    stockfishNative: true,
    isFeatured: true,
  },
  {
    id: 'chess960',
    name: 'Chess960 (Fischer Random)',
    shortName: 'Chess960',
    tagline: '960 randomized back-rank starting positions.',
    rulesSummary: 'Bishops start on opposite colors, king between rooks. Castling moves king & rook to standard c/g & d/f target squares.',
    stockfishNative: true,
    isFeatured: true,
  },
  {
    id: 'king_of_the_hill',
    name: 'King of the Hill',
    shortName: 'KotH',
    tagline: 'Bring your king to the center four squares to win.',
    rulesSummary: 'All standard rules apply, plus legally moving your king onto d4, d5, e4, or e5 immediately wins the game.',
    stockfishNative: false,
  },
  {
    id: 'three_check',
    name: 'Three-Check',
    shortName: '3-Check',
    tagline: 'Deliver three checks to claim victory.',
    rulesSummary: 'Checkmate still wins, or deliver 3 total checks to your opponent king across the game.',
    stockfishNative: false,
  },
  {
    id: 'atomic',
    name: 'Atomic Chess',
    shortName: 'Atomic',
    tagline: 'Every capture triggers a 3×3 explosion.',
    rulesSummary: 'Captures destroy the capturing piece, captured piece, and all adjacent non-pawn pieces. Kings cannot touch or self-explode.',
    stockfishNative: false,
  },
  {
    id: 'antichess',
    name: 'Antichess (Giveaway)',
    shortName: 'Antichess',
    tagline: 'Lose all your pieces or get stalemated to win.',
    rulesSummary: 'Captures are mandatory! Kings have no royal status and can be captured; castling is disabled; pawns can promote to king.',
    stockfishNative: false,
  },
  {
    id: 'horde',
    name: 'Horde Chess',
    shortName: 'Horde',
    tagline: '36 White pawns vs a standard Black army.',
    rulesSummary: 'White wins by checkmating Black. Black wins by capturing every single piece of White’s horde.',
    stockfishNative: false,
  },
  {
    id: 'racing_kings',
    name: 'Racing Kings',
    shortName: 'Racing Kings',
    tagline: 'Race your king to the 8th rank with zero checks.',
    rulesSummary: 'Checks are illegal! First king to reach the 8th rank wins (Black gets one equalizing reply if White arrives first).',
    stockfishNative: false,
  },
  {
    id: 'crazyhouse',
    name: 'Crazyhouse',
    shortName: 'Crazyhouse',
    tagline: 'Captured enemy pieces join your reserve to drop.',
    rulesSummary: 'Capture a piece to add it to your pocket and drop it onto any empty square on a future turn (pawns cannot drop on rank 1 or 8).',
    stockfishNative: false,
  },
  {
    id: 'fog_of_war',
    name: 'Fog of War',
    shortName: 'Fog of War',
    tagline: 'Only see squares your pieces occupy or can legally reach.',
    rulesSummary: 'Server-enforced visibility hides unseen opponent pieces. Win by capturing the enemy king directly.',
    stockfishNative: false,
  },
  {
    id: 'double_chess',
    name: 'Double Chess',
    shortName: 'Double',
    tagline: 'Play two consecutive moves per turn after move 1.',
    rulesSummary: 'White makes 1 move on turn 1; afterward each side makes 2 moves per turn (checking immediately ends the turn).',
    stockfishNative: false,
  },
];

export type KapChessSection =
  | 'home'
  | 'play'
  | 'computer'
  | 'puzzles'
  | 'learn'
  | 'analysis'
  | 'review'
  | 'openings'
  | 'endgames'
  | 'leaderboards'
  | 'tournaments'
  | 'leagues'
  | 'clubs'
  | 'watch'
  | 'friends'
  | 'archive'
  | 'profile'
  | 'settings';

export interface KapChessAchievement {
  id: string;
  title: string;
  description: string;
  category: 'play' | 'tactics' | 'mastery' | 'community' | 'bots';
  icon: 'crown' | 'flame' | 'bolt' | 'shield' | 'book' | 'trophy' | 'star' | 'target';
  unlockedAt?: number | null;
  progress?: number;
  target?: number;
}
