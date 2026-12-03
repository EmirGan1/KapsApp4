import { PITCH_THEMES, STADIUMS } from "./stadiums";
import {
  BallStyleId,
  HaxClientPrefs,
  HaxMatchSettings,
  HaxMatchSnapshot,
  HaxSimEvent,
  HaxStadium,
  TeamKit,
} from "./types";

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Shockwave {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  color: string;
}

const MAX_PARTICLES = 96;
const MAX_SHOCKWAVES = 16;

/**
 * High-DPI Canvas2D HaxBall pitch renderer with zero per-frame allocations in particle pools,
 * smooth camera framing/follow, kit stripes, goal net ripple, and kick feedback rings.
 */
export class HaxBallRenderer {
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private particleCursor = 0;
  private shockwaveCursor = 0;
  private camX = 0;
  private camY = 0;
  private shakeTrauma = 0;
  private netRippleLeft = 0;
  private netRippleRight = 0;
  private pitchCacheCanvas: HTMLCanvasElement | null = null;
  private pitchCacheKey = "";
  private pitchCachePad = 24;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 3,
        color: "#ffffff",
      });
    }
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      this.shockwaves.push({
        active: false,
        x: 0,
        y: 0,
        radius: 10,
        maxRadius: 34,
        life: 0,
        color: "#ffffff",
      });
    }
  }

  public ingestEvents(events: HaxSimEvent[], settings: HaxMatchSettings): void {
    for (const ev of events) {
      if (ev.type === "kick" && ev.x !== undefined && ev.y !== undefined) {
        this.spawnShockwave(ev.x, ev.y, 12, 34, "#FFFFFF");
        const count = 6;
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
          const spd = 1.1 + Math.random() * 2.0;
          this.spawnParticle(ev.x, ev.y, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.28, 2.8, "#F8FAFC");
        }
      } else if (ev.type === "post" && ev.x !== undefined && ev.y !== undefined) {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
        this.spawnShockwave(ev.x, ev.y, 10, 42, "#FDE047");
        for (let i = 0; i < 12; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.5 + Math.random() * 3.2;
          this.spawnParticle(ev.x, ev.y, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.36, 3.0, "#FACC15");
        }
      } else if (ev.type === "goal" && ev.x !== undefined && ev.y !== undefined) {
        this.shakeTrauma = 0.72;
        if (ev.x < 0) this.netRippleLeft = 1.0;
        else this.netRippleRight = 1.0;
        const kit = ev.team === "red" ? settings.redKit : settings.blueKit;
        const palette = [...kit.colors, "#FFFFFF", "#FACC15"];
        this.spawnShockwave(ev.x, ev.y, 14, 90, kit.colors[0] || "#FFFFFF");
        for (let i = 0; i < 36; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.5 + Math.random() * 5.2;
          const col = palette[i % palette.length];
          this.spawnParticle(ev.x, ev.y, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.95 + Math.random() * 0.5, 4.2, col);
        }
      }
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxLife: number,
    size: number,
    color: string,
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.size = size;
    p.color = color;
  }

  private spawnShockwave(x: number, y: number, radius: number, maxRadius: number, color: string): void {
    const s = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_SHOCKWAVES;
    s.active = true;
    s.x = x;
    s.y = y;
    s.radius = radius;
    s.maxRadius = maxRadius;
    s.life = 1;
    s.color = color;
  }

  private ensurePitchCache(
    stadium: HaxStadium,
    theme: (typeof PITCH_THEMES)[keyof typeof PITCH_THEMES],
  ): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const key = `${stadium.id}:${theme.id}`;
    if (this.pitchCacheCanvas && this.pitchCacheKey === key) {
      return this.pitchCacheCanvas;
    }
    const pad = this.pitchCachePad;
    const w = Math.ceil((stadium.width + pad) * 2);
    const h = Math.ceil((stadium.height + pad) * 2);
    const canvas = this.pitchCacheCanvas || document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const cctx = canvas.getContext("2d");
    if (!cctx) return null;
    cctx.clearRect(0, 0, w, h);
    cctx.save();
    cctx.translate(w / 2, h / 2);
    this.drawStaticPitch(cctx, stadium, theme);
    cctx.restore();
    this.pitchCacheCanvas = canvas;
    this.pitchCacheKey = key;
    return canvas;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    cssWidth: number,
    cssHeight: number,
    snapshot: HaxMatchSnapshot,
    settings: HaxMatchSettings,
    prefs: HaxClientPrefs,
    localPlayerId: string | null,
    dt: number,
  ): void {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    const stadium = STADIUMS[settings.stadium] || STADIUMS.classic;
    const theme = PITCH_THEMES[settings.pitchTheme] || PITCH_THEMES.classic_grass;

    // Update FX timers
    this.shakeTrauma = Math.max(0, this.shakeTrauma - clampedDt * 2.2);
    this.netRippleLeft = Math.max(0, this.netRippleLeft - clampedDt * 1.4);
    this.netRippleRight = Math.max(0, this.netRippleRight - clampedDt * 1.4);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= clampedDt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * (clampedDt * 60);
      p.y += p.vy * (clampedDt * 60);
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      s.life -= clampedDt * 3.8;
      if (s.life <= 0) {
        s.active = false;
      }
    }

    // Clear full canvas with outer stadium surround (single fast solid fill)
    ctx.save();
    ctx.fillStyle = theme.outerBg;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // Compute camera scale & smooth follow target
    const padX = 48;
    const padY = 82; // leave breathing room for top scoreboard
    const worldW = stadium.width * 2;
    const worldH = stadium.height * 2;
    const fitScale = Math.min((cssWidth - padX) / worldW, (cssHeight - padY) / worldH);

    let zoomFactor = 1.0;
    if (prefs.zoomMode === "1.0") zoomFactor = 1.0;
    else if (prefs.zoomMode === "1.25") zoomFactor = 1.25;
    else if (prefs.zoomMode === "1.5") zoomFactor = 1.5;
    else {
      // Auto: fit small/classic completely; gently zoom into Big/Futsal/Huge so discs remain large & legible
      zoomFactor = stadium.width >= 600 ? 1.28 : stadium.width >= 520 ? 1.12 : 1.0;
    }

    const scale = Math.max(0.45, fitScale * zoomFactor);

    // Smooth camera tracking when zoomed beyond full-fit
    const localPlayer = localPlayerId
      ? snapshot.players.find((p) => p.id === localPlayerId && p.team !== "spectator")
      : undefined;
    let targetCamX = 0;
    let targetCamY = 0;
    if (zoomFactor > 1.02) {
      if (localPlayer) {
        targetCamX = localPlayer.x * 0.62 + snapshot.ball.x * 0.38;
        targetCamY = localPlayer.y * 0.62 + snapshot.ball.y * 0.38;
      } else {
        targetCamX = snapshot.ball.x * 0.65;
        targetCamY = snapshot.ball.y * 0.65;
      }
      const viewHalfW = cssWidth / (2 * scale);
      const viewHalfH = cssHeight / (2 * scale);
      const maxCamX = Math.max(0, stadium.width + 26 - viewHalfW);
      const maxCamY = Math.max(0, stadium.height + 26 - viewHalfH);
      targetCamX = Math.max(-maxCamX, Math.min(maxCamX, targetCamX));
      targetCamY = Math.max(-maxCamY, Math.min(maxCamY, targetCamY));
    }

    const damp = 1 - Math.exp(-clampedDt * 8);
    this.camX += (targetCamX - this.camX) * damp;
    this.camY += (targetCamY - this.camY) * damp;

    const shakeMag = this.shakeTrauma * this.shakeTrauma * 7;
    const shakeX = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;

    // Transform into world coordinates (origin = center of pitch)
    ctx.translate(cssWidth * 0.5 + shakeX, cssHeight * 0.5 + 10 + shakeY);
    ctx.scale(scale, scale);
    ctx.translate(-this.camX, -this.camY);

    // 1. Blit pre-rendered static pitch surface + draw dynamic kickoff cue
    const cachedPitch = this.ensurePitchCache(stadium, theme);
    if (cachedPitch) {
      ctx.drawImage(
        cachedPitch,
        -(stadium.width + this.pitchCachePad),
        -(stadium.height + this.pitchCachePad),
      );
    } else {
      this.drawStaticPitch(ctx, stadium, theme);
    }

    if (snapshot.phase === "kickoff") {
      const koColor = snapshot.kickoffTeam === "red" ? "rgba(229,110,86,0.8)" : "rgba(86,137,229,0.8)";
      ctx.save();
      ctx.strokeStyle = koColor;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        stadium.centerCircleRadius,
        snapshot.kickoffTeam === "red" ? -Math.PI / 2 : Math.PI / 2,
        snapshot.kickoffTeam === "red" ? Math.PI / 2 : (Math.PI * 3) / 2,
      );
      ctx.stroke();
      ctx.restore();
    }

    // 2. Draw goal nets behind players/ball
    this.drawGoalNets(ctx, stadium, theme);

    // 3. Draw shockwaves & particles
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      const progress = 1 - s.life;
      const r = s.radius + (s.maxRadius - s.radius) * progress;
      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, s.life * 0.55);
      ctx.lineWidth = 2.5 * s.life;
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Draw players
    for (const p of snapshot.players) {
      if (p.team === "spectator") continue;
      const kit = p.team === "red" ? settings.redKit : settings.blueKit;
      const isLocal = p.id === localPlayerId;
      this.drawPlayerDisc(ctx, p, kit, isLocal, prefs);
    }

    // 5. Draw ball
    this.drawBall(ctx, snapshot.ball, settings.ballStyle);

    // 6. Draw goalposts on top so ball clips cleanly behind/around posts
    for (const post of stadium.goalPosts) {
      ctx.save();
      // Drop shadow
      ctx.beginPath();
      ctx.arc(post.x + 2, post.y + 3, post.radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.fill();

      // Metallic post fill
      ctx.beginPath();
      ctx.arc(post.x, post.y, post.radius, 0, Math.PI * 2);
      ctx.fillStyle = post.color;
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = "#0F172A";
      ctx.stroke();

      // Specular highlight
      ctx.beginPath();
      ctx.arc(post.x - post.radius * 0.28, post.y - post.radius * 0.28, post.radius * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.restore();
    }

    // 7. Draw off-screen ball directional indicator when zoomed in
    if (zoomFactor > 1.02) {
      const halfVisW = cssWidth / (2 * scale) - 24;
      const halfVisH = cssHeight / (2 * scale) - 36;
      const relX = snapshot.ball.x - this.camX;
      const relY = snapshot.ball.y - this.camY;
      if (Math.abs(relX) > halfVisW || Math.abs(relY) > halfVisH) {
        const ang = Math.atan2(relY, relX);
        const ix = this.camX + Math.max(-halfVisW + 14, Math.min(halfVisW - 14, relX));
        const iy = this.camY + Math.max(-halfVisH + 14, Math.min(halfVisH - 14, relY));
        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(ang);
        ctx.fillStyle = "#FACC15";
        ctx.strokeStyle = "#0F172A";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-7, -7);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawStaticPitch(
    ctx: CanvasRenderingContext2D,
    stadium: HaxStadium,
    theme: (typeof PITCH_THEMES)[keyof typeof PITCH_THEMES],
  ): void {
    const fw = stadium.fieldWidth;
    const fh = stadium.fieldHeight;
    const c = stadium.cornerRadius;

    // Outer stadium apron border
    ctx.save();
    ctx.fillStyle = theme.borderColor;
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-stadium.width, -stadium.height, stadium.width * 2, stadium.height * 2, 10);
    ctx.fill();
    ctx.stroke();

    // Inner playable pitch shape (supports beveled corners)
    const tracePitchPath = () => {
      ctx.beginPath();
      if (c > 0) {
        ctx.moveTo(-fw + c, -fh);
        ctx.lineTo(fw - c, -fh);
        ctx.lineTo(fw, -fh + c);
        ctx.lineTo(fw, fh - c);
        ctx.lineTo(fw - c, fh);
        ctx.lineTo(-fw + c, fh);
        ctx.lineTo(-fw, fh - c);
        ctx.lineTo(-fw, -fh + c);
        ctx.closePath();
      } else {
        ctx.rect(-fw, -fh, fw * 2, fh * 2);
      }
    };

    ctx.save();
    tracePitchPath();
    ctx.clip();

    // Mowed turf stripes / planks
    const stripeCount = stadium.width >= 600 ? 12 : 10;
    const stripeW = (fw * 2) / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? theme.turfA : theme.turfB;
      ctx.fillRect(-fw + i * stripeW, -fh, stripeW + 1, fh * 2);
    }

    // Optional stadium floodlight subtle sheen
    if (theme.floodlights) {
      const sheen = ctx.createRadialGradient(0, 0, 20, 0, 0, fw * 1.15);
      sheen.addColorStop(0, "rgba(255,255,255,0.06)");
      sheen.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = sheen;
      ctx.fillRect(-fw, -fh, fw * 2, fh * 2);
    }

    // Optional ice hockey blue lines
    if (theme.iceSheen || stadium.behindGoalPlayable) {
      ctx.strokeStyle = "rgba(37, 99, 235, 0.45)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-fw * 0.34, -fh);
      ctx.lineTo(-fw * 0.34, fh);
      ctx.moveTo(fw * 0.34, -fh);
      ctx.lineTo(fw * 0.34, fh);
      ctx.stroke();
    }

    // Penalty box arcs on larger pitches
    const gx = stadium.behindGoalPlayable ? fw - stadium.goalDepth - 56 : fw;
    ctx.strokeStyle = theme.lineColor;
    ctx.lineWidth = 2.6;
    if (!stadium.behindGoalPlayable) {
      const boxW = Math.min(115, fw * 0.24);
      const boxH = Math.min(fh * 0.72, stadium.goalHalfHeight * 1.65);
      ctx.strokeRect(-fw, -boxH, boxW, boxH * 2);
      ctx.strokeRect(fw - boxW, -boxH, boxW, boxH * 2);
    } else {
      // Hockey goal crease semicircles
      ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
      ctx.beginPath();
      ctx.arc(-gx, 0, stadium.goalHalfHeight * 0.72, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gx, 0, stadium.goalHalfHeight * 0.72, Math.PI / 2, (Math.PI * 3) / 2);
      ctx.fill();
      ctx.stroke();
    }

    // Halfway line
    ctx.beginPath();
    ctx.moveTo(0, -fh);
    ctx.lineTo(0, fh);
    ctx.stroke();

    // Center circle
    ctx.beginPath();
    ctx.arc(0, 0, stadium.centerCircleRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Center spot
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = theme.lineColor;
    ctx.fill();

    ctx.restore();

    // Pitch outer line stroke
    ctx.strokeStyle = theme.lineColor;
    ctx.lineWidth = 3;
    tracePitchPath();
    ctx.stroke();

    // Goal lines (subtle tinted goal mouth line)
    ctx.save();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(229,110,86,0.55)";
    ctx.beginPath();
    ctx.moveTo(-gx, -stadium.goalHalfHeight);
    ctx.lineTo(-gx, stadium.goalHalfHeight);
    ctx.stroke();

    ctx.strokeStyle = "rgba(86,137,229,0.55)";
    ctx.beginPath();
    ctx.moveTo(gx, -stadium.goalHalfHeight);
    ctx.lineTo(gx, stadium.goalHalfHeight);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private drawGoalNets(
    ctx: CanvasRenderingContext2D,
    stadium: HaxStadium,
    theme: (typeof PITCH_THEMES)[keyof typeof PITCH_THEMES],
  ): void {
    const gx = stadium.behindGoalPlayable
      ? stadium.fieldWidth - stadium.goalDepth - 56
      : stadium.fieldWidth;
    const gh = stadium.goalHalfHeight;
    const gd = stadium.goalDepth;

    const drawOneNet = (side: -1 | 1, ripple: number) => {
      const x0 = side * gx;
      const xBack = side * (gx + gd) + side * Math.sin(ripple * Math.PI * 4) * ripple * 7;

      ctx.save();
      ctx.fillStyle = theme.netFill;
      ctx.beginPath();
      ctx.moveTo(x0, -gh);
      ctx.lineTo(xBack, -gh);
      ctx.lineTo(xBack, gh);
      ctx.lineTo(x0, gh);
      ctx.closePath();
      ctx.fill();

      // Net mesh grid
      ctx.strokeStyle = theme.netColor;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.1;
      const cols = 4;
      for (let i = 1; i < cols; i++) {
        const mx = x0 + ((xBack - x0) * i) / cols;
        ctx.beginPath();
        ctx.moveTo(mx, -gh);
        ctx.lineTo(mx, gh);
        ctx.stroke();
      }
      const rows = Math.max(5, Math.round((gh * 2) / 18));
      for (let j = 1; j < rows; j++) {
        const my = -gh + ((gh * 2) * j) / rows;
        ctx.beginPath();
        ctx.moveTo(x0, my);
        ctx.lineTo(xBack, my);
        ctx.stroke();
      }

      // Outer frame of net
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = "#0F172A";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(x0, -gh);
      ctx.lineTo(xBack, -gh);
      ctx.lineTo(xBack, gh);
      ctx.lineTo(x0, gh);
      ctx.stroke();
      ctx.restore();
    };

    drawOneNet(-1, this.netRippleLeft);
    drawOneNet(1, this.netRippleRight);
  }

  private drawPlayerDisc(
    ctx: CanvasRenderingContext2D,
    p: HaxMatchSnapshot["players"][number],
    kit: TeamKit,
    isLocal: boolean,
    prefs: HaxClientPrefs,
  ): void {
    ctx.save();

    // Subtle local player soft locator ring beneath disc
    if (isLocal) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 7, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // Ground drop shadow
    ctx.beginPath();
    ctx.arc(p.x + 1.5, p.y + 3, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fill();

    // Clipped kit stripes inside circular disc
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.clip();

    const colors = kit.colors.length > 0 ? kit.colors : [p.team === "red" ? "#E56E56" : "#5689E5"];
    if (colors.length === 1) {
      ctx.fillStyle = colors[0];
      ctx.fillRect(p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
    } else {
      ctx.translate(p.x, p.y);
      ctx.rotate((kit.angle * Math.PI) / 180);
      const stripeW = (p.radius * 2) / colors.length;
      for (let i = 0; i < colors.length; i++) {
        ctx.fillStyle = colors[i];
        ctx.fillRect(-p.radius + i * stripeW, -p.radius - 2, stripeW + 1, p.radius * 2 + 4);
      }
    }
    ctx.restore();

    // Authentic HaxBall outer border: crisp dark stroke normally, glowing white when holding kick!
    const kickVisual = (p.kickHeld && prefs.showKickRing) || p.kickFlash > 0.08;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.lineWidth = kickVisual ? 3.2 : 2.2;
    ctx.strokeStyle = kickVisual ? "#FFFFFF" : "#0F172A";
    ctx.stroke();

    // Avatar / jersey number inside disc
    if (p.avatar) {
      ctx.fillStyle = kit.textColor || "#FFFFFF";
      ctx.font = `700 ${Math.round(p.radius * 0.92)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.strokeText(p.avatar, p.x, p.y + 0.5);
      ctx.fillText(p.avatar, p.x, p.y + 0.5);
    }

    // Player username beneath disc
    if (prefs.showNames) {
      const label = p.username.length > 15 ? `${p.username.slice(0, 14)}…` : p.username;
      ctx.font = `600 11px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      ctx.strokeText(label, p.x, p.y + p.radius + 5);
      ctx.fillStyle = isLocal ? "#FEF08A" : "#F8FAFC";
      ctx.fillText(label, p.x, p.y + p.radius + 5);
    }

    ctx.restore();
  }

  private drawBall(
    ctx: CanvasRenderingContext2D,
    ball: HaxMatchSnapshot["ball"],
    style: BallStyleId,
  ): void {
    ctx.save();

    // Drop shadow
    ctx.beginPath();
    ctx.arc(ball.x + 1.5, ball.y + 2.5, ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.fill();

    // Base fill by ball style
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    if (style === "golden") {
      const g = ctx.createRadialGradient(
        ball.x - ball.radius * 0.3,
        ball.y - ball.radius * 0.3,
        1,
        ball.x,
        ball.y,
        ball.radius,
      );
      g.addColorStop(0, "#FEF9C3");
      g.addColorStop(0.55, "#FACC15");
      g.addColorStop(1, "#B45309");
      ctx.fillStyle = g;
    } else if (style === "ice_puck") {
      ctx.fillStyle = "#0F172A";
    } else if (style === "fire") {
      const g = ctx.createRadialGradient(
        ball.x - ball.radius * 0.2,
        ball.y - ball.radius * 0.2,
        1,
        ball.x,
        ball.y,
        ball.radius,
      );
      g.addColorStop(0, "#FEF08A");
      g.addColorStop(0.5, "#F97316");
      g.addColorStop(1, "#DC2626");
      ctx.fillStyle = g;
    } else if (style === "futsal") {
      ctx.fillStyle = "#F8FAFC";
    } else {
      ctx.fillStyle = "#FFFFFF";
    }
    ctx.fill();

    // Subtle futsal pentagon / hockey puck ring detail
    if (style === "futsal") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#1E293B";
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (style === "ice_puck") {
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius * 0.65, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(148,163,184,0.45)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Crisp iconic HaxBall black ball outline
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = style === "ice_puck" ? "#38BDF8" : "#0F172A";
    ctx.stroke();

    ctx.restore();
  }
}
