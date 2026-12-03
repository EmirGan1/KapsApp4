import {
  BotDifficulty,
  HaxBallEntity,
  HaxInputState,
  HaxPlayerEntity,
  HaxStadium,
} from "./types";

const DIFFICULTY_TUNING: Record<
  BotDifficulty,
  {
    deadzone: number;
    leadFrames: number;
    kickAlignCos: number;
    kickChance: number;
    chaseFactor: number;
  }
> = {
  easy: {
    deadzone: 18,
    leadFrames: 3,
    kickAlignCos: 0.35,
    kickChance: 0.14,
    chaseFactor: 0.78,
  },
  normal: {
    deadzone: 11,
    leadFrames: 7,
    kickAlignCos: 0.55,
    kickChance: 0.42,
    chaseFactor: 0.92,
  },
  pro: {
    deadzone: 6,
    leadFrames: 11,
    kickAlignCos: 0.7,
    kickChance: 0.85,
    chaseFactor: 1.0,
  },
};

/**
 * Multi-role tactical HaxBall Bot AI:
 * - Goalkeeper (when team has >= 2 active players): guards goal line, tracks ball Y, clears close threats.
 * - Striker: lines up *behind* the ball along the vector toward the opponent's goal before kicking so it never own-goals.
 * - Wing / Support: holds mid-lane spacing for rebounds when teammate is already closer to the ball.
 */
export function computeBotInput(
  bot: HaxPlayerEntity,
  teammates: HaxPlayerEntity[],
  ball: HaxBallEntity,
  stadium: HaxStadium,
  difficulty: BotDifficulty,
  tick: number,
  kickoffBlocked: boolean,
): HaxInputState {
  const input: HaxInputState = { up: false, down: false, left: false, right: false, kick: false };
  if (bot.team !== "red" && bot.team !== "blue") return input;

  const tune = DIFFICULTY_TUNING[difficulty];
  const attackDir = bot.team === "red" ? 1 : -1; // Red attacks +X, Blue attacks -X
  const ownGoalX = bot.team === "red" ? -stadium.fieldWidth : stadium.fieldWidth;
  const oppGoalX = -ownGoalX;

  // Determine role based on deterministic order within teammates
  const sortedTeam = [...teammates].sort((a, b) => a.id.localeCompare(b.id));
  const myIndex = sortedTeam.findIndex((p) => p.id === bot.id);
  const role: "keeper" | "striker" | "support" =
    sortedTeam.length >= 2 && myIndex === 0
      ? "keeper"
      : sortedTeam.length >= 3 && myIndex === sortedTeam.length - 1
      ? "support"
      : "striker";

  // Predict short-term ball position
  const predBallX = Math.max(
    -stadium.fieldWidth + 10,
    Math.min(stadium.fieldWidth - 10, ball.x + ball.vx * tune.leadFrames),
  );
  const predBallY = Math.max(
    -stadium.fieldHeight + 10,
    Math.min(stadium.fieldHeight - 10, ball.y + ball.vy * tune.leadFrames),
  );

  let targetX = predBallX;
  let targetY = predBallY;

  if (kickoffBlocked) {
    // Wait cleanly on own side outside center circle
    targetX = ownGoalX * 0.42;
    targetY = role === "keeper" ? 0 : myIndex % 2 === 0 ? -48 : 48;
  } else if (role === "keeper") {
    const ballInDangerZone =
      (bot.team === "red" && predBallX < -stadium.fieldWidth * 0.25) ||
      (bot.team === "blue" && predBallX > stadium.fieldWidth * 0.25);

    const goalieHomeX = ownGoalX + attackDir * (stadium.behindGoalPlayable ? 84 : 38);
    const maxGoalY = stadium.goalHalfHeight * 0.85;
    const clampedBallY = Math.max(-maxGoalY, Math.min(maxGoalY, predBallY * 0.78));

    if (ballInDangerZone && Math.hypot(predBallX - bot.x, predBallY - bot.y) < 115) {
      // Rush out to clear
      targetX = predBallX - attackDir * 16;
      targetY = predBallY;
    } else {
      targetX = goalieHomeX;
      targetY = clampedBallY;
    }
  } else if (role === "support") {
    // Check if another striker is closer to the ball
    const myDist = Math.hypot(ball.x - bot.x, ball.y - bot.y);
    const closerTeammate = sortedTeam.some(
      (p) => p.id !== bot.id && Math.hypot(ball.x - p.x, ball.y - p.y) + 28 < myDist,
    );
    if (closerTeammate) {
      // Hold open passing lane slightly behind ball on opposite Y flank
      targetX = Math.max(
        -stadium.fieldWidth * 0.72,
        Math.min(stadium.fieldWidth * 0.72, predBallX - attackDir * 90),
      );
      targetY = predBallY > 0 ? -stadium.fieldHeight * 0.36 : stadium.fieldHeight * 0.36;
    } else {
      // Approach behind ball along attack vector
      const aimX = oppGoalX - predBallX;
      const aimY = (Math.sin(tick * 0.03) * stadium.goalHalfHeight * 0.45) - predBallY;
      const aimLen = Math.hypot(aimX, aimY) || 1;
      targetX = predBallX - (aimX / aimLen) * (bot.radius + ball.radius + 8);
      targetY = predBallY - (aimY / aimLen) * (bot.radius + ball.radius + 8);
    }
  } else {
    // Striker: align behind ball toward opponent's goal mouth
    const goalTargetY = Math.max(
      -stadium.goalHalfHeight * 0.55,
      Math.min(stadium.goalHalfHeight * 0.55, -predBallY * 0.35),
    );
    const toGoalX = oppGoalX - predBallX;
    const toGoalY = goalTargetY - predBallY;
    const toGoalLen = Math.hypot(toGoalX, toGoalY) || 1;
    const dirX = toGoalX / toGoalLen;
    const dirY = toGoalY / toGoalLen;

    // If bot is currently *in front* of the ball (between ball and opponent goal), curve around it instead of own-goaling!
    const botAheadOfBall = (bot.x - predBallX) * attackDir > 6;
    if (botAheadOfBall && Math.abs(bot.y - predBallY) < 42) {
      targetX = predBallX - attackDir * 44;
      targetY = predBallY + (bot.y >= predBallY ? 48 : -48);
    } else {
      const distToBall = Math.hypot(predBallX - bot.x, predBallY - bot.y);
      const approachOffset = distToBall > 55 ? bot.radius + ball.radius + 14 : 6;
      targetX = predBallX - dirX * approachOffset;
      targetY = predBallY - dirY * approachOffset;
    }
  }

  // Easy bots occasionally pause slightly to feel human
  if (difficulty === "easy" && (tick + myIndex * 17) % 9 === 0) {
    return input;
  }

  const dx = targetX - bot.x;
  const dy = targetY - bot.y;

  if (dx > tune.deadzone) input.right = true;
  else if (dx < -tune.deadzone) input.left = true;
  if (dy > tune.deadzone) input.down = true;
  else if (dy < -tune.deadzone) input.up = true;

  // Kick decision: only kick when within kick reach AND kick direction points safely forward (not toward own goal)
  const bdx = ball.x - bot.x;
  const bdy = ball.y - bot.y;
  const bDist = Math.hypot(bdx, bdy);
  const kickReach = bot.radius + ball.radius + 5;

  if (!kickoffBlocked && bDist <= kickReach && bDist > 0.001) {
    const kickDirX = bdx / bDist;
    const kickDirY = bdy / bDist;
    const goalDirX = oppGoalX - ball.x;
    const goalDirY = -ball.y * 0.4;
    const goalLen = Math.hypot(goalDirX, goalDirY) || 1;
    const alignment = kickDirX * (goalDirX / goalLen) + kickDirY * (goalDirY / goalLen);

    // Keeper clears any ball moving away from own goal; strikers align with opponent goal
    const safeClear = role === "keeper" && kickDirX * attackDir > 0.25;
    const goodShot = alignment >= tune.kickAlignCos;

    if ((safeClear || goodShot) && !bot.kickConsumed) {
      // Deterministic cadence gate based on difficulty so pro bots fire instantaneously
      const cadence = difficulty === "pro" ? 1 : difficulty === "normal" ? 2 : 5;
      if ((tick + myIndex) % cadence === 0) {
        input.kick = true;
      }
    }
  }

  return input;
}
