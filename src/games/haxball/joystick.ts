/** Match keyboard speed while responding to small intentional thumb movements. */
export function joystickState(dx: number, dy: number) {
  const distance = Math.hypot(dx, dy);
  const active = distance > 4.5;
  const scale = distance > 42 ? 42 / distance : 1;
  const horizontal = active && Math.abs(dx) / distance > .32;
  const vertical = active && Math.abs(dy) / distance > .32;
  return {
    x: dx * scale, y: dy * scale,
    left: horizontal && dx < 0, right: horizontal && dx > 0,
    up: vertical && dy < 0, down: vertical && dy > 0,
  };
}
