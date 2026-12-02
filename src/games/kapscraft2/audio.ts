import type { BlockDef } from './blocks';

export class KapsCraft2Audio {
  private ctx: AudioContext | null = null;
  private volume = 0.65;
  private musicEnabled = true;
  private musicTimer: number | null = null;
  private chordIdx = 0;

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    if (!enabled) this.stopMusic();
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this.ensureCtx();
  }

  startAmbientMusic() {
    if (!this.musicEnabled || this.musicTimer !== null) return;
    // Serene calm Minecraft-inspired sparse piano chords
    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G
    ];

    const playNext = () => {
      if (!this.musicEnabled || this.volume <= 0.01) return;
      const ctx = this.ensureCtx();
      if (!ctx || ctx.state !== 'running') return;
      const chord = chords[this.chordIdx % chords.length];
      this.chordIdx++;
      const now = ctx.currentTime;
      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.22);
        gain.gain.setValueAtTime(0.0001, now + i * 0.22);
        gain.gain.linearRampToValueAtTime(0.025 * this.volume, now + i * 0.22 + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.22 + 3.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.22);
        osc.stop(now + i * 0.22 + 3.7);
      });
    };

    this.musicTimer = window.setInterval(playNext, 7500);
  }

  stopMusic() {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playNoise(duration: number, filterFreq: number, q: number, gainLevel: number, filterType: BiquadFilterType = 'bandpass') {
    if (this.volume <= 0.01) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq * (0.92 + Math.random() * 0.16), now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainLevel * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration);
  }

  playStep(group: BlockDef['soundGroup']) {
    const map: Record<BlockDef['soundGroup'], [number, number, number]> = {
      grass: [680, 1.4, 0.09],
      stone: [340, 2.5, 0.11],
      wood: [280, 3.0, 0.12],
      sand: [1400, 1.0, 0.08],
      glass: [2200, 3.2, 0.08],
      wool: [400, 1.0, 0.06],
      water: [900, 1.2, 0.12],
      snow: [1600, 0.9, 0.08],
      metal: [1100, 4.0, 0.1],
    };
    const [f, q, g] = map[group] ?? [500, 1.5, 0.09];
    this.playNoise(0.075, f, q, g);
  }

  playBlockBreak(group: BlockDef['soundGroup']) {
    if (group === 'glass') {
      this.playNoise(0.18, 3200, 2.2, 0.24, 'highpass');
      return;
    }
    const freq = group === 'stone' || group === 'metal' ? 380 : group === 'wood' ? 290 : 760;
    this.playNoise(0.14, freq, 1.6, 0.22);
    this.playTone(freq * 0.55, freq * 0.28, 0.11, 'triangle', 0.16);
  }

  playBlockPlace(group: BlockDef['soundGroup']) {
    const freq = group === 'stone' || group === 'metal' ? 220 : group === 'wood' ? 190 : 320;
    this.playTone(freq * 1.1, freq * 0.7, 0.08, 'triangle', 0.18);
    this.playNoise(0.07, freq * 2.2, 1.8, 0.1);
  }

  playHit() {
    this.playTone(210, 85, 0.11, 'sawtooth', 0.16);
    this.playNoise(0.09, 900, 1.5, 0.15);
  }

  playPlayerHurt() {
    this.playTone(170, 72, 0.16, 'sawtooth', 0.25);
    this.playNoise(0.12, 520, 1.2, 0.2);
  }

  playEat() {
    this.playNoise(0.09, 1300, 1.8, 0.16);
    setTimeout(() => this.playNoise(0.09, 1100, 1.8, 0.14), 110);
  }

  playXp() {
    const pitch = 720 + Math.random() * 280;
    this.playTone(pitch, pitch * 1.25, 0.11, 'sine', 0.12);
  }

  playLevelUp() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      setTimeout(() => this.playTone(f, f, 0.18, 'triangle', 0.15), idx * 75);
    });
  }

  playCreeperHiss() {
    this.playNoise(0.45, 2400, 1.4, 0.2, 'highpass');
  }

  playExplosion() {
    this.playNoise(0.75, 180, 0.7, 0.45, 'lowpass');
    this.playTone(95, 26, 0.55, 'sawtooth', 0.35);
  }

  playSplash() {
    this.playNoise(0.24, 950, 0.9, 0.22);
  }

  playDoor() {
    this.playTone(180, 140, 0.09, 'square', 0.12);
  }

  playClick() {
    this.playTone(580, 440, 0.045, 'square', 0.09);
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainLevel: number
  ) {
    if (this.volume <= 0.01) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    const jitter = 0.94 + Math.random() * 0.12;
    osc.frequency.setValueAtTime(startFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq * jitter), now + duration);
    gain.gain.setValueAtTime(gainLevel * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  dispose() {
    this.stopMusic();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
