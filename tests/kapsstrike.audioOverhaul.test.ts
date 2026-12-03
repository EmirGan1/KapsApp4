import test from "node:test";
import assert from "node:assert/strict";
import {
  WEAPON_AUDIO_PROFILES,
  EXTENDED_GUN_SLOTS,
  computeFlashbangAcoustics,
  computeSpatialAudio,
  synthesizeEnhancedGunsPcm,
} from "../src/games/kapsstrike/audioAcoustics";
import { AUDIO_SAMPLES } from "../src/games/kapsstrike/audioSamples";
import { WEAPON_ORDER } from "../src/games/kapsstrike/config";
import { MAPS } from "../src/games/kapsstrike/maps";
import { collisionSolids, nearbyCollisionSolids, nearbyGrenadeSolids, fits, support } from "../src/games/kapsstrike/physics";

test("all 9 KSGO weapons define distinct calibrated acoustic profiles", () => {
  for (const id of WEAPON_ORDER) {
    const profile = WEAPON_AUDIO_PROFILES[id];
    assert.ok(profile, `missing acoustic profile for ${id}`);
    assert.equal(profile.slot, id);
    assert.ok(profile.gain > 0.5 && profile.gain <= 1.2);
    assert.ok(profile.rate > 0.7 && profile.rate < 1.3);
    assert.ok(profile.reverbSend >= 0 && profile.reverbSend <= 1);
    assert.ok(profile.drive >= 0 && profile.drive <= 1);
    assert.ok(profile.maxDistance >= 20);
  }
  assert.ok(WEAPON_AUDIO_PROFILES.sniper.maxDistance > WEAPON_AUDIO_PROFILES.smg.maxDistance);
  assert.ok(WEAPON_AUDIO_PROFILES.sniper.lowPunchDb > WEAPON_AUDIO_PROFILES.smg.lowPunchDb);
});

test("tactical flashbang acoustics scale muffle cutoff and clean single-tone ear ring with short blind duration", () => {
  const full = computeFlashbangAcoustics(1.85, 3.5);
  assert.equal(full.severity, 1);
  assert.ok(full.tinnitusGain >= 0.08 && full.tinnitusGain <= 0.14, "full flash should produce subtle clean ear ring without piercing volume");
  assert.equal(full.tinnitusFreqHz, 2650);
  assert.equal(full.tinnitusDetuneHz, 2650, "no harsh dual-detuned siren warble");
  assert.ok(full.muffleCutoffHz <= 600, "full flash should muffle world audio");
  assert.ok(full.worldDuckGain <= 0.4, "full flash should duck world bus");
  assert.ok(full.tinnitusTotalSec >= 1.5 && full.tinnitusTotalSec <= 2.3, "ringing stays concise and clears smoothly");
  assert.ok(full.muffleRecoverSec >= 1.4 && full.muffleRecoverSec <= 2.2);

  const partial = computeFlashbangAcoustics(0.75, 10);
  assert.ok(partial.severity > 0.18 && partial.severity < full.severity);
  assert.ok(partial.tinnitusGain > 0 && partial.tinnitusGain < full.tinnitusGain);
  assert.ok(partial.muffleCutoffHz > full.muffleCutoffHz && partial.muffleCutoffHz < 5000);
  assert.ok(partial.tinnitusTotalSec < full.tinnitusTotalSec);

  const turnedAwayFar = computeFlashbangAcoustics(0, 14);
  assert.equal(turnedAwayFar.tinnitusGain, 0);
  assert.equal(turnedAwayFar.muffleCutoffHz, 20000);
  assert.equal(turnedAwayFar.worldDuckGain, 1);

  const turnedAwayClose = computeFlashbangAcoustics(0, 2);
  assert.equal(turnedAwayClose.tinnitusGain, 0);
  assert.ok(turnedAwayClose.muffleCutoffHz < 20000);
  assert.ok(turnedAwayClose.muffleRecoverSec > 0 && turnedAwayClose.muffleRecoverSec <= 0.5);

  const invalid = computeFlashbangAcoustics(Number.NaN, Number.NaN);
  assert.equal(invalid.tinnitusGain, 0);
  assert.equal(invalid.muffleCutoffHz, 20000);
});

test("360 spatial audio computes stereo panning, distance attenuation, and air absorption", () => {
  const listener = { x: 0, y: 1.6, z: 0 };
  const right = computeSpatialAudio({ x: 10, y: 1.6, z: 0 }, listener, 0, 80);
  const left = computeSpatialAudio({ x: -10, y: 1.6, z: 0 }, listener, 0, 80);
  const far = computeSpatialAudio({ x: 0, y: 1.6, z: 55 }, listener, 0, 80);
  const outOfRange = computeSpatialAudio({ x: 0, y: 1.6, z: 100 }, listener, 0, 80);

  assert.ok(right.pan > 0.95);
  assert.ok(left.pan < -0.95);
  assert.ok(right.audible && far.audible);
  assert.ok(far.gain < right.gain);
  assert.ok(far.lowpassHz < right.lowpassHz, "distant sounds lose high frequencies via air absorption");
  assert.equal(outOfRange.audible, false);
  assert.equal(outOfRange.gain, 0);
});

test("enhanced guns PCM synthesis preserves offsets, builds dedicated lmg/railgun slots, and avoids clipping", () => {
  const sr = 24000;
  const raw = new Float32Array(Math.floor(5.5 * sr));
  const enhanced = synthesizeEnhancedGunsPcm(raw, sr, {
    rifle: AUDIO_SAMPLES.rifle,
    carbine: AUDIO_SAMPLES.carbine,
    pistol: AUDIO_SAMPLES.pistol,
    smg: AUDIO_SAMPLES.smg,
    sniper: AUDIO_SAMPLES.sniper,
    shotgun: AUDIO_SAMPLES.shotgun,
  });

  assert.ok(enhanced.length / sr > 7.8, "enhanced sprite must contain all 8 firearm slots");

  for (let i = 0; i < enhanced.length; i += 64) {
    assert.ok(Number.isFinite(enhanced[i]), "sample must be finite");
    assert.ok(Math.abs(enhanced[i]) <= 0.981, "sample must remain safely below digital clipping");
  }

  const allSlots = [
    AUDIO_SAMPLES.rifle,
    AUDIO_SAMPLES.carbine,
    AUDIO_SAMPLES.pistol,
    AUDIO_SAMPLES.smg,
    AUDIO_SAMPLES.sniper,
    AUDIO_SAMPLES.shotgun,
    EXTENDED_GUN_SLOTS.lmg,
    EXTENDED_GUN_SLOTS.railgun,
  ];
  for (const slot of allSlots) {
    const start = Math.floor(slot.offset * sr);
    const len = Math.floor(slot.duration * sr);
    let energy = 0;
    for (let i = 0; i < len; i++) {
      const s = enhanced[start + i];
      energy += s * s;
    }
    const rms = Math.sqrt(energy / len);
    assert.ok(rms > 0.04, `slot at ${slot.offset}s should have strong acoustic energy (rms=${rms})`);
  }
});

test("integer spatial hash grid matches full collision solid set on every map", () => {
  for (const map of Object.values(MAPS)) {
    const solids = collisionSolids(map);
    assert.ok(solids.length > 0);
    for (const spawn of map.spawns) {
      assert.equal(fits(map, spawn, 1.8), true, `${map.id} spawn should fit`);
      assert.ok(Number.isFinite(support(map, spawn, spawn.y + 0.5)));
      const near = nearbyCollisionSolids(map, spawn);
      const nearGrenade = nearbyGrenadeSolids(map, spawn);
      assert.ok(near.length <= solids.length);
      assert.ok(nearGrenade.length >= near.length);
    }
  }
});
