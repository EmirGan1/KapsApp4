export type IntroSkitType = "derby_dream" | "dream_wakeup";

export type MidDrawEventType =
  | "freeze_whack"
  | "turbo_rush"
  | "final_three_drama";

export interface ShowSkitSegment {
  id: string;
  type: IntroSkitType;
  startMs: number;
  endMs: number;
  headline: string;
  subline: string;
  variant: number;
  /** Key climax timestamp (ms) — e.g. the exact goal strike or wake-up bubble pop */
  impactMs?: number;
}

export interface MidDrawEventSegment {
  id: string;
  type: MidDrawEventType;
  startMs: number;
  endMs: number;
  /** 0-based index of the box associated with this event */
  targetBoxIndex: number;
  /** Exact timestamp(s) in ms where Uğur's hand strikes the table */
  impactTimesMs?: number[];
  doubleWhack?: boolean;
  headline: string;
  subline: string;
}

export interface NewYearDrawShowPlan {
  version: 1;
  seed: number;
  mode: "official" | "demo";
  /** Duration of the crafted opening sequence (Derby Dream + Wake-Up) before real 3-2-1 countdown */
  introDurationMs: number;
  /** Start timestamp of the REAL 3-2-1 countdown (ms from startedAtMs) */
  countdownStartMs: number;
  /** Real countdown duration (3000ms) */
  countdownMs: number;
  /** Exact seal timestamp (ms from startedAtMs) for each box 0..N-1 */
  boxSealTimesMs: number[];
  /** Crafted, deterministic opening story acts (Derby Dream -> Dream Wake-Up) */
  introSkits: ShowSkitSegment[];
  /** Crafted, cohesive mid-draw highlights (Freeze & Whack -> Turbo Surge -> Final 3 Drama) */
  midEvents: MidDrawEventSegment[];
  /** Total duration until status='completed' (strictly <= 235_000 ms for official) */
  totalDurationMs: number;
}

/** Max allowed official ceremony length: strictly under 4 minutes (240s) */
export const MAX_OFFICIAL_DRAW_DURATION_MS = 235_000;

type RandomIntFn = (minInclusive: number, maxExclusive: number) => number;

const defaultRandInt: RandomIntFn = (min: number, max: number) =>
  min + Math.floor(Math.random() * Math.max(1, max - min));

/**
 * Generates ONE crafted, cohesive, deterministic Master Ceremony Sequence.
 * Zero random skit roulette — zero repeated animations!
 * Pure visual choreography & box timing — NEVER touches or leaks any pairing data!
 *
 * Story Arc (~72s official for 24 participants, ~50s demo):
 * 1. Act 1a (derby_dream, ~18.5s): Uğur wears a Beşiktaş black-and-white striped jersey,
 *    dribbles past a Galatasaray defender at 90+4', smashes a top-corner derby winner past
 *    the diving goalkeeper, celebrates with eagle wings — then the stadium ripples into clouds!
 * 2. Act 1b (dream_wakeup, ~4.7s): Dream thought-bubbles pop back into Uğur's head as everyone's
 *    screen transitions smoothly into the real KapsApp studio; Uğur wakes up sheepishly!
 * 3. Act 2 (real_countdown, 3.0s): Authentic 3-2-1 countdown + Uğur's wink & golden table activation.
 * 4. Act 3 (Cohesive Box Sealing):
 *    - Brisk first half (~1.05s/box)
 *    - Halfway signature climax: Freeze & Uğur's iconic table whack (freeze_whack, ~5.8s)
 *    - Immediate golden overdrive recovery: 4 rapid-fire boxes (turbo_rush)
 *    - Dramatic final 3 buildup (final_three_drama) -> Grand Finale confetti!
 */
export function generateNewYearDrawShowPlan(
  participantCount: number,
  mode: "official" | "demo",
  randInt: RandomIntFn = defaultRandInt
): NewYearDrawShowPlan {
  const count = Math.max(2, Math.floor(participantCount));
  const seed = randInt(100_000, 999_999);
  const isOfficial = mode === "official";
  const isSmall = count <= 6;

  // --- ACT 1: CRAFTED BEŞİKTAŞ vs. GS DERBY DREAM + WAKE-UP TRANSITION ---
  const dreamDurMs = isSmall ? 11_500 : isOfficial ? 18_500 : 15_500;
  const wakeupDurMs = isSmall ? 3_400 : isOfficial ? 4_700 : 4_000;

  const derbyDream: ShowSkitSegment = {
    id: "act_1_derby_dream",
    type: "derby_dream",
    startMs: 0,
    endMs: dreamDurMs,
    headline: "90+4' DERBİ RÜYASI · BEŞİKTAŞ - GALATASARAY",
    subline: "Uğur siyah-beyaz formayla ceza sahasına giriyor...",
    variant: 0,
    // Exact moment the ball crashes into the top corner net (u = 0.54)
    impactMs: Math.round(dreamDurMs * 0.54),
  };

  const dreamWakeup: ShowSkitSegment = {
    id: "act_2_dream_wakeup",
    type: "dream_wakeup",
    startMs: dreamDurMs,
    endMs: dreamDurMs + wakeupDurMs,
    headline: "MEĞER RÜYAYMIŞ! STÜDYOYA DÖNÜYORUZ!",
    subline: "Uğur hocam uyan! Yılbaşı çekilişi başladı — tüm ekranlar sahnede!",
    variant: 0,
    // Exact moment the dream thought-bubble pops away to reveal the real studio (u = 0.38)
    impactMs: Math.round(dreamDurMs + wakeupDurMs * 0.38),
  };

  const introSkits: ShowSkitSegment[] = [derbyDream, dreamWakeup];
  const introDurationMs = dreamWakeup.endMs;
  const countdownStartMs = introDurationMs;
  const countdownMs = 3000;

  // --- ACT 2 & 3: COHESIVE, BRISK BOX SEALING + SIGNATURE MID-DRAW ARC ---
  const midEvents: MidDrawEventSegment[] = [];
  const boxSealTimesMs: number[] = [];

  // Signature halfway freeze & Uğur table whack (exclusively once, right at midpoint)
  const freezeBoxIdx = count >= 4 ? Math.floor(count * 0.5) : count === 3 ? 1 : -1;

  // Immediate golden turbo overdrive right after Uğur's smack jolts the machine back on
  const turboStartIdx = count >= 10 && freezeBoxIdx >= 0 ? freezeBoxIdx + 1 : -1;
  const turboEndIdx =
    turboStartIdx >= 0 ? Math.min(count - 4, turboStartIdx + 3) : -1;

  // Dramatic final 3 boxes
  const finalThreeStartIdx = count >= 8 ? count - 3 : -1;

  let boxCursor = countdownStartMs + countdownMs;

  for (let i = 0; i < count; i++) {
    if (i === 0) {
      // Box #1 seals right as Uğur's golden hand strike activates the table
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (i === freezeBoxIdx) {
      // Signature Mid-Draw Climax: Table freezes in ice -> Uğur winds up & whacks it back to life!
      const freezeDuration = isOfficial ? 5_800 : 4_600;
      const evStart = boxCursor + 200;
      const evEnd = boxCursor + freezeDuration;
      const impactTime = Math.round(evStart + (evEnd - evStart) * 0.72);

      midEvents.push({
        id: `mid_freeze_whack_${i}`,
        type: "freeze_whack",
        startMs: evStart,
        endMs: evEnd,
        targetBoxIndex: i,
        impactTimesMs: [impactTime],
        doubleWhack: false,
        headline: "EYVAH! ÇEKİLİŞ YARIDA DONDU!",
        subline: "Tablo buz tuttu! Uğur uzanıp kutuya vurarak devam ettiriyor...",
      });

      boxCursor = evEnd + 160;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (turboStartIdx >= 0 && turboEndIdx >= turboStartIdx && i === turboStartIdx) {
      // Uğur's smack jolts the draw board into a golden Turbo Overdrive for 4 rapid boxes!
      const turboStep = isOfficial ? 360 : 280;
      const turboBoxCount = turboEndIdx - turboStartIdx + 1;
      midEvents.push({
        id: `mid_turbo_rush_${i}`,
        type: "turbo_rush",
        startMs: boxCursor + 60,
        endMs: boxCursor + turboBoxCount * turboStep + 450,
        targetBoxIndex: i,
        headline: "VURUŞ İŞE YARADI · TURBO MODU!",
        subline: "Makine tam gaz açıldı — gizli kutular seri halde mühürleniyor!",
      });
      boxCursor += turboStep;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (turboStartIdx >= 0 && i > turboStartIdx && i <= turboEndIdx) {
      boxCursor += isOfficial ? 360 : 280;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (finalThreeStartIdx >= 0 && i === finalThreeStartIdx) {
      const fStep = isOfficial ? 1_600 : 1_050;
      midEvents.push({
        id: `mid_final_three_${i}`,
        type: "final_three_drama",
        startMs: boxCursor + 80,
        endMs: boxCursor + fStep * 3 + 650,
        targetBoxIndex: i,
        headline: "SON 3 KUTU · BÜYÜK FİNAL!",
        subline: "Nefesler tutuldu... Yılbaşı 2026 eşleşmeleri tamamlanıyor!",
      });
      boxCursor += fStep;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (finalThreeStartIdx >= 0 && i > finalThreeStartIdx) {
      boxCursor += isOfficial ? 1_600 : 1_050;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Crisp, rhythmic standard sealing cadence
    const stepMs = isOfficial ? (isSmall ? 1_000 : 1_050) : isSmall ? 620 : 680;
    boxCursor += stepMs;
    boxSealTimesMs.push(boxCursor);
  }

  const completionBufferMs = isOfficial ? 1_500 : 1_000;
  let totalDurationMs = boxCursor + completionBufferMs;

  // Hard safety ceiling: official ceremony NEVER exceeds MAX_OFFICIAL_DRAW_DURATION_MS (235s < 4 min)
  if (totalDurationMs > MAX_OFFICIAL_DRAW_DURATION_MS) {
    const startOfBoxes = countdownStartMs + countdownMs;
    const currentBoxSpan = Math.max(1, totalDurationMs - startOfBoxes);
    const allowedBoxSpan = Math.max(10_000, MAX_OFFICIAL_DRAW_DURATION_MS - startOfBoxes);
    const ratio = allowedBoxSpan / currentBoxSpan;
    const rescale = (ms: number) =>
      ms <= startOfBoxes ? ms : Math.round(startOfBoxes + (ms - startOfBoxes) * ratio);

    for (let i = 0; i < boxSealTimesMs.length; i++) {
      boxSealTimesMs[i] = rescale(boxSealTimesMs[i]);
    }
    for (const ev of midEvents) {
      ev.startMs = rescale(ev.startMs);
      ev.endMs = rescale(ev.endMs);
      if (ev.impactTimesMs) {
        ev.impactTimesMs = ev.impactTimesMs.map(rescale);
      }
    }
    totalDurationMs = Math.min(MAX_OFFICIAL_DRAW_DURATION_MS, rescale(totalDurationMs));
  }

  return {
    version: 1,
    seed,
    mode,
    introDurationMs,
    countdownStartMs,
    countdownMs,
    boxSealTimesMs,
    introSkits,
    midEvents,
    totalDurationMs,
  };
}

/**
 * Computes how many boxes have sealed by `elapsedMs`.
 * Supports both crafted `showPlan.boxSealTimesMs` and legacy linear timing.
 */
export function getRevealedBoxCountAt(
  elapsedMs: number,
  status: "waiting" | "drawing" | "completed",
  participantCount: number,
  timing: { countdownMs: number; stepIntervalMs: number },
  showPlan?: NewYearDrawShowPlan | null
): number {
  if (status === "waiting") return 0;
  if (status === "completed") return participantCount;

  if (showPlan && Array.isArray(showPlan.boxSealTimesMs) && showPlan.boxSealTimesMs.length > 0) {
    let sealed = 0;
    const times = showPlan.boxSealTimesMs;
    for (let i = 0; i < times.length && i < participantCount; i++) {
      if (elapsedMs >= times[i]) sealed++;
      else break;
    }
    return sealed;
  }

  if (elapsedMs < timing.countdownMs) return 0;
  const afterCountdown = elapsedMs - timing.countdownMs;
  return Math.min(
    participantCount,
    Math.floor(afterCountdown / Math.max(1, timing.stepIntervalMs)) + 1
  );
}

/**
 * Returns real countdown seconds left (3, 2, 1) during the actual final countdown window,
 * or 0 outside that window.
 */
export function getRealCountdownSecondsLeft(
  elapsedMs: number,
  status: "waiting" | "drawing" | "completed",
  timing: { countdownMs: number },
  showPlan?: NewYearDrawShowPlan | null
): number {
  if (status !== "drawing") return 0;
  const cdStart = showPlan ? showPlan.countdownStartMs : 0;
  const cdDur = showPlan ? showPlan.countdownMs : timing.countdownMs;
  if (elapsedMs < cdStart || elapsedMs >= cdStart + cdDur) return 0;
  return Math.max(1, Math.ceil((cdStart + cdDur - elapsedMs) / 1000));
}

export interface ActiveShowMoment {
  stage: "waiting" | "intro_skit" | "real_countdown" | "drawing" | "completed";
  introSkit: ShowSkitSegment | null;
  midEvent: MidDrawEventSegment | null;
  isFrozen: boolean;
  headline: string | null;
  subline: string | null;
}

export function getActiveShowMoment(
  status: "waiting" | "drawing" | "completed",
  elapsedMs: number,
  showPlan?: NewYearDrawShowPlan | null
): ActiveShowMoment {
  if (status === "waiting") {
    return {
      stage: "waiting",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: null,
      subline: null,
    };
  }
  if (status === "completed") {
    return {
      stage: "completed",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: null,
      subline: null,
    };
  }
  if (!showPlan) {
    return {
      stage: "drawing",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: null,
      subline: null,
    };
  }

  if (elapsedMs < showPlan.countdownStartMs) {
    const activeIntro =
      showPlan.introSkits.find((s) => elapsedMs >= s.startMs && elapsedMs < s.endMs) ??
      showPlan.introSkits[showPlan.introSkits.length - 1] ??
      null;
    return {
      stage: "intro_skit",
      introSkit: activeIntro,
      midEvent: null,
      isFrozen: false,
      headline: activeIntro?.headline ?? "CANLI YAYIN BAŞLIYOR",
      subline: activeIntro?.subline ?? "Uğur sahneye geliyor...",
    };
  }

  if (elapsedMs < showPlan.countdownStartMs + showPlan.countdownMs) {
    return {
      stage: "real_countdown",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: "GERİ SAYIM BAŞLADI!",
      subline: "Uğur sahnede — yılbaşı eşleşmeleri mühürleniyor!",
    };
  }

  const activeMid =
    showPlan.midEvents.find((ev) => elapsedMs >= ev.startMs && elapsedMs < ev.endMs) ?? null;
  const lastImpact = activeMid?.impactTimesMs?.length
    ? activeMid.impactTimesMs[activeMid.impactTimesMs.length - 1]
    : null;
  const isFrozen =
    activeMid?.type === "freeze_whack" && (lastImpact === null || elapsedMs < lastImpact + 160);

  return {
    stage: "drawing",
    introSkit: null,
    midEvent: activeMid,
    isFrozen,
    headline: activeMid?.headline ?? null,
    subline: activeMid?.subline ?? null,
  };
}
