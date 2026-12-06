import {
  COLLISION_MASK,
  HaxGoalPost,
  HaxMatchSettings,
  HaxSegment,
  HaxStadium,
  PhysicsPresetId,
  PitchThemeId,
  StadiumId,
  TeamKit,
} from "./types";

export interface KitPreset {
  id: string;
  name: string;
  kit: TeamKit;
}

export const KIT_PRESETS: KitPreset[] = [
  { id: "classic_red", name: "Klasik Kırmızı", kit: { name: "Klasik Kırmızı", angle: 0, textColor: "#FFFFFF", colors: ["#E56E56"] } },
  { id: "classic_blue", name: "Klasik Mavi", kit: { name: "Klasik Mavi", angle: 0, textColor: "#FFFFFF", colors: ["#5689E5"] } },
  { id: "bjk", name: "Siyah Beyaz", kit: { name: "Siyah Beyaz", angle: 0, textColor: "#F59E0B", colors: ["#18181B", "#F8FAFC", "#18181B"] } },
  { id: "gs", name: "Sarı Kırmızı", kit: { name: "Sarı Kırmızı", angle: 0, textColor: "#FFFFFF", colors: ["#C8102E", "#FDB913"] } },
  { id: "fb", name: "Sarı Lacivert", kit: { name: "Sarı Lacivert", angle: 0, textColor: "#FFFFFF", colors: ["#00205B", "#FFED00", "#00205B"] } },
  { id: "ts", name: "Bordo Mavi", kit: { name: "Bordo Mavi", angle: 0, textColor: "#FFFFFF", colors: ["#7A1C32", "#38BDF8", "#7A1C32"] } },
  { id: "brazil", name: "Brezilya", kit: { name: "Brezilya", angle: 45, textColor: "#064E3B", colors: ["#FACC15", "#22C55E", "#FACC15"] } },
  { id: "argentina", name: "Arjantin", kit: { name: "Arjantin", angle: 0, textColor: "#0F172A", colors: ["#38BDF8", "#FFFFFF", "#38BDF8"] } },
  { id: "crimson_gold", name: "Kızıl Altın", kit: { name: "Kızıl Altın", angle: 60, textColor: "#FEF08A", colors: ["#991B1B", "#DC2626", "#7F1D1D"] } },
  { id: "cobalt_ice", name: "Buz Mavisi", kit: { name: "Buz Mavisi", angle: 60, textColor: "#FFFFFF", colors: ["#1D4ED8", "#3B82F6", "#1E3A8A"] } },
  { id: "emerald", name: "Zümrüt", kit: { name: "Zümrüt", angle: 90, textColor: "#FFFFFF", colors: ["#059669", "#10B981", "#047857"] } },
  { id: "obsidian", name: "Gece Altın", kit: { name: "Gece Altın", angle: 45, textColor: "#FDE68A", colors: ["#0F172A", "#334155", "#0F172A"] } },
];

export interface PitchThemeSpec {
  id: PitchThemeId;
  name: string;
  outerBg: string;
  turfA: string;
  turfB: string;
  lineColor: string;
  borderColor: string;
  netColor: string;
  netFill: string;
  woodGrain?: boolean;
  iceSheen?: boolean;
  floodlights?: boolean;
}

export const PITCH_THEMES: Record<PitchThemeId, PitchThemeSpec> = {
  classic_grass: {
    id: "classic_grass",
    name: "Klasik Çim",
    outerBg: "#5B7858",
    turfA: "#718C5A",
    turfB: "#688252",
    lineColor: "#C7E6BD",
    borderColor: "#465E42",
    netColor: "#E2E8F0",
    netFill: "rgba(255,255,255,0.08)",
  },
  night_stadium: {
    id: "night_stadium",
    name: "Gece Stadyumu",
    outerBg: "#16241F",
    turfA: "#1E4631",
    turfB: "#193D2A",
    lineColor: "rgba(241, 245, 249, 0.85)",
    borderColor: "#0F172A",
    netColor: "#CBD5E1",
    netFill: "rgba(248,250,252,0.09)",
    floodlights: true,
  },
  ice_hockey: {
    id: "ice_hockey",
    name: "Buz Pisti",
    outerBg: "#334155",
    turfA: "#DCEBF7",
    turfB: "#D3E5F4",
    lineColor: "#DC2626",
    borderColor: "#1E293B",
    netColor: "#475569",
    netFill: "rgba(15,23,42,0.08)",
    iceSheen: true,
  },
  futsal_wood: {
    id: "futsal_wood",
    name: "Salon Parke",
    outerBg: "#4A2E1B",
    turfA: "#B87D4B",
    turfB: "#AD7342",
    lineColor: "#FEF3C7",
    borderColor: "#362113",
    netColor: "#FDE68A",
    netFill: "rgba(255,255,255,0.09)",
    woodGrain: true,
  },
  street_asphalt: {
    id: "street_asphalt",
    name: "Sokak Sahası",
    outerBg: "#1E242B",
    turfA: "#343D46",
    turfB: "#2F3841",
    lineColor: "#E2E8F0",
    borderColor: "#11161C",
    netColor: "#94A3B8",
    netFill: "rgba(255,255,255,0.07)",
  },
  neon_turf: {
    id: "neon_turf",
    name: "Turnuva Arena",
    outerBg: "#0F172A",
    turfA: "#163038",
    turfB: "#132930",
    lineColor: "#5EEAD4",
    borderColor: "#09101D",
    netColor: "#99F6E4",
    netFill: "rgba(94,234,212,0.09)",
    floodlights: true,
  },
};

export const PHYSICS_PRESETS: Record<
  PhysicsPresetId,
  {
    name: string;
    desc: string;
    kickPowerMultiplier: number;
    playerSpeedMultiplier: number;
    ballBounciness: number;
  }
> = {
  classic: {
    name: "Klasik HaxBall",
    desc: "Orijinal HaxBall dengesi",
    kickPowerMultiplier: 1.0,
    playerSpeedMultiplier: 1.0,
    ballBounciness: 0.5,
  },
  fast: {
    name: "Hızlı Tempo",
    desc: "Seri paslar ve yüksek hız",
    kickPowerMultiplier: 1.18,
    playerSpeedMultiplier: 1.22,
    ballBounciness: 0.62,
  },
  low_gravity: {
    name: "Buz / Kaygan",
    desc: "Düşük sürtünme, uzun sekişler",
    kickPowerMultiplier: 1.08,
    playerSpeedMultiplier: 1.1,
    ballBounciness: 0.85,
  },
  power_shot: {
    name: "Roket Şut",
    desc: "Sert şutlar ve güçlü sekme",
    kickPowerMultiplier: 1.42,
    playerSpeedMultiplier: 1.06,
    ballBounciness: 0.72,
  },
};

function buildStandardSegments(
  fw: number,
  fh: number,
  gh: number,
  gd: number,
  corner: number,
  behindGoalPlayable: boolean,
): { segments: HaxSegment[]; goalPosts: HaxGoalPost[] } {
  const segments: HaxSegment[] = [];
  const ballMask = COLLISION_MASK.BALL;
  const wallGroup = COLLISION_MASK.WALL;
  const allMask = COLLISION_MASK.ALL;
  const c = Math.max(0, Math.min(corner, Math.min(fw, fh) * 0.35));

  // Pitch boundary segments (collide with BALL only, unless behindGoalPlayable is true for hockey boards)
  const pitchMask = behindGoalPlayable ? allMask : ballMask;

  // Top & Bottom pitch lines
  segments.push({ x0: -fw + c, y0: -fh, x1: fw - c, y1: -fh, bCoef: 1.0, cMask: pitchMask, cGroup: wallGroup, visible: false });
  segments.push({ x0: -fw + c, y0: fh, x1: fw - c, y1: fh, bCoef: 1.0, cMask: pitchMask, cGroup: wallGroup, visible: false });

  if (behindGoalPlayable) {
    // Hockey outer rink end boards (players and puck stay inside full rink, goals sit slightly forward)
    segments.push({ x0: -fw, y0: -fh + c, x1: -fw, y1: fh - c, bCoef: 1.0, cMask: allMask, cGroup: wallGroup, visible: false });
    segments.push({ x0: fw, y0: -fh + c, x1: fw, y1: fh - c, bCoef: 1.0, cMask: allMask, cGroup: wallGroup, visible: false });
  } else {
    // Left pitch wall above & below goal mouth
    segments.push({ x0: -fw, y0: -fh + c, x1: -fw, y1: -gh, bCoef: 1.0, cMask: ballMask, cGroup: wallGroup, visible: false });
    segments.push({ x0: -fw, y0: gh, x1: -fw, y1: fh - c, bCoef: 1.0, cMask: ballMask, cGroup: wallGroup, visible: false });
    // Right pitch wall above & below goal mouth
    segments.push({ x0: fw, y0: -fh + c, x1: fw, y1: -gh, bCoef: 1.0, cMask: ballMask, cGroup: wallGroup, visible: false });
    segments.push({ x0: fw, y0: gh, x1: fw, y1: fh - c, bCoef: 1.0, cMask: ballMask, cGroup: wallGroup, visible: false });
  }

  // Optional 45-degree corner bevels (Rounded / Hockey / Futsal)
  if (c > 0) {
    segments.push({ x0: -fw, y0: -fh + c, x1: -fw + c, y1: -fh, bCoef: 1.0, cMask: pitchMask, cGroup: wallGroup, visible: true, color: "#C7E6BD", width: 3 });
    segments.push({ x0: fw - c, y0: -fh, x1: fw, y1: -fh + c, bCoef: 1.0, cMask: pitchMask, cGroup: wallGroup, visible: true, color: "#C7E6BD", width: 3 });
    segments.push({ x0: fw, y0: fh - c, x1: fw - c, y1: fh, bCoef: 1.0, cMask: pitchMask, cGroup: wallGroup, visible: true, color: "#C7E6BD", width: 3 });
    segments.push({ x0: -fw + c, y0: fh, x1: -fw, y1: fh - c, bCoef: 1.0, cMask: pitchMask, cGroup: wallGroup, visible: true, color: "#C7E6BD", width: 3 });
  }

  // Goal net cages (back + top + bottom of both goals)
  const gx = behindGoalPlayable ? fw - gd - 56 : fw;
  // Left Goal Cage (Red defends left)
  segments.push({ x0: -gx, y0: -gh, x1: -gx - gd, y1: -gh, bCoef: 0.12, cMask: allMask, cGroup: wallGroup, visible: true, color: "#1E293B", width: 3 });
  segments.push({ x0: -gx - gd, y0: -gh, x1: -gx - gd, y1: gh, bCoef: 0.12, cMask: allMask, cGroup: wallGroup, visible: true, color: "#1E293B", width: 3 });
  segments.push({ x0: -gx - gd, y0: gh, x1: -gx, y1: gh, bCoef: 0.12, cMask: allMask, cGroup: wallGroup, visible: true, color: "#1E293B", width: 3 });

  // Right Goal Cage (Blue defends right)
  segments.push({ x0: gx, y0: -gh, x1: gx + gd, y1: -gh, bCoef: 0.12, cMask: allMask, cGroup: wallGroup, visible: true, color: "#1E293B", width: 3 });
  segments.push({ x0: gx + gd, y0: -gh, x1: gx + gd, y1: gh, bCoef: 0.12, cMask: allMask, cGroup: wallGroup, visible: true, color: "#1E293B", width: 3 });
  segments.push({ x0: gx + gd, y0: gh, x1: gx, y1: gh, bCoef: 0.12, cMask: allMask, cGroup: wallGroup, visible: true, color: "#1E293B", width: 3 });

  const goalPosts: HaxGoalPost[] = [
    { x: -gx, y: -gh, radius: 8, bCoef: 0.5, color: "#E56E56" },
    { x: -gx, y: gh, radius: 8, bCoef: 0.5, color: "#E56E56" },
    { x: gx, y: -gh, radius: 8, bCoef: 0.5, color: "#5689E5" },
    { x: gx, y: gh, radius: 8, bCoef: 0.5, color: "#5689E5" },
  ];

  return { segments, goalPosts };
}

function makeStadium(cfg: {
  id: StadiumId;
  name: string;
  subtitle: string;
  recommendedPlayers: string;
  width: number;
  height: number;
  fieldWidth: number;
  fieldHeight: number;
  goalHalfHeight: number;
  goalDepth: number;
  centerCircleRadius: number;
  cornerRadius: number;
  behindGoalPlayable?: boolean;
  defaultTheme: PitchThemeId;
  ballRadius?: number;
  ballDamping?: number;
  playerDamping?: number;
  kickStrength?: number;
  playerAcceleration?: number;
}): HaxStadium {
  const { segments, goalPosts } = buildStandardSegments(
    cfg.fieldWidth,
    cfg.fieldHeight,
    cfg.goalHalfHeight,
    cfg.goalDepth,
    cfg.cornerRadius,
    Boolean(cfg.behindGoalPlayable),
  );
  return {
    id: cfg.id,
    name: cfg.name,
    subtitle: cfg.subtitle,
    recommendedPlayers: cfg.recommendedPlayers,
    width: cfg.width,
    height: cfg.height,
    fieldWidth: cfg.fieldWidth,
    fieldHeight: cfg.fieldHeight,
    goalHalfHeight: cfg.goalHalfHeight,
    goalDepth: cfg.goalDepth,
    centerCircleRadius: cfg.centerCircleRadius,
    cornerRadius: cfg.cornerRadius,
    behindGoalPlayable: cfg.behindGoalPlayable,
    defaultTheme: cfg.defaultTheme,
    playerRadius: 15,
    ballRadius: cfg.ballRadius ?? 10,
    ballInvMass: 1.0,
    ballDamping: cfg.ballDamping ?? 0.99,
    ballBCoef: 0.5,
    playerAcceleration: cfg.playerAcceleration ?? 0.1,
    playerKickingAcceleration: (cfg.playerAcceleration ?? 0.1) * 0.7,
    playerDamping: cfg.playerDamping ?? 0.96,
    playerBCoef: 0.5,
    kickStrength: cfg.kickStrength ?? 5.4,
    segments,
    goalPosts,
  };
}

export const STADIUMS: Record<StadiumId, HaxStadium> = {
  classic: makeStadium({
    id: "classic",
    name: "Klasik",
    subtitle: "Orijinal HaxBall dengesi",
    recommendedPlayers: "1v1 – 3v3",
    width: 420,
    height: 200,
    fieldWidth: 370,
    fieldHeight: 170,
    goalHalfHeight: 64,
    goalDepth: 32,
    centerCircleRadius: 70,
    cornerRadius: 0,
    defaultTheme: "classic_grass",
  }),
  small: makeStadium({
    id: "small",
    name: "Küçük (1v1)",
    subtitle: "Hızlı refleks ve birebir düello",
    recommendedPlayers: "1v1 – 2v2",
    width: 350,
    height: 175,
    fieldWidth: 310,
    fieldHeight: 148,
    goalHalfHeight: 56,
    goalDepth: 28,
    centerCircleRadius: 58,
    cornerRadius: 0,
    defaultTheme: "street_asphalt",
  }),
  rounded: makeStadium({
    id: "rounded",
    name: "Yuvarlak Köşe",
    subtitle: "Topun köşede sıkışmadığı akıcı saha",
    recommendedPlayers: "2v2 – 3v3",
    width: 430,
    height: 210,
    fieldWidth: 380,
    fieldHeight: 180,
    goalHalfHeight: 66,
    goalDepth: 32,
    centerCircleRadius: 70,
    cornerRadius: 56,
    defaultTheme: "classic_grass",
  }),
  big: makeStadium({
    id: "big",
    name: "Büyük (3v3 / 4v4)",
    subtitle: "Klasik turnuva ve pas oyunu",
    recommendedPlayers: "3v3 – 4v4",
    width: 600,
    height: 270,
    fieldWidth: 550,
    fieldHeight: 240,
    goalHalfHeight: 80,
    goalDepth: 36,
    centerCircleRadius: 85,
    cornerRadius: 0,
    defaultTheme: "night_stadium",
  }),
  hockey: makeStadium({
    id: "hockey",
    name: "Buz Hokeyi",
    subtitle: "Kale arkası oynanabilir, kaygan buz",
    recommendedPlayers: "2v2 – 4v4",
    width: 500,
    height: 240,
    fieldWidth: 480,
    fieldHeight: 220,
    goalHalfHeight: 58,
    goalDepth: 28,
    centerCircleRadius: 72,
    cornerRadius: 68,
    behindGoalPlayable: true,
    defaultTheme: "ice_hockey",
    ballRadius: 9,
    ballDamping: 0.994,
    playerDamping: 0.975,
    kickStrength: 6.1,
    playerAcceleration: 0.088,
  }),
  futsal: makeStadium({
    id: "futsal",
    name: "Futsal Pro",
    subtitle: "Salon futbolu, keskin pas temposu",
    recommendedPlayers: "3v3 – 4v4",
    width: 560,
    height: 265,
    fieldWidth: 505,
    fieldHeight: 230,
    goalHalfHeight: 74,
    goalDepth: 34,
    centerCircleRadius: 80,
    cornerRadius: 30,
    defaultTheme: "futsal_wood",
    ballRadius: 8.5,
    ballDamping: 0.988,
    kickStrength: 5.8,
  }),
  huge: makeStadium({
    id: "huge",
    name: "Dev Stadyum",
    subtitle: "5v5+ kalabalık derbi maçları",
    recommendedPlayers: "4v4 – 6v6",
    width: 750,
    height: 350,
    fieldWidth: 685,
    fieldHeight: 310,
    goalHalfHeight: 96,
    goalDepth: 42,
    centerCircleRadius: 100,
    cornerRadius: 24,
    defaultTheme: "night_stadium",
    kickStrength: 6.0,
  }),
};

export const STADIUM_LIST: HaxStadium[] = [
  STADIUMS.classic,
  STADIUMS.big,
  STADIUMS.small,
  STADIUMS.rounded,
  STADIUMS.hockey,
  STADIUMS.futsal,
  STADIUMS.huge,
];

export function createDefaultSettings(): HaxMatchSettings {
  return {
    stadium: "classic",
    scoreLimit: 3,
    timeLimit: 180,
    teamsLocked: false,
    pitchTheme: "classic_grass",
    ballStyle: "classic",
    physicsPreset: "classic",
    kickPowerMultiplier: 1.0,
    playerSpeedMultiplier: 1.0,
    ballBounciness: 0.5,
    botCount: 2,
    botDifficulty: "normal",
    redKit: { ...KIT_PRESETS[0].kit, colors: [...KIT_PRESETS[0].kit.colors] },
    blueKit: { ...KIT_PRESETS[1].kit, colors: [...KIT_PRESETS[1].kit.colors] },
  };
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function sanitizeKit(input: Partial<TeamKit> | undefined, fallback: TeamKit): TeamKit {
  if (!input || typeof input !== "object") {
    return { ...fallback, colors: [...fallback.colors] };
  }
  const rawColors = Array.isArray(input.colors) ? input.colors.filter(isValidHexColor).slice(0, 3) : [];
  const colors = rawColors.length > 0 ? rawColors : [...fallback.colors];
  const angle = Number.isFinite(Number(input.angle))
    ? ((Math.round(Number(input.angle)) % 360) + 360) % 360
    : fallback.angle;
  const textColor = isValidHexColor(input.textColor) ? input.textColor : fallback.textColor;
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 24) : fallback.name;
  return { name, angle, textColor, colors };
}

export function sanitizeSettings(
  patch: Partial<HaxMatchSettings> | undefined,
  current: HaxMatchSettings,
): HaxMatchSettings {
  if (!patch || typeof patch !== "object") return current;
  const stadium: StadiumId =
    typeof patch.stadium === "string" && patch.stadium in STADIUMS
      ? (patch.stadium as StadiumId)
      : current.stadium;
  const pitchTheme: PitchThemeId =
    typeof patch.pitchTheme === "string" && patch.pitchTheme in PITCH_THEMES
      ? (patch.pitchTheme as PitchThemeId)
      : current.pitchTheme;
  const ballStyle =
    patch.ballStyle === "classic" ||
    patch.ballStyle === "golden" ||
    patch.ballStyle === "futsal" ||
    patch.ballStyle === "ice_puck" ||
    patch.ballStyle === "fire"
      ? patch.ballStyle
      : current.ballStyle;
  const physicsPreset: PhysicsPresetId =
    typeof patch.physicsPreset === "string" && patch.physicsPreset in PHYSICS_PRESETS
      ? (patch.physicsPreset as PhysicsPresetId)
      : current.physicsPreset;
  const botDifficulty =
    patch.botDifficulty === "easy" ||
    patch.botDifficulty === "normal" ||
    patch.botDifficulty === "pro" ||
    patch.botDifficulty === "kapstreme"
      ? patch.botDifficulty
      : current.botDifficulty;

  const clampNum = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.max(min, Math.min(max, n));
  };

  return {
    stadium,
    scoreLimit: Math.round(clampNum(patch.scoreLimit, 0, 20, current.scoreLimit)),
    timeLimit: Math.round(clampNum(patch.timeLimit, 0, 1200, current.timeLimit)),
    teamsLocked: typeof patch.teamsLocked === "boolean" ? patch.teamsLocked : current.teamsLocked,
    pitchTheme,
    ballStyle,
    physicsPreset,
    kickPowerMultiplier: Number(clampNum(patch.kickPowerMultiplier, 0.6, 1.6, current.kickPowerMultiplier).toFixed(2)),
    playerSpeedMultiplier: Number(clampNum(patch.playerSpeedMultiplier, 0.7, 1.5, current.playerSpeedMultiplier).toFixed(2)),
    ballBounciness: Number(clampNum(patch.ballBounciness, 0.3, 0.95, current.ballBounciness).toFixed(2)),
    botCount: Math.round(clampNum(patch.botCount, 0, 6, current.botCount)),
    botDifficulty,
    botRoles: Object.fromEntries(Array.from({ length: 6 }, (_, i) => {
      const id = `bot_${i + 1}`;
      const value = patch.botRoles && typeof patch.botRoles === 'object' ? patch.botRoles[id] : undefined;
      return [id, value === 'general' || value === 'keeper' || value === 'defender' || value === 'attacker' ? value : current.botRoles?.[id] || 'general'];
    })),
    redKit: sanitizeKit(patch.redKit, current.redKit),
    blueKit: sanitizeKit(patch.blueKit, current.blueKit),
  };
}

/** Actual scoring line, including the inset goals on hockey-style rinks. */
export function getGoalLineX(stadium: HaxStadium): number {
  return stadium.behindGoalPlayable ? stadium.fieldWidth - stadium.goalDepth - 56 : stadium.fieldWidth;
}
