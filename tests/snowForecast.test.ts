import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";

import {
  classifyPrecipitationKind,
  computeDaylightDurationTr,
  computeEffectiveSourceWeights,
  computeSchoolClosureEstimate,
  computeSnowSettlingProbability,
  computeWetBulbTempC,
  consolidateMultiSourceSnowForecast,
  getTurkishWeekday,
  type ProviderForecastResult,
  type ProviderHourlyPoint,
  type SnowSourceDescriptor,
} from "../src/shared/snowForecast";
import {
  getHourlyForecastForDate,
  parseOpenMeteoWeatherResponse,
} from "../src/utils/weatherService";
import { registerWeatherRoutes } from "../src/server/weatherRoutes";
import { validateCoordinates } from "../src/server/snowForecastService";

// ============================================================================
// TEST FIXTURE BUILDERS
// ============================================================================

function makeSource(
  id: string,
  family: string,
  overrides: Partial<SnowSourceDescriptor> = {}
): SnowSourceDescriptor {
  return {
    id,
    name: `Source ${id}`,
    shortName: id.toUpperCase(),
    institution: "Test Institute",
    underlyingModelFamily: family,
    underlyingModelNoteTr: "Test model",
    resolutionKm: 15,
    baseReliability: 0.9,
    status: "online",
    fetchedAt: Date.now(),
    isSharedModelDerived: false,
    ...overrides,
  };
}

function makeDayHours(
  date: string,
  opts: {
    tempC: number;
    humidityPct?: number;
    windKmh?: number;
    snowfallCmPerHour?: number;
    rainMmPerHour?: number;
    precipProbPct?: number;
    soilTemp0cmC?: number;
    weatherCode?: number;
    overnightSnowCmPerHour?: number;
  }
): ProviderHourlyPoint[] {
  const hours: ProviderHourlyPoint[] = [];
  for (let h = 0; h < 24; h++) {
    const hh = String(h).padStart(2, "0");
    const isOvernight = h >= 0 && h <= 8;
    const snowCm =
      isOvernight && typeof opts.overnightSnowCmPerHour === "number"
        ? opts.overnightSnowCmPerHour
        : opts.snowfallCmPerHour ?? 0;
    const rainMm = opts.rainMmPerHour ?? 0;
    hours.push({
      time: `${date}T${hh}:00`,
      tempC: opts.tempC,
      apparentTempC: opts.tempC - 2,
      humidityPct: opts.humidityPct ?? 85,
      windKmh: opts.windKmh ?? 18,
      precipMm: Number((snowCm + rainMm).toFixed(2)),
      rainMm,
      snowfallCm: snowCm,
      snowDepthCm: 0,
      precipProbPct: opts.precipProbPct ?? (snowCm > 0 || rainMm > 0 ? 80 : 10),
      soilTemp0cmC: opts.soilTemp0cmC ?? opts.tempC,
      weatherCode: opts.weatherCode ?? (snowCm >= 1.5 ? 75 : snowCm > 0 ? 73 : rainMm > 0 ? 61 : 1),
    });
  }
  return hours;
}

function buildMockOpenMeteoJson(dates: string[], tempByDay: number[], snowByDay: number[]) {
  const hourlyTime: string[] = [];
  const temp2m: number[] = [];
  const appTemp: number[] = [];
  const rh: number[] = [];
  const precipProb: number[] = [];
  const precip: number[] = [];
  const rain: number[] = [];
  const snowfall: number[] = [];
  const snowDepth: number[] = [];
  const weatherCode: number[] = [];
  const wind: number[] = [];
  const gusts: number[] = [];
  const uv: number[] = [];
  const visibility: number[] = [];
  const isDay: number[] = [];
  const soilTemp: number[] = [];

  dates.forEach((d, dayIdx) => {
    const baseT = tempByDay[dayIdx] ?? 5;
    const baseSnow = snowByDay[dayIdx] ?? 0;
    for (let h = 0; h < 24; h++) {
      hourlyTime.push(`${d}T${String(h).padStart(2, "0")}:00`);
      const t = Number((baseT + (h >= 12 && h <= 15 ? 1.5 : -0.5)).toFixed(1));
      temp2m.push(t);
      appTemp.push(t - 2);
      rh.push(86);
      precipProb.push(baseSnow > 0 ? 85 : 10);
      precip.push(baseSnow);
      rain.push(0);
      snowfall.push(baseSnow);
      snowDepth.push(baseSnow > 0 ? 0.04 : 0);
      weatherCode.push(baseSnow >= 1.5 ? 75 : baseSnow > 0 ? 73 : 1);
      wind.push(baseSnow > 0 ? 35 : 12);
      gusts.push(baseSnow > 0 ? 52 : 20);
      uv.push(h >= 10 && h <= 15 ? 2 : 0);
      visibility.push(baseSnow > 0 ? 2500 : 12000);
      isDay.push(h >= 7 && h <= 17 ? 1 : 0);
      soilTemp.push(t - 0.3);
    }
  });

  return {
    elevation: 120,
    timezone: "Europe/Istanbul",
    current: {
      time: `${dates[0]}T12:00`,
      temperature_2m: tempByDay[0] ?? 5,
      apparent_temperature: (tempByDay[0] ?? 5) - 2,
      relative_humidity_2m: 80,
      is_day: 1,
      precipitation: snowByDay[0] ?? 0,
      rain: 0,
      showers: 0,
      snowfall: snowByDay[0] ?? 0,
      weather_code: (snowByDay[0] ?? 0) > 0 ? 73 : 1,
      cloud_cover: 60,
      pressure_msl: 1012,
      surface_pressure: 1010,
      wind_speed_10m: 18,
      wind_direction_10m: 30,
      wind_gusts_10m: 28,
    },
    hourly: {
      time: hourlyTime,
      temperature_2m: temp2m,
      apparent_temperature: appTemp,
      relative_humidity_2m: rh,
      precipitation_probability: precipProb,
      precipitation: precip,
      rain,
      showers: hourlyTime.map(() => 0),
      snowfall,
      snow_depth: snowDepth,
      weather_code: weatherCode,
      wind_speed_10m: wind,
      wind_gusts_10m: gusts,
      uv_index: uv,
      visibility,
      is_day: isDay,
      soil_temperature_0cm: soilTemp,
    },
    daily: {
      time: dates,
      weather_code: snowByDay.map((s) => (s > 0 ? 73 : 1)),
      temperature_2m_max: tempByDay.map((t) => t + 2),
      temperature_2m_min: tempByDay.map((t) => t - 2),
      apparent_temperature_max: tempByDay.map((t) => t),
      apparent_temperature_min: tempByDay.map((t) => t - 4),
      sunrise: dates.map((d) => `${d}T07:55`),
      sunset: dates.map((d) => `${d}T17:45`),
      uv_index_max: dates.map(() => 2),
      precipitation_sum: snowByDay.map((s) => Number((s * 24).toFixed(1))),
      snowfall_sum: snowByDay.map((s) => Number((s * 24).toFixed(1))),
      precipitation_probability_max: snowByDay.map((s) => (s > 0 ? 85 : 10)),
      wind_speed_10m_max: snowByDay.map((s) => (s > 0 ? 45 : 18)),
    },
  };
}

// ============================================================================
// 1. PHYSICS & PRECIPITATION CLASSIFICATION TESTS
// ============================================================================

test("wet-bulb temperature and precipitation type classification distinguish snow, heavy snow, sleet, freezing rain, and rain", () => {
  const wbFreezing = computeWetBulbTempC(0, 90);
  assert.ok(wbFreezing <= 0 && wbFreezing >= -2, `Expected wet-bulb near -0.5°C, got ${wbFreezing}`);

  assert.equal(
    classifyPrecipitationKind({ tempC: -2, wetBulbC: -2.5, snowfallCm: 2.1, rainMm: 0, precipMm: 2.1 }),
    "heavy_snow"
  );
  assert.equal(
    classifyPrecipitationKind({ tempC: -1, wetBulbC: -1.5, snowfallCm: 0.6, rainMm: 0, precipMm: 0.6 }),
    "snow"
  );
  assert.equal(
    classifyPrecipitationKind({ tempC: 1.5, wetBulbC: 0.6, snowfallCm: 0.25, rainMm: 0.6, precipMm: 0.9 }),
    "sleet"
  );
  assert.equal(
    classifyPrecipitationKind({ tempC: -0.6, wetBulbC: -0.9, snowfallCm: 0, rainMm: 0.8, precipMm: 0.8 }),
    "freezing_rain"
  );
  assert.equal(
    classifyPrecipitationKind({ tempC: 0.8, wetBulbC: 0.1, snowfallCm: 0, rainMm: 0.5, precipMm: 0.5, weatherCode: 66 }),
    "freezing_rain"
  );
  assert.equal(
    classifyPrecipitationKind({ tempC: 8, wetBulbC: 6.5, snowfallCm: 0, rainMm: 2.0, precipMm: 2.0 }),
    "rain"
  );
  assert.equal(
    classifyPrecipitationKind({ tempC: 4, wetBulbC: 2, snowfallCm: 0, rainMm: 0, precipMm: 0 }),
    "none"
  );
});

// ============================================================================
// 2. SNOW SETTLING & SCHOOL CLOSURE ESTIMATION TESTS
// ============================================================================

test("snow settling probability reflects cold dry ground vs warm wet ground", () => {
  const coldDry = computeSnowSettlingProbability({
    totalSnowfallCm: 12,
    maxHourlySnowfallCm: 2.2,
    snowDurationHours: 8,
    meanSnowAirTempC: -2.5,
    minAirTempC: -4.0,
    meanSnowWetBulbC: -3.0,
    groundTempC: -1.2,
    priorRain6hMm: 0,
    existingSnowDepthCm: 3,
    elevationM: 250,
    postSnowWarmHours: 0,
    dailySnowProbPct: 90,
  });

  const warmWet = computeSnowSettlingProbability({
    totalSnowfallCm: 1.8,
    maxHourlySnowfallCm: 0.4,
    snowDurationHours: 3,
    meanSnowAirTempC: 2.1,
    minAirTempC: 0.8,
    meanSnowWetBulbC: 1.4,
    groundTempC: 3.0,
    priorRain6hMm: 6.5,
    existingSnowDepthCm: 0,
    elevationM: 60,
    postSnowWarmHours: 5,
    dailySnowProbPct: 45,
  });

  const noSnow = computeSnowSettlingProbability({
    totalSnowfallCm: 0,
    maxHourlySnowfallCm: 0,
    snowDurationHours: 0,
    meanSnowAirTempC: 7,
    minAirTempC: 5,
    meanSnowWetBulbC: 5,
    groundTempC: 8,
    priorRain6hMm: 0,
    existingSnowDepthCm: 0,
    elevationM: 100,
    postSnowWarmHours: 6,
    dailySnowProbPct: 0,
  });

  assert.ok(coldDry.probabilityPct >= 75, `Expected high settling %, got ${coldDry.probabilityPct}`);
  assert.ok(warmWet.probabilityPct <= 30, `Expected low settling % on warm wet ground, got ${warmWet.probabilityPct}`);
  assert.equal(noSnow.probabilityPct, 0);
});

test("school closure estimate provides calibrated range, distinguishes official announcements, and refuses fabrication when sources are insufficient", () => {
  const blizzard = computeSchoolClosureEstimate({
    totalSnowfallCm: 22,
    accumulationRangeCm: [16, 28],
    overnightMorningSnowCm: 11,
    settlingProbabilityPct: 88,
    minTempC: -3.5,
    maxWindKmh: 58,
    hasFreezingRain: false,
    freezingRainHours: 0,
    icingRiskPct: 85,
    elevationM: 120,
    dailySnowProbPct: 92,
    hasOfficialWarning: true,
    activeSourceCount: 6,
    independentModelCount: 5,
    modelAgreementPct: 84,
  });

  assert.equal(blizzard.status, "available");
  assert.ok(blizzard.probabilityPct !== null && blizzard.probabilityPct >= 65 && blizzard.probabilityPct <= 90);
  assert.ok(blizzard.rangePct !== null && blizzard.rangePct[0] < blizzard.probabilityPct && blizzard.rangePct[1] > blizzard.probabilityPct);
  assert.equal(blizzard.officialStatus, "none");
  assert.match(blizzard.disclaimerTr, /resmi Valilik/i);

  // Insufficient independent models -> must NOT fabricate a precise probability
  const insufficient = computeSchoolClosureEstimate({
    totalSnowfallCm: 15,
    accumulationRangeCm: [10, 20],
    overnightMorningSnowCm: 8,
    settlingProbabilityPct: 80,
    minTempC: -2,
    maxWindKmh: 40,
    hasFreezingRain: false,
    freezingRainHours: 0,
    icingRiskPct: 70,
    elevationM: 120,
    dailySnowProbPct: 80,
    hasOfficialWarning: false,
    activeSourceCount: 1,
    independentModelCount: 1,
    modelAgreementPct: 40,
  });

  assert.equal(insufficient.status, "low_confidence");
  assert.equal(insufficient.probabilityPct, null);
  assert.equal(insufficient.rangePct, null);
});

// ============================================================================
// 3. MULTI-SOURCE CONSOLIDATION & CORRELATED-MODEL DEDUPLICATION TESTS
// ============================================================================

test("correlated sources sharing an underlying model family do not artificially inflate weight or independent count", () => {
  const ecmwf = makeSource("ecmwf", "ecmwf");
  const yrEcmwf = makeSource("yr", "ecmwf", { isSharedModelDerived: true });
  const icon = makeSource("icon", "icon");
  const gfs = makeSource("gfs", "gfs");

  const weights = computeEffectiveSourceWeights([ecmwf, yrEcmwf, icon, gfs]);
  const wEcmwf = weights.get("ecmwf") ?? 0;
  const wYr = weights.get("yr") ?? 0;
  const wIcon = weights.get("icon") ?? 0;

  assert.ok(wYr < wEcmwf, "Derived Yr feed sharing ECMWF should have lower weight than primary ECMWF");
  assert.ok(wEcmwf < wIcon, "Damped ECMWF primary should carry less individual weight than sole ICON family member");
  assert.ok(Math.abs(wEcmwf + wYr + wIcon + (weights.get("gfs") ?? 0) - 1) < 0.001);
});

test("consolidation shows only meaningful snowfall dates, handles sleet/freezing rain, and penalizes conflicting models", () => {
  const d0 = "2026-01-15"; // dry warm
  const d1 = "2026-01-16"; // unanimous snow
  const d2 = "2026-01-17"; // conflicting forecasts (2 snow vs 2 dry)
  const d3 = "2026-01-18"; // freezing rain

  const unanimousProviders: ProviderForecastResult[] = [
    {
      source: makeSource("ecmwf", "ecmwf"),
      elevationM: 120,
      timezone: "Europe/Istanbul",
      hourly: [
        ...makeDayHours(d0, { tempC: 9, snowfallCmPerHour: 0 }),
        ...makeDayHours(d1, { tempC: -1.5, snowfallCmPerHour: 0.7, overnightSnowCmPerHour: 1.0, precipProbPct: 90 }),
        ...makeDayHours(d2, { tempC: -1.0, snowfallCmPerHour: 0.9, precipProbPct: 85 }),
        ...makeDayHours(d3, { tempC: -0.5, snowfallCmPerHour: 0, rainMmPerHour: 0.7, precipProbPct: 80, weatherCode: 66 }),
      ],
    },
    {
      source: makeSource("icon", "icon"),
      hourly: [
        ...makeDayHours(d0, { tempC: 8.5, snowfallCmPerHour: 0 }),
        ...makeDayHours(d1, { tempC: -1.2, snowfallCmPerHour: 0.65, overnightSnowCmPerHour: 0.9, precipProbPct: 88 }),
        ...makeDayHours(d2, { tempC: -0.8, snowfallCmPerHour: 0.8, precipProbPct: 80 }),
        ...makeDayHours(d3, { tempC: -0.4, snowfallCmPerHour: 0, rainMmPerHour: 0.6, precipProbPct: 75, weatherCode: 66 }),
      ],
    },
    {
      source: makeSource("gfs", "gfs"),
      hourly: [
        ...makeDayHours(d0, { tempC: 9.2, snowfallCmPerHour: 0 }),
        ...makeDayHours(d1, { tempC: -1.8, snowfallCmPerHour: 0.75, overnightSnowCmPerHour: 1.1, precipProbPct: 92 }),
        ...makeDayHours(d2, { tempC: 6.5, snowfallCmPerHour: 0, precipProbPct: 10 }), // conflicts with ECMWF/ICON on d2!
        ...makeDayHours(d3, { tempC: -0.6, snowfallCmPerHour: 0, rainMmPerHour: 0.5, precipProbPct: 70, weatherCode: 66 }),
      ],
    },
    {
      source: makeSource("gem", "gem"),
      hourly: [
        ...makeDayHours(d0, { tempC: 9.0, snowfallCmPerHour: 0 }),
        ...makeDayHours(d1, { tempC: -1.4, snowfallCmPerHour: 0.6, overnightSnowCmPerHour: 0.85, precipProbPct: 85 }),
        ...makeDayHours(d2, { tempC: 7.0, snowfallCmPerHour: 0, precipProbPct: 5 }), // conflicts on d2!
        ...makeDayHours(d3, { tempC: -0.5, snowfallCmPerHour: 0, rainMmPerHour: 0.5, precipProbPct: 70, weatherCode: 66 }),
      ],
    },
  ];

  const report = consolidateMultiSourceSnowForecast(unanimousProviders, {
    location: { name: "İstanbul", lat: 41.01, lon: 28.97, timezone: "Europe/Istanbul" },
    todayIsoDate: d0,
  });

  assert.equal(report.hasMeaningfulSnowfall, true);
  assert.equal(report.independentModelCount, 4);
  // Day 0 is dry warm and MUST NOT appear in snowDays
  assert.equal(report.snowDays.some((d) => d.date === d0), false);

  const snowDay1 = report.snowDays.find((d) => d.date === d1);
  const conflictDay2 = report.snowDays.find((d) => d.date === d2);
  const freezingDay3 = report.snowDays.find((d) => d.date === d3);

  assert.ok(snowDay1, "Day 1 unanimous snowfall must be included");
  assert.ok(conflictDay2, "Day 2 conflicting snowfall must be included");
  assert.ok(freezingDay3, "Day 3 freezing rain must be included");

  assert.ok(
    snowDay1.modelAgreementPct > conflictDay2.modelAgreementPct + 15,
    `Expected unanimous day agreement (${snowDay1.modelAgreementPct}) > conflicting day (${conflictDay2.modelAgreementPct})`
  );
  assert.ok(
    snowDay1.confidencePct > conflictDay2.confidencePct,
    "Expected unanimous day confidence > conflicting day confidence"
  );
  assert.equal(freezingDay3.hasFreezingRainRisk, true);
  assert.equal(freezingDay3.dominantPrecipKind, "freezing_rain");
});

test("no-snow forecast returns empty snowDays and clear Turkish message instead of misleading predictions", () => {
  const dates = ["2026-07-10", "2026-07-11", "2026-07-12"];
  const warmProviders: ProviderForecastResult[] = ["ecmwf", "icon", "gfs"].map((fam) => ({
    source: makeSource(fam, fam),
    timezone: "Europe/Istanbul",
    hourly: dates.flatMap((d) => makeDayHours(d, { tempC: 26, snowfallCmPerHour: 0, rainMmPerHour: 0, precipProbPct: 5 })),
  }));

  const report = consolidateMultiSourceSnowForecast(warmProviders, {
    location: { name: "İzmir", lat: 38.42, lon: 27.14, timezone: "Europe/Istanbul" },
    todayIsoDate: dates[0],
  });

  assert.equal(report.hasMeaningfulSnowfall, false);
  assert.equal(report.snowDays.length, 0);
  assert.ok(report.noSnowMessageTr && report.noSnowMessageTr.includes("İzmir"));
});

// ============================================================================
// 4. TIMEZONE-SAFE FUTURE-DAY HOURLY EXTRACTION (DESKTOP WEATHER FIX)
// ============================================================================

test("weatherService parses 7 days timezone-safely and extracts exact future-day hours without Day 0 fallback", () => {
  const dates = [
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
    "2026-12-07",
  ];
  const temps = [10, 8, 5, 2, -1, 0, 4];
  const snows = [0, 0, 0, 0.2, 1.2, 0.5, 0];

  const raw = buildMockOpenMeteoJson(dates, temps, snows);
  const parsed = parseOpenMeteoWeatherResponse(raw, 41.01, 28.97, "İstanbul");

  assert.equal(parsed.daily.length, 7);
  assert.equal(parsed.allHourly?.length, 168);
  assert.equal(parsed.daily[0].dayLabel, "Bugün");
  assert.equal(parsed.daily[1].dayLabel, "Yarın");
  // 2026-12-03 is Thursday ("Perşembe") regardless of server/browser timezone
  assert.equal(getTurkishWeekday("2026-12-03"), "Perşembe");
  assert.equal(parsed.daily[2].dayLabel, "Perşembe");
  assert.equal(parsed.daily[0].daylightDurationTr, "9 saat 50 dakika");
  assert.equal(computeDaylightDurationTr("2026-12-01T07:55", "2026-12-01T17:45"), "9 saat 50 dakika");

  // Select future Day 4 (2026-12-05, temp -1°C)
  const day4Hours = getHourlyForecastForDate(parsed, "2026-12-05");
  assert.equal(day4Hours.length, 24);
  assert.equal(day4Hours[0].hourLabel, "00:00");
  assert.equal(day4Hours[23].hourLabel, "23:00");
  assert.ok(day4Hours.every((h) => h.time.startsWith("2026-12-05")));
  assert.ok(day4Hours.every((h) => h.temperature <= 2), "Future day hours must match Day 4 temperatures, not Day 0");

  // Unknown date MUST return empty array, never silently fall back to Day 0
  assert.equal(getHourlyForecastForDate(parsed, "2026-12-25").length, 0);
});

// ============================================================================
// 5. SERVER HTTP API INTEGRATION TESTS (AUTH, VALIDATION, PARTIAL OUTAGE, CACHE)
// ============================================================================

test("validateCoordinates rejects invalid ranges and accepts valid coordinates", () => {
  assert.deepEqual(validateCoordinates("41.01", "28.97"), { lat: 41.01, lon: 28.97 });
  assert.equal(validateCoordinates("95", "28.97"), null);
  assert.equal(validateCoordinates("41.01", "-190"), null);
  assert.equal(validateCoordinates("NaN", "28.97"), null);
});

test("GET /api/weather/snow-forecast enforces auth, validates coordinates, degrades gracefully on provider failures, and caches per location", async () => {
  const dates = ["2026-01-20", "2026-01-21", "2026-01-22"];
  let upstreamCalls = 0;

  const mockFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    upstreamCalls += 1;

    // Simulate MGM and UKMO being offline to verify honest partial degradation
    if (url.includes("servis.mgm.gov.tr") || url.includes("models=ukmo_seamless")) {
      return new Response("Service Unavailable", { status: 503 });
    }

    // Erzurum (lat ~39.9) gets heavy snow; Antalya (lat ~36.89) gets warm sunny weather
    const isErzurum = url.includes("latitude=39.90");

    if (url.includes("ensemble-api.open-meteo.com")) {
      const hourlyTime = dates.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`));
      const snowVal = isErzurum ? 0.8 : 0;
      const tempVal = isErzurum ? -4 : 16;
      return new Response(
        JSON.stringify({
          elevation: isErzurum ? 1890 : 40,
          timezone: "Europe/Istanbul",
          hourly: {
            time: hourlyTime,
            temperature_2m_member01: hourlyTime.map(() => tempVal),
            temperature_2m_member02: hourlyTime.map(() => tempVal - 1),
            snowfall_member01: hourlyTime.map(() => snowVal),
            snowfall_member02: hourlyTime.map(() => snowVal * 1.4),
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("api.met.no")) {
      const series = dates.flatMap((d) =>
        Array.from({ length: 24 }, (_, h) => ({
          time: `${d}T${String(h).padStart(2, "0")}:00:00Z`,
          data: {
            instant: {
              details: {
                air_temperature: isErzurum ? -3.5 : 17,
                relative_humidity: 82,
                wind_speed: 6,
              },
            },
            next_1_hours: {
              summary: { symbol_code: isErzurum ? "snow" : "clearsky_day" },
              details: { precipitation_amount: isErzurum ? 0.7 : 0 },
            },
          },
        }))
      );
      return new Response(
        JSON.stringify({
          geometry: { coordinates: [41.27, 39.9, isErzurum ? 1890 : 40] },
          properties: { timeseries: series },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // Standard Open-Meteo models
    const mockJson = isErzurum
      ? buildMockOpenMeteoJson(dates, [-4, -5, -3], [0.6, 1.1, 0.3])
      : buildMockOpenMeteoJson(dates, [16, 18, 17], [0, 0, 0]);
    if (isErzurum) mockJson.elevation = 1890;

    return new Response(JSON.stringify(mockJson), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const app = express();
  registerWeatherRoutes(app, null, {
    fetchFn: mockFetch,
    nowFn: () => Date.UTC(2026, 0, 20, 8, 0, 0),
    env: {}, // WEATHERAPI_API_KEY intentionally unset
    resolveUser: async (req) => {
      if (req.headers.authorization === "Bearer valid-test-token") {
        return { id: 1, username: "testuser" };
      }
      return null;
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Unauthenticated -> 401
    const unauthRes = await fetch(`${baseUrl}/api/weather/snow-forecast?lat=39.9&lon=41.27&name=Erzurum`);
    assert.equal(unauthRes.status, 401);

    // 2. Invalid coords -> 400
    const badRes = await fetch(`${baseUrl}/api/weather/snow-forecast?lat=999&lon=28&name=Test`, {
      headers: { Authorization: "Bearer valid-test-token" },
    });
    assert.equal(badRes.status, 400);

    // 3. Valid Erzurum snowfall request -> 200 with multi-source snow forecast
    const erzRes = await fetch(`${baseUrl}/api/weather/snow-forecast?lat=39.90&lon=41.27&name=Erzurum`, {
      headers: { Authorization: "Bearer valid-test-token" },
    });
    assert.equal(erzRes.status, 200);
    assert.equal(erzRes.headers.get("cache-control"), "private, no-store");
    const erzBody: any = await erzRes.json();
    assert.equal(erzBody.success, true);
    assert.equal(erzBody.report.hasMeaningfulSnowfall, true);
    assert.ok(erzBody.report.snowDays.length >= 2);
    assert.ok(erzBody.report.independentModelCount >= 4);

    // Verify honest status reporting for offline & unconfigured providers
    const ukmo = erzBody.report.sources.find((s: any) => s.id === "ukmo_seamless");
    const mgm = erzBody.report.sources.find((s: any) => s.id === "mgm_turkey");
    const wapi = erzBody.report.sources.find((s: any) => s.id === "weatherapi");
    assert.equal(ukmo?.status, "offline");
    assert.equal(mgm?.status, "offline");
    assert.equal(wapi?.status, "unconfigured");

    const callsAfterFirst = upstreamCalls;
    // 4. Repeated Erzurum request hits cache (zero extra upstream calls)
    const cachedRes = await fetch(`${baseUrl}/api/weather/snow-forecast?lat=39.90&lon=41.27&name=Erzurum`, {
      headers: { Authorization: "Bearer valid-test-token" },
    });
    assert.equal(cachedRes.status, 200);
    assert.equal(upstreamCalls, callsAfterFirst, "Expected cached response with zero extra upstream fetches");

    // 5. Location switch to Antalya -> warm no-snow forecast
    const antRes = await fetch(`${baseUrl}/api/weather/snow-forecast?lat=36.89&lon=30.71&name=Antalya`, {
      headers: { Authorization: "Bearer valid-test-token" },
    });
    assert.equal(antRes.status, 200);
    const antBody: any = await antRes.json();
    assert.equal(antBody.report.hasMeaningfulSnowfall, false);
    assert.equal(antBody.report.snowDays.length, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
