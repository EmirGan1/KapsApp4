/** Keep media calls alive while a mobile signaling socket reconnects. */
export class CallReconnectGrace {
  private timers = new Map<number, ReturnType<typeof setTimeout>>();
  constructor(private delayMs = 120_000) {}

  cancel(userId: number) {
    const timer = this.timers.get(userId);
    if (timer) clearTimeout(timer);
    this.timers.delete(userId);
  }

  refresh(userId: number) {
    this.timers.get(userId)?.refresh?.();
  }

  schedule(userId: number, expire: () => void) {
    this.cancel(userId);
    const timer = setTimeout(() => {
      this.timers.delete(userId);
      expire();
    }, this.delayMs);
    timer.unref?.();
    this.timers.set(userId, timer);
  }
}
