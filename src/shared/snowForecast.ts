// Shared Meteorological Physics, Types, and Multi-Source Snow Forecast Consolidation
// Pure TypeScript module used by both server aggregation and client UI.

export type PrecipitationKind =
  | "none"
  | "rain"
  | "sleet"
  | "freezing_rain"
  | "snow"
  | "heavy_snow";

export type AccumulationLevel =
  | "none"
  | "trace"
  | "light"
  | "moderate"
  | "heavy"
  | "extreme";

export type ConfidenceLevel = "high" | "medium" | "low";

export type SourceStatus =
  | "online"
  | "offline"
  | "unconfigured"
  | "out_of_coverage";

export interface SnowLocationInfo {
  name: string;
  city?: string;
  district?: string;
  country?: string;
  lat: number;
  lon: number;
  elevationM?: number | null;
  timezone: string;
}

export interface SnowSourceDescriptor {
  id: string;
  name: string;
  shortName: string;
  institution: string;
  underlyingModelFamily: string;
  underlyingModelNoteTr: string;
  resolutionKm: number;
  baseReliability: number; // 0..1
  status: SourceStatus;
  fetchedAt?: number;
  latencyMs?: number;
  forecastHours?: number;
  errorReason?: string;
  isEnsemble?: boolean;
  isSharedModelDerived?: boolean;
}

export interface ProviderHourlyPoint {
  time: string; // "YYYY-MM-DDTHH:MM" in location local time
  tempC: number;
  apparentTempC?: number | null;
  humidityPct?: number | null;
  windKmh?: number | null;
  precipMm: number;
  rainMm: number;
  snowfallCm: number;
  snowDepthCm?: number | null;
  precipProbPct?: number | null;
  snowProbPct?: number | null;
  soilTemp0cmC?: number | null;
  weatherCode?: number | null;
  // Optional ensemble spread metrics if provided by an ensemble source
  ensembleSnowProbPct?: number | null;
  ensembleSnowCmP25?: number | null;
  ensembleSnowCmP50?: number | null;
  ensembleSnowCmP90?: number | null;
}

export interface ProviderDailyFallback {
  date: string; // "YYYY-MM-DD"
  tempMinC: number;
  tempMaxC: number;
  snowfallCm?: number | null;
  snowProbPct?: number | null;
  precipProbPct?: number | null;
  precipKind?: PrecipitationKind;
  summaryTr?: string;
}

export interface ProviderForecastResult {
  source: SnowSourceDescriptor;
  elevationM?: number | null;
  timezone?: string | null;
  hourly: ProviderHourlyPoint[];
  dailyFallback?: ProviderDailyFallback[];
  officialWarnings?: SnowWarning[];
}

export interface SnowWarning {
  source: string;
  severity: "info" | "advisory" | "warning" | "severe";
  titleTr: string;
  detailTr: string;
  date?: string;
  isOfficial: boolean;
}

export interface SnowHourlyPoint {
  time: string; // "YYYY-MM-DDTHH:MM"
  date: string; // "YYYY-MM-DD"
  hour: number; // 0..23
  hourLabel: string; // "00:00"
  tempC: number;
  apparentTempC: number;
  wetBulbC: number;
  groundTempC: number;
  humidityPct: number;
  windKmh: number;
  precipMm: number;
  rainMm: number;
  precipProbPct: number;
  snowProbPct: number;
  snowfallCm: number;
  snowDepthCm: number;
  precipKind: PrecipitationKind;
  precipKindLabelTr: string;
  freezingRainRisk: boolean;
  sourceAgreementPct: number;
  activeSourcesCount: number;
}

export interface SourceDaySummary {
  sourceId: string;
  sourceName: string;
  shortName: string;
  institution: string;
  underlyingModelFamily: string;
  underlyingModelNoteTr: string;
  isSharedModelDerived: boolean;
  status: SourceStatus;
  effectiveWeightPct: number;
  tempMinC: number | null;
  tempMaxC: number | null;
  snowProbPct: number | null;
  totalSnowfallCm: number | null;
  dominantPrecipKind: PrecipitationKind;
  dominantPrecipLabelTr: string;
  noteTr?: string;
}

export interface SchoolClosureEstimate {
  status: "available" | "low_confidence" | "unavailable";
  probabilityPct: number | null;
  rangePct: [number, number] | null;
  levelTr: string;
  factorsTr: string[];
  disclaimerTr: string;
  officialStatus: "none" | "unverified" | "confirmed";
  officialNoteTr: string;
}

export interface SnowDayForecast {
  date: string; // "YYYY-MM-DD"
  dayOfWeekTr: string;
  shortDayTr: string;
  dateFormattedTr: string;
  fullDateLabelTr: string;
  isToday: boolean;
  isTomorrow: boolean;
  leadDays: number;
  tempMinC: number;
  tempMaxC: number;
  minWetBulbC: number;
  meanGroundTempC: number;
  maxWindKmh: number;
  dailySnowProbPct: number;
  dailyPrecipProbPct: number;
  totalSnowfallCm: number;
  accumulationRangeCm: [number, number];
  maxHourlySnowfallCm: number;
  overnightMorningSnowCm: number;
  dominantPrecipKind: PrecipitationKind;
  dominantPrecipLabelTr: string;
  hasFreezingRainRisk: boolean;
  hasSleetRisk: boolean;
  icingRiskPct: number;
  settlingProbabilityPct: number;
  settlingSummaryTr: string;
  settlingFactorsTr: string[];
  accumulationLevel: AccumulationLevel;
  accumulationLevelLabelTr: string;
  schoolClosure: SchoolClosureEstimate;
  confidenceLevel: ConfidenceLevel;
  confidenceLevelLabelTr: string;
  confidencePct: number;
  modelAgreementPct: number;
  independentModelFamiliesCount: number;
  hourly: SnowHourlyPoint[];
  sourceBreakdown: SourceDaySummary[];
}

export interface AllDayBrief {
  date: string;
  dayOfWeekTr: string;
  shortDayTr: string;
  dateFormattedTr: string;
  tempMinC: number;
  tempMaxC: number;
  dailySnowProbPct: number;
  totalSnowfallCm: number;
  dominantPrecipKind: PrecipitationKind;
  hasMeaningfulSnow: boolean;
}

export interface SnowForecastReport {
  location: SnowLocationInfo;
  updatedAt: number;
  nextRefreshAt: number;
  stale: boolean;
  activeSourceCount: number;
  totalConfiguredSources: number;
  independentModelCount: number;
  overallConfidencePct: number;
  overallConfidenceLevel: ConfidenceLevel;
  overallConfidenceLabelTr: string;
  hasMeaningfulSnowfall: boolean;
  noSnowMessageTr: string | null;
  snowDays: SnowDayForecast[];
  allDaysBrief: AllDayBrief[];
  sources: SnowSourceDescriptor[];
  warnings: SnowWarning[];
  methodologySummaryTr: string;
}

// ============================================================================
// TIMEZONE-SAFE DATE & CALENDAR UTILITIES
// ============================================================================

const TR_WEEKDAYS = [
  "Pazar",
  "Pazartesi",
  "Salı",
  "Çarşamba",
  "Perşembe",
  "Cuma",
  "Cumartesi",
] as const;

const TR_SHORT_WEEKDAYS = [
  "Paz",
  "Pzt",
  "Sal",
  "Çar",
  "Per",
  "Cum",
  "Cmt",
] as const;

const TR_MONTHS = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
] as const;

export function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || "").trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function extractIsoDate(isoDateTime: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(isoDateTime || "").trim());
  return m ? m[1] : "";
}

export function extractLocalHour(isoDateTime: string): number {
  const m = /T(\d{2}):/.exec(String(isoDateTime || "").trim());
  if (!m) return 0;
  const h = Number(m[1]);
  return Number.isFinite(h) && h >= 0 && h <= 23 ? h : 0;
}

export function extractLocalHourMinute(isoDateTime: string): string {
  const m = /T(\d{2}:\d{2})/.exec(String(isoDateTime || "").trim());
  return m ? m[1] : "00:00";
}

export function getWeekdayIndexFromIsoDate(isoDate: string): number {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return 0;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

export function getTurkishWeekday(isoDate: string): string {
  return TR_WEEKDAYS[getWeekdayIndexFromIsoDate(isoDate)] || "";
}

export function getTurkishShortWeekday(isoDate: string): string {
  return TR_SHORT_WEEKDAYS[getWeekdayIndexFromIsoDate(isoDate)] || "";
}

export function formatTurkishDate(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  return `${parts.day} ${TR_MONTHS[parts.month - 1]}`;
}

export function formatTurkishFullDate(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  return `${parts.day} ${TR_MONTHS[parts.month - 1]} ${getTurkishWeekday(isoDate)}`;
}

export function diffIsoDays(baseIsoDate: string, targetIsoDate: string): number {
  const a = parseIsoDateParts(baseIsoDate);
  const b = parseIsoDateParts(targetIsoDate);
  if (!a || !b) return 0;
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}

export function computeDaylightDurationTr(sunriseIso?: string, sunsetIso?: string): string | null {
  if (!sunriseIso || !sunsetIso) return null;
  const mRise = /T(\d{2}):(\d{2})/.exec(sunriseIso);
  const mSet = /T(\d{2}):(\d{2})/.exec(sunsetIso);
  if (!mRise || !mSet) return null;
  const riseMin = Number(mRise[1]) * 60 + Number(mRise[2]);
  const setMin = Number(mSet[1]) * 60 + Number(mSet[2]);
  const diff = setMin - riseMin;
  if (!Number.isFinite(diff) || diff <= 0 || diff >= 24 * 60) return null;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return `${h} saat ${m} dakika`;
}

// ============================================================================
// METEOROLOGICAL PHYSICS & CLASSIFICATION
// ============================================================================

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Stull (2011) wet-bulb temperature approximation (°C).
 * Journal of Applied Meteorology and Climatology, 50(11), 2267–2269.
 * Accurate within ±0.3°C for typical atmospheric ranges (-20°C..50°C, 5%..99% RH).
 */
export function computeWetBulbTempC(tempC: number, relativeHumidityPct: number): number {
  const T = clamp(tempC, -50, 55);
  const RH = clamp(relativeHumidityPct, 5, 100);
  const wb =
    T * Math.atan(0.151977 * Math.sqrt(RH + 8.313659)) +
    Math.atan(T + RH) -
    Math.atan(RH - 1.676331) +
    0.00391838 * Math.pow(RH, 1.5) * Math.atan(0.023101 * RH) -
    4.686035;
  return round1(wb);
}

export function getPrecipKindLabelTr(kind: PrecipitationKind): string {
  switch (kind) {
    case "heavy_snow":
      return "Yoğun Kar";
    case "snow":
      return "Kar Yağışı";
    case "sleet":
      return "Karla Karışık Yağmur";
    case "freezing_rain":
      return "Dondurucu Yağmur";
    case "rain":
      return "Yağmur";
    default:
      return "Yağış Yok";
  }
}

export function getAccumulationLevel(totalSnowfallCm: number): {
  level: AccumulationLevel;
  labelTr: string;
} {
  if (totalSnowfallCm >= 30) {
    return { level: "extreme", labelTr: "Çok Yoğun / Tipi Düzeyinde (30+ cm)" };
  }
  if (totalSnowfallCm >= 15) {
    return { level: "heavy", labelTr: "Yoğun Kar Birikimi (15–30 cm)" };
  }
  if (totalSnowfallCm >= 5) {
    return { level: "moderate", labelTr: "Orta Düzey Kar Örtüsü (5–15 cm)" };
  }
  if (totalSnowfallCm >= 1.5) {
    return { level: "light", labelTr: "Hafif Kar Örtüsü (1.5–5 cm)" };
  }
  if (totalSnowfallCm >= 0.2) {
    return { level: "trace", labelTr: "İnce / Geçici Örtü (< 1.5 cm)" };
  }
  return { level: "none", labelTr: "Örtü Beklenmiyor" };
}

export function getConfidenceLabelTr(level: ConfidenceLevel): string {
  if (level === "high") return "Yüksek Güven";
  if (level === "medium") return "Orta Güven";
  return "Düşük Güven";
}

export function classifyPrecipitationKind(input: {
  tempC: number;
  wetBulbC: number;
  snowfallCm: number;
  rainMm: number;
  precipMm: number;
  weatherCode?: number | null;
}): PrecipitationKind {
  const { tempC, wetBulbC, snowfallCm, rainMm, precipMm, weatherCode } = input;
  const code = typeof weatherCode === "number" ? weatherCode : -1;

  // WMO explicit freezing drizzle / freezing rain codes: 56, 57, 66, 67
  if (code === 56 || code === 57 || code === 66 || code === 67) {
    if (precipMm >= 0.05 || rainMm >= 0.05) return "freezing_rain";
  }

  // Sub-zero surface temperature with liquid rain (supercooled rain -> glaze ice)
  if (rainMm >= 0.2 && tempC <= 0.1 && snowfallCm < 0.15) {
    return "freezing_rain";
  }

  // Heavy snow: >= 1.5 cm/h or WMO heavy snow (75, 86) with meaningful accumulation
  if (snowfallCm >= 1.5 || ((code === 75 || code === 86) && snowfallCm >= 0.8)) {
    return "heavy_snow";
  }

  // Pure snow: significant snowfall dominating over rain, or cold wet-bulb with snowfall
  if (
    snowfallCm >= 0.15 &&
    (rainMm <= Math.max(0.15, snowfallCm * 0.35) || (tempC <= 0.5 && wetBulbC <= 0.2))
  ) {
    return "snow";
  }

  // Mixed precipitation / sleet: both snow and rain, or borderline temperatures with precip
  if (
    (snowfallCm >= 0.08 && rainMm >= 0.15) ||
    (precipMm >= 0.25 &&
      snowfallCm >= 0.05 &&
      tempC > -0.5 &&
      tempC <= 3.0 &&
      wetBulbC <= 1.7)
  ) {
    return "sleet";
  }

  // WMO snow codes with small/trace snowfall reported
  if ((code === 71 || code === 73 || code === 77 || code === 85) && (snowfallCm >= 0.05 || precipMm >= 0.1)) {
    return tempC > 1.5 || wetBulbC > 1.0 ? "sleet" : "snow";
  }

  // Liquid rain
  if (rainMm >= 0.15 || precipMm >= 0.2) {
    if (tempC <= -0.3 && wetBulbC <= -0.5) {
      return "freezing_rain";
    }
    return "rain";
  }

  return "none";
}

// ============================================================================
// SNOW SETTLING (KARIN YERDE TUTMA) PROBABILITY MODEL
// ============================================================================

export interface SnowSettlingInput {
  totalSnowfallCm: number;
  maxHourlySnowfallCm: number;
  snowDurationHours: number;
  meanSnowAirTempC: number;
  minAirTempC: number;
  meanSnowWetBulbC: number;
  groundTempC: number;
  priorRain6hMm: number;
  existingSnowDepthCm: number;
  elevationM: number;
  postSnowWarmHours: number; // hours > 1.5°C during daytime after snowfall
  dailySnowProbPct: number;
}

export interface SnowSettlingResult {
  probabilityPct: number;
  summaryTr: string;
  factorsTr: string[];
}

export function computeSnowSettlingProbability(input: SnowSettlingInput): SnowSettlingResult {
  if (input.totalSnowfallCm < 0.1 && input.dailySnowProbPct < 15) {
    return {
      probabilityPct: 0,
      summaryTr: "Yerde örtü oluşturacak düzeyde kar yağışı beklenmiyor.",
      factorsTr: ["Anlamlı kar birikimi öngörülmüyor."],
    };
  }

  const factors: string[] = [];

  // 1. Air & Wet-Bulb Thermal Score (0..38)
  let thermalScore = 0;
  if (input.meanSnowAirTempC <= -2.0) {
    thermalScore = 38;
    factors.push(`Hava sıcaklığı donma noktasının belirgin altında (${round1(input.meanSnowAirTempC)}°C).`);
  } else if (input.meanSnowAirTempC <= 0.0) {
    thermalScore = 32;
    factors.push(`Yağış anında hava sıcaklığı 0°C ve altında (${round1(input.meanSnowAirTempC)}°C).`);
  } else if (input.meanSnowAirTempC <= 1.2) {
    thermalScore = 20;
    factors.push(`Sıcaklık sınır değerde (${round1(input.meanSnowAirTempC)}°C); yoğunluk belirleyici olacak.`);
  } else if (input.meanSnowAirTempC <= 2.4) {
    thermalScore = 9;
    factors.push(`Hava sıcaklığı 0°C üzerinde (${round1(input.meanSnowAirTempC)}°C), erime riski yüksek.`);
  } else {
    thermalScore = 2;
    factors.push(`Sıcaklık örtü oluşumu için yüksek (${round1(input.meanSnowAirTempC)}°C).`);
  }

  // Wet-bulb adjustment (-6..+6)
  if (input.meanSnowWetBulbC <= -0.5) thermalScore += 5;
  else if (input.meanSnowWetBulbC > 1.0) thermalScore -= 6;

  // 2. Ground / Surface Temperature Score (0..26)
  let groundScore = 0;
  if (input.groundTempC <= -0.5) {
    groundScore = 26;
    factors.push(`Zemin sıcaklığı donma altında (${round1(input.groundTempC)}°C), kar hızla tutunabilir.`);
  } else if (input.groundTempC <= 0.8) {
    groundScore = 19;
    factors.push(`Zemin sıcaklığı tutunma sınırında (${round1(input.groundTempC)}°C).`);
  } else if (input.groundTempC <= 2.2) {
    groundScore = 10;
    factors.push(`Zemin hafif ılık (${round1(input.groundTempC)}°C), ilk saatlerde erime görülebilir.`);
  } else {
    groundScore = 3;
    factors.push(`Zemin sıcak (${round1(input.groundTempC)}°C), asfalt ve kaldırımda tutunma zorlaşır.`);
  }

  // 3. Snowfall Intensity & Accumulation Duration Score (0..28)
  let intensityScore = 0;
  if (input.totalSnowfallCm >= 10) intensityScore += 18;
  else if (input.totalSnowfallCm >= 4) intensityScore += 14;
  else if (input.totalSnowfallCm >= 1.5) intensityScore += 9;
  else if (input.totalSnowfallCm >= 0.4) intensityScore += 4;
  else intensityScore += 1;

  if (input.maxHourlySnowfallCm >= 2.0) {
    intensityScore += 8;
    factors.push(`Kuvvetli yağış hızı (${round1(input.maxHourlySnowfallCm)} cm/sa) zemini hızla soğutabilir.`);
  } else if (input.maxHourlySnowfallCm >= 0.8) {
    intensityScore += 5;
  } else if (input.snowDurationHours >= 5) {
    intensityScore += 4;
  }

  // 4. Modifiers: existing snow depth, prior rain, elevation, daytime melting
  let modifier = 0;

  if (input.existingSnowDepthCm >= 2) {
    modifier += 12;
    factors.push(`Zeminde mevcut kar örtüsü (${round1(input.existingSnowDepthCm)} cm) yeni karın tutunmasını kolaylaştırır.`);
  }

  if (input.priorRain6hMm >= 4.0) {
    modifier -= 14;
    factors.push(`Öncesinde ${round1(input.priorRain6hMm)} mm yağmur zemini ıslattığı için ilk tutunma gecikebilir.`);
  } else if (input.priorRain6hMm >= 1.5) {
    modifier -= 7;
  }

  if (input.elevationM >= 900) {
    modifier += 7;
    factors.push(`Yüksek rakım (${Math.round(input.elevationM)} m) örtü kalıcılığını artırır.`);
  } else if (input.elevationM >= 450) {
    modifier += 3;
  } else if (input.elevationM <= 120 && input.meanSnowAirTempC > 0) {
    modifier -= 5;
  }

  if (input.postSnowWarmHours >= 4) {
    modifier -= 11;
    factors.push("Gündüz saatlerinde 1.5°C üzeri ısınma erimeyi hızlandırabilir.");
  } else if (input.postSnowWarmHours >= 2) {
    modifier -= 5;
  }

  // Raw surface suitability (0..98) modulated by probability that snow actually falls
  const surfaceSuitability = clamp(thermalScore + groundScore + intensityScore + modifier, 0, 98);
  // Couple with snowfall probability so 20% snow chance doesn't claim 95% settling
  const snowOccurrenceFactor = clamp(0.35 + (input.dailySnowProbPct / 100) * 0.65, 0.35, 1.0);
  const probabilityPct = Math.round(clamp(surfaceSuitability * snowOccurrenceFactor, 0, 96));

  let summaryTr = "Karın zeminde kalıcı örtü oluşturma olasılığı düşük.";
  if (probabilityPct >= 75) {
    summaryTr = "Yüksek tutunma olasılığı: yollar, çatılar ve açık alanlarda belirgin örtü beklenebilir.";
  } else if (probabilityPct >= 50) {
    summaryTr = "Orta-yüksek tutunma olasılığı: özellikle çim, çatı ve yüksek kesimlerde örtü oluşabilir.";
  } else if (probabilityPct >= 28) {
    summaryTr = "Sınırlı tutunma olasılığı: sadece soğuk gece saatlerinde veya yüksek bölgelerde ince örtü görülebilir.";
  }

  return {
    probabilityPct,
    summaryTr,
    factorsTr: factors.slice(0, 4),
  };
}

// ============================================================================
// SCHOOL CLOSURE PROBABILITY ESTIMATE (WITH UNCERTAINTY & OFFICIAL SEPARATION)
// ============================================================================

export interface SchoolClosureInput {
  totalSnowfallCm: number;
  accumulationRangeCm: [number, number];
  overnightMorningSnowCm: number; // 00:00..08:00 accumulation
  settlingProbabilityPct: number;
  minTempC: number;
  maxWindKmh: number;
  hasFreezingRain: boolean;
  freezingRainHours: number;
  icingRiskPct: number;
  elevationM: number;
  dailySnowProbPct: number;
  hasOfficialWarning: boolean;
  activeSourceCount: number;
  independentModelCount: number;
  modelAgreementPct: number;
}

const SCHOOL_CLOSURE_DISCLAIMER_TR =
  "Bu değer meteorolojik koşullara dayalı tahmini bir olasılıktır; resmi Valilik kar tatili kararı değildir.";

const OFFICIAL_STATUS_NONE_TR =
  "Resmi Valilik tatil duyurusu doğrulanmadı. Kesin karar yalnızca ilgili Valilik ve MEB açıklamalarıyla belirlenir.";

export function computeSchoolClosureEstimate(input: SchoolClosureInput): SchoolClosureEstimate {
  if (input.activeSourceCount === 0) {
    return {
      status: "unavailable",
      probabilityPct: null,
      rangePct: null,
      levelTr: "Veri Yetersiz",
      factorsTr: ["Aktif meteorolojik kaynak erişilemediği için tahmin hesaplanamadı."],
      disclaimerTr: SCHOOL_CLOSURE_DISCLAIMER_TR,
      officialStatus: "none",
      officialNoteTr: OFFICIAL_STATUS_NONE_TR,
    };
  }

  if (input.activeSourceCount < 2 || input.independentModelCount < 2) {
    return {
      status: "low_confidence",
      probabilityPct: null,
      rangePct: null,
      levelTr: "Yetersiz Kaynak (Düşük Güven)",
      factorsTr: [
        `Güvenilir tatil olasılığı tahmini için en az 2 bağımsız meteorolojik model gereklidir (şu an: ${input.independentModelCount}).`,
      ],
      disclaimerTr: SCHOOL_CLOSURE_DISCLAIMER_TR,
      officialStatus: "none",
      officialNoteTr: OFFICIAL_STATUS_NONE_TR,
    };
  }

  const factors: string[] = [];

  // Coastal / low-elevation metropolitan cities (e.g. Istanbul, Izmir, Bursa lowlands) disrupt
  // more easily with moderate snow than high-altitude continental cities (e.g. Erzurum, Kars).
  const isLowlandMetropolisSensitivity = input.elevationM < 300 ? 1.18 : input.elevationM < 750 ? 1.0 : 0.82;

  // 1. Accumulation severity (0..42)
  const effectiveSnowCm = input.totalSnowfallCm * isLowlandMetropolisSensitivity;
  let accumScore = 0;
  if (effectiveSnowCm >= 20) {
    accumScore = 42;
    factors.push(`Yüksek kar birikimi beklentisi (${round1(input.totalSnowfallCm)} cm).`);
  } else if (effectiveSnowCm >= 12) {
    accumScore = 32;
    factors.push(`Belirgin kar örtüsü öngörülüyor (${round1(input.totalSnowfallCm)} cm).`);
  } else if (effectiveSnowCm >= 6) {
    accumScore = 20;
    factors.push(`Orta düzeyde kar birikimi (${round1(input.totalSnowfallCm)} cm).`);
  } else if (effectiveSnowCm >= 2.5) {
    accumScore = 10;
  } else if (effectiveSnowCm >= 0.8) {
    accumScore = 4;
  }

  // 2. Overnight & early-morning commute window 00:00–08:00 (0..24)
  let morningScore = 0;
  if (input.overnightMorningSnowCm >= 8) {
    morningScore = 24;
    factors.push(`Gece ve sabah servis saatlerinde yoğun kar (${round1(input.overnightMorningSnowCm)} cm).`);
  } else if (input.overnightMorningSnowCm >= 3.5) {
    morningScore = 16;
    factors.push(`Gece–sabah arası (${round1(input.overnightMorningSnowCm)} cm) ulaşımı etkileyebilir.`);
  } else if (input.overnightMorningSnowCm >= 1.2) {
    morningScore = 8;
  }

  // 3. Freezing rain & black-ice hazard (0..22)
  let iceScore = 0;
  if (input.hasFreezingRain) {
    iceScore += Math.min(18, 10 + input.freezingRainHours * 3);
    factors.push("Dondurucu yağmur ve şiddetli gizli buzlanma riski bulunuyor.");
  } else if (input.icingRiskPct >= 65) {
    iceScore += 12;
    factors.push(`Sabah saatlerinde yüksek buzlanma riski (en düşük ${round1(input.minTempC)}°C).`);
  } else if (input.icingRiskPct >= 35) {
    iceScore += 5;
  }

  // 4. Wind / blizzard transport disruption (0..12)
  let windScore = 0;
  if (input.maxWindKmh >= 55 && input.totalSnowfallCm >= 3) {
    windScore = 12;
    factors.push(`Kuvvetli rüzgâr (${Math.round(input.maxWindKmh)} km/sa) tipi ve görüş düşüklüğü oluşturabilir.`);
  } else if (input.maxWindKmh >= 40 && input.totalSnowfallCm >= 2) {
    windScore = 6;
  }

  // 5. Official meteorological warning bonus (0..8)
  let warningScore = 0;
  if (input.hasOfficialWarning) {
    warningScore = 8;
    factors.push("Resmi meteorolojik uyarı/kod mevcut.");
  }

  // Modulate by settling probability (snow that melts immediately rarely closes schools unless freezing rain)
  const settlingMultiplier = input.hasFreezingRain
    ? 0.95
    : clamp(0.25 + (input.settlingProbabilityPct / 100) * 0.75, 0.25, 1.0);

  // Modulate by overall snow/precip probability
  const probMultiplier = input.hasFreezingRain
    ? clamp(0.5 + (input.dailySnowProbPct / 100) * 0.5, 0.5, 1.0)
    : clamp(0.3 + (input.dailySnowProbPct / 100) * 0.7, 0.3, 1.0);

  const rawScore = (accumScore + morningScore + iceScore + windScore + warningScore) * settlingMultiplier * probMultiplier;
  // Never claim 100% since only official Valilik decisions are certain
  const centralPct = Math.round(clamp(rawScore, 0, 90));

  // Uncertainty half-width expands with lower agreement and wider accumulation spread
  const disagreementSpread = Math.round((100 - clamp(input.modelAgreementPct, 20, 100)) * 0.28);
  const accumSpread = Math.min(12, Math.round((input.accumulationRangeCm[1] - input.accumulationRangeCm[0]) * 0.8));
  const halfWidth = clamp(6 + disagreementSpread + Math.round(accumSpread * 0.5), 6, 25);

  const lowPct = Math.max(0, centralPct - halfWidth);
  const highPct = Math.min(95, centralPct + halfWidth);

  if (factors.length === 0) {
    factors.push("Ulaşımı aksatacak düzeyde kar birikimi veya buzlanma öngörülmüyor.");
  }

  let levelTr = "Çok Düşük Olasılık";
  if (centralPct >= 65) levelTr = "Yüksek Tatil Olasılığı (Tahmini)";
  else if (centralPct >= 40) levelTr = "Orta-Yüksek Olasılık (Tahmini)";
  else if (centralPct >= 20) levelTr = "Sınırlı Olasılık (Tahmini)";
  else if (centralPct >= 8) levelTr = "Düşük Olasılık (Tahmini)";

  return {
    status: input.modelAgreementPct < 38 ? "low_confidence" : "available",
    probabilityPct: centralPct,
    rangePct: [lowPct, highPct],
    levelTr,
    factorsTr: factors.slice(0, 4),
    disclaimerTr: SCHOOL_CLOSURE_DISCLAIMER_TR,
    officialStatus: "none",
    officialNoteTr: OFFICIAL_STATUS_NONE_TR,
  };
}

// ============================================================================
// MULTI-SOURCE CONSOLIDATION ENGINE (WITH CORRELATED-MODEL DEDUPLICATION)
// ============================================================================

export function computeEffectiveSourceWeights(
  sources: SnowSourceDescriptor[],
  nowMs: number = Date.now()
): Map<string, number> {
  const onlineSources = sources.filter((s) => s.status === "online" && !s.isEnsemble);
  const familyCounts = new Map<string, number>();

  for (const s of onlineSources) {
    const fam = s.underlyingModelFamily || s.id;
    familyCounts.set(fam, (familyCounts.get(fam) || 0) + 1);
  }

  const rawWeights = new Map<string, number>();
  let total = 0;

  for (const s of onlineSources) {
    const fam = s.underlyingModelFamily || s.id;
    const countInFamily = familyCounts.get(fam) || 1;
    // Damp correlated sources sharing the same underlying NWP model family
    const independenceFactor = 1 / countInFamily;

    // Resolution bonus: finer grid resolution (< 15km) gets a mild boost over coarse (> 25km)
    const resolutionFactor =
      s.resolutionKm <= 10 ? 1.12 : s.resolutionKm <= 16 ? 1.05 : s.resolutionKm <= 28 ? 1.0 : 0.92;

    // Freshness decay: data fetched within 20 min = 1.0, older decays smoothly down to 0.7
    const ageMin = s.fetchedAt ? Math.max(0, (nowMs - s.fetchedAt) / 60_000) : 0;
    const freshnessFactor = ageMin <= 20 ? 1.0 : clamp(1 - (ageMin - 20) * 0.0025, 0.7, 1.0);

    // Shared-model derived secondary feeds get slightly reduced weight relative to primary model feed
    const derivedFactor = s.isSharedModelDerived ? 0.75 : 1.0;

    const w = clamp(s.baseReliability, 0.2, 1.0) * independenceFactor * resolutionFactor * freshnessFactor * derivedFactor;
    rawWeights.set(s.id, w);
    total += w;
  }

  const normalized = new Map<string, number>();
  if (total > 0) {
    for (const [id, w] of rawWeights.entries()) {
      normalized.set(id, w / total);
    }
  }
  return normalized;
}

function weightedMean(items: Array<{ value: number; weight: number }>): number {
  let num = 0;
  let den = 0;
  for (const item of items) {
    if (!Number.isFinite(item.value) || !Number.isFinite(item.weight) || item.weight <= 0) continue;
    num += item.value * item.weight;
    den += item.weight;
  }
  return den > 0 ? num / den : 0;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

const PRECIP_SEVERITY_RANK: Record<PrecipitationKind, number> = {
  none: 0,
  rain: 1,
  sleet: 2,
  snow: 3,
  freezing_rain: 4,
  heavy_snow: 5,
};

export interface ConsolidateOptions {
  location: SnowLocationInfo;
  nowMs?: number;
  refreshIntervalMs?: number;
  stale?: boolean;
  todayIsoDate?: string;
}

export function consolidateMultiSourceSnowForecast(
  providerResults: ProviderForecastResult[],
  options: ConsolidateOptions
): SnowForecastReport {
  const nowMs = options.nowMs ?? Date.now();
  const refreshIntervalMs = options.refreshIntervalMs ?? 15 * 60 * 1000;
  const stale = Boolean(options.stale);

  // Extract elevation & timezone from first reliable online provider if not already present
  let elevationM = options.location.elevationM ?? null;
  let timezone = options.location.timezone || "Europe/Istanbul";
  for (const pr of providerResults) {
    if (pr.source.status !== "online") continue;
    if (elevationM === null && typeof pr.elevationM === "number" && Number.isFinite(pr.elevationM)) {
      elevationM = Math.round(pr.elevationM);
    }
    if (pr.timezone && pr.timezone.includes("/")) {
      timezone = pr.timezone;
    }
  }
  const finalElevation = elevationM ?? 100;

  const sources = providerResults.map((p) => p.source);
  const onlineDeterministic = providerResults.filter((p) => p.source.status === "online" && !p.source.isEnsemble);
  const ensembleProvider = providerResults.find((p) => p.source.status === "online" && p.source.isEnsemble);

  const weights = computeEffectiveSourceWeights(sources, nowMs);

  // Count distinct underlying NWP model families among online deterministic providers
  const independentFamilies = new Set<string>();
  for (const p of onlineDeterministic) {
    independentFamilies.add(p.source.underlyingModelFamily || p.source.id);
  }
  const activeSourceCount = providerResults.filter((p) => p.source.status === "online").length;
  const independentModelCount = independentFamilies.size;

  // Collect official warnings from any provider (e.g., MGM)
  const warnings: SnowWarning[] = [];
  for (const pr of providerResults) {
    if (pr.officialWarnings?.length) {
      warnings.push(...pr.officialWarnings);
    }
  }

  // Index ensemble hourly data by time string
  const ensembleByTime = new Map<string, ProviderHourlyPoint>();
  if (ensembleProvider) {
    for (const h of ensembleProvider.hourly) {
      ensembleByTime.set(h.time.slice(0, 16), h);
    }
  }

  // Index each deterministic provider's hourly data by normalized "YYYY-MM-DDTHH:MM"
  const providerHourlyMaps = new Map<string, Map<string, ProviderHourlyPoint>>();
  const allTimestampsSet = new Set<string>();

  for (const pr of onlineDeterministic) {
    const map = new Map<string, ProviderHourlyPoint>();
    for (const pt of pr.hourly) {
      const normTime = pt.time.slice(0, 16);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normTime)) continue;
      map.set(normTime, pt);
      allTimestampsSet.add(normTime);
    }
    providerHourlyMaps.set(pr.source.id, map);
  }

  // Determine today's ISO date in location local time
  const sortedTimestamps = Array.from(allTimestampsSet).sort();
  const inferredToday =
    options.todayIsoDate ||
    (sortedTimestamps.length > 0
      ? extractIsoDate(sortedTimestamps[0])
      : new Date(nowMs).toISOString().slice(0, 10));

  // Group timestamps by calendar date (limit to upcoming 8 days max)
  const dateToTimestamps = new Map<string, string[]>();
  for (const ts of sortedTimestamps) {
    const d = extractIsoDate(ts);
    if (!d) continue;
    const lead = diffIsoDays(inferredToday, d);
    if (lead < 0 || lead > 7) continue;
    const arr = dateToTimestamps.get(d);
    if (arr) arr.push(ts);
    else dateToTimestamps.set(d, [ts]);
  }

  const orderedDates = Array.from(dateToTimestamps.keys()).sort();

  // Build consolidated hourly series across all dates first so we can compute prior 6h rain
  const allConsolidatedHourly: SnowHourlyPoint[] = [];
  const hourlyByDate = new Map<string, SnowHourlyPoint[]>();

  for (const d of orderedDates) {
    const times = dateToTimestamps.get(d) || [];
    const dayPoints: SnowHourlyPoint[] = [];

    for (const ts of times) {
      const tempItems: Array<{ value: number; weight: number }> = [];
      const appItems: Array<{ value: number; weight: number }> = [];
      const humItems: Array<{ value: number; weight: number }> = [];
      const windItems: Array<{ value: number; weight: number }> = [];
      const precipItems: Array<{ value: number; weight: number }> = [];
      const rainItems: Array<{ value: number; weight: number }> = [];
      const snowItems: Array<{ value: number; weight: number }> = [];
      const depthItems: Array<{ value: number; weight: number }> = [];
      const soilItems: Array<{ value: number; weight: number }> = [];
      const precipProbItems: Array<{ value: number; weight: number }> = [];
      const snowProbItems: Array<{ value: number; weight: number }> = [];

      // Track per-family snow votes to avoid inflating agreement with correlated models
      const familySnowVotes = new Map<string, boolean>();
      const familyTemps = new Map<string, number[]>();
      let freezingRainVotes = 0;
      let totalContributing = 0;

      for (const pr of onlineDeterministic) {
        const pt = providerHourlyMaps.get(pr.source.id)?.get(ts);
        if (!pt) continue;
        const w = weights.get(pr.source.id) || 0.1;
        totalContributing += 1;

        tempItems.push({ value: pt.tempC, weight: w });
        if (typeof pt.apparentTempC === "number") appItems.push({ value: pt.apparentTempC, weight: w });
        if (typeof pt.humidityPct === "number") humItems.push({ value: pt.humidityPct, weight: w });
        if (typeof pt.windKmh === "number") windItems.push({ value: pt.windKmh, weight: w });
        precipItems.push({ value: Math.max(0, pt.precipMm), weight: w });
        rainItems.push({ value: Math.max(0, pt.rainMm), weight: w });
        snowItems.push({ value: Math.max(0, pt.snowfallCm), weight: w });
        if (typeof pt.snowDepthCm === "number") depthItems.push({ value: Math.max(0, pt.snowDepthCm), weight: w });
        if (typeof pt.soilTemp0cmC === "number") soilItems.push({ value: pt.soilTemp0cmC, weight: w });
        if (typeof pt.precipProbPct === "number") precipProbItems.push({ value: clamp(pt.precipProbPct, 0, 100), weight: w });

        const wb = computeWetBulbTempC(pt.tempC, pt.humidityPct ?? 78);
        const kind = classifyPrecipitationKind({
          tempC: pt.tempC,
          wetBulbC: wb,
          snowfallCm: pt.snowfallCm,
          rainMm: pt.rainMm,
          precipMm: pt.precipMm,
          weatherCode: pt.weatherCode,
        });

        const hasSnowLike = kind === "snow" || kind === "heavy_snow" || kind === "sleet";
        if (kind === "freezing_rain") freezingRainVotes += 1;

        const derivedSnowProb =
          typeof pt.snowProbPct === "number"
            ? clamp(pt.snowProbPct, 0, 100)
            : hasSnowLike
            ? clamp(
                typeof pt.precipProbPct === "number"
                  ? pt.precipProbPct
                  : pt.snowfallCm >= 0.8
                  ? 82
                  : pt.snowfallCm >= 0.2
                  ? 65
                  : 42,
                0,
                100
              )
            : 0;
        snowProbItems.push({ value: derivedSnowProb, weight: w });

        const fam = pr.source.underlyingModelFamily || pr.source.id;
        familySnowVotes.set(fam, Boolean(familySnowVotes.get(fam) || hasSnowLike));
        const famTempList = familyTemps.get(fam) || [];
        famTempList.push(pt.tempC);
        familyTemps.set(fam, famTempList);
      }

      if (totalContributing === 0) continue;

      const tempC = round1(weightedMean(tempItems));
      const apparentTempC = appItems.length > 0 ? round1(weightedMean(appItems)) : tempC;
      const humidityPct = humItems.length > 0 ? Math.round(weightedMean(humItems)) : 76;
      const windKmh = windItems.length > 0 ? round1(weightedMean(windItems)) : 12;
      const precipMm = round1(weightedMean(precipItems));
      const rainMm = round1(weightedMean(rainItems));
      const snowfallCm = round1(weightedMean(snowItems));
      const snowDepthCm = depthItems.length > 0 ? round1(weightedMean(depthItems)) : 0;
      const wetBulbC = computeWetBulbTempC(tempC, humidityPct);
      const groundTempC = soilItems.length > 0 ? round1(weightedMean(soilItems)) : round1(tempC + 0.6);

      // Independent model family snow fraction
      const famCount = Math.max(1, familySnowVotes.size);
      let famSnowYes = 0;
      for (const yes of familySnowVotes.values()) {
        if (yes) famSnowYes += 1;
      }
      const famSnowFracPct = Math.round((famSnowYes / famCount) * 100);

      // Blend model-family snow probability with ensemble member probability if available
      const ensPt = ensembleByTime.get(ts);
      const detSnowProb = weightedMean(snowProbItems);
      let snowProbPct = Math.round(detSnowProb * 0.55 + famSnowFracPct * 0.45);
      if (ensPt && typeof ensPt.ensembleSnowProbPct === "number") {
        snowProbPct = Math.round(snowProbPct * 0.65 + clamp(ensPt.ensembleSnowProbPct, 0, 100) * 0.35);
      }
      // If snowfall consensus is negligible and zero families predict snow, keep probability near 0
      if (snowfallCm < 0.05 && famSnowYes === 0 && !(ensPt && (ensPt.ensembleSnowProbPct ?? 0) >= 15)) {
        snowProbPct = Math.min(snowProbPct, 5);
      }
      snowProbPct = Math.round(clamp(snowProbPct, 0, 98));

      const precipProbPct =
        precipProbItems.length > 0
          ? Math.round(clamp(Math.max(weightedMean(precipProbItems), snowProbPct), 0, 100))
          : Math.round(clamp(precipMm >= 0.2 ? Math.max(55, snowProbPct) : snowProbPct, 0, 100));

      const freezingRainRisk =
        freezingRainVotes > 0 && (freezingRainVotes / totalContributing >= 0.25 || (rainMm >= 0.2 && tempC <= 0.1));

      const precipKind = freezingRainRisk
        ? "freezing_rain"
        : classifyPrecipitationKind({
            tempC,
            wetBulbC,
            snowfallCm,
            rainMm,
            precipMm,
          });

      // Hourly inter-family agreement (snow vote consensus + temp consistency)
      const voteAgreement = famCount > 1 ? Math.round((Math.max(famSnowYes, famCount - famSnowYes) / famCount) * 100) : 65;
      const famMeanTemps = Array.from(familyTemps.values()).map((arr) => arr.reduce((a, b) => a + b, 0) / arr.length);
      const tempSpread = stdDev(famMeanTemps);
      const tempAgreement = Math.round(clamp(100 - tempSpread * 16, 25, 100));
      const sourceAgreementPct = Math.round(voteAgreement * 0.6 + tempAgreement * 0.4);

      const point: SnowHourlyPoint = {
        time: ts,
        date: d,
        hour: extractLocalHour(ts),
        hourLabel: extractLocalHourMinute(ts),
        tempC,
        apparentTempC,
        wetBulbC,
        groundTempC,
        humidityPct,
        windKmh,
        precipMm,
        rainMm,
        precipProbPct,
        snowProbPct,
        snowfallCm,
        snowDepthCm,
        precipKind,
        precipKindLabelTr: getPrecipKindLabelTr(precipKind),
        freezingRainRisk,
        sourceAgreementPct,
        activeSourcesCount: totalContributing,
      };

      dayPoints.push(point);
      allConsolidatedHourly.push(point);
    }

    if (dayPoints.length > 0) {
      hourlyByDate.set(d, dayPoints);
    }
  }

  // Index allConsolidatedHourly by timestamp for prior-rain lookback
  const consolidatedIndex = new Map<string, number>();
  allConsolidatedHourly.forEach((p, idx) => consolidatedIndex.set(p.time, idx));

  const snowDays: SnowDayForecast[] = [];
  const allDaysBrief: AllDayBrief[] = [];

  for (const d of orderedDates) {
    const dayHourly = hourlyByDate.get(d) || [];
    if (dayHourly.length === 0) continue;

    const leadDays = diffIsoDays(inferredToday, d);
    const tempMinC = round1(Math.min(...dayHourly.map((h) => h.tempC)));
    const tempMaxC = round1(Math.max(...dayHourly.map((h) => h.tempC)));
    const minWetBulbC = round1(Math.min(...dayHourly.map((h) => h.wetBulbC)));
    const meanGroundTempC = round1(dayHourly.reduce((s, h) => s + h.groundTempC, 0) / dayHourly.length);
    const maxWindKmh = round1(Math.max(...dayHourly.map((h) => h.windKmh)));

    const totalSnowfallCm = round1(dayHourly.reduce((s, h) => s + h.snowfallCm, 0));
    const maxHourlySnowfallCm = round1(Math.max(...dayHourly.map((h) => h.snowfallCm)));
    const overnightMorningSnowCm = round1(
      dayHourly.filter((h) => h.hour >= 0 && h.hour <= 8).reduce((s, h) => s + h.snowfallCm, 0)
    );

    const hasFreezingRainRisk = dayHourly.some((h) => h.precipKind === "freezing_rain" || h.freezingRainRisk);
    const freezingRainHours = dayHourly.filter((h) => h.precipKind === "freezing_rain" || h.freezingRainRisk).length;
    const hasSleetRisk = dayHourly.some((h) => h.precipKind === "sleet");

    // Dominant precipitation kind of the day (highest severity kind that occurs meaningfully)
    let dominantPrecipKind: PrecipitationKind = "none";
    for (const h of dayHourly) {
      if (PRECIP_SEVERITY_RANK[h.precipKind] > PRECIP_SEVERITY_RANK[dominantPrecipKind]) {
        dominantPrecipKind = h.precipKind;
      }
    }

    // Build per-source daily summaries & independent model-family daily totals
    const sourceBreakdown: SourceDaySummary[] = [];
    const familyDailySnowCm = new Map<string, number[]>();
    const familyDailySnowProb = new Map<string, number[]>();
    const familyDailyTempMin = new Map<string, number[]>();

    for (const pr of providerResults) {
      const s = pr.source;
      const wPct = Math.round((weights.get(s.id) || 0) * 100);

      if (s.status !== "online") {
        sourceBreakdown.push({
          sourceId: s.id,
          sourceName: s.name,
          shortName: s.shortName,
          institution: s.institution,
          underlyingModelFamily: s.underlyingModelFamily,
          underlyingModelNoteTr: s.underlyingModelNoteTr,
          isSharedModelDerived: Boolean(s.isSharedModelDerived),
          status: s.status,
          effectiveWeightPct: 0,
          tempMinC: null,
          tempMaxC: null,
          snowProbPct: null,
          totalSnowfallCm: null,
          dominantPrecipKind: "none",
          dominantPrecipLabelTr:
            s.status === "unconfigured"
              ? "API Anahtarı Tanımlı Değil"
              : s.status === "out_of_coverage"
              ? "Kapsama Dışı"
              : "Erişilemedi",
          noteTr: s.errorReason,
        });
        continue;
      }

      if (s.isEnsemble) {
        const ensHours = pr.hourly.filter((h) => extractIsoDate(h.time) === d);
        if (ensHours.length > 0) {
          const ensMaxProb = Math.round(Math.max(...ensHours.map((h) => h.ensembleSnowProbPct ?? 0)));
          const ensP50Sum = round1(ensHours.reduce((acc, h) => acc + (h.ensembleSnowCmP50 ?? h.snowfallCm ?? 0), 0));
          const ensP90Sum = round1(ensHours.reduce((acc, h) => acc + (h.ensembleSnowCmP90 ?? h.snowfallCm ?? 0), 0));
          sourceBreakdown.push({
            sourceId: s.id,
            sourceName: s.name,
            shortName: s.shortName,
            institution: s.institution,
            underlyingModelFamily: s.underlyingModelFamily,
            underlyingModelNoteTr: s.underlyingModelNoteTr,
            isSharedModelDerived: true,
            status: "online",
            effectiveWeightPct: 0, // Used for probability/uncertainty envelope, not deterministic mean
            tempMinC: round1(Math.min(...ensHours.map((h) => h.tempC))),
            tempMaxC: round1(Math.max(...ensHours.map((h) => h.tempC))),
            snowProbPct: ensMaxProb,
            totalSnowfallCm: ensP50Sum,
            dominantPrecipKind: ensP50Sum >= 0.2 || ensMaxProb >= 25 ? "snow" : "none",
            dominantPrecipLabelTr: ensP50Sum >= 0.2 || ensMaxProb >= 25 ? "Olasılıksal Kar" : "Düşük Kar Olasılığı",
            noteTr: `Üst senaryo (P90): ${ensP90Sum} cm`,
          });
        }
        continue;
      }

      const srcHours = pr.hourly.filter((h) => extractIsoDate(h.time) === d);
      const fallbackDay = pr.dailyFallback?.find((fd) => fd.date === d);

      if (srcHours.length === 0 && !fallbackDay) {
        sourceBreakdown.push({
          sourceId: s.id,
          sourceName: s.name,
          shortName: s.shortName,
          institution: s.institution,
          underlyingModelFamily: s.underlyingModelFamily,
          underlyingModelNoteTr: s.underlyingModelNoteTr,
          isSharedModelDerived: Boolean(s.isSharedModelDerived),
          status: "online",
          effectiveWeightPct: wPct,
          tempMinC: null,
          tempMaxC: null,
          snowProbPct: null,
          totalSnowfallCm: null,
          dominantPrecipKind: "none",
          dominantPrecipLabelTr: "Bu Gün İçin Veri Yok",
          noteTr: "Kaynak tahmin ufku bu tarihi kapsamıyor.",
        });
        continue;
      }

      const hasSnowAmount = srcHours.length > 0 || typeof fallbackDay?.snowfallCm === 'number';
      let srcMin: number;
      let srcMax: number;
      let srcSnowCm: number;
      let srcSnowProb: number;
      let srcDom: PrecipitationKind = "none";

      if (srcHours.length > 0) {
        srcMin = round1(Math.min(...srcHours.map((h) => h.tempC)));
        srcMax = round1(Math.max(...srcHours.map((h) => h.tempC)));
        srcSnowCm = round1(srcHours.reduce((sum, h) => sum + Math.max(0, h.snowfallCm), 0));

        let maxHourProb = 0;
        for (const h of srcHours) {
          const wb = computeWetBulbTempC(h.tempC, h.humidityPct ?? 78);
          const k = classifyPrecipitationKind({
            tempC: h.tempC,
            wetBulbC: wb,
            snowfallCm: h.snowfallCm,
            rainMm: h.rainMm,
            precipMm: h.precipMm,
            weatherCode: h.weatherCode,
          });
          if (PRECIP_SEVERITY_RANK[k] > PRECIP_SEVERITY_RANK[srcDom]) srcDom = k;
          const isSnowish = k === "snow" || k === "heavy_snow" || k === "sleet";
          const hp =
            typeof h.snowProbPct === "number"
              ? h.snowProbPct
              : isSnowish
              ? typeof h.precipProbPct === "number"
                ? h.precipProbPct
                : h.snowfallCm >= 0.8
                ? 85
                : 62
              : 0;
          if (hp > maxHourProb) maxHourProb = hp;
        }
        srcSnowProb = Math.round(clamp(maxHourProb, 0, 98));
      } else {
        srcMin = round1(fallbackDay!.tempMinC);
        srcMax = round1(fallbackDay!.tempMaxC);
        srcSnowCm = round1(fallbackDay!.snowfallCm ?? 0);
        srcSnowProb = Math.round(clamp(fallbackDay!.snowProbPct ?? (srcSnowCm >= 0.2 ? 60 : 0), 0, 98));
        srcDom = fallbackDay!.precipKind ?? (srcSnowCm >= 0.2 ? "snow" : "none");
      }

      const fam = s.underlyingModelFamily || s.id;
      if (hasSnowAmount) familyDailySnowCm.set(fam, [...(familyDailySnowCm.get(fam) || []), srcSnowCm]);
      familyDailySnowProb.set(fam, [...(familyDailySnowProb.get(fam) || []), srcSnowProb]);
      familyDailyTempMin.set(fam, [...(familyDailyTempMin.get(fam) || []), srcMin]);

      sourceBreakdown.push({
        sourceId: s.id,
        sourceName: s.name,
        shortName: s.shortName,
        institution: s.institution,
        underlyingModelFamily: s.underlyingModelFamily,
        underlyingModelNoteTr: s.underlyingModelNoteTr,
        isSharedModelDerived: Boolean(s.isSharedModelDerived),
        status: "online",
        effectiveWeightPct: wPct,
        tempMinC: srcMin,
        tempMaxC: srcMax,
        snowProbPct: srcSnowProb,
        totalSnowfallCm: hasSnowAmount ? srcSnowCm : null,
        dominantPrecipKind: srcDom,
        dominantPrecipLabelTr: getPrecipKindLabelTr(srcDom),
        noteTr: fallbackDay?.summaryTr,
      });
    }

    // Aggregate per-family metrics so correlated sources don't inflate agreement
    const famSnowMeans = Array.from(familyDailySnowCm.values()).map((a) => a.reduce((x, y) => x + y, 0) / a.length);
    const famProbMeans = Array.from(familyDailySnowProb.values()).map((a) => a.reduce((x, y) => x + y, 0) / a.length);
    const famTempMeans = Array.from(familyDailyTempMin.values()).map((a) => a.reduce((x, y) => x + y, 0) / a.length);
    const dayIndependentFamilies = famSnowMeans.length;

    // Daily snow probability combines hourly peak probability, independent family consensus, and ensemble
    const maxHourlySnowProb = Math.max(...dayHourly.map((h) => h.snowProbPct));
    const familiesPredictingSnow = famSnowMeans.filter((cm, i) => cm >= 0.2 || (famProbMeans[i] ?? 0) >= 25).length;
    const familySnowVotePct =
      dayIndependentFamilies > 0 ? Math.round((familiesPredictingSnow / dayIndependentFamilies) * 100) : maxHourlySnowProb;

    let dailySnowProbPct = Math.round(maxHourlySnowProb * 0.55 + familySnowVotePct * 0.45);
    if (totalSnowfallCm >= 1.0 && familiesPredictingSnow > 0) {
      dailySnowProbPct = Math.max(dailySnowProbPct, Math.round(familySnowVotePct * 0.75));
    }
    if (totalSnowfallCm < 0.05 && familiesPredictingSnow === 0 && maxHourlySnowProb < 15) {
      dailySnowProbPct = Math.min(dailySnowProbPct, 8);
    }
    dailySnowProbPct = Math.round(clamp(dailySnowProbPct, 0, 98));
    const dailyPrecipProbPct = Math.round(Math.max(...dayHourly.map((h) => h.precipProbPct), dailySnowProbPct));

    // Accumulation range [low, high] from inter-family spread + ensemble percentiles if present
    let rangeLow = totalSnowfallCm;
    let rangeHigh = totalSnowfallCm;
    if (famSnowMeans.length >= 2) {
      const sortedCm = [...famSnowMeans].sort((a, b) => a - b);
      rangeLow = round1(Math.min(totalSnowfallCm, sortedCm[0]));
      rangeHigh = round1(Math.max(totalSnowfallCm, sortedCm[sortedCm.length - 1]));
    } else {
      rangeLow = round1(Math.max(0, totalSnowfallCm * 0.65));
      rangeHigh = round1(totalSnowfallCm * 1.4);
    }
    if (ensembleProvider) {
      const ensDay = ensembleProvider.hourly.filter((h) => extractIsoDate(h.time) === d);
      if (ensDay.length > 0) {
        const ensP25 = round1(ensDay.reduce((a, h) => a + (h.ensembleSnowCmP25 ?? 0), 0));
        const ensP90 = round1(ensDay.reduce((a, h) => a + (h.ensembleSnowCmP90 ?? 0), 0));
        rangeLow = round1(Math.min(rangeLow, ensP25));
        rangeHigh = round1(Math.max(rangeHigh, ensP90));
      }
    }
    const accumulationRangeCm: [number, number] = [Math.max(0, rangeLow), Math.max(rangeLow, rangeHigh)];

    // Inter-family model agreement (0..100%)
    let modelAgreementPct = 55;
    if (dayIndependentFamilies >= 2) {
      // Snow occurrence vote agreement
      const yesFrac = familiesPredictingSnow / dayIndependentFamilies;
      const occurrenceAgreement = Math.max(yesFrac, 1 - yesFrac) * 100;

      // Snow accumulation spread penalty
      const snowSpread = stdDev(famSnowMeans);
      const accumAgreement = clamp(100 - (snowSpread / Math.max(2.0, totalSnowfallCm + 1.5)) * 75, 20, 100);

      // Min temperature spread penalty
      const tempSpread = stdDev(famTempMeans);
      const tempAgreement = clamp(100 - tempSpread * 14, 25, 100);

      modelAgreementPct = Math.round(occurrenceAgreement * 0.45 + accumAgreement * 0.35 + tempAgreement * 0.2);
    } else if (dayIndependentFamilies === 1) {
      modelAgreementPct = 40; // Single independent model -> cannot claim high inter-model agreement
    } else {
      modelAgreementPct = 0;
    }

    // Confidence combines independent model count, inter-model agreement, and lead-time decay
    const sourceCoverageBonus = Math.min(28, dayIndependentFamilies * 5.5);
    const leadDecay = Math.min(24, Math.max(0, leadDays - 1) * 4);
    const stalePenalty = stale ? 12 : 0;
    const confidencePct = Math.round(
      clamp(modelAgreementPct * 0.72 + sourceCoverageBonus - leadDecay - stalePenalty, 15, 95)
    );
    const confidenceLevel: ConfidenceLevel =
      confidencePct >= 72 && dayIndependentFamilies >= 3
        ? "high"
        : confidencePct >= 48 && dayIndependentFamilies >= 2
        ? "medium"
        : "low";

    // Snow settling physical inputs
    const snowHours = dayHourly.filter(
      (h) => h.snowfallCm >= 0.08 || h.precipKind === "snow" || h.precipKind === "heavy_snow" || h.precipKind === "sleet"
    );
    const firstSnowIdx =
      snowHours.length > 0 ? (consolidatedIndex.get(snowHours[0].time) ?? -1) : -1;
    let priorRain6hMm = 0;
    if (firstSnowIdx > 0) {
      for (let i = Math.max(0, firstSnowIdx - 6); i < firstSnowIdx; i++) {
        priorRain6hMm += allConsolidatedHourly[i]?.rainMm || 0;
      }
    }

    const lastSnowHour = snowHours.length > 0 ? snowHours[snowHours.length - 1].hour : 0;
    const postSnowWarmHours =
      snowHours.length > 0
        ? dayHourly.filter((h) => h.hour > lastSnowHour && h.hour >= 9 && h.hour <= 17 && h.tempC > 1.5).length
        : 0;

    const meanSnowAirTempC =
      snowHours.length > 0
        ? snowHours.reduce((s, h) => s + h.tempC, 0) / snowHours.length
        : tempMinC;
    const meanSnowWetBulbC =
      snowHours.length > 0
        ? snowHours.reduce((s, h) => s + h.wetBulbC, 0) / snowHours.length
        : minWetBulbC;
    const snowGroundTempC =
      snowHours.length > 0
        ? snowHours.reduce((s, h) => s + h.groundTempC, 0) / snowHours.length
        : meanGroundTempC;
    const existingSnowDepthCm = dayHourly[0]?.snowDepthCm ?? 0;

    const settling = computeSnowSettlingProbability({
      totalSnowfallCm,
      maxHourlySnowfallCm,
      snowDurationHours: snowHours.length,
      meanSnowAirTempC,
      minAirTempC: tempMinC,
      meanSnowWetBulbC,
      groundTempC: snowGroundTempC,
      priorRain6hMm: round1(priorRain6hMm),
      existingSnowDepthCm,
      elevationM: finalElevation,
      postSnowWarmHours,
      dailySnowProbPct,
    });

    // Icing / black-ice risk
    const subZeroHours = dayHourly.filter((h) => h.tempC <= 0).length;
    const wetSurface = totalSnowfallCm >= 0.2 || dayHourly.some((h) => h.precipMm >= 0.3) || priorRain6hMm >= 1;
    const icingRiskPct = Math.round(
      clamp(
        (hasFreezingRainRisk ? 55 : 0) +
          (subZeroHours >= 6 && wetSurface ? 45 : subZeroHours >= 2 && wetSurface ? 28 : subZeroHours >= 6 ? 18 : 0) +
          (tempMinC <= -3 ? 18 : tempMinC <= -1 ? 10 : 0),
        0,
        96
      )
    );

    const hasOfficialDayWarning = warnings.some(
      (w) => w.isOfficial && (!w.date || w.date === d) && (w.severity === "warning" || w.severity === "severe")
    );

    const schoolClosure = computeSchoolClosureEstimate({
      totalSnowfallCm,
      accumulationRangeCm,
      overnightMorningSnowCm,
      settlingProbabilityPct: settling.probabilityPct,
      minTempC: tempMinC,
      maxWindKmh,
      hasFreezingRain: hasFreezingRainRisk,
      freezingRainHours,
      icingRiskPct,
      elevationM: finalElevation,
      dailySnowProbPct,
      hasOfficialWarning: hasOfficialDayWarning,
      activeSourceCount,
      independentModelCount: dayIndependentFamilies,
      modelAgreementPct,
    });

    const accumInfo = getAccumulationLevel(totalSnowfallCm);

    // Meaningful snowfall threshold:
    // Show ONLY days with meaningful snow / sleet / freezing rain probability
    const hasMeaningfulSnow =
      dailySnowProbPct >= 20 ||
      totalSnowfallCm >= 0.3 ||
      (hasFreezingRainRisk && dailyPrecipProbPct >= 25) ||
      (hasSleetRisk && dailyPrecipProbPct >= 35);

    allDaysBrief.push({
      date: d,
      dayOfWeekTr: getTurkishWeekday(d),
      shortDayTr: getTurkishShortWeekday(d),
      dateFormattedTr: formatTurkishDate(d),
      tempMinC,
      tempMaxC,
      dailySnowProbPct,
      totalSnowfallCm,
      dominantPrecipKind,
      hasMeaningfulSnow,
    });

    if (hasMeaningfulSnow) {
      snowDays.push({
        date: d,
        dayOfWeekTr: getTurkishWeekday(d),
        shortDayTr: getTurkishShortWeekday(d),
        dateFormattedTr: formatTurkishDate(d),
        fullDateLabelTr: formatTurkishFullDate(d),
        isToday: leadDays === 0,
        isTomorrow: leadDays === 1,
        leadDays,
        tempMinC,
        tempMaxC,
        minWetBulbC,
        meanGroundTempC,
        maxWindKmh,
        dailySnowProbPct,
        dailyPrecipProbPct,
        totalSnowfallCm,
        accumulationRangeCm,
        maxHourlySnowfallCm,
        overnightMorningSnowCm,
        dominantPrecipKind,
        dominantPrecipLabelTr: getPrecipKindLabelTr(dominantPrecipKind),
        hasFreezingRainRisk,
        hasSleetRisk,
        icingRiskPct,
        settlingProbabilityPct: settling.probabilityPct,
        settlingSummaryTr: settling.summaryTr,
        settlingFactorsTr: settling.factorsTr,
        accumulationLevel: accumInfo.level,
        accumulationLevelLabelTr: accumInfo.labelTr,
        schoolClosure,
        confidenceLevel,
        confidenceLevelLabelTr: getConfidenceLabelTr(confidenceLevel),
        confidencePct,
        modelAgreementPct,
        independentModelFamiliesCount: dayIndependentFamilies,
        hourly: dayHourly,
        sourceBreakdown,
      });
    }
  }

  // Overall report confidence
  const overallConfidencePct =
    snowDays.length > 0
      ? Math.round(snowDays.reduce((s, d) => s + d.confidencePct, 0) / snowDays.length)
      : independentModelCount >= 3
      ? 80
      : independentModelCount >= 2
      ? 62
      : activeSourceCount >= 1
      ? 38
      : 0;

  const overallConfidenceLevel: ConfidenceLevel =
    overallConfidencePct >= 72 && independentModelCount >= 3
      ? "high"
      : overallConfidencePct >= 48 && independentModelCount >= 2
      ? "medium"
      : "low";

  const hasMeaningfulSnowfall = snowDays.length > 0;
  const minWeekTemp =
    allDaysBrief.length > 0 ? round1(Math.min(...allDaysBrief.map((d) => d.tempMinC))) : null;

  const noSnowMessageTr = hasMeaningfulSnowfall
    ? null
    : activeSourceCount === 0
    ? "Meteorolojik veri kaynaklarına şu anda ulaşılamıyor. Lütfen birkaç dakika sonra tekrar yenileyin."
    : `${options.location.name} için önümüzdeki ${allDaysBrief.length || 7} günde aktif ${activeSourceCount} meteorolojik kaynak (${independentModelCount} bağımsız sayısal model) genelinde anlamlı bir kar yağışı, karla karışık yağmur veya dondurucu yağmur beklentisi bulunmuyor.${
        minWeekTemp !== null ? ` Hafta boyunca beklenen en düşük sıcaklık ${minWeekTemp}°C.` : ""
      }`;

  const methodologySummaryTr =
    "Çoklu kaynak tahmini; bağımsız sayısal hava tahmin modellerini (ECMWF, GFS, ICON, ARPEGE/AROME, GEM, UKMO) ve erişilebilen bölgesel servisleri (MET Norway, MGM) aynı zaman diliminde normalize ederek birleştirir. Aynı ana modele dayanan kaynaklar ağırlık sönümlemesi ile dengelenerek güven skoru yapay olarak yükseltilmez.";

  return {
    location: {
      ...options.location,
      elevationM: finalElevation,
      timezone,
    },
    updatedAt: nowMs,
    nextRefreshAt: nowMs + refreshIntervalMs,
    stale,
    activeSourceCount,
    totalConfiguredSources: sources.filter((s) => s.status !== "unconfigured").length,
    independentModelCount,
    overallConfidencePct,
    overallConfidenceLevel,
    overallConfidenceLabelTr: getConfidenceLabelTr(overallConfidenceLevel),
    hasMeaningfulSnowfall,
    noSnowMessageTr,
    snowDays,
    allDaysBrief,
    sources,
    warnings,
    methodologySummaryTr,
  };
}
