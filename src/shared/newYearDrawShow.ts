/**
 * Deterministic 220-second Master Show Plan & Cue Sheet for:
 * "UĞUR HOCA VE KAYIP YILBAŞI GECESİ"
 *
 * Pure visual/audio/subtitle choreography anchored to server start time.
 * NEVER touches, inspects, or leaks participant pairing or recipient data.
 */

export const FILM_TITLE_TR = "UĞUR HOCA VE KAYIP YILBAŞI GECESİ" as const;
export const FILM_FINAL_TITLE_TR = "KAPSAPP YILBAŞI ÇEKİLİŞİ 2026" as const;
export const FILM_FINAL_SUBTITLE_TR =
  "Bir yılın yorgunluğuna, birlikte küçük bir ara." as const;

/** Exact short-film duration: 220 seconds (3 minutes 40 seconds) */
export const FILM_TOTAL_DURATION_MS = 220_000;
/** Hard official ceremony ceiling: strictly <= 235 seconds */
export const MAX_OFFICIAL_DRAW_DURATION_MS = 235_000;

/** Exact scheduled ceremony date & time: 3 Aralık 2026 · 10:46:00 Türkiye Saati (UTC+3) */
export const DRAW_SCHEDULED_TARGET_ISO = "2026-12-03T10:46:00+03:00" as const;
export const DRAW_SCHEDULED_TARGET_MS = Date.parse(DRAW_SCHEDULED_TARGET_ISO);
/** 1 minute before scheduled time (10:45:00 -> 10:46:00) */
export const DRAW_PRE_CREEP_WINDOW_MS = 60_000;

export type FilmSceneId =
  | "opening"
  | "mission"
  | "archive"
  | "pendulum"
  | "derby"
  | "return"
  | "anticipation"
  | "countdown"
  | "boxes"
  | "finale";

export type FilmMusicMood =
  | "silence"
  | "curiosity"
  | "playful_tension"
  | "rhythmic_concentration"
  | "stadium_energy"
  | "warm_return"
  | "anticipation_swell"
  | "box_rise"
  | "warm_finale";

export type FilmSfxId =
  | "ui_click_freeze"
  | "knock_left"
  | "knock_right"
  | "curtain_open"
  | "printer_chatter"
  | "printer_final_line"
  | "rings_chime"
  | "paper_walkway"
  | "desk_extend"
  | "paper_slide"
  | "paper_storm_whoosh"
  | "folder_align_click"
  | "stamp_thud"
  | "symbol_gold_chime"
  | "pendulum_whoosh"
  | "stopwatch_beep"
  | "crystal_catch"
  | "floodlight_sweep"
  | "earpiece_crackle"
  | "ball_kick_soft"
  | "ball_kick_power"
  | "net_swish"
  | "crowd_equalizer_roar"
  | "crowd_winner_roar"
  | "stadium_lights_wave"
  | "crowd_chant_morph"
  | "ornament_matchcut"
  | "collar_snap"
  | "symbols_lock_in"
  | "fairy_lights_bloom"
  | "mechanism_turn"
  | "countdown_beat"
  | "finale_chord";

export type FilmSpeaker =
  | "Uğur Hoca"
  | "Emirgan"
  | "Spiker"
  | "Tribün"
  | "Sistem";

export interface FilmSceneDef {
  id: FilmSceneId;
  index: number;
  titleTr: string;
  shortLabelTr: string;
  startMs: number;
  endMs: number;
  musicMood: FilmMusicMood;
}

export interface FilmSubtitleCue {
  id: string;
  sceneId: FilmSceneId;
  startMs: number;
  endMs: number;
  speaker: FilmSpeaker;
  textTr: string;
  /** Optional delivery note for timing/staging (e.g. earpiece, commentary, deadpan) */
  tone?: "normal" | "earpiece" | "commentary" | "chant" | "system" | "quiet";
}

export interface FilmSfxCue {
  id: string;
  sceneId: FilmSceneId;
  timeMs: number;
  sfx: FilmSfxId;
  descriptionTr: string;
}

export interface FilmCueSheetRow {
  timecode: string;
  timeMs: number;
  sceneId: FilmSceneId;
  category: "scene" | "dialogue" | "sfx" | "visual";
  cueId: string;
  detailTr: string;
}

export const FILM_SCENES: readonly FilmSceneDef[] = [
  {
    id: "opening",
    index: 1,
    titleTr: "Kesintiye Uğrayan Açılış",
    shortLabelTr: "01 · Açılış",
    startMs: 0,
    endMs: 18_000,
    musicMood: "curiosity",
  },
  {
    id: "mission",
    index: 2,
    titleTr: "KapsApp Kontrol Odası",
    shortLabelTr: "02 · Kontrol Odası",
    startMs: 18_000,
    endMs: 42_000,
    musicMood: "playful_tension",
  },
  {
    id: "archive",
    index: 3,
    titleTr: "IB Arşivi: Bir Küçük Düzeltme",
    shortLabelTr: "03 · IB Arşivi",
    startMs: 42_000,
    endMs: 72_000,
    musicMood: "playful_tension",
  },
  {
    id: "pendulum",
    index: 4,
    titleTr: "Sarkaç: Doğru Anı Bulmak",
    shortLabelTr: "04 · Sarkaç",
    startMs: 72_000,
    endMs: 110_000,
    musicMood: "rhythmic_concentration",
  },
  {
    id: "derby",
    index: 5,
    titleTr: "Rüya Derbisi",
    shortLabelTr: "05 · Rüya Derbisi",
    startMs: 110_000,
    endMs: 154_000,
    musicMood: "stadium_energy",
  },
  {
    id: "return",
    index: 6,
    titleTr: "Dönüş ve Birlikte",
    shortLabelTr: "06 · Dönüş",
    startMs: 154_000,
    endMs: 180_000,
    musicMood: "warm_return",
  },
  {
    id: "anticipation",
    index: 7,
    titleTr: "Bekleyiş",
    shortLabelTr: "07 · Bekleyiş",
    startMs: 180_000,
    endMs: 188_000,
    musicMood: "anticipation_swell",
  },
  {
    id: "countdown",
    index: 8,
    titleTr: "Gerçek Geri Sayım",
    shortLabelTr: "08 · 3-2-1",
    startMs: 188_000,
    endMs: 191_000,
    musicMood: "anticipation_swell",
  },
  {
    id: "boxes",
    index: 9,
    titleTr: "Kutu Mühürleme",
    shortLabelTr: "09 · Kutular",
    startMs: 191_000,
    endMs: 209_000,
    musicMood: "box_rise",
  },
  {
    id: "finale",
    index: 10,
    titleTr: "Final",
    shortLabelTr: "10 · Final",
    startMs: 209_000,
    endMs: 220_000,
    musicMood: "warm_finale",
  },
] as const;

export const FILM_SUBTITLE_CUES: readonly FilmSubtitleCue[] = [
  // 00:00–00:18 — THE INTERRUPTED OPENING
  {
    id: "sub_01_sys_unresponsive",
    sceneId: "opening",
    startMs: 4_000,
    endMs: 8_400,
    speaker: "Sistem",
    textTr: "Yılbaşı modülü yanıt vermiyor.",
    tone: "system",
  },
  {
    id: "sub_02_ugur_door",
    sceneId: "opening",
    startMs: 9_400,
    endMs: 11_700,
    speaker: "Uğur Hoca",
    textTr: "Emirgan… bunun kapısı nerede?",
  },
  {
    id: "sub_03_emirgan_screen",
    sceneId: "opening",
    startMs: 11_900,
    endMs: 13_300,
    speaker: "Emirgan",
    textTr: "Hocam o ekran.",
    tone: "earpiece",
  },
  {
    id: "sub_04_ugur_closed",
    sceneId: "opening",
    startMs: 13_500,
    endMs: 15_400,
    speaker: "Uğur Hoca",
    textTr: "Belli. Açılmıyor.",
  },

  // 00:18–00:42 — THE MISSION
  {
    id: "sub_05_emirgan_locked",
    sceneId: "mission",
    startMs: 22_800,
    endMs: 25_900,
    speaker: "Emirgan",
    textTr: "Çekiliş hazır hocam. Yılbaşı modu kilitli.",
    tone: "earpiece",
  },
  {
    id: "sub_06_ugur_who",
    sceneId: "mission",
    startMs: 26_200,
    endMs: 27_900,
    speaker: "Uğur Hoca",
    textTr: "Kim kilitlemiş?",
  },
  {
    id: "sub_07_ugur_three_tasks",
    sceneId: "mission",
    startMs: 35_000,
    endMs: 39_400,
    speaker: "Uğur Hoca",
    textTr: "Tamam. Üç işimiz var. Sonra herkes hediyesine kavuşuyor.",
  },

  // 00:42–01:12 — THE IB ARCHIVE: "BİR KÜÇÜK DÜZELTME"
  {
    id: "sub_08_emirgan_small_edit",
    sceneId: "archive",
    startMs: 53_000,
    endMs: 55_900,
    speaker: "Emirgan",
    textTr: "Hocam sadece küçük bir düzeltme kalmış.",
    tone: "earpiece",
  },
  // Intentional deadpan silence 55_900 -> 57_000 as Uğur looks directly into camera
  {
    id: "sub_09_ugur_heard_before",
    sceneId: "archive",
    startMs: 57_000,
    endMs: 59_500,
    speaker: "Uğur Hoca",
    textTr: "Bunu daha önce duydum.",
  },
  {
    id: "sub_10_ugur_submitted",
    sceneId: "archive",
    startMs: 66_400,
    endMs: 69_900,
    speaker: "Uğur Hoca",
    textTr: "Mükemmel olmadı. Ama teslim edildi.",
  },

  // 01:12–01:50 — THE PENDULUM: FINDING THE RIGHT MOMENT
  {
    id: "sub_11_emirgan_five_osc",
    sceneId: "pendulum",
    startMs: 83_600,
    endMs: 86_400,
    speaker: "Emirgan",
    textTr: "Beş salınım ölçmüştük hocam.",
    tone: "earpiece",
  },
  {
    id: "sub_12_ugur_one_pass",
    sceneId: "pendulum",
    startMs: 86_700,
    endMs: 89_500,
    speaker: "Uğur Hoca",
    textTr: "Ben bir tanesinde geçsem yeter.",
  },
  // Reduced dialogue 89_500 -> 102_800 so rhythm and timing carry the three distinct swings
  {
    id: "sub_13_ugur_not_faster",
    sceneId: "pendulum",
    startMs: 102_800,
    endMs: 106_900,
    speaker: "Uğur Hoca",
    textTr: "Her şeyi hızlandırınca daha çabuk olmuyor.",
  },

  // 01:50–02:34 — THE DERBY DREAM
  {
    id: "sub_14_emirgan_lamp",
    sceneId: "derby",
    startMs: 114_000,
    endMs: 116_800,
    speaker: "Emirgan",
    textTr: "Hocam lambayı alıp çıkıyoruz.",
    tone: "earpiece",
  },
  {
    id: "sub_15_ugur_two_min",
    sceneId: "derby",
    startMs: 117_000,
    endMs: 118_700,
    speaker: "Uğur Hoca",
    textTr: "İki dakika.",
  },
  {
    id: "sub_16_commentator_equalizer",
    sceneId: "derby",
    startMs: 126_600,
    endMs: 130_800,
    speaker: "Spiker",
    textTr: "Uğur Hoca geldi… bu hikâye burada bitmez!",
    tone: "commentary",
  },
  // Beat of near silence 140_500 -> 141_700 while the winning shot travels
  {
    id: "sub_17_commentator_winner",
    sceneId: "derby",
    startMs: 142_200,
    endMs: 146_800,
    speaker: "Spiker",
    textTr: "SON SÖZÜ UĞUR HOCA SÖYLÜYOR!",
    tone: "commentary",
  },
  {
    id: "sub_18_chant_wakeup",
    sceneId: "derby",
    startMs: 147_600,
    endMs: 153_400,
    speaker: "Tribün",
    textTr: "Hocam… hocam… Uğur hocam!",
    tone: "chant",
  },

  // 02:34–03:00 — THE RETURN
  {
    id: "sub_19_emirgan_draw",
    sceneId: "return",
    startMs: 156_400,
    endMs: 158_500,
    speaker: "Emirgan",
    textTr: "Hocam? Çekiliş?",
    tone: "earpiece",
  },
  {
    id: "sub_20_ugur_score",
    sceneId: "return",
    startMs: 158_800,
    endMs: 160_500,
    speaker: "Uğur Hoca",
    textTr: "Maç kaç kaç?",
  },
  // Brief comedic silence 160_500 -> 161_800
  {
    id: "sub_21_emirgan_waiting",
    sceneId: "return",
    startMs: 161_800,
    endMs: 164_100,
    speaker: "Emirgan",
    textTr: "Hocam herkes sizi bekliyor.",
    tone: "earpiece",
  },
  {
    id: "sub_22_ugur_collar",
    sceneId: "return",
    startMs: 164_400,
    endMs: 167_900,
    speaker: "Uğur Hoca",
    textTr: "Ben de tam onu diyordum. Başlayalım.",
  },
  {
    id: "sub_23_ugur_unfinished",
    sceneId: "return",
    startMs: 174_000,
    endMs: 177_100,
    speaker: "Uğur Hoca",
    textTr: "Yıl boyunca yetiştiremediğimiz çok şey oldu.",
    tone: "quiet",
  },
  {
    id: "sub_24_ugur_tonight",
    sceneId: "return",
    startMs: 177_300,
    endMs: 179_800,
    speaker: "Uğur Hoca",
    textTr: "Ama bu akşam buradayız.",
    tone: "quiet",
  },

  // 03:00–03:08 — ANTICIPATION
  {
    id: "sub_25_ugur_ready",
    sceneId: "anticipation",
    startMs: 183_000,
    endMs: 186_600,
    speaker: "Uğur Hoca",
    textTr: "Herkes hazırsa…",
    tone: "quiet",
  },

  // 03:29–03:40 — THE FINALE
  {
    id: "sub_26_ugur_own_box",
    sceneId: "finale",
    startMs: 209_800,
    endMs: 212_600,
    speaker: "Uğur Hoca",
    textTr: "Tamamdır. Şimdi herkes kendi kutusuna.",
  },
  {
    id: "sub_27_ugur_thought_big",
    sceneId: "finale",
    startMs: 212_900,
    endMs: 216_400,
    speaker: "Uğur Hoca",
    textTr: "Hediye küçük olabilir. Düşüncesi büyük olsun.",
    tone: "quiet",
  },
] as const;

export const FILM_SFX_CUES: readonly FilmSfxCue[] = [
  // Opening
  { id: "sfx_01_freeze", sceneId: "opening", timeMs: 3_600, sfx: "ui_click_freeze", descriptionTr: "Müzik başlarken ince tık ve sayaç donması" },
  { id: "sfx_02_knock_l", sceneId: "opening", timeMs: 6_200, sfx: "knock_left", descriptionTr: "Ekran arkasından sol taraftan hafif tıklama" },
  { id: "sfx_03_knock_r", sceneId: "opening", timeMs: 7_700, sfx: "knock_right", descriptionTr: "Sağ taraftan ikinci tıklama" },
  { id: "sfx_04_curtain", sceneId: "opening", timeMs: 15_300, sfx: "curtain_open", descriptionTr: "Arayüzün ağır sahne perdesi gibi açılışı" },

  // Mission
  { id: "sfx_05_printer", sceneId: "mission", timeMs: 19_600, sfx: "printer_chatter", descriptionTr: "Yazıcıdan BEKLEYEN İŞLER şeridinin çıkışı" },
  { id: "sfx_06_sonra", sceneId: "mission", timeMs: 28_300, sfx: "printer_final_line", descriptionTr: "SONRA YAPARIM satırının basılması" },
  { id: "sfx_07_rings", sceneId: "mission", timeMs: 32_400, sfx: "rings_chime", descriptionTr: "TESLİM — DENGE — İNANÇ halkalarının yanışı" },
  { id: "sfx_08_walkway", sceneId: "mission", timeMs: 39_500, sfx: "paper_walkway", descriptionTr: "Kâğıt şeridin yürüyen yola dönüşmesi" },

  // Archive
  { id: "sfx_09_extend1", sceneId: "archive", timeMs: 44_400, sfx: "desk_extend", descriptionTr: "Masanın ilk kez uzaması" },
  { id: "sfx_10_extend2", sceneId: "archive", timeMs: 46_400, sfx: "desk_extend", descriptionTr: "Masanın ikinci kez uzaması" },
  { id: "sfx_11_slide1", sceneId: "archive", timeMs: 49_200, sfx: "paper_slide", descriptionTr: "SON_HÂL_2 belgesinin üstüne kayması" },
  { id: "sfx_12_slide2", sceneId: "archive", timeMs: 51_100, sfx: "paper_slide", descriptionTr: "GERÇEKTEN_SON belgesinin üstüne kayması" },
  { id: "sfx_13_storm", sceneId: "archive", timeMs: 59_500, sfx: "paper_storm_whoosh", descriptionTr: "Kâğıt fırtınasının yörüngeye girmesi" },
  { id: "sfx_14_align", sceneId: "archive", timeMs: 62_600, sfx: "folder_align_click", descriptionTr: "Eğik klasörün düzeltilip koridorun hizalanması" },
  { id: "sfx_15_stamp", sceneId: "archive", timeMs: 64_600, sfx: "stamp_thud", descriptionTr: "TESLİM EDİLDİ mührünün vurulması" },
  { id: "sfx_16_sym1", sceneId: "archive", timeMs: 65_400, sfx: "symbol_gold_chime", descriptionTr: "Birinci sembolün sıcak altın ışığa dönüşmesi" },

  // Pendulum
  { id: "sfx_17_swing1", sceneId: "pendulum", timeMs: 76_800, sfx: "pendulum_whoosh", descriptionTr: "Pirinç sarkacın ilk ağır salınımı" },
  { id: "sfx_18_beep", sceneId: "pendulum", timeMs: 81_200, sfx: "stopwatch_beep", descriptionTr: "Küçük kronometrenin yersiz bip sesi" },
  { id: "sfx_19_swing2", sceneId: "pendulum", timeMs: 90_600, sfx: "pendulum_whoosh", descriptionTr: "İkinci salınım — ritmi dinleme" },
  { id: "sfx_20_swing3", sceneId: "pendulum", timeMs: 97_800, sfx: "pendulum_whoosh", descriptionTr: "Üçüncü salınım — arkasından kıl payı geçiş" },
  { id: "sfx_21_crystal", sceneId: "pendulum", timeMs: 99_600, sfx: "crystal_catch", descriptionTr: "Zamanlama kristalinin yakalanışı ve 2. halka" },
  { id: "sfx_22_flood", sceneId: "pendulum", timeMs: 107_200, sfx: "floodlight_sweep", descriptionTr: "Sarkaç ışığının stat projektörüne dönüşmesi" },

  // Derby
  { id: "sfx_23_earpiece", sceneId: "derby", timeMs: 113_800, sfx: "earpiece_crackle", descriptionTr: "Emirgan kulaklık cızırtısı" },
  { id: "sfx_24_touch", sceneId: "derby", timeMs: 120_200, sfx: "ball_kick_soft", descriptionTr: "Sakar ilk kontrol ve denge toparlama" },
  { id: "sfx_25_pass", sceneId: "derby", timeMs: 123_200, sfx: "ball_kick_soft", descriptionTr: "Akıllı pas ve verkaç" },
  { id: "sfx_26_eq_shot", sceneId: "derby", timeMs: 125_400, sfx: "ball_kick_power", descriptionTr: "89' beraberlik vuruşu" },
  { id: "sfx_27_eq_goal", sceneId: "derby", timeMs: 126_100, sfx: "crowd_equalizer_roar", descriptionTr: "1-1 gol ağı ve tribün patlaması" },
  { id: "sfx_28_win_shot", sceneId: "derby", timeMs: 140_100, sfx: "ball_kick_power", descriptionTr: "90+4' güçlü şut — ardından anlık sessizlik" },
  { id: "sfx_29_win_net", sceneId: "derby", timeMs: 141_700, sfx: "net_swish", descriptionTr: "Topun ağlarla buluşması (2-1)" },
  { id: "sfx_30_win_roar", sceneId: "derby", timeMs: 141_900, sfx: "crowd_winner_roar", descriptionTr: "2-1 galibiyet coşkusu" },
  { id: "sfx_31_lights", sceneId: "derby", timeMs: 143_200, sfx: "stadium_lights_wave", descriptionTr: "Stat ışıklarının dalga halinde yanması ve 3. sembol" },
  { id: "sfx_32_chant", sceneId: "derby", timeMs: 148_000, sfx: "crowd_chant_morph", descriptionTr: "Tezahüratın 'Hocam… Uğur hocam!' sesine dönüşmesi" },

  // Return
  { id: "sfx_33_matchcut", sceneId: "return", timeMs: 154_200, sfx: "ornament_matchcut", descriptionTr: "Futbol topunun masa süsüne eşleşmeli geçişi" },
  { id: "sfx_34_collar", sceneId: "return", timeMs: 164_300, sfx: "collar_snap", descriptionTr: "Uğur Hoca'nın yakasını düzeltmesi" },
  { id: "sfx_35_lockin", sceneId: "return", timeMs: 168_400, sfx: "symbols_lock_in", descriptionTr: "Üç sembolün kura masasına yerleşmesi" },
  { id: "sfx_36_fairy", sceneId: "return", timeMs: 170_800, sfx: "fairy_lights_bloom", descriptionTr: "Sıcak yılbaşı ışıklarının ve BİRLİKTE yazısının açılması" },

  // Anticipation & Countdown
  { id: "sfx_37_mech", sceneId: "anticipation", timeMs: 181_500, sfx: "mechanism_turn", descriptionTr: "Kura mekanizmasının sessizce dönmeye başlaması" },
  { id: "sfx_38_cd3", sceneId: "countdown", timeMs: 188_000, sfx: "countdown_beat", descriptionTr: "Geri sayım: 3" },
  { id: "sfx_39_cd2", sceneId: "countdown", timeMs: 189_000, sfx: "countdown_beat", descriptionTr: "Geri sayım: 2" },
  { id: "sfx_40_cd1", sceneId: "countdown", timeMs: 190_000, sfx: "countdown_beat", descriptionTr: "Geri sayım: 1" },
  { id: "sfx_41_start", sceneId: "boxes", timeMs: 191_000, sfx: "symbols_lock_in", descriptionTr: "Kutu mühürleme mekanizması başladı" },

  // Finale
  { id: "sfx_42_finale", sceneId: "finale", timeMs: 209_100, sfx: "finale_chord", descriptionTr: "Tüm kutular mühürlendi — sıcak final akoru" },
] as const;

export function formatTimecodeMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const FILM_MASTER_CUE_SHEET: readonly FilmCueSheetRow[] = [
  ...FILM_SCENES.map<FilmCueSheetRow>((scene) => ({
    timecode: formatTimecodeMs(scene.startMs),
    timeMs: scene.startMs,
    sceneId: scene.id,
    category: "scene",
    cueId: `scene_${scene.id}`,
    detailTr: `${scene.shortLabelTr} — ${scene.titleTr} (${formatTimecodeMs(scene.startMs)}–${formatTimecodeMs(scene.endMs)})`,
  })),
  ...FILM_SUBTITLE_CUES.map<FilmCueSheetRow>((sub) => ({
    timecode: formatTimecodeMs(sub.startMs),
    timeMs: sub.startMs,
    sceneId: sub.sceneId,
    category: "dialogue",
    cueId: sub.id,
    detailTr: `${sub.speaker}: "${sub.textTr}"`,
  })),
  ...FILM_SFX_CUES.map<FilmCueSheetRow>((sfx) => ({
    timecode: formatTimecodeMs(sfx.timeMs),
    timeMs: sfx.timeMs,
    sceneId: sfx.sceneId,
    category: "sfx",
    cueId: sfx.id,
    detailTr: `[${sfx.sfx}] ${sfx.descriptionTr}`,
  })),
].sort((a, b) => a.timeMs - b.timeMs || a.cueId.localeCompare(b.cueId));

export interface DrawCountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isReached: boolean;
  /** True during the final 60 seconds (10:45:00 .. 10:46:00) */
  inFinalMinute: boolean;
  /** 0..1 progress during the final 60 seconds */
  creepProgress: number;
}

export function getDrawCountdownParts(
  nowMs: number,
  targetMs: number = DRAW_SCHEDULED_TARGET_MS,
  creepWindowMs: number = DRAW_PRE_CREEP_WINDOW_MS
): DrawCountdownParts {
  const safeWindow = Math.max(1000, creepWindowMs);
  const totalMs = Math.max(0, targetMs - nowMs);
  const totalSec = Math.ceil(totalMs / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3_600);
  const minutes = Math.floor((totalSec % 3_600) / 60);
  const seconds = totalSec % 60;
  const isReached = totalMs <= 0;
  const inFinalMinute = totalMs > 0 && totalMs <= safeWindow;
  const creepProgress = isReached
    ? 1
    : inFinalMinute
    ? Math.max(0, Math.min(1, 1 - totalMs / safeWindow))
    : 0;
  return {
    totalMs,
    days,
    hours,
    minutes,
    seconds,
    isReached,
    inFinalMinute,
    creepProgress,
  };
}

/** Legacy-compatible types kept exported for smooth interoperability */
export type IntroSkitType = FilmSceneId;
export type MidDrawEventType = "none";

export interface ShowSkitSegment {
  id: string;
  type: FilmSceneId;
  startMs: number;
  endMs: number;
  headline: string;
  subline: string;
  variant: number;
  impactMs?: number;
}

export interface MidDrawEventSegment {
  id: string;
  type: MidDrawEventType;
  startMs: number;
  endMs: number;
  targetBoxIndex: number;
  impactTimesMs?: number[];
  doubleWhack?: boolean;
  headline: string;
  subline: string;
}

export interface NewYearDrawShowPlan {
  version: 2;
  filmTitle: string;
  seed: number;
  mode: "official" | "demo";
  /** Duration before the real 3-2-1 countdown starts (188_000 ms = 03:08) */
  introDurationMs: number;
  /** Start timestamp of the REAL 3-2-1 countdown (188_000 ms = 03:08) */
  countdownStartMs: number;
  /** Real countdown duration (3_000 ms = 03:08–03:11) */
  countdownMs: number;
  /** Start of the 18-second real box sealing sequence (191_000 ms = 03:11) */
  boxSequenceStartMs: number;
  /** End of the 18-second real box sealing sequence (209_000 ms = 03:29) */
  boxSequenceEndMs: number;
  /** Start of the 11-second finale (209_000 ms = 03:29) */
  finaleStartMs: number;
  /** Exact seal timestamp (ms from startedAtMs) for each box 0..N-1 */
  boxSealTimesMs: number[];
  /** Ordered scenes for the 220-second short film */
  introSkits: ShowSkitSegment[];
  /** Kept empty — no fake mid-draw crashes or interruptions during the 18s box sequence */
  midEvents: MidDrawEventSegment[];
  /** Total duration until status='completed' (exact 220_000 ms <= 235_000 ms ceiling) */
  totalDurationMs: number;
}

type RandomIntFn = (minInclusive: number, maxExclusive: number) => number;

const defaultRandInt: RandomIntFn = (min: number, max: number) =>
  min + Math.floor(Math.random() * Math.max(1, max - min));

/**
 * Computes exact box seal timestamps inside the 18-second box sequence (03:11–03:29).
 *
 * For 24 participants:
 * - First 4 boxes (0..3): ~4 seconds (191_000..195_000)
 * - Middle 16 boxes (4..19): ~9 seconds (195_000..204_000)
 * - Final 4 boxes (20..23): ~5 seconds (204_000..209_000)
 *
 * Smoothly interpolated for any roster size N >= 2, strictly monotonic, finishing
 * cleanly before 209_000 ms so the 11-second Finale begins with every box sealed.
 */
export function computeBoxSealTimesMs(
  participantCount: number,
  boxStartMs = 191_000,
  boxDurationMs = 18_000
): number[] {
  const count = Math.max(2, Math.floor(participantCount));
  const usableSpan = Math.max(1_000, boxDurationMs - 300); // Finish 300ms before 03:29 finale beat

  if (count === 24) {
    const times: number[] = [];
    // First 4 boxes across 4_000 ms (indices 0..3)
    for (let i = 0; i < 4; i++) {
      times.push(Math.round(boxStartMs + 150 + i * 1_000));
    }
    // Middle 16 boxes across 9_000 ms (indices 4..19: 195_000..203_600)
    const midStart = boxStartMs + 4_050;
    const midStep = 9_000 / 16;
    for (let i = 0; i < 16; i++) {
      times.push(Math.round(midStart + i * midStep));
    }
    // Final 4 boxes across 5_000 ms (indices 20..23: 204_150..208_650)
    const endStart = boxStartMs + 13_150;
    const endStep = 4_550 / 3;
    for (let i = 0; i < 4; i++) {
      times.push(Math.round(endStart + i * endStep));
    }
    return times;
  }

  // Piece-wise 3-zone pacing curve matching the 4s / 9s / 5s rhythm for any roster count
  const zoneA = count <= 4 ? 1 : Math.max(1, Math.round(count * (4 / 24)));
  const zoneC = count <= 4 ? 1 : Math.max(1, Math.round(count * (4 / 24)));
  const zoneB = Math.max(0, count - zoneA - zoneC);

  const times: number[] = [];
  const tAEnd = boxStartMs + usableSpan * (4 / 18);
  const tBEnd = boxStartMs + usableSpan * (13 / 18);
  const tCEnd = boxStartMs + usableSpan;

  for (let i = 0; i < count; i++) {
    let ts: number;
    if (i < zoneA) {
      const u = zoneA === 1 ? 0.15 : i / zoneA;
      ts = boxStartMs + 150 + u * (tAEnd - boxStartMs - 150);
    } else if (i < zoneA + zoneB) {
      const idxB = i - zoneA;
      const u = zoneB <= 1 ? 0.5 : idxB / zoneB;
      ts = tAEnd + u * (tBEnd - tAEnd);
    } else {
      const idxC = i - zoneA - zoneB;
      const u = zoneC <= 1 ? 1 : idxC / (zoneC - 1);
      ts = tBEnd + u * (tCEnd - tBEnd);
    }
    const rounded = Math.round(ts);
    const prev = times.length > 0 ? times[times.length - 1] : boxStartMs - 1;
    times.push(Math.max(prev + 40, rounded));
  }

  // Clamp last box strictly within boxStartMs + usableSpan
  const lastIdx = times.length - 1;
  if (times[lastIdx] > boxStartMs + usableSpan) {
    const scale = usableSpan / Math.max(1, times[lastIdx] - boxStartMs);
    for (let i = 0; i < times.length; i++) {
      times[i] = Math.round(boxStartMs + (times[i] - boxStartMs) * scale);
    }
  }
  return times;
}

/**
 * Generates ONE shared deterministic 220-second Master Show Plan anchored to server start time.
 * Identical narrative timing in official and demo modes so rehearsals match live broadcast 1:1.
 */
export function generateNewYearDrawShowPlan(
  participantCount: number,
  mode: "official" | "demo",
  randInt: RandomIntFn = defaultRandInt
): NewYearDrawShowPlan {
  const count = Math.max(2, Math.floor(participantCount));
  const seed = randInt(100_000, 999_999);

  const countdownStartMs = 188_000;
  const countdownMs = 3_000;
  const boxSequenceStartMs = 191_000;
  const boxSequenceEndMs = 209_000;
  const finaleStartMs = 209_000;
  const totalDurationMs = FILM_TOTAL_DURATION_MS;

  const boxSealTimesMs = computeBoxSealTimesMs(
    count,
    boxSequenceStartMs,
    boxSequenceEndMs - boxSequenceStartMs
  );

  const introSkits: ShowSkitSegment[] = FILM_SCENES.filter(
    (s) => s.endMs <= countdownStartMs
  ).map((s) => ({
    id: `scene_${s.id}`,
    type: s.id,
    startMs: s.startMs,
    endMs: s.endMs,
    headline: s.titleTr,
    subline: s.shortLabelTr,
    variant: 0,
  }));

  return {
    version: 2,
    filmTitle: FILM_TITLE_TR,
    seed,
    mode,
    introDurationMs: countdownStartMs,
    countdownStartMs,
    countdownMs,
    boxSequenceStartMs,
    boxSequenceEndMs,
    finaleStartMs,
    boxSealTimesMs,
    introSkits,
    midEvents: [],
    totalDurationMs,
  };
}

export function getFilmSceneAt(elapsedMs: number): FilmSceneDef {
  const clamped = Math.max(0, elapsedMs);
  for (let i = 0; i < FILM_SCENES.length; i++) {
    const scene = FILM_SCENES[i];
    if (clamped >= scene.startMs && clamped < scene.endMs) {
      return scene;
    }
  }
  return FILM_SCENES[FILM_SCENES.length - 1];
}

export function getActiveSubtitleAt(elapsedMs: number): FilmSubtitleCue | null {
  for (let i = 0; i < FILM_SUBTITLE_CUES.length; i++) {
    const cue = FILM_SUBTITLE_CUES[i];
    if (elapsedMs >= cue.startMs && elapsedMs < cue.endMs) {
      return cue;
    }
  }
  return null;
}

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
  stage: "waiting" | "intro_skit" | "real_countdown" | "drawing" | "finale" | "completed";
  scene: FilmSceneDef | null;
  subtitle: FilmSubtitleCue | null;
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
      scene: null,
      subtitle: null,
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
      scene: FILM_SCENES[FILM_SCENES.length - 1],
      subtitle: null,
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: FILM_FINAL_TITLE_TR,
      subline: FILM_FINAL_SUBTITLE_TR,
    };
  }

  const scene = getFilmSceneAt(elapsedMs);
  const subtitle = getActiveSubtitleAt(elapsedMs);

  if (!showPlan) {
    return {
      stage: "drawing",
      scene,
      subtitle,
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: scene.titleTr,
      subline: scene.shortLabelTr,
    };
  }

  if (elapsedMs < showPlan.countdownStartMs) {
    const activeIntro =
      showPlan.introSkits.find((s) => elapsedMs >= s.startMs && elapsedMs < s.endMs) ??
      showPlan.introSkits[showPlan.introSkits.length - 1] ??
      null;
    return {
      stage: "intro_skit",
      scene,
      subtitle,
      introSkit: activeIntro,
      midEvent: null,
      isFrozen: false,
      headline: scene.titleTr,
      subline: scene.shortLabelTr,
    };
  }

  if (elapsedMs < showPlan.countdownStartMs + showPlan.countdownMs) {
    return {
      stage: "real_countdown",
      scene,
      subtitle,
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: "Gerçek Geri Sayım",
      subline: "Herkes hazırsa…",
    };
  }

  const finaleStart = showPlan.finaleStartMs ?? 209_000;
  if (elapsedMs >= finaleStart) {
    return {
      stage: "finale",
      scene,
      subtitle,
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: FILM_FINAL_TITLE_TR,
      subline: FILM_FINAL_SUBTITLE_TR,
    };
  }

  return {
    stage: "drawing",
    scene,
    subtitle,
    introSkit: null,
    midEvent: null,
    isFrozen: false,
    headline: scene.titleTr,
    subline: scene.shortLabelTr,
  };
}

/**
 * Pure deterministic scheduler for short-film one-shot SFX cues.
 * Guarantees late joiners, page reloads, reconnects, tab wakes, and scrubber jumps
 * NEVER replay missed SFX cues in a catch-up burst.
 */
export class FilmCueScheduler {
  private lastCeremony: string | null = null;
  private lastElapsedMs = -1;
  private fired = new Set<string>();

  reset() {
    this.lastCeremony = null;
    this.lastElapsedMs = -1;
    this.fired.clear();
  }

  advance(
    ceremonyKey: string | null,
    status: "waiting" | "drawing" | "completed",
    elapsedMs: number,
    audible: boolean
  ): FilmSfxCue[] {
    if (!ceremonyKey || status !== "drawing") {
      if (ceremonyKey !== this.lastCeremony || status === "waiting") {
        this.lastCeremony = ceremonyKey;
        this.lastElapsedMs = -1;
        this.fired.clear();
      }
      return [];
    }

    const isFreshJoin = this.lastCeremony !== ceremonyKey || this.lastElapsedMs < 0;
    const isJumpOrSeek =
      !isFreshJoin && (elapsedMs < this.lastElapsedMs || elapsedMs - this.lastElapsedMs > 1_500);

    if (isFreshJoin || isJumpOrSeek) {
      this.lastCeremony = ceremonyKey;
      this.lastElapsedMs = elapsedMs;
      this.fired.clear();
      // Pre-mark every cue earlier than the current timestamp so reconnects/seeks never burst!
      for (const cue of FILM_SFX_CUES) {
        if (cue.timeMs <= elapsedMs) {
          this.fired.add(cue.id);
        }
      }
      return [];
    }

    const prev = this.lastElapsedMs;
    this.lastElapsedMs = elapsedMs;
    const due: FilmSfxCue[] = [];
    for (const cue of FILM_SFX_CUES) {
      if (!this.fired.has(cue.id) && cue.timeMs > prev && cue.timeMs <= elapsedMs) {
        this.fired.add(cue.id);
        if (audible) due.push(cue);
      }
    }
    return due;
  }
}
