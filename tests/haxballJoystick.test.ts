import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joystickState } from '../src/games/haxball/joystick';
test('small deliberate thumb movements respond immediately in every direction', () => {
  assert.equal(joystickState(7, 0).right, true);
  assert.equal(joystickState(-7, 0).left, true);
  assert.equal(joystickState(0, -7).up, true);
  assert.equal(joystickState(0, 7).down, true);
  assert.equal(joystickState(5, 5).right, true); assert.equal(joystickState(5, 5).down, true);
});
test('neutral zone rejects jitter and near-horizontal movements do not drift diagonally', () => {
  const neutral = joystickState(3, 3); assert.ok(!neutral.up && !neutral.down && !neutral.left && !neutral.right);
  const horizontal = joystickState(30, 4); assert.ok(horizontal.right && !horizontal.down);
  const opposite = joystickState(-30, -30); assert.ok(opposite.left && opposite.up && !opposite.right && !opposite.down);
});
test('knob travel is bounded independently of digital player speed', () => {
  const far = joystickState(300, 400); assert.equal(Math.round(Math.hypot(far.x, far.y)), 42);
  assert.ok(far.right && far.down); assert.ok(Number.isFinite(joystickState(0, 0).x));
});
