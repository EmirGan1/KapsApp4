import type { Client } from '@libsql/client';
import type { Express, Request, Response } from 'express';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import crypto from 'crypto';
import {
  CHESS_VARIANTS,
  DEFAULT_KAPCHESS_SETTINGS,
  TIME_CONTROL_PRESETS,
  getRatingCategoryForGame,
  type ChessMoveRecord,
  type ChessVariantId,
  type GameMode,
  type GameResult,
  type GameTermination,
  type Glicko2Rating,
  type KapChessAchievement,
  type KapChessGameState,
  type PieceColor,
  type RatingCategory,
  type TimeControlPreset,
  type VariantExtraState,
} from '../../games/kapchess/types';
import {
  calculateMatchRatingUpdate,
  createDefaultRating,
  isProvisional,
  updateGlicko2,
} from '../../games/kapchess/glicko2';
import {
  applyMove,
  generatePgn,
  getInitialFenForVariant,
  hasInsufficientMaterialForTimeout,
  maskFenForFog,
  STANDARD_START_FEN,
} from '../../games/kapchess/rules';
import { detectOpening } from '../../games/kapchess/openings';
import { VERIFIED_PUZZLE_CATALOG } from '../../games/kapchess/puzzles';
import { initKapChessSchema } from './schema';
import {
  applyTournamentResult,
  generateArenaPairings,
  generateKnockoutRound,
  generateRoundRobinRound,
  generateSwissRound,
  recomputeTieBreaks,
  sortStandings,
  type TournamentFormat,
  type TournamentPairing,
  type TournamentPlayer,
} from './tournaments';

export interface KapsAuthUser {
  id: number;
  username: string;
  avatar?: string | null;
  is_admin?: number;
}

export interface KapChessDependencies {
  client: Client;
  io: SocketIOServer;
  authenticateToken: (req: Request) => Promise<KapsAuthUser | null>;
  onlineUsers: Map<number, string>;
}

function onlineClock(payload: any): TimeControlPreset | undefined {
  if (payload?.timeControlId !== 'custom') return TIME_CONTROL_PRESETS.find(t=>t.id===(payload?.timeControlId ?? 'blitz_5_0'));
  const initialMs=Number(payload.customInitialMs), incrementMs=Number(payload.customIncrementMs??0);
  if (!Number.isSafeInteger(initialMs)||!Number.isSafeInteger(incrementMs)||initialMs<30000||initialMs>7200000||incrementMs<0||incrementMs>180000) return;
  return TIME_CONTROL_PRESETS.find(t=>t.initialMs===initialMs && t.incrementMs===incrementMs) ?? {
    id:`custom_${initialMs}_${incrementMs}`, initialMs, incrementMs,
    label:`${initialMs/60000}+${incrementMs/1000}`,
    category:initialMs<180000?'bullet':initialMs<600000?'blitz':initialMs<2400000?'rapid':'classical'
  };
}

interface QueueEntry {
  userId: number;
  username: string;
  avatar: string | null;
  socketId: string;
  variant: ChessVariantId;
  timeControl: TimeControlPreset;
  rated: boolean;
  rating: number;
  joinedAt: number;
}

interface ActiveGameRuntime {
  state: KapChessGameState;
  fenHistory: string[];
  lastClockTickMs: number;
  spectatorSockets: Set<string>;
}

interface PuzzleBattleRoom {
  id: string;
  puzzles: typeof VERIFIED_PUZZLE_CATALOG;
  durationMs: number;
  startedAt: number;
  endsAt: number;
  status: 'active' | 'completed';
  players: Record<number, {
    userId: number;
    username: string;
    score: number;
    strikes: number;
    puzzleIndex: number;
    stepIndex: number;
    finished: boolean;
  }>;
  winnerId?: number | null;
}

export const KAPCHESS_ACHIEVEMENT_DEFS: Omit<KapChessAchievement, 'unlockedAt' | 'progress'>[] = [
  { id: 'first_game', title: 'First Move', description: 'Complete your first game on KapChess.', category: 'play', icon: 'star', target: 1 },
  { id: 'first_win', title: 'First Victory', description: 'Win a chess game against a human or bot.', category: 'play', icon: 'trophy', target: 1 },
  { id: 'games_10', title: 'Club Regular', description: 'Complete 10 games on KapChess.', category: 'play', icon: 'shield', target: 10 },
  { id: 'beat_kapstreme', title: 'Slayer of Kapstreme', description: 'Defeat or draw flagship Kapstreme (Stockfish 19 NNUE).', category: 'bots', icon: 'crown', target: 1 },
  { id: 'puzzle_10', title: 'Tactical Eye', description: 'Solve 10 tactical puzzles.', category: 'tactics', icon: 'target', target: 10 },
  { id: 'rush_10', title: 'Speed Tactician', description: 'Reach a score of 10 or more in Puzzle Rush.', category: 'tactics', icon: 'bolt', target: 10 },
  { id: 'academy_3', title: 'Academy Scholar', description: 'Complete 3 lessons in KapChess Academy.', category: 'mastery', icon: 'book', target: 3 },
  { id: 'variant_explorer', title: 'Variant Pioneer', description: 'Complete a game in any Chess Variant.', category: 'play', icon: 'flame', target: 1 },
  { id: 'club_member', title: 'Community Spirit', description: 'Create or join a KapChess Club.', category: 'community', icon: 'shield', target: 1 },
  { id: 'tournament_player', title: 'Arena Competitor', description: 'Join a KapChess Tournament.', category: 'community', icon: 'trophy', target: 1 },
];

export const LEAGUE_DIVISIONS = [
  { name: 'Bronze', minPoints: 0, accent: '#b45309' },
  { name: 'Silver', minPoints: 100, accent: '#94a3b8' },
  { name: 'Gold', minPoints: 250, accent: '#eab308' },
  { name: 'Platinum', minPoints: 450, accent: '#06b6d4' },
  { name: 'Diamond', minPoints: 700, accent: '#6366f1' },
  { name: 'Master', minPoints: 1000, accent: '#ec4899' },
  { name: 'Grandmaster', minPoints: 1400, accent: '#f97316' },
  { name: 'Kapstreme', minPoints: 2000, accent: '#ef4444' },
];

function getWeekKey(now = Date.now()): string {
  const d = new Date(now);
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getUTCDay() + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function getLeagueDivisionForPoints(points: number): string {
  let div = LEAGUE_DIVISIONS[0].name;
  for (const d of LEAGUE_DIVISIONS) {
    if (points >= d.minPoints) div = d.name;
  }
  return div;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class KapChessServerManager {
  private deps: KapChessDependencies;
  private activeGames = new Map<string, ActiveGameRuntime>();
  private matching = false;
  private reserved = new Set<number>();
  private live(id:number) {
    return Array.from(this.activeGames.values()).some(({state:g})=>g.status==='active'&&(g.white.id===id||g.black.id===id));
  }
  private queue = new Map<number, QueueEntry>();
  private puzzleBattleQueue: Array<{ userId: number; username: string; socketId: string; joinedAt: number }> = [];
  private puzzleBattles = new Map<string, PuzzleBattleRoom>();
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private matchmakerTimer: ReturnType<typeof setInterval> | null = null;
  private initialized = false;

  constructor(deps: KapChessDependencies) {
    this.deps = deps;
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    await initKapChessSchema(this.deps.client);
    this.initialized = true;

    // Clock & timeout sweeper every 500ms
    this.clockTimer = setInterval(() => {
      this.sweepClocks().catch(() => {});
      this.sweepPuzzleBattles();
    }, 500);

    // Expanding-window matchmaker every 1500ms
    this.matchmakerTimer = setInterval(() => {
      this.runMatchmakingPass().catch(() => {});
    }, 1500);
  }

  public dispose(): void {
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.matchmakerTimer) clearInterval(this.matchmakerTimer);
  }

  /* ------------------------------------------------------------------------ */
  /*  Database Helpers (Strictly Parameterized Queries)                       */
  /* ------------------------------------------------------------------------ */

  private async ensureProfile(userId: number): Promise<void> {
    const now = Date.now();
    const week = getWeekKey(now);
    await this.deps.client.execute({
      sql: `INSERT OR IGNORE INTO kapchess_profiles (user_id, settings_json, league_division, league_points, league_week_key, updated_at)
            VALUES (?, ?, 'Bronze', 0, ?, ?)`,
      args: [userId, JSON.stringify(DEFAULT_KAPCHESS_SETTINGS), week, now],
    });
  }

  public async getUserRating(userId: number, category: RatingCategory): Promise<Glicko2Rating> {
    const res = await this.deps.client.execute({
      sql: `SELECT * FROM kapchess_ratings WHERE user_id = ? AND category = ?`,
      args: [userId, category],
    });
    if (res.rows.length === 0) {
      const def = createDefaultRating(category);
      await this.deps.client.execute({
        sql: `INSERT OR IGNORE INTO kapchess_ratings
              (user_id, category, rating, rd, volatility, games_played, wins, losses, draws, peak_rating, lowest_rating, last_updated_at)
              VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?)`,
        args: [userId, category, def.rating, def.rd, def.volatility, def.peakRating, def.lowestRating, def.lastUpdatedAt],
      });
      return def;
    }
    const r = res.rows[0];
    const gp = Number(r.games_played ?? 0);
    const rd = Number(r.rd ?? 350);
    return {
      category,
      rating: Number(r.rating ?? 1200),
      rd,
      volatility: Number(r.volatility ?? 0.06),
      gamesPlayed: gp,
      wins: Number(r.wins ?? 0),
      losses: Number(r.losses ?? 0),
      draws: Number(r.draws ?? 0),
      peakRating: Number(r.peak_rating ?? 1200),
      lowestRating: Number(r.lowest_rating ?? 1200),
      provisional: isProvisional(gp, rd),
      lastUpdatedAt: Number(r.last_updated_at ?? Date.now()),
    };
  }

  private async saveUserRating(userId: number, rating: Glicko2Rating, delta: number, gameId?: string): Promise<void> {
    await this.deps.client.execute({
      sql: `INSERT INTO kapchess_ratings
            (user_id, category, rating, rd, volatility, games_played, wins, losses, draws, peak_rating, lowest_rating, last_updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, category) DO UPDATE SET
              rating = excluded.rating,
              rd = excluded.rd,
              volatility = excluded.volatility,
              games_played = excluded.games_played,
              wins = excluded.wins,
              losses = excluded.losses,
              draws = excluded.draws,
              peak_rating = excluded.peak_rating,
              lowest_rating = excluded.lowest_rating,
              last_updated_at = excluded.last_updated_at`,
      args: [
        userId,
        rating.category,
        rating.rating,
        rating.rd,
        rating.volatility,
        rating.gamesPlayed,
        rating.wins,
        rating.losses,
        rating.draws,
        rating.peakRating,
        rating.lowestRating,
        rating.lastUpdatedAt,
      ],
    });

    await this.deps.client.execute({
      sql: `INSERT INTO kapchess_rating_history (user_id, category, rating, delta, game_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [userId, rating.category, rating.rating, delta, gameId ?? null, Date.now()],
    });
  }

  public async getAllUserRatings(userId: number): Promise<Record<RatingCategory, Glicko2Rating>> {
    const categories: RatingCategory[] = [
      'bullet', 'blitz', 'rapid', 'classical', 'daily', 'chess960', 'variants', 'puzzles',
    ];
    const res = await this.deps.client.execute({
      sql: `SELECT * FROM kapchess_ratings WHERE user_id = ?`,
      args: [userId],
    });
    const out = {} as Record<RatingCategory, Glicko2Rating>;
    for (const c of categories) out[c] = createDefaultRating(c);
    for (const r of res.rows) {
      const cat = String(r.category) as RatingCategory;
      if (!categories.includes(cat)) continue;
      const gp = Number(r.games_played ?? 0);
      const rd = Number(r.rd ?? 350);
      out[cat] = {
        category: cat,
        rating: Number(r.rating ?? 1200),
        rd,
        volatility: Number(r.volatility ?? 0.06),
        gamesPlayed: gp,
        wins: Number(r.wins ?? 0),
        losses: Number(r.losses ?? 0),
        draws: Number(r.draws ?? 0),
        peakRating: Number(r.peak_rating ?? 1200),
        lowestRating: Number(r.lowest_rating ?? 1200),
        provisional: isProvisional(gp, rd),
        lastUpdatedAt: Number(r.last_updated_at ?? Date.now()),
      };
    }
    return out;
  }

  private async unlockAchievement(userId: number, achievementId: string): Promise<boolean> {
    const res = await this.deps.client.execute({
      sql: `INSERT OR IGNORE INTO kapchess_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)`,
      args: [userId, achievementId, Date.now()],
    });
    const newlyUnlocked = (res.rowsAffected ?? 0) > 0;
    if (newlyUnlocked) {
      const def = KAPCHESS_ACHIEVEMENT_DEFS.find((a) => a.id === achievementId);
      const sockId = this.deps.onlineUsers.get(userId);
      if (sockId && def) {
        this.deps.io.to(sockId).emit('kapchess:achievement_unlocked', {
          ...def,
          unlockedAt: Date.now(),
        });
      }
    }
    return newlyUnlocked;
  }

  private async awardLeaguePoints(userId: number, points: number): Promise<void> {
    if (points <= 0) return;
    await this.ensureProfile(userId);
    const week = getWeekKey();
    const res = await this.deps.client.execute({
      sql: `SELECT league_points, league_week_key FROM kapchess_profiles WHERE user_id = ?`,
      args: [userId],
    });
    const row = res.rows[0];
    const currentWeek = String(row?.league_week_key ?? '');
    const basePts = currentWeek === week ? Number(row?.league_points ?? 0) : 0;
    const nextPts = basePts + points;
    const nextDiv = getLeagueDivisionForPoints(nextPts);

    await this.deps.client.execute({
      sql: `UPDATE kapchess_profiles SET league_points = ?, league_division = ?, league_week_key = ?, updated_at = ? WHERE user_id = ?`,
      args: [nextPts, nextDiv, week, Date.now(), userId],
    });
  }

  private async persistGame(state: KapChessGameState): Promise<void> {
    const category = getRatingCategoryForGame(state.variant, state.timeControl);
    await this.deps.client.execute({
      sql: `INSERT INTO kapchess_games (
              id, mode, variant, rated, status, result, termination, winner,
              time_control_json, category, initial_fen, final_fen,
              white_id, white_name, white_rating, white_is_bot, white_bot_id,
              black_id, black_name, black_rating, black_is_bot, black_bot_id,
              white_time_ms, black_time_ms, moves_json, variant_state_json,
              opening_eco, opening_name, pgn, white_rating_delta, black_rating_delta,
              tournament_id, club_match_id, created_at, last_move_at, completed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              status = excluded.status,
              result = excluded.result,
              termination = excluded.termination,
              winner = excluded.winner,
              final_fen = excluded.final_fen,
              white_time_ms = excluded.white_time_ms,
              black_time_ms = excluded.black_time_ms,
              moves_json = excluded.moves_json,
              variant_state_json = excluded.variant_state_json,
              opening_eco = excluded.opening_eco,
              opening_name = excluded.opening_name,
              pgn = excluded.pgn,
              white_rating_delta = excluded.white_rating_delta,
              black_rating_delta = excluded.black_rating_delta,
              last_move_at = excluded.last_move_at,
              completed_at = excluded.completed_at`,
      args: [
        state.id,
        state.mode,
        state.variant,
        state.rated ? 1 : 0,
        state.status,
        state.result,
        state.termination ?? null,
        state.winner ?? null,
        JSON.stringify(state.timeControl),
        category,
        state.initialFen,
        state.fen,
        state.white.id,
        state.white.username,
        state.white.rating,
        state.white.isBot ? 1 : 0,
        state.white.botId ?? null,
        state.black.id,
        state.black.username,
        state.black.rating,
        state.black.isBot ? 1 : 0,
        state.black.botId ?? null,
        Math.max(0, Math.round(state.whiteTimeMs)),
        Math.max(0, Math.round(state.blackTimeMs)),
        JSON.stringify(state.moves),
        JSON.stringify(state.variantState),
        state.openingEco ?? 'A00',
        state.openingName ?? 'Unclassified Opening',
        state.pgn ?? '',
        state.whiteRatingDelta ?? null,
        state.blackRatingDelta ?? null,
        state.tournamentId ?? null,
        state.clubMatchId ?? null,
        state.createdAt,
        state.lastMoveAt,
        state.completedAt ?? null,
      ],
    });
  }

  private rowToGameState(r: Record<string, unknown>): KapChessGameState {
    const tc = safeJsonParse<TimeControlPreset>(r.time_control_json, TIME_CONTROL_PRESETS[3]);
    const moves = safeJsonParse<ChessMoveRecord[]>(r.moves_json, []);
    const variantState = safeJsonParse<VariantExtraState>(r.variant_state_json, {
      checksGiven: { w: 0, b: 0 },
      pockets: { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } },
      doubleMovesLeft: 1,
    });
    const fen = String(r.final_fen || STANDARD_START_FEN);
    const turn: PieceColor = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
    return {
      id: String(r.id),
      mode: String(r.mode) as GameMode,
      variant: String(r.variant) as ChessVariantId,
      rated: Number(r.rated) === 1,
      status: String(r.status) as KapChessGameState['status'],
      result: String(r.result) as GameResult,
      termination: r.termination ? (String(r.termination) as GameTermination) : undefined,
      winner: r.winner ? (String(r.winner) as PieceColor) : null,
      timeControl: tc,
      initialFen: String(r.initial_fen || STANDARD_START_FEN),
      fen,
      turn,
      white: {
        id: r.white_id !== null && r.white_id !== undefined ? Number(r.white_id) : null,
        username: String(r.white_name),
        rating: Number(r.white_rating ?? 1200),
        isBot: Number(r.white_is_bot) === 1,
        botId: r.white_bot_id ? String(r.white_bot_id) : undefined,
      },
      black: {
        id: r.black_id !== null && r.black_id !== undefined ? Number(r.black_id) : null,
        username: String(r.black_name),
        rating: Number(r.black_rating ?? 1200),
        isBot: Number(r.black_is_bot) === 1,
        botId: r.black_bot_id ? String(r.black_bot_id) : undefined,
      },
      whiteTimeMs: Number(r.white_time_ms ?? tc.initialMs),
      blackTimeMs: Number(r.black_time_ms ?? tc.initialMs),
      lastMoveAt: Number(r.last_move_at ?? r.created_at ?? Date.now()),
      createdAt: Number(r.created_at ?? Date.now()),
      completedAt: r.completed_at ? Number(r.completed_at) : null,
      moves,
      variantState,
      spectatorCount: 0,
      openingEco: String(r.opening_eco ?? 'A00'),
      openingName: String(r.opening_name ?? 'Unclassified Opening'),
      tournamentId: r.tournament_id ? String(r.tournament_id) : null,
      clubMatchId: r.club_match_id ? String(r.club_match_id) : null,
      pgn: String(r.pgn ?? ''),
      whiteRatingDelta: r.white_rating_delta !== null && r.white_rating_delta !== undefined ? Number(r.white_rating_delta) : null,
      blackRatingDelta: r.black_rating_delta !== null && r.black_rating_delta !== undefined ? Number(r.black_rating_delta) : null,
    };
  }

  /* ------------------------------------------------------------------------ */
  /*  Fog of War Server-Side Masking & Viewer Serialization                   */
  /* ------------------------------------------------------------------------ */

  public serializeGameForViewer(game: KapChessGameState, viewerUserId: number | null): KapChessGameState {
    // Compute live elapsed clock display without mutating base state
    const clone: KapChessGameState = {
      ...game,
      white: {
        ...game.white,
        connected: game.white.id ? this.deps.onlineUsers.has(game.white.id) : true,
      },
      black: {
        ...game.black,
        connected: game.black.id ? this.deps.onlineUsers.has(game.black.id) : true,
      },
    };

    if (clone.status === 'active' && clone.mode !== 'daily' && clone.moves.length >= 2) {
      const elapsed = Math.max(0, Date.now() - clone.lastMoveAt);
      clone.lastMoveAt = Date.now();
      if (clone.turn === 'w') clone.whiteTimeMs = Math.max(0, clone.whiteTimeMs - elapsed);
      else clone.blackTimeMs = Math.max(0, clone.blackTimeMs - elapsed);
    }

    // Strict server-side Fog of War masking while game is active!
    if (clone.variant === 'fog_of_war' && clone.status === 'active') {
      const isWhite = viewerUserId !== null && clone.white.id === viewerUserId;
      const isBlack = viewerUserId !== null && clone.black.id === viewerUserId;
      if (isWhite || isBlack) {
        const viewerColor: PieceColor = isWhite ? 'w' : 'b';
        const { maskedFen, visibleSquares } = maskFenForFog(clone.fen, viewerColor);
        return {
          ...clone,
          fen: maskedFen,
          visibleSquares,
          isMaskedForFog: true,
          // Hide move history SAN/FEN details that would leak enemy piece locations in fog
          moves: clone.moves.map((m) =>
            m.color === viewerColor
              ? { ...m, fen: maskedFen }
              : { ...m, from: '??', to: '??', san: '?', uci: '????', fen: maskedFen }
          ),
        };
      } else {
        // Spectators of active fog_of_war see White's fog perspective by default (never leaking hidden enemy positions to alt-accounts!)
        const { maskedFen, visibleSquares } = maskFenForFog(clone.fen, 'w');
        return {
          ...clone,
          fen: maskedFen,
          visibleSquares,
          isMaskedForFog: true,
        };
      }
    }

    return clone;
  }

  private broadcastGameState(gameId: string, rt = this.activeGames.get(gameId)): void {
    if (!rt) return;

    const roomSockets = this.deps.io.sockets.adapter.rooms.get(`kapchess:game:${gameId}`);
    if (!roomSockets) return;

    for (const socketId of roomSockets) {
      const sock = this.deps.io.sockets.sockets.get(socketId);
      if (!sock) continue;
      const viewerId: number | null = sock.data?.user?.id ?? null;
      const payload = this.serializeGameForViewer(rt.state, viewerId);
      sock.emit('kapchess:game_state', payload);
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  Game Creation, Server-Authoritative Moves, Clocks & Completion          */
  /* ------------------------------------------------------------------------ */

  public async createOnlineGame(params: {
    white: { id: number; username: string; avatar?: string | null };
    black: { id: number; username: string; avatar?: string | null };
    variant: ChessVariantId;
    timeControl: TimeControlPreset;
    rated: boolean;
    mode?: GameMode;
    tournamentId?: string | null;
    clubMatchId?: string | null;
  }): Promise<KapChessGameState> {
    const category = getRatingCategoryForGame(params.variant, params.timeControl);
    const [wRating, bRating] = await Promise.all([
      this.getUserRating(params.white.id, category),
      this.getUserRating(params.black.id, category),
    ]);

    const { fen, variantState } = getInitialFenForVariant(params.variant);
    const now = Date.now();
    const id = `kc_${crypto.randomBytes(6).toString('hex')}`;
    const mode: GameMode = params.mode ?? (params.timeControl.category === 'daily' ? 'daily' : 'online');

    const state: KapChessGameState = {
      id,
      mode,
      variant: params.variant,
      rated: params.rated,
      status: 'active',
      result: '*',
      timeControl: params.timeControl,
      initialFen: fen,
      fen,
      turn: 'w',
      white: {
        id: params.white.id,
        username: params.white.username,
        avatar: params.white.avatar ?? null,
        rating: wRating.rating,
        provisional: wRating.provisional,
        connected: this.deps.onlineUsers.has(params.white.id),
      },
      black: {
        id: params.black.id,
        username: params.black.username,
        avatar: params.black.avatar ?? null,
        rating: bRating.rating,
        provisional: bRating.provisional,
        connected: this.deps.onlineUsers.has(params.black.id),
      },
      whiteTimeMs: params.timeControl.initialMs,
      blackTimeMs: params.timeControl.initialMs,
      lastMoveAt: now,
      createdAt: now,
      moves: [],
      variantState,
      drawOfferFrom: null,
      takebackOfferFrom: null,
      rematchOfferFrom: null,
      spectatorCount: 0,
      openingEco: 'A00',
      openingName: 'Starting Position',
      tournamentId: params.tournamentId ?? null,
      clubMatchId: params.clubMatchId ?? null,
      chat: [],
    };

    await this.persistGame(state);
    if (mode !== 'daily') {
      this.activeGames.set(id, {
        state,
        fenHistory: [fen],
        lastClockTickMs: now,
        spectatorSockets: new Set(),
      });
    }

    for (const playerId of [params.white.id, params.black.id]) {
      const room = this.deps.io.in(`kapchess:user:${playerId}`);
      room.socketsJoin(`kapchess:game:${id}`);
      room.emit('kapchess:match_found', this.serializeGameForViewer(state, playerId));
    }

    return state;
  }

  public async handlePlayerMove(
    gameId: string,
    userId: number,
    moveInput: { from?: string; to?: string; promotion?: string; drop?: string; uci?: string; clientLatencyMs?: number }
  ): Promise<{ ok: boolean; error?: string; game?: KapChessGameState }> {
    let rt = this.activeGames.get(gameId);

    // Load Daily game from DB if not in active live RAM map
    if (!rt) {
      const dbRes = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_games WHERE id = ?`,
        args: [gameId],
      });
      if (dbRes.rows.length === 0) return { ok: false, error: 'Game not found.' };
      const state = this.rowToGameState(dbRes.rows[0] as unknown as Record<string, unknown>);
      if (state.status !== 'active') return { ok: false, error: 'Game is already finished.' };
      rt = {
        state,
        fenHistory: [state.initialFen, ...state.moves.map((m) => m.fen)],
        lastClockTickMs: state.lastMoveAt,
        spectatorSockets: new Set(),
      };
      if (state.mode !== 'daily') this.activeGames.set(gameId, rt);
    }

    const state = rt.state;
    if (state.status !== 'active') return { ok: false, error: 'Game is no longer active.' };

    const playerColor: PieceColor | null =
      state.white.id === userId ? 'w' : state.black.id === userId ? 'b' : null;
    if (!playerColor) return { ok: false, error: 'You are not a player in this game.' };
    if (state.turn !== playerColor) return { ok: false, error: 'It is not your turn.' };

    const now = Date.now();

    // Deduct authoritative server clock (starting after both sides have made move 1 in live games)
    if (state.mode !== 'daily' && state.moves.length >= 2) {
      const rawElapsed = Math.max(0, now - state.lastMoveAt);
      // Bounded latency compensation (max 250ms, never negative elapsed)
      const comp = Math.max(0, Math.min(250, Math.floor(Number(moveInput.clientLatencyMs ?? 0))));
      const elapsed = Math.max(0, rawElapsed - comp);
      if (playerColor === 'w') {
        state.whiteTimeMs -= elapsed;
        if (state.whiteTimeMs <= 0) {
          state.whiteTimeMs = 0;
          await this.finishGameOnTimeout(rt, 'w');
          return { ok: false, error: 'Time expired.' };
        }
        state.whiteTimeMs += state.timeControl.incrementMs;
      } else {
        state.blackTimeMs -= elapsed;
        if (state.blackTimeMs <= 0) {
          state.blackTimeMs = 0;
          await this.finishGameOnTimeout(rt, 'b');
          return { ok: false, error: 'Time expired.' };
        }
        state.blackTimeMs += state.timeControl.incrementMs;
      }
    } else if (state.mode === 'daily') {
      // Reset per-move daily clock for the mover
      const perMoveMs = (state.timeControl.daysPerMove ?? 3) * 86_400_000;
      if (playerColor === 'w') state.whiteTimeMs = perMoveMs;
      else state.blackTimeMs = perMoveMs;
    }

    // Authoritative move validation via rules engine
    const applied = applyMove(
      state.fen,
      moveInput.uci
        ? moveInput.uci
        : {
            from: moveInput.from ?? '',
            to: moveInput.to ?? '',
            promotion: moveInput.promotion as ChessMoveRecord['promotion'],
            drop: moveInput.drop as ChessMoveRecord['drop'],
          },
      state.variant,
      state.variantState,
      rt.fenHistory
    );

    if (!applied) {
      return { ok: false, error: 'Illegal move.' };
    }

    const record: ChessMoveRecord = {
      ply: state.moves.length + 1,
      uci: applied.move.uci,
      san: applied.move.san,
      from: applied.move.from,
      to: applied.move.to,
      piece: applied.move.piece,
      color: applied.move.color,
      captured: applied.move.captured,
      promotion: applied.move.promotion,
      drop: applied.move.drop,
      fen: applied.fen,
      timestampMs: now,
      timeRemainingMs: playerColor === 'w' ? state.whiteTimeMs : state.blackTimeMs,
    };

    state.moves.push(record);
    rt.fenHistory.push(applied.fen);
    state.fen = applied.fen;
    state.turn = applied.fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
    state.variantState = applied.variantState;
    state.lastMoveAt = now;
    state.drawOfferFrom = null;
    state.takebackOfferFrom = null;

    if (state.variant === 'standard' && state.moves.length <= 24) {
      const opening = detectOpening(state.moves.map((m) => m.san));
      if (opening.matchedPlies > 0) {
        state.openingEco = opening.eco;
        state.openingName = opening.name;
      }
    }

    if (applied.status === 'completed') {
      await this.completeGame(rt, applied.result, applied.termination ?? 'checkmate', applied.winner ?? null);
    } else {
      await this.persistGame(state);
      this.broadcastGameState(gameId, rt);

      // For daily games, send a KapsApp notification to the opponent
      if (state.mode === 'daily') {
        const oppId = playerColor === 'w' ? state.black.id : state.white.id;
        if (oppId) {
          await this.createKapsNotification(
            oppId,
            userId,
            `${playerColor === 'w' ? state.white.username : state.black.username} played ${record.san} in your Daily KapChess game.`,
            gameId
          );
        }
      }
    }

    return { ok: true, game: this.serializeGameForViewer(state, userId) };
  }

  private async finishGameOnTimeout(rt: ActiveGameRuntime, flaggedSide: PieceColor): Promise<void> {
    const otherSide: PieceColor = flaggedSide === 'w' ? 'b' : 'w';
    const insufficient =
      rt.state.variant === 'standard' &&
      hasInsufficientMaterialForTimeout(rt.state.fen, otherSide);
    if (insufficient) {
      await this.completeGame(rt, '1/2-1/2', 'timeout_vs_insufficient', null);
    } else {
      await this.completeGame(
        rt,
        otherSide === 'w' ? '1-0' : '0-1',
        'timeout',
        otherSide
      );
    }
  }

  private async completeGame(
    rt: ActiveGameRuntime,
    result: GameResult,
    termination: GameTermination,
    winner: PieceColor | null
  ): Promise<void> {
    const state = rt.state;
    if (state.status !== 'active') return;
    const now = Date.now();

    state.status = termination === 'abort' ? 'aborted' : 'completed';
    state.result = result;
    state.termination = termination;
    state.winner = winner;
    state.completedAt = now;
    state.pgn = generatePgn(state.moves, {
      event: state.tournamentId ? 'KapChess Tournament' : `KapChess ${state.timeControl.label}`,
      white: state.white.username,
      black: state.black.username,
      result,
      timeControl: state.timeControl.label,
      variant: state.variant,
      initialFen: state.initialFen,
      eco: state.openingEco,
      opening: state.openingName,
    });

    // Apply Glicko-2 updates ONLY for completed rated human-vs-human games (with anti-farming guard)
    const isHumanVsHuman = Boolean(state.white.id && state.black.id && !state.white.isBot && !state.black.isBot);
    if (state.status === 'completed' && state.rated && isHumanVsHuman && state.white.id !== state.black.id) {
      const recentSameOpp = await this.deps.client.execute({
        sql: `SELECT COUNT(*) AS cnt FROM kapchess_games
              WHERE status = 'completed' AND rated = 1 AND completed_at > ?
                AND ((white_id = ? AND black_id = ?) OR (white_id = ? AND black_id = ?))`,
        args: [now - 3_600_000, state.white.id, state.black.id, state.black.id, state.white.id],
      });
      const recentCount = Number(recentSameOpp.rows[0]?.cnt ?? 0);

      if (recentCount < 6) {
        const category = getRatingCategoryForGame(state.variant, state.timeControl);
        const [wCur, bCur] = await Promise.all([
          this.getUserRating(state.white.id!, category),
          this.getUserRating(state.black.id!, category),
        ]);
        const whiteScore: 0 | 0.5 | 1 = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
        const updated = calculateMatchRatingUpdate(wCur, bCur, whiteScore, now);
        state.whiteRatingDelta = updated.whiteDelta;
        state.blackRatingDelta = updated.blackDelta;
        state.white.rating = updated.white.rating;
        state.black.rating = updated.black.rating;

        await Promise.all([
          this.saveUserRating(state.white.id!, updated.white, updated.whiteDelta, state.id),
          this.saveUserRating(state.black.id!, updated.black, updated.blackDelta, state.id),
        ]);
      }
    }

    // Award League points & Achievements for completed games (minimum 4 plies to prevent instant abort farming)
    if (state.status === 'completed' && state.moves.length >= 4) {
      const players: Array<{ id: number | null; color: PieceColor; isBot?: boolean }> = [
        { id: state.white.id, color: 'w', isBot: state.white.isBot },
        { id: state.black.id, color: 'b', isBot: state.black.isBot },
      ];
      for (const p of players) {
        if (!p.id || p.isBot) continue;
        const won = winner === p.color;
        const drew = winner === null;
        await this.awardLeaguePoints(p.id, won ? 15 : drew ? 8 : 3);
        await this.unlockAchievement(p.id, 'first_game');
        if (won) await this.unlockAchievement(p.id, 'first_win');
        if (state.variant !== 'standard') await this.unlockAchievement(p.id, 'variant_explorer');

        const countRes = await this.deps.client.execute({
          sql: `SELECT COUNT(*) AS cnt FROM kapchess_games WHERE status = 'completed' AND (white_id = ? OR black_id = ?)`,
          args: [p.id, p.id],
        });
        if (Number(countRes.rows[0]?.cnt ?? 0) >= 9) {
          await this.unlockAchievement(p.id, 'games_10');
        }
      }
    }

    // Update tournament standings if this game belonged to a tournament
    if (state.tournamentId && state.status === 'completed' && result !== '*') {
      await this.recordTournamentGameResult(state.tournamentId, state.id, result);
    }

    await this.persistGame(state);
    this.broadcastGameState(state.id, rt);

    // Keep finished live game briefly in memory for rematch offers, then evict after 5 minutes
    setTimeout(() => {
      const cur = this.activeGames.get(state.id);
      if (cur && cur.state.status !== 'active') {
        this.activeGames.delete(state.id);
      }
    }, 300_000);
  }

  private async sweepClocks(): Promise<void> {
    const now = Date.now();
    for (const [, rt] of this.activeGames) {
      const st = rt.state;
      if (st.status !== 'active' || st.mode === 'daily') continue;

      // Auto-abort if first 2 moves not played within 45 seconds
      if (st.moves.length < 2) {
        if (now - st.lastMoveAt > 45_000) {
          await this.completeGame(rt, '*', 'abort', null);
        }
        continue;
      }

      const elapsed = now - st.lastMoveAt;
      if (st.turn === 'w' && st.whiteTimeMs - elapsed <= 0) {
        st.whiteTimeMs = 0;
        await this.finishGameOnTimeout(rt, 'w');
      } else if (st.turn === 'b' && st.blackTimeMs - elapsed <= 0) {
        st.blackTimeMs = 0;
        await this.finishGameOnTimeout(rt, 'b');
      }
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  Expanding-Window Matchmaking (100% Honest Real Queue)                   */
  /* ------------------------------------------------------------------------ */

  private async runMatchmakingPass(): Promise<void> {
    if (this.matching) return;
    this.matching = true;
    try { await this.matchPairs(); } finally { this.matching = false; }
  }

  private async matchPairs(): Promise<void> {
    const entries = Array.from(this.queue.values());
    if (entries.length < 2) return;

    const matched = new Set<number>();
    const now = Date.now();

    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      if (this.reserved.has(a.userId) || this.queue.get(a.userId) !== a || matched.has(a.userId)) continue;

      const waitSecA = (now - a.joinedAt) / 1000;
      const windowA = a.rated ? Math.min(700, 140 + Math.floor(waitSecA / 4) * 65) : 9999;

      let bestOpp: QueueEntry | null = null;
      let bestDiff = Infinity;

      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if (this.reserved.has(b.userId) || this.queue.get(b.userId) !== b || matched.has(b.userId) || b.userId === a.userId) continue;
        if (b.variant !== a.variant) continue;
        if (b.timeControl.id !== a.timeControl.id) continue;
        if (b.rated !== a.rated) continue;

        const waitSecB = (now - b.joinedAt) / 1000;
        const windowB = b.rated ? Math.min(700, 140 + Math.floor(waitSecB / 4) * 65) : 9999;
        const diff = Math.abs(a.rating - b.rating);

        if (diff <= Math.min(windowA, windowB) && diff < bestDiff) {
          bestDiff = diff;
          bestOpp = b;
        }
      }

      if (bestOpp) {
        matched.add(a.userId);
        matched.add(bestOpp.userId);
        this.queue.delete(a.userId);
        this.queue.delete(bestOpp.userId);

        const swap = Math.random() < 0.5;
        const white = swap ? bestOpp : a;
        const black = swap ? a : bestOpp;

        this.reserved.add(a.userId);
        this.reserved.add(bestOpp.userId);
        try {
          await this.createOnlineGame({
          white: { id: white.userId, username: white.username, avatar: white.avatar },
          black: { id: black.userId, username: black.username, avatar: black.avatar },
          variant: a.variant,
          timeControl: a.timeControl,
          rated: a.rated,
          });
        } catch {
          for (const entry of [a,bestOpp]) {
            this.deps.io.to(entry.socketId).emit('kapchess:queue_left');
            this.deps.io.to(entry.socketId).emit('kapchess:error',{message:'Maç başlatılamadı. Lütfen tekrar dene.'});
          }
        } finally {
          this.reserved.delete(a.userId);
          this.reserved.delete(bestOpp.userId);
        }
      }
    }

    if (matched.size > 0) {
      this.broadcastQueueStatus();
    }
  }

  private broadcastQueueStatus(): void {
    this.deps.io.emit('kapchess:queue_status', {
      totalQueued: this.queue.size,
      activeLiveGames: Array.from(this.activeGames.values()).filter((g) => g.state.status === 'active').length,
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Real-Time PvP Puzzle Battle                                             */
  /* ------------------------------------------------------------------------ */

  private tryMatchPuzzleBattle(): void {
    while (this.puzzleBattleQueue.length >= 2) {
      const p1 = this.puzzleBattleQueue.shift()!;
      const p2 = this.puzzleBattleQueue.shift()!;
      if (p1.userId === p2.userId) {
        this.puzzleBattleQueue.unshift(p1);
        break;
      }

      const deck = [...VERIFIED_PUZZLE_CATALOG].sort((a, b) => a.rating - b.rating);
      const now = Date.now();
      const durationMs = 180_000;
      const room: PuzzleBattleRoom = {
        id: `pb_${crypto.randomBytes(5).toString('hex')}`,
        puzzles: deck,
        durationMs,
        startedAt: now,
        endsAt: now + durationMs,
        status: 'active',
        players: {
          [p1.userId]: { userId: p1.userId, username: p1.username, score: 0, strikes: 0, puzzleIndex: 0, stepIndex: 0, finished: false },
          [p2.userId]: { userId: p2.userId, username: p2.username, score: 0, strikes: 0, puzzleIndex: 0, stepIndex: 0, finished: false },
        },
      };
      this.puzzleBattles.set(room.id, room);

      for (const uid of [p1.userId, p2.userId]) {
        const sId = this.deps.onlineUsers.get(uid);
        if (sId) {
          const s = this.deps.io.sockets.sockets.get(sId);
          s?.join(`kapchess:pb:${room.id}`);
        }
      }
      this.emitPuzzleBattleState(room);
    }
  }

  private emitPuzzleBattleState(room: PuzzleBattleRoom): void {
    this.deps.io.to(`kapchess:pb:${room.id}`).emit('kapchess:puzzle_battle_state', {
      id: room.id,
      status: room.status,
      startedAt: room.startedAt,
      endsAt: room.endsAt,
      winnerId: room.winnerId ?? null,
      players: Object.values(room.players),
      puzzles: room.puzzles.map((p) => ({
        id: p.id,
        title: p.title,
        fen: p.fen,
        rating: p.rating,
        themes: p.themes,
        solutionLength: p.solutionUci.length,
      })),
    });
  }

  private sweepPuzzleBattles(): void {
    const now = Date.now();
    for (const [id, room] of this.puzzleBattles) {
      if (room.status !== 'active') continue;
      const list = Object.values(room.players);
      if (now >= room.endsAt || list.every((p) => p.finished)) {
        room.status = 'completed';
        const sorted = [...list].sort((a, b) => b.score - a.score || a.strikes - b.strikes);
        if (sorted.length >= 2 && sorted[0].score === sorted[1].score && sorted[0].strikes === sorted[1].strikes) {
          room.winnerId = null;
        } else {
          room.winnerId = sorted[0]?.userId ?? null;
        }
        this.emitPuzzleBattleState(room);
        for (const p of list) {
          const isWin = room.winnerId === p.userId;
          const isLoss = room.winnerId !== null && room.winnerId !== p.userId;
          if (isWin || isLoss) {
            this.ensureProfile(p.userId).then(() =>
              this.deps.client.execute({
                sql: `UPDATE kapchess_profiles SET
                        puzzle_battle_wins = puzzle_battle_wins + ?,
                        puzzle_battle_losses = puzzle_battle_losses + ?
                      WHERE user_id = ?`,
                args: [isWin ? 1 : 0, isLoss ? 1 : 0, p.userId],
              })
            ).catch(() => {});
          }
        }
        setTimeout(() => this.puzzleBattles.delete(id), 120_000);
      }
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  Tournament Lifecycle Persistence                                        */
  /* ------------------------------------------------------------------------ */

  private async loadTournamentPlayers(tournamentId: string): Promise<TournamentPlayer[]> {
    const res = await this.deps.client.execute({
      sql: `SELECT * FROM kapchess_tournament_players WHERE tournament_id = ?`,
      args: [tournamentId],
    });
    return res.rows.map((r) => ({
      userId: Number(r.user_id),
      username: String(r.username),
      rating: Number(r.rating ?? 1200),
      score: Number(r.score ?? 0),
      buchholz: Number(r.buchholz ?? 0),
      sbScore: Number(r.sb_score ?? 0),
      streak: Number(r.streak ?? 0),
      wins: Number(r.wins ?? 0),
      draws: Number(r.draws ?? 0),
      losses: Number(r.losses ?? 0),
      hadBye: Number(r.had_bye ?? 0) === 1,
      opponents: safeJsonParse<number[]>(r.opponents_json, []),
    }));
  }

  private async saveTournamentPlayers(tournamentId: string, players: TournamentPlayer[]): Promise<void> {
    for (const p of players) {
      await this.deps.client.execute({
        sql: `UPDATE kapchess_tournament_players SET
                score = ?, buchholz = ?, sb_score = ?, streak = ?,
                wins = ?, draws = ?, losses = ?, had_bye = ?, opponents_json = ?
              WHERE tournament_id = ? AND user_id = ?`,
        args: [
          p.score, p.buchholz, p.sbScore, p.streak,
          p.wins, p.draws, p.losses, p.hadBye ? 1 : 0, JSON.stringify(p.opponents),
          tournamentId, p.userId,
        ],
      });
    }
  }

  private async recordTournamentGameResult(
    tournamentId: string,
    gameId: string,
    result: '1-0' | '0-1' | '1/2-1/2'
  ): Promise<void> {
    const tRes = await this.deps.client.execute({
      sql: `SELECT * FROM kapchess_tournaments WHERE id = ?`,
      args: [tournamentId],
    });
    if (tRes.rows.length === 0) return;
    const t = tRes.rows[0];
    const format = String(t.format) as TournamentFormat;
    const pairings = safeJsonParse<TournamentPairing[]>(t.pairings_json, []);
    const target = pairings.find((p) => p.gameId === gameId);
    if (!target || target.result !== '*') return;

    target.result = result;
    let players = await this.loadTournamentPlayers(tournamentId);
    players = applyTournamentResult(players, format, target.whiteId, target.blackId, result);
    players = recomputeTieBreaks(players, pairings);

    await this.saveTournamentPlayers(tournamentId, players);
    await this.deps.client.execute({
      sql: `UPDATE kapchess_tournaments SET pairings_json = ? WHERE id = ?`,
      args: [JSON.stringify(pairings), tournamentId],
    });
  }

  private async createKapsNotification(
    userId: number,
    senderId: number,
    content: string,
    targetId: string
  ): Promise<void> {
    try {
      await this.deps.client.execute({
        sql: `INSERT INTO notifications (user_id, type, content, read, created_at, sender_id, target_id, metadata)
              VALUES (?, 'game_invite', ?, 0, ?, ?, ?, ?)`,
        args: [
          userId,
          content,
          new Date().toISOString(),
          senderId,
          targetId,
          JSON.stringify({ game: 'kapchess', gameId: targetId }),
        ],
      });
      const sockId = this.deps.onlineUsers.get(userId);
      if (sockId) {
        this.deps.io.to(sockId).emit('new_notification', {
          type: 'game_invite',
          content,
          game: 'kapchess',
          targetId,
        });
      }
    } catch {
      // Non-fatal if notifications schema varies
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  Socket.IO Event Handlers                                                */
  /* ------------------------------------------------------------------------ */

  public attachSocket(socket: Socket): void {
    const user: KapsAuthUser | undefined = socket.data?.user;
    if(user) socket.join(`kapchess:user:${user.id}`);
    let request=0;

    socket.on('kapchess:queue_join', async (payload: {
      variant?: ChessVariantId;
      timeControlId?: string;
      customInitialMs?: number;
      customIncrementMs?: number;
      rated?: boolean;
    }) => {
      if (!user) return socket.emit('kapchess:error', { message: 'Authentication required.' });
      const version=++request;
      const variant: ChessVariantId = payload?.variant ?? 'standard';
      const tc=onlineClock(payload);
      if(!tc || !CHESS_VARIANTS.some(v=>v.id===variant)) return socket.emit('kapchess:error',{message:'Geçersiz süre veya satranç türü.'});
      const rated = Boolean(payload?.rated ?? true);
      const cat = getRatingCategoryForGame(variant, tc);
      const r = await this.getUserRating(user.id, cat).catch(()=>null);
      if(!socket.connected || request!==version)return;
      if(!r||this.live(user.id)||this.reserved.has(user.id))return socket.emit('kapchess:error',{message:r?'Önce devam eden maçını tamamla.':'Puan bilgisi alınamadı.'});
      const old=this.queue.get(user.id);
      if(old&&old.socketId!==socket.id)this.deps.io.to(old.socketId).emit('kapchess:queue_left');
      this.queue.set(user.id, {
        userId: user.id,
        username: user.username,
        avatar: user.avatar ?? null,
        socketId: socket.id,
        variant,
        timeControl: tc,
        rated,
        rating: r.rating,
        joinedAt: Date.now(),
      });

      socket.emit('kapchess:queued', {
        variant,
        timeControl: tc,
        rated,
        queueSize: this.queue.size,
      });
      this.broadcastQueueStatus();
      await this.runMatchmakingPass();
    });

    socket.on('kapchess:queue_leave', () => {
      if (!user) return;
      ++request;
      if (this.queue.get(user.id)?.socketId === socket.id) {
        this.queue.delete(user.id);
        this.broadcastQueueStatus();
      }
      socket.emit('kapchess:queue_left');
    });

    socket.on('kapchess:join_game', async (payload: { gameId: string }) => {
      if (!payload?.gameId) return;
      socket.join(`kapchess:game:${payload.gameId}`);
      const rt = this.activeGames.get(payload.gameId);
      if (rt) {
        const isPlayer = user && (rt.state.white.id === user.id || rt.state.black.id === user.id);
        if (!isPlayer) {
          rt.spectatorSockets.add(socket.id);
          rt.state.spectatorCount = rt.spectatorSockets.size;
        }
        socket.emit('kapchess:game_state', this.serializeGameForViewer(rt.state, user?.id ?? null));
      } else {
        const dbRes = await this.deps.client.execute({
          sql: `SELECT * FROM kapchess_games WHERE id = ?`,
          args: [payload.gameId],
        });
        if (dbRes.rows.length > 0) {
          const st = this.rowToGameState(dbRes.rows[0] as unknown as Record<string, unknown>);
          socket.emit('kapchess:game_state', this.serializeGameForViewer(st, user?.id ?? null));
        }
      }
    });

    socket.on('kapchess:leave_game', (payload: { gameId: string }) => {
      if (!payload?.gameId) return;
      socket.leave(`kapchess:game:${payload.gameId}`);
      const rt = this.activeGames.get(payload.gameId);
      if (rt && rt.spectatorSockets.delete(socket.id)) {
        rt.state.spectatorCount = rt.spectatorSockets.size;
      }
    });

    socket.on('kapchess:move', async (payload: {
      gameId: string;
      from?: string;
      to?: string;
      promotion?: string;
      drop?: string;
      uci?: string;
      clientLatencyMs?: number;
    }) => {
      if (!user) return socket.emit('kapchess:error', { message: 'Authentication required.' });
      const res = await this.handlePlayerMove(payload.gameId, user.id, payload);
      if (!res.ok) {
        socket.emit('kapchess:move_rejected', { gameId: payload.gameId, error: res.error });
      }
    });

    socket.on('kapchess:resign', async (payload: { gameId: string }) => {
      if (!user) return;
      const rt = this.activeGames.get(payload.gameId);
      if (!rt || rt.state.status !== 'active') return;
      const color: PieceColor | null =
        rt.state.white.id === user.id ? 'w' : rt.state.black.id === user.id ? 'b' : null;
      if (!color) return;
      const winner: PieceColor = color === 'w' ? 'b' : 'w';
      await this.completeGame(rt, winner === 'w' ? '1-0' : '0-1', 'resignation', winner);
    });

    socket.on('kapchess:abort', async (payload: { gameId: string }) => {
      if (!user) return;
      const rt = this.activeGames.get(payload.gameId);
      if (!rt || rt.state.status !== 'active' || rt.state.moves.length >= 2) return;
      if (rt.state.white.id !== user.id && rt.state.black.id !== user.id) return;
      await this.completeGame(rt, '*', 'abort', null);
    });

    socket.on('kapchess:offer_draw', async (payload: { gameId: string }) => {
      if (!user) return;
      const rt = this.activeGames.get(payload.gameId);
      if (!rt || rt.state.status !== 'active') return;
      const color: PieceColor | null =
        rt.state.white.id === user.id ? 'w' : rt.state.black.id === user.id ? 'b' : null;
      if (!color) return;
      if (rt.state.drawOfferFrom && rt.state.drawOfferFrom !== color) {
        await this.completeGame(rt, '1/2-1/2', 'agreement', null);
      } else {
        rt.state.drawOfferFrom = color;
        this.broadcastGameState(payload.gameId);
      }
    });

    socket.on('kapchess:decline_draw', (payload: { gameId: string }) => {
      if (!user) return;
      const rt = this.activeGames.get(payload.gameId);
      if (!rt || rt.state.status !== 'active') return;
      rt.state.drawOfferFrom = null;
      this.broadcastGameState(payload.gameId);
    });

    socket.on('kapchess:offer_takeback', (payload: { gameId: string }) => {
      if (!user) return;
      const rt = this.activeGames.get(payload.gameId);
      if (!rt || rt.state.status !== 'active' || rt.state.rated || rt.state.moves.length === 0) return;
      const color: PieceColor | null =
        rt.state.white.id === user.id ? 'w' : rt.state.black.id === user.id ? 'b' : null;
      if (!color) return;
      if (rt.state.takebackOfferFrom && rt.state.takebackOfferFrom !== color) {
        rt.state.moves.pop();
        rt.fenHistory.pop();
        const lastFen = rt.fenHistory[rt.fenHistory.length - 1] ?? rt.state.initialFen;
        rt.state.fen = lastFen;
        rt.state.turn = lastFen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
        rt.state.takebackOfferFrom = null;
        this.broadcastGameState(payload.gameId);
      } else {
        rt.state.takebackOfferFrom = color;
        this.broadcastGameState(payload.gameId);
      }
    });

    socket.on('kapchess:offer_rematch', async (payload: { gameId: string }) => {
      if (!user) return;
      const rt = this.activeGames.get(payload.gameId);
      if (!rt || rt.state.status === 'active') return;
      const color: PieceColor | null =
        rt.state.white.id === user.id ? 'w' : rt.state.black.id === user.id ? 'b' : null;
      if (!color || !rt.state.white.id || !rt.state.black.id) return;

      if (rt.state.rematchOfferFrom && rt.state.rematchOfferFrom !== color) {
        // Swap colors for rematch!
        const nextGame = await this.createOnlineGame({
          white: { id: rt.state.black.id, username: rt.state.black.username, avatar: rt.state.black.avatar },
          black: { id: rt.state.white.id, username: rt.state.white.username, avatar: rt.state.white.avatar },
          variant: rt.state.variant,
          timeControl: rt.state.timeControl,
          rated: rt.state.rated,
        });
        rt.state.rematchGameId = nextGame.id;
        rt.state.rematchOfferFrom = null;
        this.broadcastGameState(payload.gameId);
      } else {
        rt.state.rematchOfferFrom = color;
        this.broadcastGameState(payload.gameId);
      }
    });

    socket.on('kapchess:chat', (payload: { gameId: string; text: string }) => {
      if (!user || !payload?.gameId || !payload?.text) return;
      const rt = this.activeGames.get(payload.gameId);
      if (!rt) return;
      const clean = String(payload.text).trim().slice(0, 240);
      if (!clean) return;
      const msg = {
        id: crypto.randomBytes(4).toString('hex'),
        senderId: user.id,
        senderName: user.username,
        text: clean,
        createdAt: Date.now(),
      };
      rt.state.chat = [...(rt.state.chat ?? []).slice(-49), msg];
      this.deps.io.to(`kapchess:game:${payload.gameId}`).emit('kapchess:chat_message', {
        gameId: payload.gameId,
        message: msg,
      });
    });

    // Puzzle Battle PvP socket events
    socket.on('kapchess:puzzle_battle_join', () => {
      if (!user) return;
      this.puzzleBattleQueue = this.puzzleBattleQueue.filter((q) => q.userId !== user.id);
      this.puzzleBattleQueue.push({
        userId: user.id,
        username: user.username,
        socketId: socket.id,
        joinedAt: Date.now(),
      });
      socket.emit('kapchess:puzzle_battle_queued', { waiting: this.puzzleBattleQueue.length });
      this.tryMatchPuzzleBattle();
    });

    socket.on('kapchess:puzzle_battle_leave', () => {
      if (!user) return;
      this.puzzleBattleQueue = this.puzzleBattleQueue.filter((q) => q.userId !== user.id);
    });

    socket.on('kapchess:puzzle_battle_move', (payload: { battleId: string; uci: string }) => {
      if (!user) return;
      const room = this.puzzleBattles.get(payload.battleId);
      if (!room || room.status !== 'active') return;
      const pState = room.players[user.id];
      if (!pState || pState.finished) return;
      const puzzle = room.puzzles[pState.puzzleIndex % room.puzzles.length];
      if (!puzzle) return;
      const expected = puzzle.solutionUci[pState.stepIndex];
      if (payload.uci.toLowerCase() === expected?.toLowerCase()) {
        // Advance past player move + opponent auto-reply
        pState.stepIndex += 2;
        if (pState.stepIndex >= puzzle.solutionUci.length) {
          pState.score += 1;
          pState.puzzleIndex += 1;
          pState.stepIndex = 0;
        }
      } else {
        pState.strikes += 1;
        pState.puzzleIndex += 1;
        pState.stepIndex = 0;
        if (pState.strikes >= 3) pState.finished = true;
      }
      this.emitPuzzleBattleState(room);
    });

    socket.on('disconnect', () => {
      if (user) {
        if(this.queue.get(user.id)?.socketId===socket.id)this.queue.delete(user.id);
        this.puzzleBattleQueue = this.puzzleBattleQueue.filter((q) => q.userId !== user.id);
        this.broadcastQueueStatus();
      }
      for (const [, rt] of this.activeGames) {
        if (rt.spectatorSockets.delete(socket.id)) {
          rt.state.spectatorCount = rt.spectatorSockets.size;
        }
      }
    });
  }

  /* ------------------------------------------------------------------------ */
  /*  Express REST API Routes (`/api/kapchess/*`)                             */
  /* ------------------------------------------------------------------------ */

  public registerRoutes(app: Express): void {
    const auth = async (req: Request, res: Response): Promise<KapsAuthUser | null> => {
      const u = await this.deps.authenticateToken(req);
      if (!u) {
        res.status(401).json({ error: 'Authentication required.' });
        return null;
      }
      return u;
    };

    // Bootstrap payload for logged-in KapsApp user
    app.get('/api/kapchess/bootstrap', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      try {
        await this.ensureProfile(user.id);
        const [ratings, profileRes, achRes, dailyRes, puzzleProgRes, academyProgRes, openChallengesRes, friendsRes] =
          await Promise.all([
            this.getAllUserRatings(user.id),
            this.deps.client.execute({ sql: `SELECT * FROM kapchess_profiles WHERE user_id = ?`, args: [user.id] }),
            this.deps.client.execute({ sql: `SELECT * FROM kapchess_achievements WHERE user_id = ?`, args: [user.id] }),
            this.deps.client.execute({
              sql: `SELECT * FROM kapchess_games WHERE status = 'active' AND mode = 'daily' AND (white_id = ? OR black_id = ?) ORDER BY last_move_at DESC LIMIT 20`,
              args: [user.id, user.id],
            }),
            this.deps.client.execute({ sql: `SELECT puzzle_id, status FROM kapchess_puzzle_progress WHERE user_id = ?`, args: [user.id] }),
            this.deps.client.execute({ sql: `SELECT lesson_id, completed, steps_completed, review_due_at FROM kapchess_academy_progress WHERE user_id = ?`, args: [user.id] }),
            this.deps.client.execute({
              sql: `SELECT * FROM kapchess_challenges WHERE status = 'open' AND expires_at > ? AND (target_id IS NULL OR target_id = ? OR challenger_id = ?) ORDER BY (target_id = ? OR challenger_id = ?) DESC, created_at DESC LIMIT 60`,
              args: [Date.now(),user.id,user.id,user.id,user.id],
            }),
            this.deps.client.execute({
              sql: `SELECT u.id, u.username, u.avatar
                    FROM friends f
                    JOIN users u ON (CASE WHEN f.user1 = ? THEN f.user2 ELSE f.user1 END) = u.id
                    WHERE (f.user1 = ? OR f.user2 = ?) AND f.status = 1`,
              args: [user.id, user.id, user.id],
            }),
          ]);

        const prof = profileRes.rows[0];
        const unlockedMap = new Map<string, number>();
        for (const r of achRes.rows) unlockedMap.set(String(r.achievement_id), Number(r.unlocked_at));

        const achievements: KapChessAchievement[] = KAPCHESS_ACHIEVEMENT_DEFS.map((d) => ({
          ...d,
          unlockedAt: unlockedMap.get(d.id) ?? null,
        }));

        const activeLiveForUser = Array.from(this.activeGames.values())
          .filter((g) => g.state.status === 'active' && (g.state.white.id === user.id || g.state.black.id === user.id))
          .map((g) => this.serializeGameForViewer(g.state, user.id));

        const livePublicGames = Array.from(this.activeGames.values())
          .filter((g) => g.state.status === 'active')
          .map((g) => this.serializeGameForViewer(g.state, user.id));

        const friends = friendsRes.rows.map((f) => ({
          id: Number(f.id),
          username: String(f.username),
          avatar: f.avatar ? String(f.avatar) : null,
          online: this.deps.onlineUsers.has(Number(f.id)),
        }));

        res.json({
          user,
          ratings,
          settings: { ...DEFAULT_KAPCHESS_SETTINGS, ...safeJsonParse(prof?.settings_json, {}) },
          league: {
            division: String(prof?.league_division ?? 'Bronze'),
            points: Number(prof?.league_points ?? 0),
            weekKey: String(prof?.league_week_key ?? getWeekKey()),
          },
          botWins: safeJsonParse<Record<string, number>>(prof?.bot_wins_json, {}),
          puzzleStats: {
            rushBest3m: Number(prof?.puzzle_rush_best_3m ?? 0),
            rushBest5m: Number(prof?.puzzle_rush_best_5m ?? 0),
            rushBestSurvival: Number(prof?.puzzle_rush_best_survival ?? 0),
            battleWins: Number(prof?.puzzle_battle_wins ?? 0),
            battleLosses: Number(prof?.puzzle_battle_losses ?? 0),
            solvedIds: puzzleProgRes.rows.filter((r) => r.status === 'solved').map((r) => String(r.puzzle_id)),
            failedIds: puzzleProgRes.rows.filter((r) => r.status === 'failed').map((r) => String(r.puzzle_id)),
          },
          academyProgress: academyProgRes.rows.map((r) => ({
            lessonId: String(r.lesson_id),
            completed: Number(r.completed) === 1,
            stepsCompleted: Number(r.steps_completed ?? 0),
            reviewDueAt: Number(r.review_due_at ?? 0),
          })),
          activeLiveGames: activeLiveForUser,
          dailyGames: dailyRes.rows.map((r) =>
            this.serializeGameForViewer(this.rowToGameState(r as unknown as Record<string, unknown>), user.id)
          ),
          liveWatchGames: livePublicGames,
          openChallenges: openChallengesRes.rows.map((c) => ({
            id: String(c.id),
            challengerId: Number(c.challenger_id),
            challengerName: String(c.challenger_name),
            challengerRating: Number(c.challenger_rating ?? 1200),
            targetId: c.target_id ? Number(c.target_id) : null,
            targetUsername: c.target_username ? String(c.target_username) : null,
            variant: String(c.variant) as ChessVariantId,
            timeControl: safeJsonParse<TimeControlPreset>(c.time_control_json, TIME_CONTROL_PRESETS[3]),
            rated: Number(c.rated) === 1,
            colorPref: String(c.color_pref),
            createdAt: Number(c.created_at),
          })),
          friends,
          achievements,
          queueCount: this.queue.size,
        });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load KapChess data.' });
      }
    });

    // Save user preferences
    app.put('/api/kapchess/settings', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      await this.ensureProfile(user.id);
      const merged = { ...DEFAULT_KAPCHESS_SETTINGS, ...(req.body?.settings ?? {}) };
      await this.deps.client.execute({
        sql: `UPDATE kapchess_profiles SET settings_json = ?, updated_at = ? WHERE user_id = ?`,
        args: [JSON.stringify(merged), Date.now(), user.id],
      });
      res.json({ ok: true, settings: merged });
    });

    // Challenges (Direct friend, username, open lobby, invite link)
    app.post('/api/kapchess/challenges', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const variant: ChessVariantId = req.body?.variant ?? 'standard';
      const tc = onlineClock(req.body);
      if(!tc || !CHESS_VARIANTS.some(v=>v.id===variant)) return res.status(400).json({error:'Geçersiz oyun ayarları.'});
      const rated = Boolean(req.body?.rated ?? true);
      const colorPref = ['white', 'black', 'random'].includes(req.body?.colorPref) ? req.body.colorPref : 'random';
      const targetUsername = typeof req.body?.targetUsername === 'string' ? req.body.targetUsername.trim() : '';

      let targetId: number | null = null;
      let resolvedTargetName: string | null = null;
      if (targetUsername) {
        const uRes = await this.deps.client.execute({
          sql: `SELECT id, username FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`,
          args: [targetUsername],
        });
        if (uRes.rows.length === 0) {
          return res.status(404).json({ error: `User "${targetUsername}" not found in KapsApp.` });
        }
        targetId = Number(uRes.rows[0].id);
        resolvedTargetName = String(uRes.rows[0].username);
        if (targetId === user.id) {
          return res.status(400).json({ error: 'You cannot challenge yourself.' });
        }
      }

      const cat = getRatingCategoryForGame(variant, tc);
      const r = await this.getUserRating(user.id, cat);
      const id = `ch_${crypto.randomBytes(5).toString('hex')}`;
      const now = Date.now();
      const expiresAt = now + (tc.category === 'daily' ? 7 * 86_400_000 : 1_800_000);

      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_challenges
              (id, challenger_id, challenger_name, challenger_rating, target_id, target_username, variant, time_control_json, rated, color_pref, status, created_at, expires_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
        args: [
          id, user.id, user.username, r.rating, targetId, resolvedTargetName,
          variant, JSON.stringify(tc), rated ? 1 : 0, colorPref, now, expiresAt,
        ],
      });

      if (targetId) {
        this.deps.io.to(`kapchess:user:${targetId}`).emit('activity:invited',{id,activity:'kapchess',sender:user.username,room:id});
        await this.createKapsNotification(
          targetId,
          user.id,
          `${user.username} challenged you to a ${tc.label} ${variant} game on KapChess!`,
          id
        );
      }

      this.deps.io.emit('kapchess:lobby_changed');
      res.json({ ok: true, challengeId: id });
    });

    app.post('/api/kapchess/challenges/:id/accept', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const chRes = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_challenges WHERE id = ? AND status = 'open' AND expires_at > ?`,
        args: [req.params.id, Date.now()],
      });
      if (chRes.rows.length === 0) return res.status(404).json({ error: 'Challenge expired or unavailable.' });
      const ch = chRes.rows[0];
      const challengerId = Number(ch.challenger_id);
      if (challengerId === user.id) return res.status(400).json({ error: 'Cannot accept your own challenge.' });
      if (ch.target_id && Number(ch.target_id) !== user.id) {
        return res.status(403).json({ error: 'This challenge was sent to another player.' });
      }

      const tc = safeJsonParse<TimeControlPreset>(ch.time_control_json, TIME_CONTROL_PRESETS[3]);
      const variant = String(ch.variant) as ChessVariantId;
      const rated = Number(ch.rated) === 1;
      const colorPref = String(ch.color_pref);
      const challengerWhite = colorPref === 'white' ? true : colorPref === 'black' ? false : Math.random() < 0.5;

      const ids=[challengerId,user.id];
      if(ids.some(id=>this.reserved.has(id)||(tc.category!=='daily'&&this.live(id))))return res.status(409).json({error:'Oyunculardan biri zaten maçta.'});
      for(const id of ids)this.reserved.add(id);
      let claimed=false,started=false;
      try {
      const claim=await this.deps.client.execute({sql:"UPDATE kapchess_challenges SET status='starting' WHERE id=? AND status='open' AND expires_at>?",args:[req.params.id,Date.now()]});
      if(!claim.rowsAffected)return res.status(409).json({error:'Bu davet artık geçerli değil.'});
      claimed=true;
      for(const id of ids)if(this.queue.delete(id))this.deps.io.to(`kapchess:user:${id}`).emit('kapchess:queue_left');
      this.broadcastQueueStatus();
      const game = await this.createOnlineGame({
        white: challengerWhite
          ? { id: challengerId, username: String(ch.challenger_name) }
          : { id: user.id, username: user.username, avatar: user.avatar },
        black: challengerWhite
          ? { id: user.id, username: user.username, avatar: user.avatar }
          : { id: challengerId, username: String(ch.challenger_name) },
        variant,
        timeControl: tc,
        rated,
      });

      started=true;
      await this.deps.client.execute({
        sql: `UPDATE kapchess_challenges SET status = 'accepted', game_id = ? WHERE id = ?`,
        args: [game.id, req.params.id],
      });

      res.json({ ok: true, game: this.serializeGameForViewer(game, user.id) });
      } finally {
        for(const id of ids)this.reserved.delete(id);
        if(claimed&&!started)await this.deps.client.execute({sql:"UPDATE kapchess_challenges SET status='open' WHERE id=? AND status='starting'",args:[req.params.id]});
        this.deps.io.emit('kapchess:lobby_changed');
      }
    });

    app.delete('/api/kapchess/challenges/:id', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      await this.deps.client.execute({
        sql: `UPDATE kapchess_challenges SET status = 'cancelled' WHERE id = ? AND status='open' AND (challenger_id = ? OR target_id = ?)`,
        args: [req.params.id, user.id, user.id],
      });
      this.deps.io.emit('kapchess:lobby_changed');
      res.json({ ok: true });
    });

    // Game Archive & Recording Bot/Local Games
    app.get('/api/kapchess/games', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const variant = typeof req.query.variant === 'string' && req.query.variant !== 'all' ? req.query.variant : null;
      const mode = typeof req.query.mode === 'string' && req.query.mode !== 'all' ? req.query.mode : null;
      const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const limit = Math.max(1, Math.min(100, Number(req.query.limit ?? 40)));

      let sql = `SELECT * FROM kapchess_games WHERE (white_id = ? OR black_id = ?)`;
      const args: (string | number)[] = [user.id, user.id];
      if (variant) {
        sql += ` AND variant = ?`;
        args.push(variant);
      }
      if (mode) {
        sql += ` AND mode = ?`;
        args.push(mode);
      }
      sql += ` ORDER BY created_at DESC LIMIT ?`;
      args.push(limit);

      const gRes = await this.deps.client.execute({ sql, args });
      const bRes = await this.deps.client.execute({
        sql: `SELECT target_id, collection_name, notes FROM kapchess_bookmarks WHERE user_id = ? AND target_type = 'game'`,
        args: [user.id],
      });
      const bookmarkMap = new Map<string, { collectionName: string; notes: string }>();
      for (const b of bRes.rows) {
        bookmarkMap.set(String(b.target_id), {
          collectionName: String(b.collection_name),
          notes: String(b.notes ?? ''),
        });
      }

      let games = gRes.rows.map((r) => {
        const st = this.rowToGameState(r as unknown as Record<string, unknown>);
        return {
          ...st,
          bookmark: bookmarkMap.get(st.id) ?? null,
        };
      });

      if (search) {
        games = games.filter(
          (g) =>
            g.white.username.toLowerCase().includes(search) ||
            g.black.username.toLowerCase().includes(search) ||
            (g.openingName ?? '').toLowerCase().includes(search) ||
            (g.openingEco ?? '').toLowerCase().includes(search)
        );
      }

      res.json({ games });
    });

    app.get('/api/kapchess/games/:id', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const rt = this.activeGames.get(req.params.id);
      if (rt) {
        return res.json({ game: this.serializeGameForViewer(rt.state, user.id) });
      }
      const gRes = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_games WHERE id = ?`,
        args: [req.params.id],
      });
      if (gRes.rows.length === 0) return res.status(404).json({ error: 'Game not found.' });
      const st = this.rowToGameState(gRes.rows[0] as unknown as Record<string, unknown>);
      res.json({ game: this.serializeGameForViewer(st, user.id) });
    });

    // Save completed Computer / Local game & record bot completion
    app.post('/api/kapchess/games/record-computer', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const body = req.body ?? {};
      const playerColor: PieceColor = body.playerColor === 'b' ? 'b' : 'w';
      const variant: ChessVariantId = body.variant ?? 'standard';
      const botId = String(body.botId ?? 'kerem');
      const botName = String(body.botName ?? 'KapChess Bot');
      const botElo = Number(body.botElo ?? 1000);
      const result: GameResult = ['1-0', '0-1', '1/2-1/2'].includes(body.result) ? body.result : '1/2-1/2';
      const termination: GameTermination = body.termination ?? 'checkmate';
      const winner: PieceColor | null = result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
      const moves: ChessMoveRecord[] = Array.isArray(body.moves) ? body.moves.slice(0, 600) : [];
      const initialFen = String(body.initialFen ?? STANDARD_START_FEN);
      const finalFen = String(body.finalFen ?? initialFen);
      const opening = detectOpening(moves.map((m) => m.san));
      const now = Date.now();
      const id = `kc_bot_${crypto.randomBytes(6).toString('hex')}`;
      const tc: TimeControlPreset = body.timeControl ?? TIME_CONTROL_PRESETS[7];

      const state: KapChessGameState = {
        id,
        mode: 'computer',
        variant,
        rated: false,
        status: 'completed',
        result,
        termination,
        winner,
        timeControl: tc,
        initialFen,
        fen: finalFen,
        turn: finalFen.split(/\s+/)[1] === 'b' ? 'b' : 'w',
        white: playerColor === 'w'
          ? { id: user.id, username: user.username, rating: 1200 }
          : { id: null, username: botName, rating: botElo, isBot: true, botId },
        black: playerColor === 'b'
          ? { id: user.id, username: user.username, rating: 1200 }
          : { id: null, username: botName, rating: botElo, isBot: true, botId },
        whiteTimeMs: tc.initialMs,
        blackTimeMs: tc.initialMs,
        lastMoveAt: now,
        createdAt: now,
        completedAt: now,
        moves,
        variantState: body.variantState ?? {
          checksGiven: { w: 0, b: 0 },
          pockets: { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } },
          doubleMovesLeft: 1,
        },
        spectatorCount: 0,
        openingEco: opening.eco,
        openingName: opening.name,
        pgn: generatePgn(moves, {
          event: `KapChess vs ${botName}`,
          white: playerColor === 'w' ? user.username : botName,
          black: playerColor === 'b' ? user.username : botName,
          result,
          variant,
          initialFen,
          eco: opening.eco,
          opening: opening.name,
        }),
      } as KapChessGameState;

      await this.persistGame(state);
      await this.ensureProfile(user.id);
      await this.unlockAchievement(user.id, 'first_game');
      if (variant !== 'standard') await this.unlockAchievement(user.id, 'variant_explorer');

      const playerWon = winner === playerColor;
      const playerDrew = winner === null;
      if (playerWon) {
        await this.unlockAchievement(user.id, 'first_win');
        const pRes = await this.deps.client.execute({
          sql: `SELECT bot_wins_json FROM kapchess_profiles WHERE user_id = ?`,
          args: [user.id],
        });
        const botWins = safeJsonParse<Record<string, number>>(pRes.rows[0]?.bot_wins_json, {});
        botWins[botId] = (botWins[botId] ?? 0) + 1;
        await this.deps.client.execute({
          sql: `UPDATE kapchess_profiles SET bot_wins_json = ?, updated_at = ? WHERE user_id = ?`,
          args: [JSON.stringify(botWins), now, user.id],
        });
      }
      if (botId === 'kapstreme' && (playerWon || playerDrew) && moves.length >= 10) {
        await this.unlockAchievement(user.id, 'beat_kapstreme');
      }

      res.json({ ok: true, gameId: id, game: state });
    });

    app.post('/api/kapchess/games/:id/bookmark', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const remove = Boolean(req.body?.remove);
      if (remove) {
        await this.deps.client.execute({
          sql: `DELETE FROM kapchess_bookmarks WHERE user_id = ? AND target_type = 'game' AND target_id = ?`,
          args: [user.id, req.params.id],
        });
      } else {
        const col = String(req.body?.collectionName ?? 'Favorites').slice(0, 60);
        const notes = String(req.body?.notes ?? '').slice(0, 500);
        await this.deps.client.execute({
          sql: `INSERT INTO kapchess_bookmarks (user_id, target_type, target_id, collection_name, notes, created_at)
                VALUES (?, 'game', ?, ?, ?, ?)
                ON CONFLICT(user_id, target_type, target_id) DO UPDATE SET
                  collection_name = excluded.collection_name,
                  notes = excluded.notes`,
          args: [user.id, req.params.id, col, notes, Date.now()],
        });
      }
      res.json({ ok: true });
    });

    // Puzzles rating & progress
    app.post('/api/kapchess/puzzles/attempt', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const puzzleId = String(req.body?.puzzleId ?? '');
      const solved = Boolean(req.body?.solved);
      const rated = Boolean(req.body?.rated ?? true);
      const puzzle = VERIFIED_PUZZLE_CATALOG.find((p) => p.id === puzzleId);
      if (!puzzle) return res.status(404).json({ error: 'Puzzle not found.' });

      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_puzzle_progress (user_id, puzzle_id, status, attempts, last_attempt_at)
              VALUES (?, ?, ?, 1, ?)
              ON CONFLICT(user_id, puzzle_id) DO UPDATE SET
                status = excluded.status,
                attempts = attempts + 1,
                last_attempt_at = excluded.last_attempt_at`,
        args: [user.id, puzzleId, solved ? 'solved' : 'failed', Date.now()],
      });

      let ratingOut = await this.getUserRating(user.id, 'puzzles');
      let delta = 0;

      if (rated) {
        const gRes = updateGlicko2(
          { rating: ratingOut.rating, rd: ratingOut.rd, volatility: ratingOut.volatility },
          [{ rating: puzzle.rating, rd: 75, score: solved ? 1 : 0 }]
        );
        delta = gRes.delta;
        const gp = ratingOut.gamesPlayed + 1;
        ratingOut = {
          ...ratingOut,
          rating: gRes.rating,
          rd: gRes.rd,
          volatility: gRes.volatility,
          gamesPlayed: gp,
          wins: ratingOut.wins + (solved ? 1 : 0),
          losses: ratingOut.losses + (solved ? 0 : 1),
          peakRating: Math.max(ratingOut.peakRating, gRes.rating),
          lowestRating: ratingOut.gamesPlayed === 0 ? gRes.rating : Math.min(ratingOut.lowestRating, gRes.rating),
          provisional: isProvisional(gp, gRes.rd),
          lastUpdatedAt: Date.now(),
        };
        await this.saveUserRating(user.id, ratingOut, delta, puzzleId);
      }

      if (solved) {
        await this.awardLeaguePoints(user.id, 4);
        const cRes = await this.deps.client.execute({
          sql: `SELECT COUNT(*) AS cnt FROM kapchess_puzzle_progress WHERE user_id = ? AND status = 'solved'`,
          args: [user.id],
        });
        if (Number(cRes.rows[0]?.cnt ?? 0) >= 10) {
          await this.unlockAchievement(user.id, 'puzzle_10');
        }
      }

      res.json({ ok: true, rating: ratingOut, delta });
    });

    app.post('/api/kapchess/puzzles/rush', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      await this.ensureProfile(user.id);
      const mode = String(req.body?.mode ?? '3m');
      const score = Math.max(0, Math.min(200, Number(req.body?.score ?? 0)));
      const col =
        mode === '5m'
          ? 'puzzle_rush_best_5m'
          : mode === 'survival'
            ? 'puzzle_rush_best_survival'
            : 'puzzle_rush_best_3m';
      await this.deps.client.execute({
        sql: `UPDATE kapchess_profiles SET ${col} = MAX(${col}, ?), updated_at = ? WHERE user_id = ?`,
        args: [score, Date.now(), user.id],
      });
      if (score >= 10) await this.unlockAchievement(user.id, 'rush_10');
      res.json({ ok: true });
    });

    // Academy Progress
    app.post('/api/kapchess/academy/progress', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const lessonId = String(req.body?.lessonId ?? '');
      const completed = Boolean(req.body?.completed);
      const stepsCompleted = Math.max(0, Number(req.body?.stepsCompleted ?? 0));
      const now = Date.now();
      const reviewDueAt = completed ? now + 3 * 86_400_000 : now;

      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_academy_progress (user_id, lesson_id, completed, steps_completed, review_due_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id, lesson_id) DO UPDATE SET
                completed = MAX(completed, excluded.completed),
                steps_completed = MAX(steps_completed, excluded.steps_completed),
                review_due_at = excluded.review_due_at,
                updated_at = excluded.updated_at`,
        args: [user.id, lessonId, completed ? 1 : 0, stepsCompleted, reviewDueAt, now],
      });

      if (completed) {
        const cnt = await this.deps.client.execute({
          sql: `SELECT COUNT(*) AS cnt FROM kapchess_academy_progress WHERE user_id = ? AND completed = 1`,
          args: [user.id],
        });
        if (Number(cnt.rows[0]?.cnt ?? 0) >= 3) {
          await this.unlockAchievement(user.id, 'academy_3');
        }
      }
      res.json({ ok: true });
    });

    // Opening Repertoires
    app.get('/api/kapchess/repertoires', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const r = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_repertoires WHERE user_id = ? ORDER BY created_at DESC`,
        args: [user.id],
      });
      res.json({
        repertoires: r.rows.map((row) => ({
          id: String(row.id),
          color: String(row.color) as PieceColor,
          name: String(row.name),
          eco: String(row.eco),
          movesSan: safeJsonParse<string[]>(row.moves_san_json, []),
          notes: String(row.notes ?? ''),
          nextReviewAt: Number(row.next_review_at ?? 0),
        })),
      });
    });

    app.post('/api/kapchess/repertoires', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const id = `rep_${crypto.randomBytes(5).toString('hex')}`;
      const color = req.body?.color === 'b' ? 'b' : 'w';
      const name = String(req.body?.name ?? 'Custom Line').slice(0, 80);
      const eco = String(req.body?.eco ?? 'A00').slice(0, 8);
      const movesSan = Array.isArray(req.body?.movesSan) ? req.body.movesSan.slice(0, 40) : [];
      const notes = String(req.body?.notes ?? '').slice(0, 500);
      const now = Date.now();
      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_repertoires (id, user_id, color, name, eco, moves_san_json, notes, next_review_at, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, user.id, color, name, eco, JSON.stringify(movesSan), notes, now, now],
      });
      res.json({ ok: true, id });
    });

    app.delete('/api/kapchess/repertoires/:id', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      await this.deps.client.execute({
        sql: `DELETE FROM kapchess_repertoires WHERE id = ? AND user_id = ?`,
        args: [req.params.id, user.id],
      });
      res.json({ ok: true });
    });

    // Saved Analysis Studies
    app.get('/api/kapchess/studies', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const r = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_studies WHERE owner_id = ? OR is_public = 1 ORDER BY updated_at DESC LIMIT 40`,
        args: [user.id],
      });
      res.json({
        studies: r.rows.map((row) => ({
          id: String(row.id),
          ownerId: Number(row.owner_id),
          ownerName: String(row.owner_name),
          title: String(row.title),
          description: String(row.description ?? ''),
          isPublic: Number(row.is_public) === 1,
          initialFen: String(row.initial_fen),
          moves: safeJsonParse<ChessMoveRecord[]>(row.moves_json, []),
          annotations: safeJsonParse<Record<string, unknown>>(row.annotations_json, {}),
          updatedAt: Number(row.updated_at),
        })),
      });
    });

    app.post('/api/kapchess/studies', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const id = `st_${crypto.randomBytes(5).toString('hex')}`;
      const title = String(req.body?.title ?? 'Untitled Study').slice(0, 100);
      const description = String(req.body?.description ?? '').slice(0, 500);
      const isPublic = Boolean(req.body?.isPublic);
      const initialFen = String(req.body?.initialFen ?? STANDARD_START_FEN);
      const moves = Array.isArray(req.body?.moves) ? req.body.moves.slice(0, 400) : [];
      const annotations = req.body?.annotations ?? {};
      const now = Date.now();

      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_studies (id, owner_id, owner_name, title, description, is_public, initial_fen, moves_json, annotations_json, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, user.id, user.username, title, description, isPublic ? 1 : 0, initialFen, JSON.stringify(moves), JSON.stringify(annotations), now, now],
      });
      res.json({ ok: true, id });
    });

    app.delete('/api/kapchess/studies/:id', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      await this.deps.client.execute({
        sql: `DELETE FROM kapchess_studies WHERE id = ? AND owner_id = ?`,
        args: [req.params.id, user.id],
      });
      res.json({ ok: true });
    });

    // Leaderboards (100% Real KapsApp Players Only)
    app.get('/api/kapchess/leaderboards', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const category = String(req.query.category ?? 'blitz');
      const scope = String(req.query.scope ?? 'global');

      let friendIds: number[] = [];
      if (scope === 'friends') {
        const fRes = await this.deps.client.execute({
          sql: `SELECT CASE WHEN user1 = ? THEN user2 ELSE user1 END AS fid FROM friends WHERE user1 = ? OR user2 = ?`,
          args: [user.id, user.id, user.id],
        });
        friendIds = [user.id, ...fRes.rows.map((r) => Number(r.fid))];
      }

      if (category === 'league') {
        const week = getWeekKey();
        const r = await this.deps.client.execute({
          sql: `SELECT p.user_id, u.username, u.avatar, p.league_division, p.league_points
                FROM kapchess_profiles p
                JOIN users u ON u.id = p.user_id
                WHERE p.league_week_key = ?
                ORDER BY p.league_points DESC LIMIT 50`,
          args: [week],
        });
        const entries = r.rows
          .filter((row) => scope !== 'friends' || friendIds.includes(Number(row.user_id)))
          .map((row, idx) => ({
            rank: idx + 1,
            userId: Number(row.user_id),
            username: String(row.username),
            avatar: row.avatar ? String(row.avatar) : null,
            rating: Number(row.league_points ?? 0),
            division: String(row.league_division ?? 'Bronze'),
            gamesPlayed: 0,
          }));
        return res.json({ category, scope, entries });
      }

      if (category === 'puzzle_rush') {
        const r = await this.deps.client.execute({
          sql: `SELECT p.user_id, u.username, u.avatar,
                       MAX(p.puzzle_rush_best_3m, p.puzzle_rush_best_5m, p.puzzle_rush_best_survival) AS best_score
                FROM kapchess_profiles p
                JOIN users u ON u.id = p.user_id
                WHERE best_score > 0
                ORDER BY best_score DESC LIMIT 50`,
          args: [],
        });
        const entries = r.rows
          .filter((row) => scope !== 'friends' || friendIds.includes(Number(row.user_id)))
          .map((row, idx) => ({
            rank: idx + 1,
            userId: Number(row.user_id),
            username: String(row.username),
            avatar: row.avatar ? String(row.avatar) : null,
            rating: Number(row.best_score ?? 0),
            gamesPlayed: 0,
          }));
        return res.json({ category, scope, entries });
      }

      const r = await this.deps.client.execute({
        sql: `SELECT r.user_id, u.username, u.avatar, r.rating, r.rd, r.games_played, r.wins, r.draws, r.losses
              FROM kapchess_ratings r
              JOIN users u ON u.id = r.user_id
              WHERE r.category = ? AND r.games_played > 0
              ORDER BY r.rating DESC LIMIT 50`,
        args: [category],
      });

      const entries = r.rows
        .filter((row) => scope !== 'friends' || friendIds.includes(Number(row.user_id)))
        .map((row, idx) => ({
          rank: idx + 1,
          userId: Number(row.user_id),
          username: String(row.username),
          avatar: row.avatar ? String(row.avatar) : null,
          rating: Number(row.rating),
          provisional: isProvisional(Number(row.games_played), Number(row.rd)),
          gamesPlayed: Number(row.games_played),
          wins: Number(row.wins),
          draws: Number(row.draws),
          losses: Number(row.losses),
        }));

      res.json({ category, scope, entries });
    });

    // Tournaments (Arena, Swiss, Round-Robin, Knockout)
    app.get('/api/kapchess/tournaments', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const tRes = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_tournaments ORDER BY created_at DESC LIMIT 30`,
        args: [],
      });
      const list = [];
      for (const t of tRes.rows) {
        const players = sortStandings(await this.loadTournamentPlayers(String(t.id)));
        list.push({
          id: String(t.id),
          name: String(t.name),
          format: String(t.format) as TournamentFormat,
          variant: String(t.variant) as ChessVariantId,
          timeControl: safeJsonParse<TimeControlPreset>(t.time_control_json, TIME_CONTROL_PRESETS[3]),
          rated: Number(t.rated) === 1,
          status: String(t.status),
          maxPlayers: Number(t.max_players),
          roundsTotal: Number(t.rounds_total),
          currentRound: Number(t.current_round),
          durationMinutes: Number(t.duration_minutes),
          clubId: t.club_id ? String(t.club_id) : null,
          createdBy: Number(t.created_by),
          createdByName: String(t.created_by_name),
          createdAt: Number(t.created_at),
          players,
          pairings: safeJsonParse<TournamentPairing[]>(t.pairings_json, []),
        });
      }
      res.json({ tournaments: list });
    });

    app.post('/api/kapchess/tournaments', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const id = `trn_${crypto.randomBytes(5).toString('hex')}`;
      const name = String(req.body?.name ?? `${user.username}’s Tournament`).trim().slice(0, 80);
      const format: TournamentFormat = ['arena', 'swiss', 'round_robin', 'knockout'].includes(req.body?.format)
        ? req.body.format
        : 'swiss';
      const variant: ChessVariantId = req.body?.variant ?? 'standard';
      const tc = TIME_CONTROL_PRESETS.find((t) => t.id === req.body?.timeControlId) ?? TIME_CONTROL_PRESETS[3];
      const rated = Boolean(req.body?.rated ?? true);
      const maxPlayers = Math.max(2, Math.min(64, Number(req.body?.maxPlayers ?? 16)));
      const roundsTotal = Math.max(1, Math.min(11, Number(req.body?.roundsTotal ?? 5)));
      const durationMinutes = Math.max(10, Math.min(180, Number(req.body?.durationMinutes ?? 30)));
      const now = Date.now();

      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_tournaments
              (id, name, format, variant, time_control_json, rated, status, max_players, rounds_total, current_round, duration_minutes, club_id, created_by, created_by_name, created_at)
              VALUES (?, ?, ?, ?, ?, ?, 'upcoming', ?, ?, 0, ?, ?, ?, ?, ?)`,
        args: [
          id, name, format, variant, JSON.stringify(tc), rated ? 1 : 0,
          maxPlayers, roundsTotal, durationMinutes, req.body?.clubId ?? null, user.id, user.username, now,
        ],
      });

      // Creator automatically joins
      const cat = getRatingCategoryForGame(variant, tc);
      const r = await this.getUserRating(user.id, cat);
      await this.deps.client.execute({
        sql: `INSERT OR IGNORE INTO kapchess_tournament_players (tournament_id, user_id, username, rating, joined_at) VALUES (?, ?, ?, ?, ?)`,
        args: [id, user.id, user.username, r.rating, now],
      });
      await this.unlockAchievement(user.id, 'tournament_player');

      res.json({ ok: true, id });
    });

    app.post('/api/kapchess/tournaments/:id/join', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const tRes = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_tournaments WHERE id = ?`,
        args: [req.params.id],
      });
      if (tRes.rows.length === 0) return res.status(404).json({ error: 'Tournament not found.' });
      const t = tRes.rows[0];
      if (String(t.status) === 'completed') return res.status(400).json({ error: 'Tournament has ended.' });

      const tc = safeJsonParse<TimeControlPreset>(t.time_control_json, TIME_CONTROL_PRESETS[3]);
      const cat = getRatingCategoryForGame(String(t.variant) as ChessVariantId, tc);
      const r = await this.getUserRating(user.id, cat);

      await this.deps.client.execute({
        sql: `INSERT OR IGNORE INTO kapchess_tournament_players (tournament_id, user_id, username, rating, joined_at) VALUES (?, ?, ?, ?, ?)`,
        args: [req.params.id, user.id, user.username, r.rating, Date.now()],
      });
      await this.unlockAchievement(user.id, 'tournament_player');
      res.json({ ok: true });
    });

    app.post('/api/kapchess/tournaments/:id/next-round', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const tRes = await this.deps.client.execute({
        sql: `SELECT * FROM kapchess_tournaments WHERE id = ?`,
        args: [req.params.id],
      });
      if (tRes.rows.length === 0) return res.status(404).json({ error: 'Tournament not found.' });
      const t = tRes.rows[0];
      if (Number(t.created_by) !== user.id && user.is_admin !== 1) {
        return res.status(403).json({ error: 'Only the tournament organizer can start or advance rounds.' });
      }

      let players = await this.loadTournamentPlayers(req.params.id);
      if (players.length < 2) return res.status(400).json({ error: 'Need at least 2 players to start.' });

      const format = String(t.format) as TournamentFormat;
      const nextRound = Number(t.current_round) + 1;
      const roundsTotal = Number(t.rounds_total);
      const existingPairings = safeJsonParse<TournamentPairing[]>(t.pairings_json, []);

      if (format !== 'arena' && nextRound > roundsTotal) {
        await this.deps.client.execute({
          sql: `UPDATE kapchess_tournaments SET status = 'completed' WHERE id = ?`,
          args: [req.params.id],
        });
        return res.json({ ok: true, status: 'completed' });
      }

      const newPairings =
        format === 'swiss'
          ? generateSwissRound(players, nextRound)
          : format === 'round_robin'
            ? generateRoundRobinRound(players, nextRound)
            : format === 'knockout'
              ? generateKnockoutRound(players, nextRound)
              : generateArenaPairings(players, nextRound);

      const tc = safeJsonParse<TimeControlPreset>(t.time_control_json, TIME_CONTROL_PRESETS[3]);
      const variant = String(t.variant) as ChessVariantId;
      const rated = Number(t.rated) === 1;

      for (const pair of newPairings) {
        if (pair.blackId === null || pair.result === 'BYE') {
          players = applyTournamentResult(players, format, pair.whiteId, null, 'BYE');
        } else {
          const g = await this.createOnlineGame({
            white: { id: pair.whiteId, username: pair.whiteName },
            black: { id: pair.blackId, username: pair.blackName },
            variant,
            timeControl: tc,
            rated,
            mode: 'tournament',
            tournamentId: req.params.id,
          });
          pair.gameId = g.id;
        }
      }

      const allPairings = [...existingPairings, ...newPairings];
      players = recomputeTieBreaks(players, allPairings);
      await this.saveTournamentPlayers(req.params.id, players);

      const now = Date.now();
      await this.deps.client.execute({
        sql: `UPDATE kapchess_tournaments SET status = 'active', current_round = ?, started_at = COALESCE(started_at, ?), pairings_json = ? WHERE id = ?`,
        args: [nextRound, now, JSON.stringify(allPairings), req.params.id],
      });

      res.json({ ok: true, round: nextRound, pairings: newPairings });
    });

    // Clubs, Discussions & Vote Chess
    app.get('/api/kapchess/clubs', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const cRes = await this.deps.client.execute({ sql: `SELECT * FROM kapchess_clubs ORDER BY created_at DESC LIMIT 30`, args: [] });
      const clubs = [];
      for (const c of cRes.rows) {
        const clubId = String(c.id);
        const [mRes, pRes, vRes] = await Promise.all([
          this.deps.client.execute({ sql: `SELECT user_id, username, role FROM kapchess_club_members WHERE club_id = ?`, args: [clubId] }),
          this.deps.client.execute({ sql: `SELECT * FROM kapchess_club_posts WHERE club_id = ? ORDER BY created_at DESC LIMIT 20`, args: [clubId] }),
          this.deps.client.execute({ sql: `SELECT * FROM kapchess_vote_chess WHERE club_id = ? ORDER BY created_at DESC LIMIT 5`, args: [clubId] }),
        ]);
        const isMember = mRes.rows.some((m) => Number(m.user_id) === user.id);
        if (Number(c.is_public) === 0 && !isMember) continue;
        clubs.push({
          id: clubId,
          name: String(c.name),
          description: String(c.description ?? ''),
          isPublic: Number(c.is_public) === 1,
          ownerId: Number(c.owner_id),
          ownerName: String(c.owner_name),
          accentColor: String(c.accent_color ?? '#10b981'),
          members: mRes.rows.map((m) => ({ userId: Number(m.user_id), username: String(m.username), role: String(m.role) })),
          posts: pRes.rows.map((p) => ({
            id: String(p.id),
            authorName: String(p.author_name),
            kind: String(p.kind),
            title: String(p.title),
            body: String(p.body),
            createdAt: Number(p.created_at),
          })),
          voteGames: vRes.rows.map((v) => ({
            id: String(v.id),
            title: String(v.title),
            fen: String(v.fen),
            moves: safeJsonParse<ChessMoveRecord[]>(v.moves_json, []),
            status: String(v.status),
            turn: String(v.turn) as PieceColor,
            votes: safeJsonParse<Record<string, string>>(v.votes_json, {}),
          })),
        });
      }
      res.json({ clubs });
    });

    app.post('/api/kapchess/clubs', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const id = `club_${crypto.randomBytes(5).toString('hex')}`;
      const name = String(req.body?.name ?? '').trim().slice(0, 60);
      if (!name) return res.status(400).json({ error: 'Club name is required.' });
      const description = String(req.body?.description ?? '').trim().slice(0, 400);
      const isPublic = req.body?.isPublic !== false;
      const accent = String(req.body?.accentColor ?? '#10b981').slice(0, 20);
      const now = Date.now();

      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_clubs (id, name, description, is_public, owner_id, owner_name, accent_color, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, name, description, isPublic ? 1 : 0, user.id, user.username, accent, now],
      });
      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_club_members (club_id, user_id, username, role, joined_at) VALUES (?, ?, ?, 'owner', ?)`,
        args: [id, user.id, user.username, now],
      });
      // Seed an active club Vote Chess board automatically
      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_vote_chess (id, club_id, title, fen, moves_json, status, turn, votes_json, created_at)
              VALUES (?, ?, ?, ?, '[]', 'active', 'w', '{}', ?)`,
        args: [`vc_${crypto.randomBytes(4).toString('hex')}`, id, `${name} Vote Chess #1`, STANDARD_START_FEN, now],
      });
      await this.unlockAchievement(user.id, 'club_member');
      res.json({ ok: true, id });
    });

    app.post('/api/kapchess/clubs/:id/join', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const cRes = await this.deps.client.execute({ sql: `SELECT is_public FROM kapchess_clubs WHERE id = ?`, args: [req.params.id] });
      if (cRes.rows.length === 0) return res.status(404).json({ error: 'Club not found.' });
      if (Number(cRes.rows[0].is_public) === 0) return res.status(403).json({ error: 'Private club requires invite.' });

      await this.deps.client.execute({
        sql: `INSERT OR IGNORE INTO kapchess_club_members (club_id, user_id, username, role, joined_at) VALUES (?, ?, ?, 'member', ?)`,
        args: [req.params.id, user.id, user.username, Date.now()],
      });
      await this.unlockAchievement(user.id, 'club_member');
      res.json({ ok: true });
    });

    app.post('/api/kapchess/clubs/:id/posts', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const mRes = await this.deps.client.execute({
        sql: `SELECT role FROM kapchess_club_members WHERE club_id = ? AND user_id = ?`,
        args: [req.params.id, user.id],
      });
      if (mRes.rows.length === 0) return res.status(403).json({ error: 'Join the club first to post.' });
      const kind = req.body?.kind === 'announcement' && ['owner', 'admin'].includes(String(mRes.rows[0].role)) ? 'announcement' : 'discussion';
      const title = String(req.body?.title ?? '').trim().slice(0, 100);
      const body = String(req.body?.body ?? '').trim().slice(0, 1000);
      if (!title || !body) return res.status(400).json({ error: 'Title and message are required.' });

      await this.deps.client.execute({
        sql: `INSERT INTO kapchess_club_posts (id, club_id, author_id, author_name, kind, title, body, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [`cp_${crypto.randomBytes(5).toString('hex')}`, req.params.id, user.id, user.username, kind, title, body, Date.now()],
      });
      res.json({ ok: true });
    });

    app.post('/api/kapchess/vote-chess/:id/vote', async (req, res) => {
      const user = await auth(req, res);
      if (!user) return;
      const vRes = await this.deps.client.execute({ sql: `SELECT * FROM kapchess_vote_chess WHERE id = ?`, args: [req.params.id] });
      if (vRes.rows.length === 0) return res.status(404).json({ error: 'Vote chess game not found.' });
      const v = vRes.rows[0];
      const uci = String(req.body?.uci ?? '').trim();
      const applyNow = Boolean(req.body?.executeTopVote);
      const fen = String(v.fen);
      const moves = safeJsonParse<ChessMoveRecord[]>(v.moves_json, []);
      const votes = safeJsonParse<Record<string, string>>(v.votes_json, {});

      if (uci) {
        const test = applyMove(fen, uci, 'standard');
        if (!test) return res.status(400).json({ error: 'Illegal move vote.' });
        votes[String(user.id)] = test.move.uci;
      }

      if (applyNow && Object.keys(votes).length > 0) {
        const tally = new Map<string, number>();
        for (const mv of Object.values(votes)) tally.set(mv, (tally.get(mv) ?? 0) + 1);
        const topUci = Array.from(tally.entries()).sort((a, b) => b[1] - a[1])[0][0];
        const applied = applyMove(fen, topUci, 'standard');
        if (applied) {
          moves.push({
            ply: moves.length + 1,
            uci: applied.move.uci,
            san: applied.move.san,
            from: applied.move.from,
            to: applied.move.to,
            piece: applied.move.piece,
            color: applied.move.color,
            fen: applied.fen,
            timestampMs: Date.now(),
          });
          const nextTurn = applied.fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
          await this.deps.client.execute({
            sql: `UPDATE kapchess_vote_chess SET fen = ?, moves_json = ?, status = ?, turn = ?, votes_json = '{}' WHERE id = ?`,
            args: [applied.fen, JSON.stringify(moves), applied.status, nextTurn, req.params.id],
          });
          return res.json({ ok: true, fen: applied.fen, moves });
        }
      }

      await this.deps.client.execute({
        sql: `UPDATE kapchess_vote_chess SET votes_json = ? WHERE id = ?`,
        args: [JSON.stringify(votes), req.params.id],
      });
      res.json({ ok: true, votes });
    });

    // Player Profile, Rating History Charts & Insights
    app.get('/api/kapchess/profile/:username', async (req, res) => {
      const viewer = await auth(req, res);
      if (!viewer) return;
      const uRes = await this.deps.client.execute({
        sql: `SELECT id, username, avatar FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`,
        args: [req.params.username],
      });
      if (uRes.rows.length === 0) return res.status(404).json({ error: 'Player not found.' });
      const targetId = Number(uRes.rows[0].id);

      const [ratings, histRes, gamesRes, achRes] = await Promise.all([
        this.getAllUserRatings(targetId),
        this.deps.client.execute({
          sql: `SELECT category, rating, delta, created_at FROM kapchess_rating_history WHERE user_id = ? ORDER BY created_at ASC LIMIT 200`,
          args: [targetId],
        }),
        this.deps.client.execute({
          sql: `SELECT * FROM kapchess_games WHERE status = 'completed' AND (white_id = ? OR black_id = ?) ORDER BY completed_at DESC LIMIT 100`,
          args: [targetId, targetId],
        }),
        this.deps.client.execute({
          sql: `SELECT achievement_id, unlocked_at FROM kapchess_achievements WHERE user_id = ?`,
          args: [targetId],
        }),
      ]);

      // Compute real insights from persisted games
      let whiteWins = 0, whiteGames = 0, blackWins = 0, blackGames = 0;
      const openingStats = new Map<string, { eco: string; name: string; games: number; wins: number; draws: number; losses: number }>();

      for (const r of gamesRes.rows) {
        const isW = Number(r.white_id) === targetId;
        const result = String(r.result);
        const won = (isW && result === '1-0') || (!isW && result === '0-1');
        const drew = result === '1/2-1/2';
        if (isW) {
          whiteGames++;
          if (won) whiteWins++;
        } else {
          blackGames++;
          if (won) blackWins++;
        }
        const eco = String(r.opening_eco ?? 'A00');
        const name = String(r.opening_name ?? 'Unclassified');
        const cur = openingStats.get(name) ?? { eco, name, games: 0, wins: 0, draws: 0, losses: 0 };
        cur.games++;
        if (won) cur.wins++;
        else if (drew) cur.draws++;
        else cur.losses++;
        openingStats.set(name, cur);
      }

      res.json({
        user: {
          id: targetId,
          username: String(uRes.rows[0].username),
          avatar: uRes.rows[0].avatar ? String(uRes.rows[0].avatar) : null,
          online: this.deps.onlineUsers.has(targetId),
        },
        ratings,
        ratingHistory: histRes.rows.map((h) => ({
          category: String(h.category),
          rating: Number(h.rating),
          delta: Number(h.delta),
          createdAt: Number(h.created_at),
        })),
        insights: {
          totalCompletedGames: gamesRes.rows.length,
          whiteWinRate: whiteGames > 0 ? Math.round((whiteWins / whiteGames) * 100) : 0,
          blackWinRate: blackGames > 0 ? Math.round((blackWins / blackGames) * 100) : 0,
          whiteGames,
          blackGames,
          topOpenings: Array.from(openingStats.values()).sort((a, b) => b.games - a.games).slice(0, 8),
        },
        achievements: achRes.rows.map((a) => ({
          id: String(a.achievement_id),
          unlockedAt: Number(a.unlocked_at),
        })),
      });
    });
  }
}
