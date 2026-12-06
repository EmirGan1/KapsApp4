import type { HaxMatchSnapshot } from './types';
export type ReplayFrame = { at: number; snapshot: HaxMatchSnapshot };
export type ReplayClip = { frames: ReplayFrame[]; duration: number; label: string };
const WINDOW = 3800;
const copy = (s: HaxMatchSnapshot): HaxMatchSnapshot => ({ ...s, ball: { ...s.ball }, players: s.players.map(p => ({ ...p })), stats: { ...s.stats }, goalBanner: s.goalBanner ? { ...s.goalBanner } : null });

/** Bounded, local-only rolling snapshots; no video encoding or network traffic. */
export class HaxballReplay {
  private frames: ReplayFrame[] = [];
  private highlight: ReplayFrame[] = [];
  private goalAt = -Infinity;
  private goals: ReplayClip[] = [];
  getGoals(): ReplayClip[] { return [...this.goals]; }
  private pendingGoal: ReplayClip | null = null;
  private previous: { phase: string; tick: number; elapsedSec: number; score: number } | null = null;
  reset() { this.frames = []; this.highlight = []; this.goalAt = -Infinity; this.previous = null; this.pendingGoal = null; this.goals = []; }
  takeGoalReplay(): ReplayClip | null { const clip = this.pendingGoal; this.pendingGoal = null; return clip; }
  record(s: HaxMatchSnapshot, now: number): ReplayClip | null {
    const old = this.previous;
    if (s.phase === 'lobby' || (old && (s.tick < old.tick || s.elapsedSec < old.elapsedSec - .5 || (old.phase === 'match_over' && s.phase !== 'match_over')))) this.reset();
    const previous = this.previous;
    this.previous = { phase: s.phase, tick: s.tick, elapsedSec: s.elapsedSec, score: s.scoreRed + s.scoreBlue };
    if (s.phase === 'lobby' || (previous?.phase === 'match_over' && s.phase === 'match_over')) return null;
    const scored = previous && s.scoreRed + s.scoreBlue > previous.score;
    const ending = s.phase === 'match_over' && previous?.phase !== 'match_over';
    const last = this.frames.at(-1);
    if ((!s.paused || scored || ending) && (!last || now - last.at >= 50 || scored || ending)) {
      const frame = { at: now, snapshot: copy(s) };
      this.frames.push(frame);
      this.frames = this.frames.filter(f => now - f.at <= WINDOW).slice(-80);
      if (scored) {
        this.goalAt = now;
        this.highlight = this.frames.filter(f => now - f.at <= 3200);
        const leadIn = this.frames.filter(f => now - f.at <= 3000);
        if (leadIn.length >= 2) {
          const start = leadIn[0].at, duration = leadIn.at(-1)!.at - start;
          if (duration >= 200) {
            this.pendingGoal = { frames: leadIn.map(f => ({ at: (f.at - start) * 3000 / duration, snapshot: f.snapshot })), duration: 3000, label: 'GOL TEKRARI' };
            const banner = s.goalBanner;
            this.goals.push({ ...this.pendingGoal, label: `${s.scoreRed}–${s.scoreBlue} · ${banner?.scorerName || (banner?.scoringTeam === 'blue' ? 'Mavi' : 'Kırmızı')}` });
          }
        }
      } else if (now - this.goalAt <= 600) this.highlight.push(frame);
    }
    if (!ending) return null;
    const source = this.highlight.length >= 2 ? this.highlight : this.frames;
    if (source.length < 2) return null;
    const start = source[0].at;
    const frames = source.map(f => ({ at: f.at - start, snapshot: f.snapshot }));
    const duration = Math.min(WINDOW, frames.at(-1)!.at);
    if (duration < 200) return null;
    return { frames, duration, label: this.highlight.length >= 2 ? 'SON GOL' : 'SON POZİSYON' };
  }
}

export function replaySnapshot(clip: ReplayClip, elapsed: number): HaxMatchSnapshot | null {
  if (elapsed >= clip.duration) return null;
  let index = 0;
  while (index + 1 < clip.frames.length && clip.frames[index + 1].at <= elapsed) index++;
  const a = clip.frames[index], b = clip.frames[Math.min(index + 1, clip.frames.length - 1)];
  const alpha = b.at > a.at ? Math.max(0, Math.min(1, (elapsed - a.at) / (b.at - a.at))) : 0;
  const lerp = (x: number, y: number) => x + (y - x) * alpha;
  const nextPlayers = new Map(b.snapshot.players.map(p => [p.id, p]));
  return { ...a.snapshot, ball: { ...a.snapshot.ball, x: lerp(a.snapshot.ball.x, b.snapshot.ball.x), y: lerp(a.snapshot.ball.y, b.snapshot.ball.y) }, players: a.snapshot.players.map(p => {
    const next = nextPlayers.get(p.id); return next ? { ...p, x: lerp(p.x, next.x), y: lerp(p.y, next.y) } : { ...p };
  }) };
}

/** Concatenate every recorded goal with hard cuts, preserving each 3-second clip. */
export function allGoalsReplay(goals: ReplayClip[]): ReplayClip | null {
  if (!goals.length) return null;
  let offset = 0;
  const frames: ReplayFrame[] = [];
  for (const clip of goals) {
    if (frames.length) frames[frames.length - 1] = { ...frames[frames.length - 1], at: offset - .001 };
    frames.push(...clip.frames.map(f => ({ at: offset + f.at, snapshot: f.snapshot })));
    offset += clip.duration;
  }
  return { frames, duration: offset, label: `TÜM GOLLER · ${goals.length} gol` };
}
