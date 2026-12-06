import type { HaxBallEntity, HaxBotMatchContext, HaxPlayerEntity, HaxStadium } from "../types";

export type TacticalMode =
  | "balanced"
  | "aggressive"
  | "possession"
  | "defensive"
  | "counterattack"
  | "late_pressure";

export type DynamicRole =
  | "primary_attacker"
  | "support_attacker"
  | "playmaker"
  | "interceptor"
  | "defender"
  | "goal_protector";

export interface BallTrajectoryPoint {
  tick: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bounced: boolean;
  entersRedGoal: boolean;
  entersBlueGoal: boolean;
}

export interface PlayerInterceptInfo {
  playerId: string;
  team: "red" | "blue";
  tick: number;
  x: number;
  y: number;
  margin: number; // negative means arrival after trajectory end
  goalSide: boolean; // true if player is currently between ball and own goal
}

export interface KickEvaluation {
  scoresOwnGoal: boolean;
  scoresOppGoal: boolean;
  goalTick: number;
  bouncedGoal: boolean;
  minOppInterceptMargin: number; // >0 means opponent cannot intercept before goal
  blockedImmediately: boolean;
  passTargetId: string | null;
  passScore: number;
  progressX: number; // signed forward progress along attack dir
  safetyScore: number;
  finalX: number;
  finalY: number;
}

export interface TeamFramePlan {
  tick: number;
  team: "red" | "blue";
  stadiumId: string;
  rosterKey: string;
  mode: TacticalMode;
  trajectory: BallTrajectoryPoint[];
  threatTick: number; // earliest tick ball enters OUR goal (-1 if none)
  threatX: number;
  threatY: number;
  oppThreatTick: number; // earliest tick ball enters OPP goal (-1 if none)
  bestMateIntercept: PlayerInterceptInfo | null;
  bestOppIntercept: PlayerInterceptInfo | null;
  intercepts: Map<string, PlayerInterceptInfo>;
  roles: Map<string, DynamicRole>;
  primaryAttackerId: string | null;
  goalProtectorId: string | null;
  ballPossessionTeam: "red" | "blue" | "contested";
}

export interface KapstremeParams {
  // Steering & ball approach
  pursuitLookahead: number; // ticks of velocity lead during full-speed pursuit
  precisionLookahead: number; // fraction of natural coasting distance during fine alignment
  approachOffsetFar: number; // extra offset behind ball when lining up from afar
  approachOffsetNear: number; // tight strike offset behind ball when close
  wrapMargin: number; // extra radius clearance when wrapping around wrong side of ball
  teammateSpacingRadius: number; // minimum comfortable separation between teammates
  teammateRepulsionWeight: number;

  // Shooting, passing & clearing thresholds
  shotOpenMargin: number; // min opponent intercept margin to fire immediately
  bankShotThreshold: number; // min value for taking a wall-rebound bank shot
  passValueThreshold: number; // minimum pass advantage over dribbling
  clearDangerZoneFrac: number; // fraction of fieldWidth from own goal considered danger zone
  pressureRadius: number; // opponent proximity that triggers faster shot/clearance
  kickoffAngleOffset: number; // Y offset for angled kickoff strike

  // 1v1 Duelist parameters
  duelShadowLagMargin: number; // ticks behind opponent before switching to goal-side shadow
  duelShadowDepth: number; // distance goal-side of ball when shadowing in 1v1
  duelCommitAdvanceX: number; // aggressiveness of forward push in 1v1

  // Goalkeeper & Defensive positioning
  keeperBaseDepth: number; // default depth off goal line
  keeperAngleAdvance: number; // how aggressively keeper cuts shooting angle
  keeperRushMargin: number; // ticks ahead of opponent required for keeper rush
  keeperRushMaxFrac: number; // max fieldWidth fraction keeper will rush out to
  defenderLineRatio: number; // fraction of ball distance from own goal for defender
  interceptorOffset: number; // forward shading for interceptor role

  // Offensive support & teamwork
  supportLeadX: number; // forward offset of support attacker relative to ball
  supportSpreadY: number; // lateral spread fraction of fieldHeight for support attacker
  roleHysteresis: number; // cost bonus for preserving previous tick's role

  // Adaptive mode sensitivity
  leadDefenseMargin: number; // score lead that triggers defensive mode
  lateGameSec: number; // seconds remaining for late-game tactical shifts
}

export const DEFAULT_KAPSTREME_PARAMS: KapstremeParams = {
  pursuitLookahead: 9.5,
  precisionLookahead: 0.62,
  approachOffsetFar: 22,
  approachOffsetNear: 2.2,
  wrapMargin: 13,
  teammateSpacingRadius: 56,
  teammateRepulsionWeight: 0.65,

  shotOpenMargin: -1.5,
  bankShotThreshold: 0.77,
  passValueThreshold: 0.42,
  clearDangerZoneFrac: 0.42,
  pressureRadius: 58,
  kickoffAngleOffset: 15.5,

  duelShadowLagMargin: 3.5,
  duelShadowDepth: 54,
  duelCommitAdvanceX: 16,

  keeperBaseDepth: 24,
  keeperAngleAdvance: 0.24,
  keeperRushMargin: 6.0,
  keeperRushMaxFrac: 0.62,
  defenderLineRatio: 0.46,
  interceptorOffset: 55,

  supportLeadX: 107,
  supportSpreadY: 0.40,
  roleHysteresis: 16,

  leadDefenseMargin: 2,
  lateGameSec: 32,
};

export interface KapstremeDecisionInput {
  bot: HaxPlayerEntity;
  teammates: HaxPlayerEntity[];
  opponents: HaxPlayerEntity[];
  ball: HaxBallEntity;
  stadium: HaxStadium;
  tick: number;
  kickoffBlocked: boolean;
  kickPowerMultiplier: number;
  context?: HaxBotMatchContext;
  params?: KapstremeParams;
}
