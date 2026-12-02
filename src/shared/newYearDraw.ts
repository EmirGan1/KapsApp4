import type { NewYearDrawShowPlan } from "./newYearDrawShow";
export type {
  IntroSkitType,
  MidDrawEventType,
  ShowSkitSegment,
  MidDrawEventSegment,
  NewYearDrawShowPlan,
  ActiveShowMoment,
  DrawCountdownParts,
  FilmSceneId,
  FilmSceneDef,
  FilmMusicMood,
  FilmSfxId,
  FilmSfxCue,
  FilmSpeaker,
  FilmSubtitleCue,
  FilmCueSheetRow,
} from "./newYearDrawShow";
export {
  FILM_TITLE_TR,
  FILM_FINAL_TITLE_TR,
  FILM_FINAL_SUBTITLE_TR,
  FILM_TOTAL_DURATION_MS,
  FILM_SCENES,
  FILM_SUBTITLE_CUES,
  FILM_SFX_CUES,
  FILM_MASTER_CUE_SHEET,
  MAX_OFFICIAL_DRAW_DURATION_MS,
  DRAW_SCHEDULED_TARGET_ISO,
  DRAW_SCHEDULED_TARGET_MS,
  DRAW_PRE_CREEP_WINDOW_MS,
  formatTimecodeMs,
  computeBoxSealTimesMs,
  getFilmSceneAt,
  getActiveSubtitleAt,
  getDrawCountdownParts,
  generateNewYearDrawShowPlan,
  getRevealedBoxCountAt,
  getRealCountdownSecondsLeft,
  getActiveShowMoment,
  FilmCueScheduler,
} from "./newYearDrawShow";

export const NEW_YEAR_DRAW_KEY = "yilbasi_2026" as const;

export const NEW_YEAR_DRAW_PARTICIPANTS: readonly string[] = [
  "Emirhan Madenci",
  "Enis Kılıç Kepenek",
  "Kaan Akyüz",
  "Poyraz Emre Birdoğan",
  "Emre Mengi",
  "Rüzgar Kara",
  "Süleyman Barış Sezgin",
  "Alp Mülayimsi",
  "Erkin Efe Uzun",
  "Mir Salih Abay",
  "Sarp Güneş",
  "Melih Akbulut",
  "Can Kilitçi",
  "Serhat Ege Akkalyoncu",
  "Duru Didem Yenihayat",
  "Nahide Ada Aras",
  "Defne Aksu",
  "Defne Beren Durmaz",
  "Mavi Çetin",
  "Büşra Kızılca",
  "Tuana Kahraman",
  "Işıl Müstecaplıoğlu",
  "Leyla Din",
  "Çağla Kaçamak",
] as const;

export const DRAW_STARTER_USERNAMES = ["emirgan", "ugur"] as const;
export const DRAW_MANAGER_USERNAME = "emirgan" as const;

export const NEW_YEAR_DRAW_TIMING = {
  countdownMs: 3000,
  stepIntervalMs: 750,
  completionBufferMs: 11_000,
  get totalDurationMs(): number {
    return 220_000;
  },
} as const;

export type NewYearDrawStatus = "waiting" | "drawing" | "completed";

export function getNewYearDrawTiming(count: number) {
  return {
    countdownMs: NEW_YEAR_DRAW_TIMING.countdownMs,
    stepIntervalMs: Math.max(250, Math.round(18_000 / Math.max(1, count))),
    totalDurationMs: NEW_YEAR_DRAW_TIMING.totalDurationMs,
  };
}

export interface NewYearDrawParticipantPublic {
  included?: boolean;
  id: number;
  fullName: string;
  displayOrder: number;
  isAssigned: boolean;
  isCurrentUser: boolean;
  /** Only populated for emirgan management view; never leaks pairing info */
  assignedUserId?: number | null;
  assignedUsername?: string | null;
  assignedAvatar?: string | null;
  assignedColor?: string | null;
}


export interface NewYearDrawViewerInfo {
  userId: number;
  username: string;
  isEmirgan: boolean;
  canManageParticipants: boolean;
  canStartDraw: boolean;
  canRunDemo: boolean;
  canResetDraw: boolean;
  myParticipantId: number | null;
  myParticipantName: string | null;
  hasRevealed: boolean;
}

export interface NewYearDrawCountdownTest {
  testId: string;
  startedByUsername: string;
  countdownStartedAtMs: number;
  leadMs: number;
  targetMs: number;
  endsAtMs: number;
  serverNowMs: number;
  timing: {
    countdownMs: number;
    stepIntervalMs: number;
    totalDurationMs: number;
  };
  showPlan: NewYearDrawShowPlan;
  participants: Array<{
    id: number;
    fullName: string;
    displayOrder: number;
  }>;
}

export interface NewYearDrawPublicState {
  drawKey: string;
  status: NewYearDrawStatus;
  participantCount: number;
  assignedCount: number;
  allAssigned: boolean;
  assignmentsLocked: boolean;
  startedAt: string | null;
  startedAtMs: number | null;
  completedAt: string | null;
  startedByUsername: string | null;
  serverNowMs: number;
  timing: {
    countdownMs: number;
    stepIntervalMs: number;
    totalDurationMs: number;
  };
  showPlan?: NewYearDrawShowPlan | null;
  countdownTest?: NewYearDrawCountdownTest | null;
  participants: NewYearDrawParticipantPublic[];
  managementParticipants?: NewYearDrawParticipantPublic[];
  viewer: NewYearDrawViewerInfo;
}

export interface NewYearDrawAssignableUser {
  id: number;
  username: string;
  avatar: string | null;
  color: string | null;
  assignedParticipantId: number | null;
  assignedParticipantName: string | null;
}

export interface NewYearDrawRevealResult {
  myParticipantId: number;
  myFullName: string;
  partnerParticipantId: number;
  partnerFullName: string;
  messageTr: string;
  revealedAt: string;
  isDemo?: boolean;
}

export interface NewYearDrawStartedEvent {
  drawKey: string;
  status: NewYearDrawStatus;
  startedAt: string;
  startedAtMs: number;
  startedByUsername: string;
  timing: {
    countdownMs: number;
    stepIntervalMs: number;
    totalDurationMs: number;
  };
  showPlan?: NewYearDrawShowPlan | null;
}

export interface NewYearDrawResetEvent {
  drawKey: string;
  resetByUsername: string;
  resetAt: string;
}
