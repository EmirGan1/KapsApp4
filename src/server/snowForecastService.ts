// Server-side Multi-Source Meteorological Aggregation Engine
// Integrates independent NWP models and regional meteorological services with
// controlled concurrency, strict allowlisted HTTPS origins, TTL caching, and honest status reporting.

import {
  consolidateMultiSourceSnowForecast,
  type PrecipitationKind,
  type ProviderDailyFallback,
  type ProviderForecastResult,
  type ProviderHourlyPoint,
  type SnowForecastReport,
  type SnowLocationInfo,
  type SnowSourceDescriptor,
  type SnowWarning,
  clamp,
  round1,
} from "../shared/snowForecast";

export const SNOW_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const SNOW_STALE_MAX_MS = 3 * 60 * 60 * 1000; // 3 hours stale-while-error window
export const SNOW_FORCE_COOLDOWN_MS = 15 * 1000; // 15 seconds per location
const PROVIDER_TIMEOUT_MS = 7500;
const MAX_CONCURRENCY = 4;
const MAX_CACHE_ENTRIES = 100;

const MET_NORWAY_USER_AGENT = "KapsAppWeather/2.0 (https://kapsapp.online)";

export interface SnowServiceDependencies {
  fetchFn?: typeof fetch;
  nowFn?: () => number;
  env?: Record<string, string | undefined>;
}

export interface SnowQueryInput {
  lat: number;
  lon: number;
  name: string;
  city?: string;
  district?: string;
  country?: string;
  forceRefresh?: boolean;
}

export function validateCoordinates(latRaw: unknown, lonRaw: unknown): { lat: number; lon: number } | null {
  const lat = typeof latRaw === "number" ? latRaw : Number(String(latRaw ?? "").trim());
  const lon = typeof lonRaw === "number" ? lonRaw : Number(String(lonRaw ?? "").trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

export function sanitizeLocationName(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .replace(/[\r\n\t<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || "Seçili Konum";
}

function isWithinTurkeyBounds(lat: number, lon: number): boolean {
  return lat >= 35.5 && lat <= 42.5 && lon >= 25.5 && lon <= 45.0;
}

function isWithinNordicsBounds(lat: number, lon: number): boolean {
  return lat >= 54.0 && lat <= 72.0 && lon >= 3.0 && lon <= 32.0;
}

function utcIsoToLocalHourIso(utcIso: string, timezone: string): string | null {
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }
    const hour = map.hour === "24" ? "00" : map.hour;
    if (!map.year || !map.month || !map.day || !hour) return null;
    return `${map.year}-${map.month}-${map.day}T${hour}:00`;
  } catch {
    return `${d.toISOString().slice(0, 13)}:00`;
  }
}

function getLocalTodayIso(nowMs: number, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(nowMs));
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }
    if (map.year && map.month && map.day) {
      return `${map.year}-${map.month}-${map.day}`;
    }
  } catch {
    // fallback below
  }
  return new Date(nowMs).toISOString().slice(0, 10);
}

async function runWithConcurrency<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  const results = new Array<T>(tasks.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < tasks.length) {
      const idx = nextIdx++;
      results[idx] = await tasks[idx]();
    }
  }

  const workerCount = Math.min(Math.max(1, limit), tasks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

// ============================================================================
// OPEN-METEO DETERMINISTIC NWP MODELS (ECMWF, GFS, ICON, METEOFRANCE, GEM, UKMO)
// ============================================================================

export interface OpenMeteoModelSpec {
  id: string;
  modelParam: string;
  name: string;
  shortName: string;
  institution: string;
  underlyingModelFamily: string;
  underlyingModelNoteTr: string;
  resolutionKm: number;
  baseReliability: number;
  forecastDays: number;
  includeSoilTemp?: boolean;
}

export const OPEN_METEO_MODEL_SPECS: OpenMeteoModelSpec[] = [
  { id: 'ecmwf_ifs_9km', modelParam: 'ecmwf_ifs', name: 'ECMWF IFS HRES 9 km', shortName: 'IFS 9km', institution: 'ECMWF', underlyingModelFamily: 'ecmwf', underlyingModelNoteTr: '9 km IFS; 25 km IFS ile aynı model ailesidir, bağımsız oy sayılmaz.', resolutionKm: 9, baseReliability: .96, forecastDays: 8 },
  { id: 'ecmwf_aifs', modelParam: 'ecmwf_aifs025_single', name: 'ECMWF AIFS', shortName: 'AIFS', institution: 'ECMWF', underlyingModelFamily: 'ecmwf', underlyingModelNoteTr: 'Yapay zekâ modeli; ortak ECMWF girdileri nedeniyle aynı aile içinde ağırlıklandırılır.', resolutionKm: 25, baseReliability: .88, forecastDays: 8 },
  { id: 'jma_gsm', modelParam: 'jma_gsm', name: 'JMA GSM Global', shortName: 'JMA', institution: 'Japonya Meteoroloji Ajansı', underlyingModelFamily: 'jma', underlyingModelNoteTr: 'Küresel Japonya GSM modeli; bölgesel MSM yerine Türkiye kapsamı olan GSM kullanılır.', resolutionKm: 55, baseReliability: .80, forecastDays: 7 },
  { id: 'cma_grapes', modelParam: 'cma_grapes_global', name: 'CMA GRAPES Global', shortName: 'CMA', institution: 'Çin Meteoroloji İdaresi', underlyingModelFamily: 'cma', underlyingModelNoteTr: 'Bağımsız küresel CMA GRAPES modeli; yerel başarımı henüz kalibre edilmemiştir.', resolutionKm: 15, baseReliability: .80, forecastDays: 8 },

  {
    id: "ecmwf_ifs",
    modelParam: "ecmwf_ifs025",
    name: "ECMWF IFS 0.25°",
    shortName: "ECMWF",
    institution: "Avrupa Orta Vadeli Hava Tahmin Merkezi",
    underlyingModelFamily: "ecmwf",
    underlyingModelNoteTr: "Bağımsız ECMWF IFS küresel sayısal modeli (≈25 km çözünürlük).",
    resolutionKm: 25,
    baseReliability: 0.96,
    forecastDays: 8,
    includeSoilTemp: false,
  },
  {
    id: "dwd_icon",
    modelParam: "icon_seamless",
    name: "DWD ICON Seamless",
    shortName: "ICON",
    institution: "Alman Meteoroloji Servisi (DWD)",
    underlyingModelFamily: "icon",
    underlyingModelNoteTr: "Bağımsız DWD ICON-EU/Global modeli (Avrupa ve Türkiye'de yüksek çözünürlük, ≈7–13 km).",
    resolutionKm: 11,
    baseReliability: 0.93,
    forecastDays: 7,
    includeSoilTemp: true,
  },
  {
    id: "noaa_gfs",
    modelParam: "gfs_seamless",
    name: "NOAA GFS Seamless",
    shortName: "GFS",
    institution: "ABD Ulusal Okyanus ve Atmosfer İdaresi (NOAA)",
    underlyingModelFamily: "gfs",
    underlyingModelNoteTr: "Bağımsız NOAA GFS küresel sayısal modeli (≈13–25 km).",
    resolutionKm: 18,
    baseReliability: 0.89,
    forecastDays: 8,
    includeSoilTemp: true,
  },
  {
    id: "meteofrance_arpege",
    modelParam: "meteofrance_seamless",
    name: "Météo-France ARPEGE",
    shortName: "ARPEGE",
    institution: "Fransa Ulusal Meteoroloji Servisi (Météo-France)",
    underlyingModelFamily: "meteofrance",
    underlyingModelNoteTr: "Bağımsız Météo-France ARPEGE / AROME Avrupa modeli (≈10 km).",
    resolutionKm: 10,
    baseReliability: 0.88,
    forecastDays: 4,
    includeSoilTemp: false,
  },
  {
    id: "cmc_gem",
    modelParam: "gem_seamless",
    name: "CMC GEM Seamless",
    shortName: "GEM",
    institution: "Kanada Meteoroloji Merkezi (ECCC)",
    underlyingModelFamily: "gem",
    underlyingModelNoteTr: "Bağımsız Kanada GEM küresel modeli (≈15–25 km).",
    resolutionKm: 20,
    baseReliability: 0.84,
    forecastDays: 7,
    includeSoilTemp: false,
  },
  {
    id: "ukmo_seamless",
    modelParam: "ukmo_seamless",
    name: "UK Met Office Global",
    shortName: "UKMO",
    institution: "Birleşik Krallık Meteoroloji Ofisi (Met Office)",
    underlyingModelFamily: "ukmo",
    underlyingModelNoteTr: "Bağımsız UK Met Office Unified Model (≈10–17 km).",
    resolutionKm: 14,
    baseReliability: 0.90,
    forecastDays: 7,
    includeSoilTemp: false,
  },
];

export async function fetchOpenMeteoModel(
  spec: OpenMeteoModelSpec,
  lat: number,
  lon: number,
  fetchFn: typeof fetch,
  nowFn: () => number
): Promise<ProviderForecastResult> {
  const start = nowFn();
  const hourlyVars = [
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "precipitation_probability",
    "precipitation",
    "rain",
    "snowfall",
    "snow_depth",
    "weather_code",
    "wind_speed_10m",
    ...(spec.includeSoilTemp ? ["soil_temperature_0cm"] : []),
  ];

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("models", spec.modelParam);
  url.searchParams.set("hourly", hourlyVars.join(","));
  url.searchParams.set("forecast_days", String(spec.forecastDays));
  url.searchParams.set("timezone", "auto");

  try {
    const res = await fetchFn(url.toString(), {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data: any = await res.json();
    const h = data?.hourly;
    if (!h || !Array.isArray(h.time) || !Array.isArray(h.temperature_2m)) {
      throw new Error("Eksik saatlik veri");
    }

    const hourly: ProviderHourlyPoint[] = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = h.time[i];
      const temp = h.temperature_2m[i];
      if (typeof t !== "string" || typeof temp !== "number" || !Number.isFinite(temp)) continue;
      if (![h.precipitation?.[i], h.snowfall?.[i]].every(v => typeof v === "number" && Number.isFinite(v) && v >= 0)) continue;

      // Open-Meteo snow_depth is in meters; convert to cm
      const rawSnowDepthM = h.snow_depth?.[i];
      const snowDepthCm =
        typeof rawSnowDepthM === "number" && Number.isFinite(rawSnowDepthM) ? round1(rawSnowDepthM * 100) : null;

      hourly.push({
        time: t.slice(0, 16),
        tempC: temp,
        apparentTempC: typeof h.apparent_temperature?.[i] === "number" ? h.apparent_temperature[i] : null,
        humidityPct: typeof h.relative_humidity_2m?.[i] === "number" ? h.relative_humidity_2m[i] : null,
        windKmh: typeof h.wind_speed_10m?.[i] === "number" ? h.wind_speed_10m[i] : null,
        precipMm: typeof h.precipitation?.[i] === "number" ? Math.max(0, h.precipitation[i]) : 0,
        rainMm: typeof h.rain?.[i] === "number" ? Math.max(0, h.rain[i]) : 0,
        snowfallCm: typeof h.snowfall?.[i] === "number" ? Math.max(0, h.snowfall[i]) : 0,
        snowDepthCm,
        precipProbPct: typeof h.precipitation_probability?.[i] === "number" ? h.precipitation_probability[i] : null,
        soilTemp0cmC: typeof h.soil_temperature_0cm?.[i] === "number" ? h.soil_temperature_0cm[i] : null,
        weatherCode: typeof h.weather_code?.[i] === "number" ? h.weather_code[i] : null,
      });
    }

    if (hourly.length < 12) {
      throw new Error("Yetersiz saatlik veri");
    }

    const fetchedAt = nowFn();
    return {
      source: {
        id: spec.id,
        name: spec.name,
        shortName: spec.shortName,
        institution: spec.institution,
        underlyingModelFamily: spec.underlyingModelFamily,
        underlyingModelNoteTr: spec.underlyingModelNoteTr,
        resolutionKm: spec.resolutionKm,
        baseReliability: spec.baseReliability,
        status: "online",
        fetchedAt,
        latencyMs: Math.max(0, fetchedAt - start),
        forecastHours: hourly.length,
        isSharedModelDerived: false,
      },
      elevationM: typeof data.elevation === "number" ? data.elevation : null,
      timezone: typeof data.timezone === "string" ? data.timezone : null,
      hourly,
    };
  } catch (err: any) {
    return {
      source: {
        id: spec.id,
        name: spec.name,
        shortName: spec.shortName,
        institution: spec.institution,
        underlyingModelFamily: spec.underlyingModelFamily,
        underlyingModelNoteTr: spec.underlyingModelNoteTr,
        resolutionKm: spec.resolutionKm,
        baseReliability: spec.baseReliability,
        status: "offline",
        errorReason: err?.name === "TimeoutError" ? "Zaman aşımı" : "Servis yanıt vermedi",
        isSharedModelDerived: false,
      },
      hourly: [],
    };
  }
}

// ============================================================================
// OPEN-METEO MULTI-MODEL ENSEMBLE (PROBABILISTIC SNOW SPREAD)
// ============================================================================


export function balancedEnsembleSummary(hourly: Record<string, any>, keys: string[], index: number) {
  const groups = new Map<string, number[]>();
  for (const key of keys) {
    const value = hourly[key]?.[index];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    const family = key.match(/_(ecmwf_ifs025(?:_ensemble)?|gfs025|ncep_gefs025|icon_seamless(?:_eps)?)$/)?.[1] || 'unspecified';
    const values = groups.get(family) || []; values.push(value); groups.set(family, values);
  }
  if (!groups.size) return null;
  const weighted = [...groups.values()].flatMap(values => values.map(value => ({ value, weight: 1 / groups.size / values.length }))).sort((a, b) => a.value - b.value);
  const quantile = (q: number) => { let total = 0; for (const item of weighted) { total += item.weight; if (total + 1e-9 >= q) return item.value; } return weighted.at(-1)!.value; };
  return { probability: Math.round(weighted.filter(v => v.value >= .08).reduce((sum, v) => sum + v.weight, 0) * 100), p25: quantile(.25), p50: quantile(.5), p90: quantile(.9) };
}

export async function fetchOpenMeteoEnsemble(
  lat: number,
  lon: number,
  fetchFn: typeof fetch,
  nowFn: () => number
): Promise<ProviderForecastResult> {
  const start = nowFn();
  const baseDescriptor: Omit<SnowSourceDescriptor, "status"> = {
    id: "open_meteo_ensemble",
    name: "Çoklu Model Ensemble (ECMWF+GFS+ICON)",
    shortName: "Ensemble",
    institution: "Open-Meteo Ensemble Havuzu",
    underlyingModelFamily: "ensemble_multi",
    underlyingModelNoteTr: "ECMWF, GFS ve ICON topluluk üyelerinden olasılıksal kar yayılımı (P25–P90) üretir.",
    resolutionKm: 25,
    baseReliability: 0.9,
    isEnsemble: true,
    isSharedModelDerived: true,
  };

  const url = new URL("https://ensemble-api.open-meteo.com/v1/ensemble");
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lon.toFixed(4));
  url.searchParams.set("models", "ecmwf_ifs025,gfs025,icon_seamless");
  url.searchParams.set("hourly", "temperature_2m,snowfall");
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("timezone", "auto");

  try {
    const res = await fetchFn(url.toString(), {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const h = data?.hourly;
    if (!h || !Array.isArray(h.time)) throw new Error("Eksik ensemble verisi");

    const snowMemberKeys = Object.keys(h).filter(k => /^snowfall(?:_member\d+)?(?:_(?:ecmwf_ifs025(?:_ensemble)?|gfs025|ncep_gefs025|icon_seamless(?:_eps)?))?$/.test(k));
    const tempMemberKeys = Object.keys(h).filter(k => /^temperature_2m(?:_member\d+)?(?:_(?:ecmwf_ifs025(?:_ensemble)?|gfs025|ncep_gefs025|icon_seamless(?:_eps)?))?$/.test(k));
    if (snowMemberKeys.length < 2 || tempMemberKeys.length < 2) throw new Error('Ensemble üye verisi yetersiz');

    const hourly: ProviderHourlyPoint[] = [];
    for (let i = 0; i < h.time.length; i++) {
      const t = h.time[i];
      if (typeof t !== "string") continue;

      const snowVals: number[] = [];
      for (const k of snowMemberKeys) {
        const v = h[k]?.[i];
        if (typeof v === "number" && Number.isFinite(v)) snowVals.push(Math.max(0, v));
      }
      const tempVals: number[] = [];
      for (const k of tempMemberKeys) {
        const v = h[k]?.[i];
        if (typeof v === "number" && Number.isFinite(v)) tempVals.push(v);
      }

      if (snowVals.length === 0 || tempVals.length === 0) continue;
      const distribution = balancedEnsembleSummary(h, snowMemberKeys, i);
      if (!distribution) continue;
      const meanTemp = tempVals.reduce((a, b) => a + b, 0) / tempVals.length;
      const { probability: probPct, p25, p50, p90 } = distribution;

      hourly.push({
        time: t.slice(0, 16),
        tempC: round1(meanTemp),
        precipMm: round1(p50 / 0.7),
        rainMm: 0,
        snowfallCm: round1(p50),
        ensembleSnowProbPct: probPct,
        ensembleSnowCmP25: round1(p25),
        ensembleSnowCmP50: round1(p50),
        ensembleSnowCmP90: round1(p90),
      });
    }

    if (hourly.length < 12) throw new Error("Ensemble saatlik kapsamı yetersiz");
    const fetchedAt = nowFn();
    return {
      source: {
        ...baseDescriptor,
        status: "online",
        fetchedAt,
        latencyMs: Math.max(0, fetchedAt - start),
        forecastHours: hourly.length,
      },
      elevationM: typeof data.elevation === "number" ? data.elevation : null,
      timezone: typeof data.timezone === "string" ? data.timezone : null,
      hourly,
    };
  } catch (err: any) {
    return {
      source: {
        ...baseDescriptor,
        status: "offline",
        errorReason: err?.name === "TimeoutError" ? "Zaman aşımı" : "Ensemble erişilemedi",
      },
      hourly: [],
    };
  }
}

// ============================================================================
// MET NORWAY (YR.NO) LOCATIONFORECAST 2.0 (FREE OFFICIAL API)
// ============================================================================

async function fetchMetNorway(
  lat: number,
  lon: number,
  timezoneHint: string,
  fetchFn: typeof fetch,
  nowFn: () => number
): Promise<ProviderForecastResult> {
  const start = nowFn();
  const inNordics = isWithinNordicsBounds(lat, lon);
  // Outside Nordic countries, MET Norway uses ECMWF global HRES post-processed data.
  // We explicitly tag its underlyingModelFamily as "ecmwf" + isSharedModelDerived=true
  // so confidence is NOT artificially inflated!
  const baseDescriptor: Omit<SnowSourceDescriptor, "status"> = {
    id: "met_norway_yr",
    name: "Yr / MET Norway",
    shortName: "Yr (MET)",
    institution: "Norveç Meteoroloji Enstitüsü (MET Norway)",
    underlyingModelFamily: inNordics ? "met_norway_meps" : "ecmwf",
    underlyingModelNoteTr: inNordics
      ? "İskandinavya içi yüksek çözünürlüklü MEPS modeli."
      : "İskandinavya dışında ECMWF temel verisini işler; ortak model korelasyonu ağırlıkta dengelenir.",
    resolutionKm: inNordics ? 2.5 : 18,
    baseReliability: 0.91,
    isSharedModelDerived: !inNordics,
  };

  const url = new URL("https://api.met.no/weatherapi/locationforecast/2.0/compact");
  url.searchParams.set("lat", lat.toFixed(4));
  url.searchParams.set("lon", lon.toFixed(4));

  try {
    const res = await fetchFn(url.toString(), {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: {
        "User-Agent": MET_NORWAY_USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const series = data?.properties?.timeseries;
    if (!Array.isArray(series) || series.length === 0) {
      throw new Error("Eksik Yr zaman serisi");
    }

    const hourly: ProviderHourlyPoint[] = [];
    for (const entry of series) {
      const utcTime = entry?.time;
      const instant = entry?.data?.instant?.details;
      if (typeof utcTime !== "string" || typeof instant?.air_temperature !== "number") continue;

      const localTime = utcIsoToLocalHourIso(utcTime, timezoneHint);
      if (!localTime) continue;

      const tempC = instant.air_temperature;
      const humidityPct =
        typeof instant.relative_humidity === "number" ? instant.relative_humidity : null;
      const windKmh =
        typeof instant.wind_speed === "number" ? round1(instant.wind_speed * 3.6) : null;

      const next1h = entry?.data?.next_1_hours;
      const next6h = entry?.data?.next_6_hours;
      const symbolCode: string =
        next1h?.summary?.symbol_code || next6h?.summary?.symbol_code || "";

      const precipMm =
        typeof next1h?.details?.precipitation_amount === "number"
          ? Math.max(0, next1h.details.precipitation_amount)
          : typeof next6h?.details?.precipitation_amount === "number"
          ? round1(Math.max(0, next6h.details.precipitation_amount) / 6)
          : 0;

      // MET Norway reports liquid-water-equivalent precipitation_amount (mm) + symbol_code.
      // Convert mm LWE to cm snow when symbol indicates snow/sleet (typical 10:1 snow-to-liquid ratio, higher when colder).
      const isSnowSym = symbolCode.includes("snow") && !symbolCode.includes("sleet");
      const isSleetSym = symbolCode.includes("sleet");
      const slr = tempC <= -4 ? 1.3 : tempC <= -1 ? 1.05 : 0.85; // cm per mm LWE

      let snowfallCm = 0;
      let rainMm = 0;
      if (isSnowSym) {
        snowfallCm = round1(precipMm * slr);
      } else if (isSleetSym) {
        snowfallCm = round1(precipMm * 0.45);
        rainMm = round1(precipMm * 0.55);
      } else if (precipMm > 0) {
        rainMm = precipMm;
      }

      hourly.push({
        time: localTime,
        tempC,
        humidityPct,
        windKmh,
        precipMm,
        rainMm,
        snowfallCm,
        weatherCode: isSnowSym ? (snowfallCm >= 1.5 ? 75 : 73) : isSleetSym ? 68 : rainMm > 0 ? 61 : 0,
      });
    }

    const fetchedAt = nowFn();
    const alt = data?.geometry?.coordinates?.[2];
    return {
      source: {
        ...baseDescriptor,
        status: "online",
        fetchedAt,
        latencyMs: Math.max(0, fetchedAt - start),
        forecastHours: hourly.length,
      },
      elevationM: typeof alt === "number" && Number.isFinite(alt) ? alt : null,
      hourly,
    };
  } catch (err: any) {
    return {
      source: {
        ...baseDescriptor,
        status: "offline",
        errorReason: err?.name === "TimeoutError" ? "Zaman aşımı" : "MET Norway yanıt vermedi",
      },
      hourly: [],
    };
  }
}

// ============================================================================
// MGM (METEOROLOJİ GENEL MÜDÜRLÜĞÜ) — TURKEY OFFICIAL PUBLIC ENDPOINT
// ============================================================================

function mapMgmHadiseCode(code: string): { kind: PrecipitationKind; snowProb: number; labelTr: string } {
  const c = String(code || "").toUpperCase().trim();
  if (c === "YKY") return { kind: "heavy_snow", snowProb: 88, labelTr: "Yoğun Kar Yağışlı (MGM)" };
  if (c === "K" || c === "HKY" || c === "KY") return { kind: "snow", snowProb: 75, labelTr: "Kar Yağışlı (MGM)" };
  if (c === "KKY") return { kind: "sleet", snowProb: 55, labelTr: "Karla Karışık Yağmurlu (MGM)" };
  if (c === "B" || c === "D") return { kind: "freezing_rain", snowProb: 40, labelTr: "Buzlanma / Don (MGM)" };
  if (c.includes("Y")) return { kind: "rain", snowProb: 5, labelTr: "Yağmurlu (MGM)" };
  return { kind: "none", snowProb: 0, labelTr: "Kar Beklenmiyor (MGM)" };
}

async function fetchMgmTurkey(
  lat: number,
  lon: number,
  locationName: string,
  fetchFn: typeof fetch,
  nowFn: () => number
): Promise<ProviderForecastResult> {
  const start = nowFn();
  const baseDescriptor: Omit<SnowSourceDescriptor, "status"> = {
    id: "mgm_turkey",
    name: "MGM (Meteoroloji Genel Müdürlüğü)",
    shortName: "MGM",
    institution: "T.C. Çevre, Şehircilik ve İklim Değişikliği Bakanlığı — MGM",
    underlyingModelFamily: "mgm",
    underlyingModelNoteTr: "Türkiye resmi meteoroloji servisi istasyon bazlı 5 günlük tahmini.",
    resolutionKm: 10,
    baseReliability: 0.92,
    isSharedModelDerived: false,
  };

  if (!isWithinTurkeyBounds(lat, lon)) {
    return {
      source: {
        ...baseDescriptor,
        status: "out_of_coverage",
        errorReason: "MGM yalnızca Türkiye konumlarını kapsar.",
      },
      hourly: [],
    };
  }

  try {
    const mgmHeaders = {
      Accept: "application/json",
      Origin: "https://www.mgm.gov.tr",
      Referer: "https://www.mgm.gov.tr/",
      "User-Agent": MET_NORWAY_USER_AGENT,
    };

    // Match nearest province/district station by city name token
    const cityToken = locationName
      .split(/[,\-–/]/)[0]
      .trim()
      .replace(/İ/g, "i")
      .toLocaleLowerCase("tr-TR");

    if (!cityToken || cityToken.length < 2) {
      throw new Error("İstasyon adı çözümlenemedi");
    }

    const stationUrl = new URL("https://servis.mgm.gov.tr/web/merkezler");
    stationUrl.searchParams.set("il", cityToken);

    const stRes = await fetchFn(stationUrl.toString(), {
      signal: AbortSignal.timeout(Math.min(4500, PROVIDER_TIMEOUT_MS)),
      headers: mgmHeaders,
    });
    if (!stRes.ok) throw new Error(`MGM merkez HTTP ${stRes.status}`);
    const stations: any = await stRes.json();
    if (!Array.isArray(stations) || stations.length === 0) {
      throw new Error("MGM istasyonu bulunamadı");
    }

    // Pick geographically closest returned station
    let bestStation = stations[0];
    let bestDist = Infinity;
    for (const st of stations) {
      const sLat = Number(st?.enlem);
      const sLon = Number(st?.boylam);
      if (!Number.isFinite(sLat) || !Number.isFinite(sLon)) continue;
      const d = (sLat - lat) * (sLat - lat) + (sLon - lon) * (sLon - lon);
      if (d < bestDist) {
        bestDist = d;
        bestStation = st;
      }
    }

    const merkezId = bestStation?.merkezId;
    if (!merkezId) throw new Error("MGM merkezId yok");

    const dailyUrl = new URL("https://servis.mgm.gov.tr/web/tahminler/gunluk");
    dailyUrl.searchParams.set("istno", String(merkezId));
    const dRes = await fetchFn(dailyUrl.toString(), {
      signal: AbortSignal.timeout(Math.min(4500, PROVIDER_TIMEOUT_MS)),
      headers: mgmHeaders,
    });
    if (!dRes.ok) throw new Error(`MGM günlük HTTP ${dRes.status}`);
    const dailyJson: any = await dRes.json();
    const rec = Array.isArray(dailyJson) ? dailyJson[0] : dailyJson;
    if (!rec || typeof rec !== "object") throw new Error("MGM günlük tahmin boş");

    const dailyFallback: ProviderDailyFallback[] = [];
    const warnings: SnowWarning[] = [];

    for (let idx = 1; idx <= 5; idx++) {
      const rawDate = rec[`tarihGun${idx}`];
      const tMin = Number(rec[`enDusukGun${idx}`]);
      const tMax = Number(rec[`enYuksekGun${idx}`]);
      const hadise = String(rec[`hadiseGun${idx}`] || "");
      if (typeof rawDate !== "string" || !Number.isFinite(tMin) || !Number.isFinite(tMax)) continue;

      const date = rawDate.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

      const mapped = mapMgmHadiseCode(hadise);
      dailyFallback.push({
        date,
        tempMinC: tMin,
        tempMaxC: tMax,
        snowProbPct: mapped.snowProb,
        snowfallCm: null, // MGM condition codes do not specify a snowfall quantity.
        precipKind: mapped.kind,
        summaryTr: `${mapped.labelTr} (${bestStation.ilce || bestStation.il || "MGM"})`,
      });

      if (mapped.kind === "heavy_snow") {
        warnings.push({
          source: "MGM",
          severity: "warning",
          titleTr: "MGM Yoğun Kar Öngörüsü",
          detailTr: `${bestStation.il || locationName} istasyonu için ${date} tarihinde yoğun kar yağışı hadisesi listelenmiştir.`,
          date,
          isOfficial: true,
        });
      }
    }

    if (dailyFallback.length === 0) throw new Error("MGM tahmin günleri boş");

    const fetchedAt = nowFn();
    return {
      source: {
        ...baseDescriptor,
        status: "online",
        fetchedAt,
        latencyMs: Math.max(0, fetchedAt - start),
        forecastHours: dailyFallback.length * 24,
      },
      hourly: [],
      dailyFallback,
      officialWarnings: warnings,
    };
  } catch (err: any) {
    return {
      source: {
        ...baseDescriptor,
        status: "offline",
        errorReason: err?.name === "TimeoutError" ? "MGM zaman aşımı" : "MGM servisine şu an erişilemiyor",
      },
      hourly: [],
    };
  }
}

// ============================================================================
// OPTIONAL API-KEYED PROVIDER: WEATHERAPI.COM (ONLY IF ENV KEY IS SET)
// ============================================================================

async function fetchWeatherApiOptional(
  lat: number,
  lon: number,
  apiKey: string | undefined,
  fetchFn: typeof fetch,
  nowFn: () => number
): Promise<ProviderForecastResult> {
  const start = nowFn();
  const baseDescriptor: Omit<SnowSourceDescriptor, "status"> = {
    id: "weatherapi",
    name: "WeatherAPI",
    shortName: "WeatherAPI",
    institution: "WeatherAPI.com",
    underlyingModelFamily: "weatherapi_blend",
    underlyingModelNoteTr: "Ticari çoklu kaynak harmanı (isteğe bağlı WEATHERAPI_API_KEY gerektirir).",
    resolutionKm: 15,
    baseReliability: 0.85,
    isSharedModelDerived: true,
  };

  if (!apiKey || !apiKey.trim()) {
    return {
      source: {
        ...baseDescriptor,
        status: "unconfigured",
        errorReason: "WEATHERAPI_API_KEY tanımlı değil (isteğe bağlı).",
      },
      hourly: [],
    };
  }

  const url = new URL("https://api.weatherapi.com/v1/forecast.json");
  url.searchParams.set("key", apiKey.trim());
  url.searchParams.set("q", `${lat.toFixed(4)},${lon.toFixed(4)}`);
  url.searchParams.set("days", "7");
  url.searchParams.set("aqi", "no");
  url.searchParams.set("alerts", "yes");

  try {
    const res = await fetchFn(url.toString(), {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: any = await res.json();
    const days = data?.forecast?.forecastday;
    if (!Array.isArray(days) || days.length === 0) throw new Error("WeatherAPI boş yanıt");

    const hourly: ProviderHourlyPoint[] = [];
    for (const day of days) {
      for (const h of day?.hour || []) {
        const rawTime = String(h?.time || "").replace(" ", "T").slice(0, 16);
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawTime)) continue;
        const tempC = Number(h.temp_c);
        if (!Number.isFinite(tempC)) continue;
        const snowCm = Number(h.snow_cm) || 0;
        const precipMm = Number(h.precip_mm) || 0;
        const snowProb = Number(h.chance_of_snow);
        const rainProb = Number(h.chance_of_rain);
        hourly.push({
          time: rawTime,
          tempC,
          apparentTempC: Number.isFinite(Number(h.feelslike_c)) ? Number(h.feelslike_c) : null,
          humidityPct: Number.isFinite(Number(h.humidity)) ? Number(h.humidity) : null,
          windKmh: Number.isFinite(Number(h.wind_kph)) ? Number(h.wind_kph) : null,
          precipMm: Math.max(0, precipMm),
          rainMm: snowCm > 0 ? Math.max(0, round1(precipMm - snowCm)) : Math.max(0, precipMm),
          snowfallCm: Math.max(0, snowCm),
          snowProbPct: Number.isFinite(snowProb) ? clamp(snowProb, 0, 100) : null,
          precipProbPct: Number.isFinite(rainProb) || Number.isFinite(snowProb)
            ? clamp(Math.max(Number(rainProb) || 0, Number(snowProb) || 0), 0, 100)
            : null,
        });
      }
    }

    const fetchedAt = nowFn();
    return {
      source: {
        ...baseDescriptor,
        status: "online",
        fetchedAt,
        latencyMs: Math.max(0, fetchedAt - start),
        forecastHours: hourly.length,
      },
      timezone: typeof data?.location?.tz_id === "string" ? data.location.tz_id : null,
      hourly,
    };
  } catch (err: any) {
    return {
      source: {
        ...baseDescriptor,
        status: "offline",
        errorReason: err?.name === "TimeoutError" ? "Zaman aşımı" : "WeatherAPI erişilemedi",
      },
      hourly: [],
    };
  }
}

// ============================================================================
// CACHED SNOW FORECAST SERVICE FACTORY
// ============================================================================

interface CacheEntry {
  report: SnowForecastReport;
  fetchedAt: number;
  lastForceAt: number;
}

export function createSnowForecastService(deps: SnowServiceDependencies = {}) {
  const fetchFn = deps.fetchFn ?? fetch;
  const nowFn = deps.nowFn ?? Date.now;
  const env = deps.env ?? process.env;

  const cache = new Map<string, CacheEntry>();
  const inflight = new Map<string, Promise<SnowForecastReport>>();

  function cacheKey(lat: number, lon: number): string {
    return `${lat.toFixed(3)},${lon.toFixed(3)}`;
  }

  function evictIfNeeded() {
    if (cache.size <= MAX_CACHE_ENTRIES) return;
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }

  async function fetchFresh(input: SnowQueryInput): Promise<SnowForecastReport> {
    // Step 1: Fetch core Open-Meteo NWP models + Ensemble first (with bounded concurrency)
    // so we obtain exact location timezone & elevation before normalizing UTC feeds like MET Norway.
    const coreTasks: Array<() => Promise<ProviderForecastResult>> = [
      ...OPEN_METEO_MODEL_SPECS.map((spec) => () => fetchOpenMeteoModel(spec, input.lat, input.lon, fetchFn, nowFn)),
      () => fetchOpenMeteoEnsemble(input.lat, input.lon, fetchFn, nowFn),
    ];

    const coreResults = await runWithConcurrency(coreTasks, MAX_CONCURRENCY);

    // Infer location timezone from first online Open-Meteo response
    let timezone = "Europe/Istanbul";
    let elevationM: number | null = null;
    for (const r of coreResults) {
      if (r.source.status === "online") {
        if (r.timezone) timezone = r.timezone;
        if (elevationM === null && typeof r.elevationM === "number") elevationM = Math.round(r.elevationM);
        if (r.timezone && elevationM !== null) break;
      }
    }

    // Step 2: Fetch regional/secondary feeds (MET Norway, MGM Turkey, optional WeatherAPI)
    const secondaryTasks: Array<() => Promise<ProviderForecastResult>> = [
      () => fetchMetNorway(input.lat, input.lon, timezone, fetchFn, nowFn),
      () => fetchMgmTurkey(input.lat, input.lon, input.name, fetchFn, nowFn),
      () => fetchWeatherApiOptional(input.lat, input.lon, env.WEATHERAPI_API_KEY, fetchFn, nowFn),
    ];

    const secondaryResults = await runWithConcurrency(secondaryTasks, 3);
    const allResults = [...coreResults, ...secondaryResults];

    const nowMs = nowFn();
    const location: SnowLocationInfo = {
      name: input.name,
      city: input.city,
      district: input.district,
      country: input.country,
      lat: input.lat,
      lon: input.lon,
      elevationM,
      timezone,
    };

    const report = consolidateMultiSourceSnowForecast(allResults, {
      location,
      nowMs,
      refreshIntervalMs: SNOW_CACHE_TTL_MS,
      stale: false,
      todayIsoDate: getLocalTodayIso(nowMs, timezone),
    });

    return report;
  }

  async function getSnowForecast(input: SnowQueryInput): Promise<SnowForecastReport> {
    const key = cacheKey(input.lat, input.lon);
    const nowMs = nowFn();
    const existing = cache.get(key);

    const canForce =
      Boolean(input.forceRefresh) &&
      (!existing || nowMs - existing.lastForceAt >= SNOW_FORCE_COOLDOWN_MS);

    if (!canForce && existing && nowMs - existing.fetchedAt < SNOW_CACHE_TTL_MS) {
      return {
        ...existing.report,
        location: { ...existing.report.location, name: input.name },
      };
    }

    const pending = inflight.get(key);
    if (pending) {
      const res = await pending;
      return { ...res, location: { ...res.location, name: input.name } };
    }

    const promise = (async () => {
      try {
        const fresh = await fetchFresh(input);
        if (fresh.activeSourceCount === 0 && existing && nowMs - existing.fetchedAt < SNOW_STALE_MAX_MS) {
          return {
            ...existing.report,
            location: { ...existing.report.location, name: input.name },
            stale: true,
          };
        }
        cache.set(key, {
          report: fresh,
          fetchedAt: nowFn(),
          lastForceAt: canForce ? nowFn() : existing?.lastForceAt ?? 0,
        });
        evictIfNeeded();
        return fresh;
      } catch (err) {
        if (existing && nowMs - existing.fetchedAt < SNOW_STALE_MAX_MS) {
          return {
            ...existing.report,
            location: { ...existing.report.location, name: input.name },
            stale: true,
          };
        }
        throw err;
      } finally {
        inflight.delete(key);
      }
    })();

    inflight.set(key, promise);
    return promise;
  }

  return {
    getSnowForecast,
    clearCache: () => cache.clear(),
  };
}
