import type { BotDifficulty, HaxBallEntity, HaxInputState, HaxPlayerEntity, HaxStadium } from './types';

// All levels use exactly the same movement and kick physics as humans.
// Strength comes from anticipation, precision, decision cadence and tactical range.
export const DIFFICULTY_TUNING = {
  easy: { deadzone: 16, leadFrames: 3, kickAlignCos: .35, cadence: 6, duty: 12, rushRange: .26, raceMargin: 55, angleDepth: .08 },
  normal: { deadzone: 9, leadFrames: 7, kickAlignCos: .55, cadence: 3, duty: 16, rushRange: .48, raceMargin: 28, angleDepth: .18 },
  pro: { deadzone: 4, leadFrames: 12, kickAlignCos: .72, cadence: 1, duty: 18, rushRange: .7, raceMargin: 12, angleDepth: .3 },
} satisfies Record<BotDifficulty, object>;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function computeBotInput(
  bot: HaxPlayerEntity, teammates: HaxPlayerEntity[], ball: HaxBallEntity,
  stadium: HaxStadium, difficulty: BotDifficulty, tick: number, kickoffBlocked: boolean,
  opponents: HaxPlayerEntity[] = [],
): HaxInputState {
  const input = { up: false, down: false, left: false, right: false, kick: false };
  if (bot.team !== 'red' && bot.team !== 'blue') return input;
  const tune = DIFFICULTY_TUNING[difficulty] || DIFFICULTY_TUNING.normal;
  const dir = bot.team === 'red' ? 1 : -1;
  const ownX = -dir * stadium.fieldWidth, goalX = -ownX;
  const team = [...teammates].sort((a, b) => a.id.localeCompare(b.id));
  const index = Math.max(0, team.findIndex(p => p.id === bot.id));
  const role = bot.botRole || 'general'; // General NEVER becomes an automatic keeper.
  const bx = clamp(ball.x + ball.vx * tune.leadFrames, -stadium.fieldWidth + ball.radius, stadium.fieldWidth - ball.radius);
  const by = clamp(ball.y + ball.vy * tune.leadFrames, -stadium.fieldHeight + ball.radius, stadium.fieldHeight - ball.radius);
  let tx = bx, ty = by;
  const distance = Math.hypot(ball.x - bot.x, ball.y - bot.y);
  const goalDistance = Math.max(0, (ball.x - ownX) * dir);

  if (kickoffBlocked) {
    tx = role === 'keeper' ? ownX + dir * (stadium.behindGoalPlayable ? 60 : 26) : ownX * .42;
    ty = role === 'keeper' ? 0 : index % 2 ? 48 : -48;
  } else if (role === 'keeper') {
    const homeDepth = stadium.behindGoalPlayable ? 60 : 26;
    // Race to the loose ball only when the keeper can get there before an opponent.
    // Include motion toward the ball; a charging opponent must not look stationary.
    const arrival = (p: HaxPlayerEntity) => {
      const dx = ball.x - p.x, dy = ball.y - p.y, dist = Math.hypot(dx, dy);
      const closing = dist ? (p.vx * dx + p.vy * dy) / dist : 0;
      return Math.max(0, dist - p.radius - ball.radius) / Math.max(1, 2.5 + closing * .5);
    };
    const myArrival = arrival(bot);
    const enemyArrival = Math.min(Infinity, ...opponents.filter(p => p.team !== 'spectator').map(arrival));
    const raceWon = myArrival + tune.raceMargin / 3 < enemyArrival;
    const danger = goalDistance < stadium.fieldWidth * .95;
    const rush = danger && distance < stadium.fieldWidth * tune.rushRange && raceWon;
    // Predict where an incoming shot crosses the goal line instead of following its current Y.
    const incoming = ball.vx * dir < -.2;
    const crossFrames = incoming ? (ownX - ball.x) / ball.vx : Infinity;
    const shotY = ball.y + ball.vy * crossFrames;
    const onTarget = incoming && crossFrames > 0 && crossFrames < 100 && Math.abs(shotY) < stadium.goalHalfHeight + ball.radius;
    const maxY = Math.max(0, stadium.goalHalfHeight - bot.radius * .65);
    if (rush && !onTarget) {
      tx = bx - dir * 5; ty = by;
    } else {
      // Advance along the goal-to-ball ray to reduce the shooting angle, with a recovery limit.
      const depth = onTarget ? homeDepth : homeDepth + Math.min(stadium.fieldWidth * tune.angleDepth, goalDistance * tune.angleDepth);
      tx = ownX + dir * depth;
      const fraction = clamp(depth / Math.max(homeDepth, goalDistance), 0, 1);
      ty = clamp(onTarget ? shotY : by * fraction, -maxY, maxY);
    }
  } else {
    const closer = team.some(p => p.id !== bot.id && p.botRole !== 'keeper' && Math.hypot(ball.x - p.x, ball.y - p.y) + 32 < distance);
    if (role === 'defender' && (goalDistance > stadium.fieldWidth * .85 || closer)) {
      // Stay between ball and own goal, but never sit on the goal line.
      tx = ownX + dir * clamp(goalDistance * .48, stadium.fieldWidth * .3, stadium.fieldWidth * .85);
      ty = by * .55;
    } else if (role === 'general' && closer) {
      tx = clamp(bx - dir * 80, -stadium.fieldWidth * .72, stadium.fieldWidth * .72);
      ty = by > 0 ? -stadium.fieldHeight * .34 : stadium.fieldHeight * .34;
    } else if (role === 'attacker' && closer && goalDistance < stadium.fieldWidth * .75) {
      tx = dir * stadium.fieldWidth * .12; ty = -by * .4;
    } else {
      const gy = clamp(-by * .35, -stadium.goalHalfHeight * .55, stadium.goalHalfHeight * .55);
      const gx = goalX - bx, dy = gy - by, len = Math.hypot(gx, dy) || 1;
      if ((bot.x - bx) * dir > 6 && Math.abs(bot.y - by) < 42) {
        tx = bx - dir * 44; ty = by + (bot.y >= by ? 48 : -48);
      } else {
        const offset = distance > 55 ? bot.radius + ball.radius + 14 : 6;
        tx = bx - gx / len * offset; ty = by - dy / len * offset;
      }
    }
  }
  tx = clamp(tx, -stadium.fieldWidth + bot.radius, stadium.fieldWidth - bot.radius);
  ty = clamp(ty, -stadium.fieldHeight + bot.radius, stadium.fieldHeight - bot.radius);
  // Deterministic response gaps make the levels meaningfully different without speed cheats.
  if ((tick + index * 7) % 18 < tune.duty) {
    if (tx - bot.x > tune.deadzone) input.right = true;
    else if (tx - bot.x < -tune.deadzone) input.left = true;
    if (ty - bot.y > tune.deadzone) input.down = true;
    else if (ty - bot.y < -tune.deadzone) input.up = true;
  }
  if (!kickoffBlocked && distance > .001 && distance <= bot.radius + ball.radius + 5) {
    const kx = (ball.x - bot.x) / distance, ky = (ball.y - bot.y) / distance;
    const gx = goalX - ball.x, gy = -ball.y * .4, len = Math.hypot(gx, gy) || 1;
    const safeClear = (role === 'keeper' || role === 'defender') && kx * dir > .25;
    const goodShot = kx * gx / len + ky * gy / len >= tune.kickAlignCos;
    input.kick = (safeClear || goodShot) && !bot.kickConsumed && (tick + index) % tune.cadence === 0;
  }
  return input;
}
