export type TeamId = "red" | "blue" | "spectator";

export type StadiumId =
  | "classic"
  | "big"
  | "small"
  | "rounded"
  | "hockey"
  | "futsal"
  | "huge";

export type PitchThemeId =
  | "classic_grass"
  | "night_stadium"
  | "ice_hockey"
  | "futsal_wood"
  | "street_asphalt"
  | "neon_turf";

export type BallStyleId = "classic" | "golden" | "futsal" | "ice_puck" | "fire";

export type PhysicsPresetId = "classic" | "fast" | "low_gravity" | "power_shot";

export type BotRole = "general" | "keeper" | "defender" | "attacker";

export type BotDifficulty = "easy" | "normal" | "pro" | "kapstreme";

export type MatchPhase = "lobby" | "kickoff" | "playing" | "goal_scored" | "match_over";

export interface TeamKit {
  name?: string;
  angle: number; // degrees 0..360
  textColor: string; // hex #RRGGBB
  colors: string[]; // 1..3 hex colors for stripes
}

export interface HaxMatchSettings {
  stadium: StadiumId;
  scoreLimit: number; // 0 = unlimited
  timeLimit: number; // seconds, 0 = unlimited
  teamsLocked: boolean;
  pitchTheme: PitchThemeId;
  ballStyle: BallStyleId;
  physicsPreset: PhysicsPresetId;
  kickPowerMultiplier: number; // 0.6..1.6
  playerSpeedMultiplier: number; // 0.7..1.5
  ballBounciness: number; // 0.3..0.95
  botCount: number; // 0..6
  botDifficulty: BotDifficulty;
  botRoles?: Record<string, BotRole>; // stable bot_1..bot_6 assignments
  redKit: TeamKit;
  blueKit: TeamKit;
}

export interface HaxInputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  kick: boolean;
}

export interface HaxSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bCoef: number;
  cMask: number;
  cGroup: number;
  visible?: boolean;
  color?: string;
  width?: number;
}

export interface HaxGoalPost {
  x: number;
  y: number;
  radius: number;
  bCoef: number;
  color: string;
}

export interface HaxStadium {
  id: StadiumId;
  name: string;
  subtitle: string;
  recommendedPlayers: string;
  width: number; // outer half-width (total outer width = 2 * width)
  height: number; // outer half-height
  fieldWidth: number; // inner pitch half-width
  fieldHeight: number; // inner pitch half-height
  goalHalfHeight: number; // half-opening of each goal
  goalDepth: number; // depth of goal net
  centerCircleRadius: number;
  cornerRadius: number; // chamfer/bevel at pitch corners
  behindGoalPlayable?: boolean; // hockey rink style
  defaultTheme: PitchThemeId;
  playerRadius: number;
  ballRadius: number;
  ballInvMass: number;
  ballDamping: number;
  ballBCoef: number;
  playerAcceleration: number;
  playerKickingAcceleration: number;
  playerDamping: number;
  playerBCoef: number;
  kickStrength: number;
  segments: HaxSegment[];
  goalPosts: HaxGoalPost[];
}

export interface HaxPlayerEntity {
  id: string;
  userId: number;
  username: string;
  avatar: string; // 1-2 char jersey badge or emoji
  team: TeamId;
  isBot: boolean;
  botRole?: BotRole;
  botDifficulty?: BotDifficulty;
  isHost: boolean;
  isAdmin: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  kickHeld: boolean;
  kickConsumed: boolean;
  kickFlash: number; // 0..1 visual pulse when kicking
  goals: number;
  assists: number;
  touches: number;
  shots?: number;
  shotsOnTarget?: number;
  chancesCreated?: number;
  ping?: number;
}

export interface HaxBallEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  spin: number;
  lastTouchId: string | null;
  lastTouchTeam: "red" | "blue" | null;
  prevTouchId: string | null;
  prevTouchTeam: "red" | "blue" | null;
}

export interface HaxGoalBanner {
  scoringTeam: "red" | "blue";
  scorerName: string;
  assistName: string | null;
  isOwnGoal: boolean;
  scoredAtSec: number;
}

export interface HaxSimEvent {
  type: "kick" | "post" | "wall" | "goal" | "whistle" | "overtime" | "match_over";
  x?: number;
  y?: number;
  power?: number;
  team?: "red" | "blue";
}

export interface HaxMatchSnapshot {
  tick: number;
  phase: MatchPhase;
  paused: boolean;
  pauseCountdown: number;
  elapsedSec: number;
  overtime: boolean;
  scoreRed: number;
  scoreBlue: number;
  kickoffTeam: "red" | "blue";
  goalTimer: number;
  goalBanner: HaxGoalBanner | null;
  winner: "red" | "blue" | "draw" | null;
  ball: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
    spin: number;
  };
  players: Array<{
    id: string;
    userId: number;
    username: string;
    avatar: string;
    team: TeamId;
    isBot: boolean;
    botRole?: BotRole;
    isHost: boolean;
    isAdmin: boolean;
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
    kickHeld: boolean;
    kickFlash: number;
    goals: number;
    assists: number;
    touches: number;
  shots?: number;
  shotsOnTarget?: number;
  chancesCreated?: number;
    ping?: number;
  }>;
  stats: {
    redPossessionTicks: number;
    bluePossessionTicks: number;
    redShots: number;
    blueShots: number;
  };
}

export interface HaxChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderTeam: TeamId | "system";
  text: string;
  timestamp: number;
}

export interface HaxRoomSummary {
  roomCode: string;
  name: string;
  hostUsername: string;
  stadium: StadiumId;
  pitchTheme: PitchThemeId;
  scoreLimit: number;
  timeLimit: number;
  playerCount: number;
  maxPlayers: number;
  hasPassword: boolean;
  phase: MatchPhase;
  scoreRed: number;
  scoreBlue: number;
  botCount: number;
  botDifficulty?: BotDifficulty;
}

export interface HaxBotMatchContext {
  scoreRed: number;
  scoreBlue: number;
  elapsedSec: number;
  timeLimit: number;
  scoreLimit: number;
  overtime: boolean;
  phase: MatchPhase;
  playerSpeedMultiplier: number;
  ballBounciness: number;
}

export interface HaxRoomState {
  roomCode: string;
  name: string;
  maxPlayers: number;
  hasPassword: boolean;
  hostSocketId: string;
  hostUserId: number;
  settings: HaxMatchSettings;
  snapshot: HaxMatchSnapshot;
  chat: HaxChatMessage[];
}

export interface HaxClientPrefs {
  avatar: string;
  controlScheme: "both" | "wasd" | "arrows";
  zoomMode: "auto" | "1.0" | "1.25" | "1.5";
  showNames: boolean;
  showPing: boolean;
  showKickRing: boolean;
  muted: boolean;
  volume: number; // 0..1
  touchControls: "auto" | "on" | "off";
}

export const COLLISION_MASK = {
  BALL: 1,
  RED: 2,
  BLUE: 4,
  WALL: 8,
  RED_KO: 16,
  BLUE_KO: 32,
  ALL: 63,
} as const;
