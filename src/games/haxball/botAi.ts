import { getGoalLineX } from './stadiums';
import { computeKapstremeInput } from './kapstreme';
import type { BotDifficulty, HaxBallEntity, HaxBotMatchContext, HaxInputState, HaxPlayerEntity, HaxStadium } from './types';

// All levels use exactly the same movement and kick physics as humans.
// Strength comes from anticipation, precision, decision cadence and tactical range.
export const DIFFICULTY_TUNING = {
  easy: { deadzone: 16, leadFrames: 3, kickAlignCos: .35, cadence: 6, duty: 12, rushRange: .26, raceMargin: 55, angleDepth: .08, pressureRange: .12 },
  normal: { deadzone: 9, leadFrames: 7, kickAlignCos: .55, cadence: 3, duty: 16, rushRange: .48, raceMargin: 28, angleDepth: .18, pressureRange: .28 },
  pro: { deadzone: 4, leadFrames: 12, kickAlignCos: .72, cadence: 1, duty: 18, rushRange: .7, raceMargin: 12, angleDepth: .3, pressureRange: .45 },
  kapstreme: { deadzone: 1, leadFrames: 64, kickAlignCos: .85, cadence: 1, duty: 18, rushRange: .85, raceMargin: 6, angleDepth: .35, pressureRange: .55 },
} satisfies Record<BotDifficulty, object>;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function computeBotInput(
  bot: HaxPlayerEntity, teammates: HaxPlayerEntity[], ball: HaxBallEntity,
  stadium: HaxStadium, difficulty: BotDifficulty, tick: number, kickoffBlocked: boolean,
  opponents: HaxPlayerEntity[] = [], kickPowerMultiplier = 1,
  matchContext?: HaxBotMatchContext,
): HaxInputState {
  if (difficulty === 'kapstreme') {
    return computeKapstremeInput(
      bot,
      teammates,
      ball,
      stadium,
      tick,
      kickoffBlocked,
      opponents,
      kickPowerMultiplier,
      matchContext,
    );
  }
  const input = { up: false, down: false, left: false, right: false, kick: false };
  if (bot.team !== 'red' && bot.team !== 'blue') return input;
  const tune = DIFFICULTY_TUNING[difficulty] || DIFFICULTY_TUNING.normal;
  const dir = bot.team === 'red' ? 1 : -1;
  const ownX = -dir * getGoalLineX(stadium), goalX = -ownX;
  const team = [...teammates].sort((a, b) => a.id.localeCompare(b.id));
  const index = Math.max(0, team.findIndex(p => p.id === bot.id));
  const role = bot.botRole || 'general'; // General NEVER becomes an automatic keeper.
  const distance = Math.hypot(ball.x - bot.x, ball.y - bot.y);
  const kickReach = bot.radius + ball.radius + 4.5;
  // Stop leading a ball that is already in reach: aim at the ball that can be kicked now.
  const lead = Math.min(tune.leadFrames, Math.max(0, distance - kickReach) / Math.max(2.5, Math.hypot(ball.vx, ball.vy) + 1));
  const bx = clamp(ball.x + ball.vx * lead, -stadium.fieldWidth + ball.radius, stadium.fieldWidth - ball.radius);
  const by = clamp(ball.y + ball.vy * lead, -stadium.fieldHeight + ball.radius, stadium.fieldHeight - ball.radius);
  let tx = bx, ty = by;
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
    const playerSpeed = stadium.playerAcceleration * stadium.playerDamping / (1 - stadium.playerDamping);
    const carrier = opponents.some(p => p.team !== 'spectator' &&
      Math.hypot(ball.x - p.x, ball.y - p.y) <= p.radius + ball.radius + 18 &&
      (p.x - ball.x) * dir > -p.radius * .5);
    const closeDribble = danger && carrier && Math.hypot(ball.vx, ball.vy) < playerSpeed * 1.6 &&
      distance < stadium.fieldWidth * tune.pressureRange && (ball.x - bot.x) * dir > 2 &&
      Math.abs(ball.y) < stadium.goalHalfHeight * 2;
    if (closeDribble) {
      // Challenge a ball carrier from the goal side. Losing a race to a controlled ball
      // is NOT a reason to retreat: get into tackle/clearance range and close the lane.
      const contactOffset = bot.radius + ball.radius - 2;
      const currentDepth = Math.max(bot.radius, (bot.x - ownX) * dir);
      const challengeDepth = clamp((bx - ownX) * dir - contactOffset, bot.radius, Math.max(currentDepth, stadium.fieldWidth * .48));
      // Even an already advanced keeper must hold the duel, not backpedal merely
      // because its usual roaming limit sits behind its current position.
      tx = ownX + dir * Math.max(currentDepth, challengeDepth);
      ty = by;
    } else if (rush && !onTarget) {
      tx = bx - dir * 5; ty = by;
    } else {
      // Advance along the goal-to-ball ray to reduce the shooting angle, with a recovery limit.
      // Meet a shot on the keeper's current line; do not run backwards to the goal
      // and turn a slow dribble into an uncontested finish.
      const depth = onTarget
        ? clamp((bot.x - ownX) * dir, homeDepth, Math.max(homeDepth, goalDistance - bot.radius - ball.radius))
        : homeDepth + Math.min(stadium.fieldWidth * tune.angleDepth, goalDistance * tune.angleDepth);
      tx = ownX + dir * depth;
      const fraction = clamp(depth / Math.max(homeDepth, goalDistance), 0, 1);
      const interceptY = onTarget ? ball.y + ball.vy * Math.max(0, (tx - ball.x) / ball.vx) : by * fraction;
      ty = clamp(interceptY, -maxY, maxY);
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
        // Keep contact clearance while lining up, instead of pushing the ball sideways
        // by steering through its centre before the shooting angle is ready.
        const offset = distance > 55 ? bot.radius + ball.radius + 14 : difficulty === 'pro' ? bot.radius + ball.radius + 1 : 6;
        tx = bx - gx / len * offset; ty = by - dy / len * offset;
      }
    }
  }
  tx = clamp(tx, -stadium.fieldWidth + bot.radius, stadium.fieldWidth - bot.radius);
  ty = clamp(ty, -stadium.fieldHeight + bot.radius, stadium.fieldHeight - bot.radius);
  // Fine steering at contact range prevents stopping just outside the real kick radius.
  const deadzone = difficulty === 'pro' && distance < 55 ? 2 : tune.deadzone;
  // Deterministic response gaps make the levels meaningfully different without speed cheats.
  if ((tick + index * 7) % 18 < tune.duty) {
    if (tx - bot.x > deadzone) input.right = true;
    else if (tx - bot.x < -deadzone) input.left = true;
    if (ty - bot.y > deadzone) input.down = true;
    else if (ty - bot.y < -deadzone) input.up = true;
  }
  if (!kickoffBlocked && distance > .001 && distance <= kickReach) {
    const kx = (ball.x - bot.x) / distance, ky = (ball.y - bot.y) / distance;
    const gx = goalX - ball.x, gy = -ball.y * .4, len = Math.hypot(gx, gy) || 1;
    const safeClear = (role === 'keeper' || role === 'defender') && kx * dir > .25;
    const goodShot = kx * gx / len + ky * gy / len >= tune.kickAlignCos;
    // A close acute-angle shot can hit the actual goal even if its direction is
    // far from the centre vector. Use the same launch speed and goal geometry as physics.
    const vx = kx * stadium.kickStrength * kickPowerMultiplier + bot.vx * .15;
    const vy = ky * stadium.kickStrength * kickPowerMultiplier + bot.vy * .15;
    const mouthTime = (goalX - ball.x) / vx;
    const scoreTime = (goalX + dir * ball.radius * .85 - ball.x) / vx;
    const mouthY = ball.y + vy * mouthTime, scoreY = ball.y + vy * scoreTime;
    const postRadius = Math.max(0, ...stadium.goalPosts.map(p => p.radius));
    const reachesGoal = vx * dir > .05 && scoreTime > 0 &&
      (goalX + dir * ball.radius * .85 - ball.x) * dir < vx * dir / Math.max(.001, 1 - stadium.ballDamping);
    const onGoal = reachesGoal && Math.abs(mouthY) < stadium.goalHalfHeight - ball.radius - postRadius &&
      Math.abs(scoreY) < stadium.goalHalfHeight - ball.radius * .25;
    const laneBlocked = opponents.some(p => {
      const along = (p.x - ball.x) / vx;
      if (p.team === 'spectator' || along <= 0 || along >= mouthTime) return false;
      const futureY = p.y + p.vy * Math.min(along, 18);
      return Math.abs(futureY - (ball.y + vy * along)) < p.radius + ball.radius;
    });
    const openGoal = difficulty !== 'easy' && onGoal && !laneBlocked;
    const aimedAttack = difficulty === 'pro' && (goalX - ball.x) * dir < stadium.fieldWidth ? onGoal : goodShot;
    input.kick = (openGoal || safeClear || aimedAttack) && !bot.kickConsumed && (tick + index) % tune.cadence === 0;
  }
  return input;
}
