import { computeBotInput } from "./botAi";
import { createDefaultSettings, getGoalLineX, STADIUMS } from "./stadiums";
import {
  COLLISION_MASK,
  HaxBallEntity,
  HaxGoalBanner,
  HaxInputState,
  HaxMatchSettings,
  HaxMatchSnapshot,
  HaxPlayerEntity,
  HaxSegment,
  HaxSimEvent,
  HaxStadium,
  MatchPhase,
  TeamId,
} from "./types";

export const FIXED_DT = 1 / 60;
const GOAL_CELEBRATION_SEC = 4.9; // 850ms announcement + 750ms readable wipe + 3s replay + network margin
const PAUSE_RESUME_COUNTDOWN_SEC = 3.0;
const EMPTY_INPUT: HaxInputState = { up: false, down: false, left: false, right: false, kick: false };

export class HaxBallSimulation {
  public settings: HaxMatchSettings;
  public stadium: HaxStadium;
  public tick = 0;
  public phase: MatchPhase = "lobby";
  public paused = false;
  public pauseCountdown = 0;
  public elapsedSec = 0;
  public overtime = false;
  public scoreRed = 0;
  public scoreBlue = 0;
  public kickoffTeam: "red" | "blue" = "red";
  public goalTimer = 0;
  public goalBanner: HaxGoalBanner | null = null;
  public winner: "red" | "blue" | "draw" | null = null;

  public ball: HaxBallEntity;
  public players = new Map<string, HaxPlayerEntity>();
  public inputs = new Map<string, HaxInputState>();

  public stats = {
    redPossessionTicks: 0,
    bluePossessionTicks: 0,
    redShots: 0,
    blueShots: 0,
  };

  constructor(initialSettings?: Partial<HaxMatchSettings>) {
    this.settings = { ...createDefaultSettings(), ...initialSettings };
    this.stadium = STADIUMS[this.settings.stadium] || STADIUMS.classic;
    this.ball = this.createInitialBall();
  }

  private createInitialBall(): HaxBallEntity {
    return {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: this.stadium.ballRadius,
      spin: 0,
      lastTouchId: null,
      lastTouchTeam: null,
      prevTouchId: null,
      prevTouchTeam: null,
    };
  }

  public applySettings(next: HaxMatchSettings): void {
    const stadiumChanged = next.stadium !== this.settings.stadium;
    this.settings = next;
    this.stadium = STADIUMS[next.stadium] || STADIUMS.classic;
    this.ball.radius = this.stadium.ballRadius;
    for (const p of this.players.values()) {
      p.radius = this.stadium.playerRadius;
      if (p.isBot) p.botRole = next.botRoles?.[p.id] || "general";
    }
    if (stadiumChanged && this.phase !== "lobby") {
      this.resetPositionsForKickoff(this.kickoffTeam);
    }
  }

  public addPlayer(player: {
    id: string;
    userId: number;
    username: string;
    avatar?: string;
    team: TeamId;
    isBot?: boolean;
    botRole?: "general" | "keeper" | "defender" | "attacker";
    botDifficulty?: "easy" | "normal" | "pro" | "kapstreme";
    isHost?: boolean;
    isAdmin?: boolean;
  }): HaxPlayerEntity {
    const entity: HaxPlayerEntity = {
      id: player.id,
      userId: player.userId,
      username: player.username,
      avatar: (player.avatar || "").slice(0, 2),
      team: player.team,
      isBot: Boolean(player.isBot),
      botRole: player.isBot ? player.botRole || this.settings.botRoles?.[player.id] || "general" : undefined,
      botDifficulty: player.isBot ? player.botDifficulty : undefined,
      isHost: Boolean(player.isHost),
      isAdmin: Boolean(player.isAdmin),
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: this.stadium.playerRadius,
      kickHeld: false,
      kickConsumed: false,
      kickFlash: 0,
      goals: 0,
      assists: 0,
      touches: 0,
      shots: 0,
      shotsOnTarget: 0,
      chancesCreated: 0,
      ping: 0,
    };
    this.players.set(entity.id, entity);
    this.inputs.set(entity.id, { ...EMPTY_INPUT });
    if (entity.team !== "spectator") {
      this.positionSinglePlayer(entity);
    }
    return entity;
  }

  public removePlayer(id: string): void {
    this.players.delete(id);
    this.inputs.delete(id);
  }

  public setPlayerTeam(id: string, team: TeamId): boolean {
    const p = this.players.get(id);
    if (!p) return false;
    p.team = team;
    p.vx = 0;
    p.vy = 0;
    p.kickHeld = false;
    p.kickConsumed = false;
    if (team !== "spectator") {
      this.positionSinglePlayer(p);
    }
    return true;
  }

  public setInput(id: string, input: Partial<HaxInputState>): void {
    const prev = this.inputs.get(id) || { ...EMPTY_INPUT };
    this.inputs.set(id, {
      up: Boolean(input.up),
      down: Boolean(input.down),
      left: Boolean(input.left),
      right: Boolean(input.right),
      kick: Boolean(input.kick),
    });
    if (!input.kick) {
      const p = this.players.get(id);
      if (p) p.kickConsumed = false;
    }
    void prev;
  }

  public syncBots(): void {
    // Preserve stable bot identities, positions and statistics when editing the roster.
    const targetBots = Math.max(0, Math.min(6, this.settings.botCount));
    const wanted = new Set(Array.from({ length: targetBots }, (_, i) => `bot_${i + 1}`));
    for (const [id, p] of this.players) if (p.isBot && !wanted.has(id)) this.removePlayer(id);

    const botNames = ["KapsBot", "PeleBot", "Maestro", "Duvar", "Sniper", "Kaptan"];
    for (let i = 0; i < targetBots; i++) {
      if (this.players.has(`bot_${i + 1}`)) continue;
      let redCount = 0;
      let blueCount = 0;
      for (const p of this.players.values()) {
        if (p.team === "red") redCount++;
        else if (p.team === "blue") blueCount++;
      }
      // Put bots on whichever team has fewer players (prefer blue first when tied and human is red)
      const team: "red" | "blue" = blueCount <= redCount ? "blue" : "red";
      const id = `bot_${i + 1}`;
      this.addPlayer({
        id,
        userId: -(i + 1),
        username: `${botNames[i % botNames.length]} (Bot)`,
        avatar: String(i + 1),
        team,
        isBot: true,
        isHost: false,
        isAdmin: false,
      });
    }
  }

  public startMatch(): HaxSimEvent[] {
    this.tick = 0;
    this.elapsedSec = 0;
    this.overtime = false;
    this.scoreRed = 0;
    this.scoreBlue = 0;
    this.winner = null;
    this.goalBanner = null;
    this.goalTimer = 0;
    this.paused = false;
    this.pauseCountdown = 0;
    this.stats = {
      redPossessionTicks: 0,
      bluePossessionTicks: 0,
      redShots: 0,
      blueShots: 0,
    };

    for (const p of this.players.values()) {
      p.goals = 0;
      p.assists = 0;
      p.touches = 0;
      p.shots = 0;
      p.shotsOnTarget = 0;
      p.chancesCreated = 0;
      p.kickHeld = false;
      p.kickConsumed = false;
      p.kickFlash = 0;
    }

    this.kickoffTeam = "red";
    this.resetPositionsForKickoff("red");
    return [{ type: "whistle" }];
  }

  public stopMatch(): void {
    this.phase = "lobby";
    this.paused = false;
    this.pauseCountdown = 0;
    this.goalBanner = null;
    this.goalTimer = 0;
    this.winner = null;
    this.overtime = false;
    this.resetBall();
  }

  public setPaused(paused: boolean): void {
    if (this.phase === "lobby" || this.phase === "match_over") return;
    if (paused) {
      this.paused = true;
      this.pauseCountdown = 0;
    } else if (this.paused) {
      // Authentic HaxBall 3-second unpause countdown (or instant if already unpaused)
      this.pauseCountdown = PAUSE_RESUME_COUNTDOWN_SEC;
    }
  }

  public resumeImmediately(): void {
    this.paused = false;
    this.pauseCountdown = 0;
  }

  private resetBall(): void {
    this.ball.x = 0;
    this.ball.y = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.spin = 0;
    this.ball.lastTouchId = null;
    this.ball.lastTouchTeam = null;
    this.ball.prevTouchId = null;
    this.ball.prevTouchTeam = null;
  }

  private positionSinglePlayer(p: HaxPlayerEntity): void {
    if (p.team === "spectator") return;
    const teamPlayers = Array.from(this.players.values()).filter((pl) => pl.team === p.team);
    const idx = Math.max(0, teamPlayers.findIndex((pl) => pl.id === p.id));
    const count = Math.max(1, teamPlayers.length);
    const side = p.team === "red" ? -1 : 1;
    const baseX = side * Math.min(this.stadium.fieldWidth * 0.45, Math.max(125, this.stadium.centerCircleRadius + 48));
    const spreadY = Math.min(this.stadium.fieldHeight * 0.65, 58 * (count - 1));
    const y = count === 1 ? 0 : -spreadY / 2 + (spreadY / (count - 1)) * idx;
    p.x = p.isBot && p.botRole === 'keeper' ? side * (getGoalLineX(this.stadium) - (this.stadium.behindGoalPlayable ? 60 : 26)) : baseX;
    p.y = p.isBot && p.botRole === 'keeper' ? 0 : y;
    p.vx = 0;
    p.vy = 0;
  }

  public resetPositionsForKickoff(team: "red" | "blue"): void {
    this.kickoffTeam = team;
    this.phase = "kickoff";
    this.goalTimer = 0;
    this.goalBanner = null;
    this.resetBall();

    const redPlayers = Array.from(this.players.values()).filter((p) => p.team === "red");
    const bluePlayers = Array.from(this.players.values()).filter((p) => p.team === "blue");

    const placeTeam = (list: HaxPlayerEntity[], side: -1 | 1) => {
      const count = list.length;
      const baseX = side * Math.min(this.stadium.fieldWidth * 0.45, Math.max(125, this.stadium.centerCircleRadius + 48));
      const maxSpan = this.stadium.fieldHeight * 1.15;
      const step = count > 1 ? Math.min(62, maxSpan / (count - 1)) : 0;
      const startY = -((count - 1) * step) / 2;

      list.forEach((p, i) => {
        p.x = baseX - side * (i % 2 === 1 && count > 2 ? 42 : 0);
        p.y = startY + i * step;
        if (p.isBot && p.botRole === 'keeper') {
          const keepers = list.filter(pl => pl.isBot && pl.botRole === 'keeper');
          p.x = side * (getGoalLineX(this.stadium) - (this.stadium.behindGoalPlayable ? 60 : 26));
          p.y = (keepers.indexOf(p) - (keepers.length - 1) / 2) * Math.min(p.radius * 2 + 2, this.stadium.goalHalfHeight / Math.max(1, keepers.length));
        } else if (p.isBot && p.botRole === 'defender') {
          p.x = side * this.stadium.fieldWidth * .65;
        }
        p.vx = 0;
        p.vy = 0;
        p.kickHeld = false;
        p.kickConsumed = false;
        p.kickFlash = 0;
      });
    };

    placeTeam(redPlayers, -1);
    placeTeam(bluePlayers, 1);
  }

  public step(): HaxSimEvent[] {
    const events: HaxSimEvent[] = [];
    if (this.phase === "lobby" || this.phase === "match_over") return events;

    if (this.paused) {
      if (this.pauseCountdown > 0) {
        this.pauseCountdown = Math.max(0, this.pauseCountdown - FIXED_DT);
        if (this.pauseCountdown === 0) {
          this.paused = false;
          events.push({ type: "whistle" });
        }
      }
      return events;
    }

    this.tick++;

    // Handle post-goal celebration countdown (physics keep rolling in subtle slow-mo for net satisfaction!)
    if (this.phase === "goal_scored") {
      this.goalTimer -= FIXED_DT;
      this.stepPhysics(events, 0.35);
      if (this.goalTimer <= 0) {
        // Check win conditions after celebration finishes
        const reachedLimit =
          this.settings.scoreLimit > 0 &&
          (this.scoreRed >= this.settings.scoreLimit || this.scoreBlue >= this.settings.scoreLimit);
        if (reachedLimit || this.overtime) {
          this.phase = "match_over";
          this.winner =
            this.scoreRed > this.scoreBlue ? "red" : this.scoreBlue > this.scoreRed ? "blue" : "draw";
          events.push({ type: "match_over" });
          return events;
        }
        const concedingTeam: "red" | "blue" =
          this.goalBanner?.scoringTeam === "red" ? "blue" : "red";
        this.resetPositionsForKickoff(concedingTeam);
        events.push({ type: "whistle" });
      }
      return events;
    }

    // Advance match clock during active play (and kickoff)
    if (this.phase === "playing") {
      this.elapsedSec += FIXED_DT;
      if (this.settings.timeLimit > 0 && !this.overtime && this.elapsedSec >= this.settings.timeLimit) {
        if (this.scoreRed !== this.scoreBlue) {
          this.phase = "match_over";
          this.winner = this.scoreRed > this.scoreBlue ? "red" : "blue";
          events.push({ type: "match_over" });
          return events;
        } else {
          this.overtime = true;
          events.push({ type: "overtime" });
        }
      }
    }

    // Step active gameplay physics
    this.stepPhysics(events, 1.0);

    // Possession tracking
    if (this.phase === "playing") {
      if (this.ball.lastTouchTeam === "red") this.stats.redPossessionTicks++;
      else if (this.ball.lastTouchTeam === "blue") this.stats.bluePossessionTicks++;
    }

    // Check goal line crossing
    if (this.phase === "playing" || this.phase === "kickoff") {
      const gx = getGoalLineX(this.stadium);
      const inGoalY = Math.abs(this.ball.y) < this.stadium.goalHalfHeight - this.ball.radius * 0.25;

      if (inGoalY && this.ball.x < -gx - this.ball.radius * 0.85) {
        this.handleGoal("blue", events);
      } else if (inGoalY && this.ball.x > gx + this.ball.radius * 0.85) {
        this.handleGoal("red", events);
      }
    }

    return events;
  }

  private handleGoal(scoringTeam: "red" | "blue", events: HaxSimEvent[]): void {
    if (scoringTeam === "red") this.scoreRed++;
    else this.scoreBlue++;

    const lastTouchPlayer = this.ball.lastTouchId ? this.players.get(this.ball.lastTouchId) : undefined;
    const prevTouchPlayer = this.ball.prevTouchId ? this.players.get(this.ball.prevTouchId) : undefined;

    const isOwnGoal = Boolean(lastTouchPlayer && lastTouchPlayer.team !== scoringTeam);
    let scorerName = scoringTeam === "red" ? "Kırmızı Takım" : "Mavi Takım";
    let assistName: string | null = null;

    if (lastTouchPlayer) {
      scorerName = lastTouchPlayer.username;
      if (!isOwnGoal) {
        lastTouchPlayer.goals++;
        if (
          prevTouchPlayer &&
          prevTouchPlayer.id !== lastTouchPlayer.id &&
          prevTouchPlayer.team === scoringTeam
        ) {
          prevTouchPlayer.assists++;
          assistName = prevTouchPlayer.username;
        }
      }
    }

    this.phase = "goal_scored";
    this.goalTimer = GOAL_CELEBRATION_SEC;
    this.goalBanner = {
      scoringTeam,
      scorerName,
      assistName,
      isOwnGoal,
      scoredAtSec: this.elapsedSec,
    };

    events.push({
      type: "goal",
      x: this.ball.x,
      y: this.ball.y,
      team: scoringTeam,
    });
  }

  private stepPhysics(events: HaxSimEvent[], timeScale: number): void {
    const activePlayers = Array.from(this.players.values()).filter((p) => p.team !== "spectator");
    const redTeam = activePlayers.filter((p) => p.team === "red");
    const blueTeam = activePlayers.filter((p) => p.team === "blue");

    const speedMult = this.settings.playerSpeedMultiplier;
    const kickMult = this.settings.kickPowerMultiplier;
    const ballBounce = this.settings.ballBounciness;
    const isKickoff = this.phase === "kickoff";

    // 1. Apply player & bot acceleration + kick actions
    for (const p of activePlayers) {
      if (p.kickFlash > 0) p.kickFlash = Math.max(0, p.kickFlash - FIXED_DT * 4.5);

      const blockedByKickoff = isKickoff && p.team !== this.kickoffTeam;
      let inp: HaxInputState;
      if (p.isBot) {
        const mates = p.team === "red" ? redTeam : blueTeam;
        inp = computeBotInput(
          p,
          mates,
          this.ball,
          this.stadium,
          p.botDifficulty || this.settings.botDifficulty,
          this.tick,
          blockedByKickoff,
          p.team === "red" ? blueTeam : redTeam,
          this.settings.kickPowerMultiplier,
          {
            scoreRed: this.scoreRed,
            scoreBlue: this.scoreBlue,
            elapsedSec: this.elapsedSec,
            timeLimit: this.settings.timeLimit,
            scoreLimit: this.settings.scoreLimit,
            overtime: this.overtime,
            phase: this.phase,
            playerSpeedMultiplier: this.settings.playerSpeedMultiplier,
            ballBounciness: this.settings.ballBounciness,
          },
        );
        if (!inp.kick) p.kickConsumed = false;
      } else {
        inp = this.inputs.get(p.id) || EMPTY_INPUT;
      }

      p.kickHeld = inp.kick;

      let ax = 0;
      let ay = 0;
      if (inp.left) ax -= 1;
      if (inp.right) ax += 1;
      if (inp.up) ay -= 1;
      if (inp.down) ay += 1;

      if (ax !== 0 || ay !== 0) {
        const len = Math.hypot(ax, ay);
        const baseAcc = inp.kick
          ? this.stadium.playerKickingAcceleration
          : this.stadium.playerAcceleration;
        const acc = baseAcc * speedMult * timeScale;
        p.vx += (ax / len) * acc;
        p.vy += (ay / len) * acc;
      }

      // Authentic HaxBall kick: triggers once per press when ball is within kick reach
      if (inp.kick && !p.kickConsumed && !blockedByKickoff && timeScale > 0.5) {
        const dx = this.ball.x - p.x;
        const dy = this.ball.y - p.y;
        const dist = Math.hypot(dx, dy);
        const kickReach = p.radius + this.ball.radius + 4.5;
        if (dist <= kickReach && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          const strength = this.stadium.kickStrength * kickMult;
          this.ball.vx = nx * strength + p.vx * 0.15;
          this.ball.vy = ny * strength + p.vy * 0.15;
          this.ball.spin = (p.vx * ny - p.vy * nx) * 0.08;
          // Slight authentic HaxBall kickback on kicker
          p.vx -= nx * 0.35;
          p.vy -= ny * 0.35;
          p.kickConsumed = true;
          p.kickFlash = 1.0;

          // A shot travels towards the opponent goal from the attacking half.
          const direction = p.team === 'red' ? 1 : -1;
          if (this.ball.vx * direction > 0 && this.ball.x * direction >= 0) {
            p.shots = (p.shots || 0) + 1;
            const goalX = direction * getGoalLineX(this.stadium);
            const travel = (goalX - this.ball.x) / this.ball.vx;
            const projectedY = this.ball.y + this.ball.vy * travel;
            if (travel > 0 && Math.abs(projectedY) < this.stadium.goalHalfHeight) p.shotsOnTarget = (p.shotsOnTarget || 0) + 1;
            const passerId = this.ball.lastTouchId === p.id ? this.ball.prevTouchId : this.ball.lastTouchId;
            const passer = passerId ? this.players.get(passerId) : null;
            if (passer && passer.id !== p.id && passer.team === p.team) passer.chancesCreated = (passer.chancesCreated || 0) + 1;
          }
          this.registerBallTouch(p);
          if (p.team === "red") this.stats.redShots++;
          else if (p.team === "blue") this.stats.blueShots++;

          if (this.phase === "kickoff") {
            this.phase = "playing";
          }

          events.push({
            type: "kick",
            x: this.ball.x,
            y: this.ball.y,
            power: Math.min(1.5, strength / 5.4),
            team: p.team === "red" ? "red" : "blue",
          });
        }
      }
    }

    // 2. Integrate positions + damping
    const playerDamp = Math.pow(this.stadium.playerDamping, timeScale);
    for (const p of activePlayers) {
      p.x += p.vx * timeScale;
      p.y += p.vy * timeScale;
      p.vx *= playerDamp;
      p.vy *= playerDamp;
    }

    const ballDamp = Math.pow(this.stadium.ballDamping, timeScale);
    this.ball.x += this.ball.vx * timeScale;
    this.ball.y += this.ball.vy * timeScale;
    this.ball.vx *= ballDamp;
    this.ball.vy *= ballDamp;
    this.ball.spin *= 0.96;

    // 3. Disc-Disc Collisions (2 solver iterations for crisp stack stability)
    for (let iter = 0; iter < 2; iter++) {
      // Player vs Player
      for (let i = 0; i < activePlayers.length; i++) {
        for (let j = i + 1; j < activePlayers.length; j++) {
          this.resolveDiscDisc(activePlayers[i], activePlayers[j], 0.5, 0.5, this.stadium.playerBCoef);
        }
      }

      // Player vs Ball
      for (const p of activePlayers) {
        const hit = this.resolveDiscDisc(p, this.ball, 0.5, this.stadium.ballInvMass, ballBounce);
        if (hit) {
          this.registerBallTouch(p);
          if (this.phase === "kickoff") {
            this.phase = "playing";
          }
        }
      }

      // 4. Kickoff Barrier Enforcement (defending team stays in own half and outside center circle)
      if (this.phase === "kickoff") {
        for (const p of activePlayers) {
          if (p.team === this.kickoffTeam) continue;
          // Keep out of center circle
          const cDist = Math.hypot(p.x, p.y);
          const minCDist = this.stadium.centerCircleRadius + p.radius;
          if (cDist < minCDist) {
            const nx = cDist > 0.001 ? p.x / cDist : p.team === "red" ? -1 : 1;
            const ny = cDist > 0.001 ? p.y / cDist : 0;
            p.x = nx * minCDist;
            p.y = ny * minCDist;
            const vn = p.vx * nx + p.vy * ny;
            if (vn < 0) {
              p.vx -= vn * nx;
              p.vy -= vn * ny;
            }
          }
          // Keep on own side of halfway line
          if (p.team === "red" && p.x > -p.radius) {
            p.x = -p.radius;
            if (p.vx > 0) p.vx = 0;
          } else if (p.team === "blue" && p.x < p.radius) {
            p.x = p.radius;
            if (p.vx < 0) p.vx = 0;
          }
        }
      }

      // 5. Segments & Goalposts Collisions
      for (const seg of this.stadium.segments) {
        // Ball vs Segment
        if (seg.cMask & COLLISION_MASK.BALL) {
          const hitSpeed = this.resolveDiscSegment(this.ball, seg, seg.bCoef * (ballBounce / 0.5));
          if (hitSpeed > 2.2 && iter === 0) {
            events.push({ type: "wall", x: this.ball.x, y: this.ball.y, power: Math.min(1, hitSpeed / 8) });
          }
        }
        // Players vs Segment
        for (const p of activePlayers) {
          const pGroup = p.team === "red" ? COLLISION_MASK.RED : COLLISION_MASK.BLUE;
          if (seg.cMask & pGroup) {
            this.resolveDiscSegment(p, seg, seg.bCoef * 0.6);
          }
        }
      }

      // Goalposts (solid immobile circles with metallic clang!)
      for (const post of this.stadium.goalPosts) {
        const postHit = this.resolveDiscStaticCircle(
          this.ball,
          post.x,
          post.y,
          post.radius,
          Math.min(0.95, post.bCoef * (ballBounce / 0.5) + 0.15),
        );
        if (postHit > 1.2 && iter === 0) {
          events.push({ type: "post", x: post.x, y: post.y, power: Math.min(1.4, postHit / 5) });
        }
        for (const p of activePlayers) {
          this.resolveDiscStaticCircle(p, post.x, post.y, post.radius, 0.35);
        }
      }

      // 6. Outer Stadium Wall Clamping (players stay inside outer arena; ball stays inside outer arena)
      for (const p of activePlayers) {
        this.clampToOuterBounds(p, 0.25);
      }
      this.clampToOuterBounds(this.ball, ballBounce);
    }
  }

  private registerBallTouch(p: HaxPlayerEntity): void {
    if (p.team !== "red" && p.team !== "blue") return;
    p.touches++;
    if (this.ball.lastTouchId !== p.id) {
      this.ball.prevTouchId = this.ball.lastTouchId;
      this.ball.prevTouchTeam = this.ball.lastTouchTeam;
      this.ball.lastTouchId = p.id;
      this.ball.lastTouchTeam = p.team;
    }
  }

  private resolveDiscDisc(
    a: { x: number; y: number; vx: number; vy: number; radius: number },
    b: { x: number; y: number; vx: number; vy: number; radius: number },
    invMassA: number,
    invMassB: number,
    bCoef: number,
  ): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const minDist = a.radius + b.radius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq === 0) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    const totalInvMass = invMassA + invMassB;

    // Positional separation
    a.x -= nx * overlap * (invMassA / totalInvMass);
    a.y -= ny * overlap * (invMassA / totalInvMass);
    b.x += nx * overlap * (invMassB / totalInvMass);
    b.y += ny * overlap * (invMassB / totalInvMass);

    // Relative velocity along normal
    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const velAlongNormal = rvx * nx + rvy * ny;
    if (velAlongNormal > 0) return true;

    const impulse = (-(1 + bCoef) * velAlongNormal) / totalInvMass;
    a.vx -= impulse * invMassA * nx;
    a.vy -= impulse * invMassA * ny;
    b.vx += impulse * invMassB * nx;
    b.vy += impulse * invMassB * ny;
    return true;
  }

  private resolveDiscStaticCircle(
    d: { x: number; y: number; vx: number; vy: number; radius: number },
    cx: number,
    cy: number,
    cr: number,
    bCoef: number,
  ): number {
    const dx = d.x - cx;
    const dy = d.y - cy;
    const minDist = d.radius + cr;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq === 0) return 0;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    d.x += nx * overlap;
    d.y += ny * overlap;

    const vn = d.vx * nx + d.vy * ny;
    if (vn < 0) {
      d.vx -= (1 + bCoef) * vn * nx;
      d.vy -= (1 + bCoef) * vn * ny;
      return -vn;
    }
    return 0;
  }

  private resolveDiscSegment(
    d: { x: number; y: number; vx: number; vy: number; radius: number },
    seg: HaxSegment,
    bCoef: number,
  ): number {
    const abx = seg.x1 - seg.x0;
    const aby = seg.y1 - seg.y0;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 1e-6) return 0;

    let t = ((d.x - seg.x0) * abx + (d.y - seg.y0) * aby) / abLenSq;
    t = Math.max(0, Math.min(1, t));
    const closestX = seg.x0 + t * abx;
    const closestY = seg.y0 + t * aby;

    const dx = d.x - closestX;
    const dy = d.y - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq >= d.radius * d.radius || distSq === 0) return 0;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = d.radius - dist;
    d.x += nx * overlap;
    d.y += ny * overlap;

    const vn = d.vx * nx + d.vy * ny;
    if (vn < 0) {
      const clampedB = Math.max(0.05, Math.min(0.98, bCoef));
      d.vx -= (1 + clampedB) * vn * nx;
      d.vy -= (1 + clampedB) * vn * ny;
      return -vn;
    }
    return 0;
  }

  private clampToOuterBounds(
    d: { x: number; y: number; vx: number; vy: number; radius: number },
    bCoef: number,
  ): void {
    const maxX = this.stadium.width - d.radius;
    const maxY = this.stadium.height - d.radius;
    if (d.x < -maxX) {
      d.x = -maxX;
      if (d.vx < 0) d.vx = -d.vx * bCoef;
    } else if (d.x > maxX) {
      d.x = maxX;
      if (d.vx > 0) d.vx = -d.vx * bCoef;
    }
    if (d.y < -maxY) {
      d.y = -maxY;
      if (d.vy < 0) d.vy = -d.vy * bCoef;
    } else if (d.y > maxY) {
      d.y = maxY;
      if (d.vy > 0) d.vy = -d.vy * bCoef;
    }
  }

  public getSnapshot(): HaxMatchSnapshot {
    return {
      tick: this.tick,
      phase: this.phase,
      paused: this.paused,
      pauseCountdown: Number(this.pauseCountdown.toFixed(2)),
      elapsedSec: Number(this.elapsedSec.toFixed(2)),
      overtime: this.overtime,
      scoreRed: this.scoreRed,
      scoreBlue: this.scoreBlue,
      kickoffTeam: this.kickoffTeam,
      goalTimer: Number(this.goalTimer.toFixed(2)),
      goalBanner: this.goalBanner ? { ...this.goalBanner } : null,
      winner: this.winner,
      ball: {
        x: Number(this.ball.x.toFixed(2)),
        y: Number(this.ball.y.toFixed(2)),
        vx: Number(this.ball.vx.toFixed(2)),
        vy: Number(this.ball.vy.toFixed(2)),
        radius: this.ball.radius,
        spin: Number(this.ball.spin.toFixed(3)),
      },
      players: Array.from(this.players.values()).map((p) => ({
        id: p.id,
        userId: p.userId,
        username: p.username,
        avatar: p.avatar,
        team: p.team,
        isBot: p.isBot,
        botRole: p.botRole,
        isHost: p.isHost,
        isAdmin: p.isAdmin,
        x: Number(p.x.toFixed(2)),
        y: Number(p.y.toFixed(2)),
        vx: Number(p.vx.toFixed(2)),
        vy: Number(p.vy.toFixed(2)),
        radius: p.radius,
        kickHeld: p.kickHeld,
        kickFlash: Number(p.kickFlash.toFixed(2)),
        goals: p.goals,
        assists: p.assists,
        touches: p.touches,
        shots: p.shots || 0,
        shotsOnTarget: p.shotsOnTarget || 0,
        chancesCreated: p.chancesCreated || 0,
        ping: p.ping,
      })),
      stats: { ...this.stats },
    };
  }
}
