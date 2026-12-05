import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_METEO_MODEL_SPECS, fetchOpenMeteoModel, balancedEnsembleSummary } from '../src/server/snowForecastService';
import { computeEffectiveSourceWeights } from '../src/shared/snowForecast';
test('new global models normalize valid forecasts and cannot turn missing snowfall into dry forecasts', async () => {
  for (const spec of OPEN_METEO_MODEL_SPECS.slice(0, 4)) {
    let valid = true;
    const fetchFn: any = async (input: string) => {
      const url = new URL(input); assert.equal(url.searchParams.get('models'), spec.modelParam);
      const time = Array.from({ length: 24 }, (_, i) => `2026-12-05T${String(i).padStart(2, '0')}:00`);
      return { ok: true, json: async () => ({ timezone: 'Europe/Istanbul', elevation: 40, hourly: { time, temperature_2m: time.map(() => -1), precipitation: time.map(() => 1), snowfall: time.map(() => valid ? .7 : null) } }) };
    };
    const good = await fetchOpenMeteoModel(spec, 41, 29, fetchFn, Date.now);
    assert.equal(good.source.status, 'online'); assert.equal(good.hourly.length, 24);
    valid = false; const bad = await fetchOpenMeteoModel(spec, 41, 29, fetchFn, Date.now);
    assert.equal(bad.source.status, 'offline'); assert.equal(bad.hourly.length, 0);
  }
});
test('ensemble model families have equal probability weight despite unequal member counts', () => {
  const h: Record<string, number[]> = {};
  for (let i = 0; i < 50; i++) h[`snowfall_member${i}_ecmwf_ifs025_ensemble`] = [1];
  for (let i = 0; i < 10; i++) h[`snowfall_member${i}_ncep_gefs025`] = [0];
  const summary = balancedEnsembleSummary(h, Object.keys(h), 0)!;
  assert.equal(summary.probability, 50); assert.equal(summary.p25, 0); assert.equal(summary.p90, 1);
  assert.equal(balancedEnsembleSummary({ snowfall: [null] }, ['snowfall'], 0), null);
});
test('adding identical correlated model feeds does not increase their family voting mass', () => {
  const source: any = { id: 'ifs', underlyingModelFamily: 'ecmwf', status: 'online', baseReliability: .9, resolutionKm: 25 };
  const other = { ...source, id: 'gfs', underlyingModelFamily: 'gfs' };
  const base = computeEffectiveSourceWeights([source, other]);
  const expanded = computeEffectiveSourceWeights([source, { ...source, id: 'copy' }, other]);
  assert.ok(Math.abs(base.get('ifs')! - (expanded.get('ifs')! + expanded.get('copy')!)) < 1e-9);
});
test('ensemble adapter accepts live provider suffixes and rejects empty member arrays', async () => {
  const { fetchOpenMeteoEnsemble } = await import('../src/server/snowForecastService');
  const time = Array.from({ length: 24 }, (_, i) => `2026-12-05T${String(i).padStart(2, '0')}:00`);
  const hourly: any = { time, snowfall_member01_ecmwf_ifs025_ensemble: time.map(() => 1), snowfall_member01_ncep_gefs025: time.map(() => 0), temperature_2m_member01_ecmwf_ifs025_ensemble: time.map(() => -1), temperature_2m_member01_ncep_gefs025: time.map(() => 1) };
  const fetchFn: any = async () => ({ ok: true, json: async () => ({ hourly }) });
  const result = await fetchOpenMeteoEnsemble(41, 29, fetchFn, Date.now);
  assert.equal(result.source.status, 'online'); assert.equal(result.hourly[0].ensembleSnowProbPct, 50);
  hourly.snowfall_member01_ncep_gefs025 = []; hourly.snowfall_member01_ecmwf_ifs025_ensemble = [];
  assert.equal((await fetchOpenMeteoEnsemble(41, 29, fetchFn, Date.now)).source.status, 'offline');
});
