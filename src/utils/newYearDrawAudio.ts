export const DRAW_SOUNDS = {
  countdown: '/audio/new-year-draw/countdown.mp3',
  seal: '/audio/new-year-draw/seal.mp3',
  complete: '/audio/new-year-draw/complete.mp3',
  reveal: '/audio/new-year-draw/reveal.mp3',
} as const;
export type DrawSound = keyof typeof DRAW_SOUNDS;
export interface DrawAudioFrame {
  ceremony: string | null;
  status: 'waiting' | 'drawing' | 'completed';
  countdown: number;
  placed: number;
  elapsedMs: number;
}

/** Consume timeline changes even while muted/hidden; never replay missed boxes. */
export class DrawAudioTimeline {
  private previous: DrawAudioFrame | null = null;
  advance(frame: DrawAudioFrame, audible: boolean): DrawSound[] {
    const before = this.previous;
    this.previous = {...frame};
    if (!audible || !frame.ceremony || frame.status === 'waiting') return [];
    if (!before || before.ceremony !== frame.ceremony) {
      // Joining a completed ceremony must be silent. A live countdown may tick.
      return frame.status === 'drawing' && frame.countdown > 0 ? ['countdown'] : [];
    }
    if (frame.elapsedMs - before.elapsedMs > 1500) return [];
    if (before.status === 'drawing' && frame.status === 'completed') return ['complete'];
    if (frame.status !== 'drawing') return [];
    if (frame.countdown > 0 && before.countdown !== frame.countdown) return ['countdown'];
    if (frame.placed > before.placed) return ['seal'];
    return [];
  }
}

/** Decode bundled recordings once. Construction and playback never touch draw state. */
export class NewYearDrawAudio {
  private context: AudioContext | null = null;
  private buffers = new Map<DrawSound, AudioBuffer>();
  private voices = new Set<AudioBufferSourceNode>();
  private epoch = 0;
  async enable(): Promise<boolean> {
    const epoch = this.epoch;
    try {
      const Context = window.AudioContext || (window as Window & {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (!Context) return false;
      const context = this.context ??= new Context();
      // Resume synchronously from the explicit button gesture, before any fetch.
      const resumed = context.resume();
      await Promise.all([resumed, ...Object.entries(DRAW_SOUNDS).map(async ([cue, url]) => {
        if (this.buffers.has(cue as DrawSound)) return;
        const response = await fetch(url, {cache:'force-cache'});
        if (!response.ok) throw new Error('Audio unavailable');
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        if (epoch === this.epoch) this.buffers.set(cue as DrawSound, buffer);
      })]);
      return epoch === this.epoch && context.state === 'running';
    } catch { return false; }
  }
  play(cue: DrawSound, volume: number): boolean {
    const context = this.context, buffer = this.buffers.get(cue);
    if (!context || context.state !== 'running' || !buffer || volume <= 0) return false;
    try {
      if (this.voices.size >= 5) this.voices.values().next().value?.stop();
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffer;
      const levels: Record<DrawSound,number> = {countdown:0.65,seal:0.35,complete:0.7,reveal:0.7};
      gain.gain.value = Math.max(0,Math.min(1,volume)) * levels[cue];
      source.connect(gain);gain.connect(context.destination);
      this.voices.add(source);
      source.onended = () => {this.voices.delete(source);source.disconnect();gain.disconnect();};
      source.start();return true;
    } catch { return false; }
  }
  stop() {
    for (const voice of this.voices) {try {voice.stop();} catch { /* Already finished. */ }}
    this.voices.clear();
  }
  dispose() {
    this.epoch++;this.stop();this.buffers.clear();
    if (this.context) void this.context.close().catch(()=>{});
    this.context = null;
  }
}
