export type IntroSkitType =
  | "mic_check"
  | "fake_countdown"
  | "power_flicker"
  | "soap_opera_zoom"
  | "fake_99_freeze"
  | "fairness_scan"
  | "confetti_premature"
  | "vip_spotlight"
  | "shuffle_vortex"
  | "drumroll_tease";

export type MidDrawEventType =
  | "freeze_whack"
  | "turbo_rush"
  | "suspense_heartbeat"
  | "snowstorm_party"
  | "ugur_photobomb"
  | "final_three_drama";

export interface ShowSkitSegment {
  id: string;
  type: IntroSkitType;
  startMs: number;
  endMs: number;
  headline: string;
  subline: string;
  /** Random variant (0 or 1) for visual & comedic variety */
  variant: number;
  /** Exact climax timestamp (ms) for skits with a punchline beat */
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
  /** Randomized comedy intro duration before the real 3-2-1 countdown */
  introDurationMs: number;
  /** Start timestamp of the REAL 3-2-1 countdown (ms from startedAtMs) */
  countdownStartMs: number;
  /** Real countdown duration (3000ms) */
  countdownMs: number;
  /** Exact seal timestamp (ms from startedAtMs) for each box 0..N-1 */
  boxSealTimesMs: number[];
  /** Shuffled randomized opening comedy skits (strictly zero duplicates) */
  introSkits: ShowSkitSegment[];
  /** Mid-draw comedy disruptions (strictly zero duplicates; always includes freeze_whack when N >= 3) */
  midEvents: MidDrawEventSegment[];
  /** Total duration until status='completed' (strictly <= 235_000 ms for official) */
  totalDurationMs: number;
}

/** Max allowed official ceremony length: strictly under 4 minutes (240s) */
export const MAX_OFFICIAL_DRAW_DURATION_MS = 235_000;

interface IntroSkitTemplate {
  type: IntroSkitType;
  minMs: number;
  maxMs: number;
  headlines: readonly [string, string];
  sublines: readonly [string, string];
  hasImpact?: boolean;
  impactRatio?: number;
}

/**
 * 10 completely distinct, snappy (4.4s - 6.2s) intro animations.
 * Every skit has its own exclusive visual prop/lighting/character gag — ZERO repeats!
 */
const INTRO_SKIT_POOL: readonly IntroSkitTemplate[] = [
  {
    type: "mic_check",
    minMs: 4400,
    maxMs: 5400,
    headlines: ["STÜDYO SES & EKOLAYZER TESTİ", "CANLI YAYIN SES KONTROLÜ"],
    sublines: [
      "Ses 1-2-3... Arka sıradan tahta net görünüyor mu?",
      "Mikrofonlar açık, canlı yayın ekolayzerı tam güçte!",
    ],
  },
  {
    type: "fake_countdown",
    minMs: 4800,
    maxMs: 5800,
    headlines: ["SAHTE GERİ SAYIM ŞAKASI!", "BAŞLIYOR SANDINIZ DEĞİL Mİ?"],
    sublines: [
      "3... 2... 1... ŞAKA ŞAKA! Daha yeni ısınıyoruz!",
      "Tam başlıyorduk ama Uğur biraz daha gerilim istedi...",
    ],
    hasImpact: true,
    impactRatio: 0.66,
  },
  {
    type: "power_flicker",
    minMs: 4800,
    maxMs: 5900,
    headlines: ["STÜDYO ELEKTRİKLERİ KESİLDİ!", "ACİL DURUM FENERİ DEVREDE!"],
    sublines: [
      "Trafo attı sandınız değil mi? Yedek jeneratör hemen geldi!",
      "Stüdyo karardı! Uğur projektörleri tek hamlede geri yakıyor...",
    ],
    hasImpact: true,
    impactRatio: 0.62,
  },
  {
    type: "soap_opera_zoom",
    minMs: 4600,
    maxMs: 5600,
    headlines: ["YEŞİLÇAM DRAMATİK YAKIN ÇEKİM!", "BÜYÜK GİZEM BAŞLIYOR..."],
    sublines: [
      "DUM! DUM! DUUUM! Kim kime çıkacak acaba...",
      "Sinema barları indi, herkes nefesini tuttu!",
    ],
  },
  {
    type: "fake_99_freeze",
    minMs: 5000,
    maxMs: 6000,
    headlines: ["KURA MOTORU %99'DA TAKILDI!", "KLASİK %99 YÜKLEME ŞAKASI!"],
    sublines: [
      "Son %1 gelmiyor! Uğur parmağını şıklatınca hemen düzeliyor...",
      "RAM doldu sandık ama %100'e fırladı!",
    ],
    hasImpact: true,
    impactRatio: 0.64,
  },
  {
    type: "fairness_scan",
    minMs: 4500,
    maxMs: 5500,
    headlines: ["LAZER ADALET TARAMASI!", "TORPİL KONTROLÜ: %0,00"],
    sublines: [
      "Tüm katılımcılar lazerle tarandı · Herkes için eşit olasılık onaylandı!",
      "Kriptografik adalet testi %100 geçti!",
    ],
  },
  {
    type: "confetti_premature",
    minMs: 4400,
    maxMs: 5300,
    headlines: ["DURUN! KONFETİ ERKEN PATLADI!", "YANLIŞ DÜĞMEYE BASILDI!"],
    sublines: [
      "Daha çekiliş başlamadı! Stüdyo ekibi heyecandan konfetiyi bastı!",
      "Kutlama için biraz erken ama atmosfer şahane oldu!",
    ],
    hasImpact: true,
    impactRatio: 0.24,
  },
  {
    type: "vip_spotlight",
    minMs: 4400,
    maxMs: 5400,
    headlines: ["STÜDYO SPOT IŞIKLARI ŞOVU!", "ŞAMPİYONLAR LİGİ ATMOSFERİ!"],
    sublines: [
      "Altın spotlar sahneyi tarıyor, salon coşkuya hazır!",
      "Uğur kalabalığı selamlıyor, ışık şovu tam gaz!",
    ],
  },
  {
    type: "shuffle_vortex",
    minMs: 4600,
    maxMs: 5600,
    headlines: ["KAR FIRTINASI & İSİM KARIŞTIRMA!", "TÜM İSİMLER HAVADA UÇUŞUYOR!"],
    sublines: [
      "Kura çarkı son sürat dönüyor, tüm ihtimaller karıştırılıyor!",
      "Tipi başladı! Kimin kime çıkacağı tamamen şansa bırakıldı!",
    ],
  },
  {
    type: "drumroll_tease",
    minMs: 4500,
    maxMs: 5500,
    headlines: ["HIZLANAN DAVUL GERİLİMİ!", "ELİ GİDİYOR... GERİ ÇEKİYOR!"],
    sublines: [
      "Şimdi başlıyor! Hayır şimdi! Uğur son saniyede elini çekti!",
      "Davullar hızlandı, tüm sınıf ekrana kilitlendi!",
    ],
  },
];

type RandomIntFn = (minInclusive: number, maxExclusive: number) => number;

// Remember recently shown opening skits across consecutive runs so repeated demos/restarts feel fresh!
let lastRunIntroTypes: IntroSkitType[] = [];

function shuffleWithRng<T>(items: readonly T[], randInt: RandomIntFn): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

const defaultRandInt: RandomIntFn = (min: number, max: number) =>
  min + Math.floor(Math.random() * Math.max(1, max - min));

/**
 * Generates a server-authoritative, snappy, zero-repeat entertainment show plan.
 * Pure visual choreography & box timing — NEVER touches or leaks any pairing data!
 *
 * Official 24-person target:
 * - 7 unique, snappy (~4.5-5.8s) randomized opening animations (~36-45s total, ZERO repeats!)
 * - 3s real final countdown + golden activation strike
 * - Brisk, exciting box sealing (0.95-1.4s/box!) so the draw NEVER feels slow!
 * - Guaranteed mid-draw Freeze & Uğur Whack (EXCLUSIVELY once per show, snappy 5.6-7.4s!)
 * - 2-3 unique mid-draw comedy events (turbo rush, snowstorm party, photobomb/heartbeat, final 3 drama)
 * - Total duration: ~85-115s (~1.5-1.9 min), strictly capped <= 235s (< 4 min!)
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

  // 1. Pick strictly UNIQUE opening skits, prioritizing skits NOT used in the immediately previous run
  const skitCount = isSmall ? 2 : isOfficial ? 7 : 3;
  const freshPool = shuffleWithRng(
    INTRO_SKIT_POOL.filter((t) => !lastRunIntroTypes.includes(t.type)),
    randInt
  );
  const stalePool = shuffleWithRng(
    INTRO_SKIT_POOL.filter((t) => lastRunIntroTypes.includes(t.type)),
    randInt
  );
  const combinedUnique = [...freshPool, ...stalePool];
  const chosenTemplates = shuffleWithRng(
    combinedUnique.slice(0, Math.min(skitCount, INTRO_SKIT_POOL.length)),
    randInt
  );
  lastRunIntroTypes = chosenTemplates.map((t) => t.type);

  const introSkits: ShowSkitSegment[] = [];
  let cursorMs = isOfficial && !isSmall ? 800 : 500; // Snappy studio lights-up beat

  for (let i = 0; i < chosenTemplates.length; i++) {
    const tpl = chosenTemplates[i];
    const scale = isSmall ? 0.8 : isOfficial ? 1.0 : 0.88;
    const rawDur = randInt(tpl.minMs, tpl.maxMs + 1);
    const dur = Math.round(rawDur * scale);
    const variant = randInt(0, 2);
    const startMs = cursorMs;
    const endMs = startMs + dur;
    const seg: ShowSkitSegment = {
      id: `intro_${i}_${tpl.type}`,
      type: tpl.type,
      startMs,
      endMs,
      headline: tpl.headlines[variant],
      subline: tpl.sublines[variant],
      variant,
    };
    if (tpl.hasImpact && tpl.impactRatio) {
      seg.impactMs = Math.round(startMs + dur * tpl.impactRatio);
    }
    introSkits.push(seg);
    cursorMs = endMs + 220; // Crisp transition between skits — zero dead air!
  }

  const introDurationMs = cursorMs;
  const countdownStartMs = introDurationMs;
  const countdownMs = 3000;

  // 2. Plan brisk box sealing times & strictly unique mid-draw comedy events
  const midEvents: MidDrawEventSegment[] = [];
  const boxSealTimesMs: number[] = [];

  // Guaranteed mid-draw Freeze & Whack (EXCLUSIVELY once per show, right around halfway!)
  const hasFreezeWhack = count >= 3;
  const freezeMinIdx = Math.max(1, Math.floor(count * 0.42));
  const freezeMaxIdx = Math.max(freezeMinIdx + 1, Math.min(count - 1, Math.floor(count * 0.58) + 1));
  const freezeBoxIdx = hasFreezeWhack ? randInt(freezeMinIdx, freezeMaxIdx) : -1;

  // Pick strictly distinct random mid-draw gags
  const extraGagPool = shuffleWithRng<MidDrawEventType>(
    ["turbo_rush", "suspense_heartbeat", "snowstorm_party", "ugur_photobomb"],
    randInt
  );

  // First-half unique gag (for rosters >= 10)
  let firstHalfGagIdx = -1;
  let firstHalfGagType: MidDrawEventType | null = null;
  if (count >= 10) {
    firstHalfGagType = extraGagPool[0];
    const maxFirst = Math.max(3, freezeBoxIdx - 3);
    firstHalfGagIdx = randInt(2, Math.max(3, maxFirst));
  }

  // Second-half unique gag (guaranteed different from firstHalfGagType, for rosters >= 14)
  let secondHalfGagIdx = -1;
  let secondHalfGagType: MidDrawEventType | null = null;
  if (count >= 14) {
    secondHalfGagType = extraGagPool[1];
    const minSecond = Math.min(count - 4, freezeBoxIdx + 3);
    const maxSecond = Math.max(minSecond + 1, count - 3);
    if (minSecond < count - 3) {
      secondHalfGagIdx = randInt(minSecond, maxSecond);
    }
  }

  // Final-3 dramatic finale buildup (for rosters >= 8)
  const finalThreeStartIdx = count >= 8 ? count - 3 : -1;

  // Turbo rush covers 4-5 rapid-fire boxes
  const turboRange = new Set<number>();
  if (firstHalfGagType === "turbo_rush" && firstHalfGagIdx >= 0) {
    for (let k = 0; k < 5; k++) {
      if (firstHalfGagIdx + k < freezeBoxIdx) turboRange.add(firstHalfGagIdx + k);
    }
  }
  if (secondHalfGagType === "turbo_rush" && secondHalfGagIdx >= 0) {
    for (let k = 0; k < 5; k++) {
      if (secondHalfGagIdx + k < count - 3) turboRange.add(secondHalfGagIdx + k);
    }
  }

  let boxCursor = countdownStartMs + countdownMs;

  for (let i = 0; i < count; i++) {
    if (i === 0) {
      // Box #1 seals immediately as Uğur activates the table!
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (i === freezeBoxIdx) {
      // ICONIC MID-DRAW FREEZE + UĞUR REACHES OVER AND WHACKS THE TABLE! (Snappy 5.6-7.4s!)
      const doubleWhack = isSmall ? false : randInt(0, 2) === 1;
      const freezeDuration = isOfficial
        ? doubleWhack
          ? randInt(6600, 7500)
          : randInt(5400, 6200)
        : doubleWhack
        ? 5800
        : 4800;

      const evStart = boxCursor + 220;
      const evEnd = boxCursor + freezeDuration;
      const impactTimesMs = doubleWhack
        ? [
            Math.round(evStart + (evEnd - evStart) * 0.54),
            Math.round(evStart + (evEnd - evStart) * 0.8),
          ]
        : [Math.round(evStart + (evEnd - evStart) * 0.72)];

      midEvents.push({
        id: `mid_freeze_whack_${i}`,
        type: "freeze_whack",
        startMs: evStart,
        endMs: evEnd,
        targetBoxIndex: i,
        impactTimesMs,
        doubleWhack,
        headline: doubleWhack
          ? "EYVAH! ÇEKİLİŞ DONDU — ÇİFTE VURUŞ!"
          : "EYVAH! ÇEKİLİŞ YARIDA DONDU!",
        subline: doubleWhack
          ? "İlk vuruş yetmedi! Uğur kutuya ikinci kez vuruyor..."
          : "Tablo buz tuttu! Uğur uzanıp kutuya vurarak devam ettiriyor...",
      });

      boxCursor = evEnd + 160;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    const triggerGag = (gagType: MidDrawEventType, idx: number, tag: string) => {
      if (gagType === "suspense_heartbeat") {
        const dur = isOfficial ? randInt(3000, 3600) : 2400;
        midEvents.push({
          id: `mid_${tag}_suspense_${idx}`,
          type: "suspense_heartbeat",
          startMs: boxCursor + 120,
          endMs: boxCursor + dur,
          targetBoxIndex: idx,
          headline: "KALP ATIŞLARI HIZLANDI...",
          subline: "Işıklar kısıldı, sıradaki gizli kutu nefesler tutularak açılıyor!",
        });
        boxCursor += dur;
        return true;
      }
      if (gagType === "snowstorm_party") {
        const dur = isOfficial ? randInt(3800, 4600) : 3000;
        midEvents.push({
          id: `mid_${tag}_party_${idx}`,
          type: "snowstorm_party",
          startMs: boxCursor + 100,
          endMs: boxCursor + dur,
          targetBoxIndex: idx,
          headline: "STÜDYO COŞTU! KAR PARTİSİ!",
          subline: "Konfetiler havada, spotlar çılgına döndü — kura son hızla sürüyor!",
        });
        boxCursor += isOfficial ? randInt(950, 1250) : 750;
        return true;
      }
      if (gagType === "ugur_photobomb") {
        const dur = isOfficial ? randInt(2800, 3400) : 2400;
        midEvents.push({
          id: `mid_${tag}_photobomb_${idx}`,
          type: "ugur_photobomb",
          startMs: boxCursor + 100,
          endMs: boxCursor + dur,
          targetBoxIndex: idx,
          headline: "UĞUR KAMERAYA GÖZ KIRPTI!",
          subline: "Sizi izliyorum... Merak etmeyin, bomba eşleşmeler geliyor!",
        });
        boxCursor += isOfficial ? randInt(1000, 1300) : 800;
        return true;
      }
      if (gagType === "turbo_rush") {
        midEvents.push({
          id: `mid_${tag}_turbo_${idx}`,
          type: "turbo_rush",
          startMs: boxCursor + 80,
          endMs: boxCursor + (isOfficial ? 2400 : 1800),
          targetBoxIndex: idx,
          headline: "UĞUR TURBOYA TAKTI!",
          subline: "Süper hızlı seri mühürleme başladı — göz kırpmayın!",
        });
        boxCursor += isOfficial ? 360 : 280;
        return true;
      }
      return false;
    };

    if (i === firstHalfGagIdx && firstHalfGagType) {
      triggerGag(firstHalfGagType, i, "h1");
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (i === secondHalfGagIdx && secondHalfGagType) {
      triggerGag(secondHalfGagType, i, "h2");
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Turbo rush ultra-snappy rapid boxes
    if (turboRange.has(i)) {
      boxCursor += isOfficial ? randInt(280, 390) : randInt(220, 320);
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Final 3 punchy dramatic buildup (fast enough to stay thrilling!)
    if (finalThreeStartIdx >= 0 && i === finalThreeStartIdx) {
      const fStep = isOfficial ? randInt(1500, 1850) : 1050;
      const totalFinalSpan = fStep * 3 + 700;
      midEvents.push({
        id: `mid_final_three_${i}`,
        type: "final_three_drama",
        startMs: boxCursor + 100,
        endMs: boxCursor + totalFinalSpan,
        targetBoxIndex: i,
        headline: "SON 3 KUTU! BÜYÜK FİNAL!",
        subline: "Nefesler tutuldu... Yılbaşı 2026 eşleşmeleri tamamlanıyor!",
      });
      boxCursor += fStep;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (finalThreeStartIdx >= 0 && i > finalThreeStartIdx) {
      boxCursor += isOfficial ? randInt(1450, 1850) : randInt(900, 1200);
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Regular crisp, energetic box sealing interval (~1.0 - 1.4s per box!)
    const stepMs = isOfficial
      ? isSmall
        ? randInt(950, 1250)
        : randInt(950, 1400)
      : isSmall
      ? randInt(550, 750)
      : randInt(600, 880);
    boxCursor += stepMs;
    boxSealTimesMs.push(boxCursor);
  }

  const completionBufferMs = isOfficial ? 1500 : 1000;
  let totalDurationMs = boxCursor + completionBufferMs;

  // Safety cap: official draw NEVER exceeds MAX_OFFICIAL_DRAW_DURATION_MS (235s < 4 min!)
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
 * Supports both randomized `showPlan.boxSealTimesMs` and legacy linear timing.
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
  return Math.min(participantCount, Math.floor(afterCountdown / Math.max(1, timing.stepIntervalMs)) + 1);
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
    return { stage: "waiting", introSkit: null, midEvent: null, isFrozen: false, headline: null, subline: null };
  }
  if (status === "completed") {
    return { stage: "completed", introSkit: null, midEvent: null, isFrozen: false, headline: null, subline: null };
  }
  if (!showPlan) {
    return { stage: "drawing", introSkit: null, midEvent: null, isFrozen: false, headline: null, subline: null };
  }

  if (elapsedMs < showPlan.countdownStartMs) {
    const activeIntro =
      showPlan.introSkits.find((s) => elapsedMs >= s.startMs && elapsedMs < s.endMs) ?? null;
    return {
      stage: "intro_skit",
      introSkit: activeIntro,
      midEvent: null,
      isFrozen: false,
      headline: activeIntro?.headline ?? "CANLI YAYIN BAŞLIYOR",
      subline: activeIntro?.subline ?? "Uğur sahnede son hazırlıkları yapıyor...",
    };
  }

  if (elapsedMs < showPlan.countdownStartMs + showPlan.countdownMs) {
    return {
      stage: "real_countdown",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: "GERÇEK GERİ SAYIM BAŞLADI!",
      subline: "Bu sefer şaka değil — yılbaşı eşleşmeleri mühürleniyor!",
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
