import { sightRadius } from "../shared/orbitOptions.js";
import { gates, maps, terminal, floor, dist } from "../shared/orbit.js";
export const colors = [
  "#63ebcd",
  "#fc9668",
  "#bb98ff",
  "#ffe378",
  "#70b9ff",
  "#ff7497",
  "#bada65",
  "#ffbded",
  "#8de2ff",
  "#ee7550",
  "#47ccb4",
  "#ece8ff",
  "#989af9",
  "#e5a964",
  "#89d393",
  "#ff503f",
];
export function scene(canvas, read) {
  const c = canvas.getContext("2d"),
    poses = new Map();
  let frame,
    prev = 0,
    x,
    y,
    last;
  function rect(x, y, w, h, color, r = 3) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function oval(x, y, w, h, color) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    c.fill();
  }
  function line(x, y, u, v, color, w = 2) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  function label(s, x, y, color = "#e8faff", size = 13) {
    c.font = "bold " + size + "px system-ui";
    c.textAlign = "center";
    c.fillStyle = color;
    c.fillText(s, x, y);
  }
  function glow(x, y, r, color) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    oval(x, y, r, r, g);
  }
  function human(p, t, r) {
    const a = poses.get(p.id),
      col = colors[p.i],
      k = Math.sin(a.stride) * a.blend,
      back = a.dy < -0.4,
      front = Math.abs(a.dx) < 0.1,
      win = r.phase === "end" && p.spy === r.wonSpy,
      lose = r.phase === "end" && !win,
      tablet = p.self && r.tablet,
      using = tablet || p.work;
    c.save();
    c.translate(a.x, a.y);
    if (p.dead) c.globalAlpha = 0.48;
    if (p.travel != null) {
      const z = Math.min(1, Math.abs(r.time - p.travel - 0.4) * 2.5);
      glow(0, 0, 42, "#45f7ec99");
      c.scale(z, z);
    }
    if (r.effects && a.blend > 0.2)
      for (let j = 0; j < 5; j++) {
        const age = (t * 1.7 + j * 0.2) % 1;
        oval(
          -a.dx * age * 48 + Math.sin(j * 11) * 6,
          -a.dy * age * 48 + 6 - age * 7,
          2 + age * 2,
          2,
          r.map
            ? "rgba(247,185,126," + 0.45 * (1 - age) + ")"
            : "rgba(174,218,254," + 0.22 * (1 - age) + ")",
        );
      }
    if (win) c.translate(0, -14 * Math.abs(Math.sin(6 * t)));
    if (lose) c.translate(0, 6);
    if (r.alert && r.effects)
      glow(
        0,
        -28,
        44,
        "rgba(255,86,60," + (0.17 + 0.13 * Math.sin(9 * t)) + ")",
      );

    oval(0, 6, 20, 7, "#0007");
    if (p.self) oval(0, 6, 16, 4, col);
    c.scale(a.dir, 1);
    c.rotate(
      0.075 * a.blend + 0.026 * Math.sin(2 * t + p.i) + (lose ? -0.16 : 0),
    );
    for (const s of [-1, 1]) {
      const foot = s * 5 + s * k * 9 * Math.abs(a.dx),
        fy =
          s * k * 7 * a.dy - Math.max(0, Math.cos(a.stride) * s) * a.blend * 5;
      line(s * 5, -16, foot, fy, "#121e33", 9);
      rect(foot - 4, fy - 4, 11, 7, p.outfit % 2 ? "#976345" : "#263b53");
      rect(foot - 4, fy - 8, 8, 3, col);
    }
    c.translate(0, -Math.abs(k) * 3 + Math.sin(t * 3 + p.i));
    rect(-15, -37, 16, 23, "#101b30", 6);
    rect(-16, -33, 5, 14, col);
    rect(-11, -37, 23, 24, "#122238", 7);
    rect(-10, -36, 21, 17, col, 6);
    if (p.outfit === 4 || p.outfit === 6) rect(-19, -38, 10, 24, "#865738", 4);
    if (p.outfit === 5) rect(-11, -35, 22, 18, "#975831", 4);
    if (p.outfit % 2) line(-9, -35, 9, -20, "#fff", 3);
    rect(-6, -30, 14, 9, "#22314a");
    rect(2, -28, 4, 2, "white");
    for (const s of [-1, 1]) {
      const operate = using && s === 1,
        reach = operate ? 18 + 4 * Math.cos(t * 11) : s * 13 - s * k * 7;
      const wrist =
        p.wave > r.time && s > 0
          ? -50 + 5 * Math.sin(12 * t)
          : win
            ? -49 + 4 * Math.cos(t * 9 + s)
            : operate
              ? -31 + Math.sin(t * 9) * 4
              : r.alert && !using && s < 0
                ? -43
                : -18 - Math.abs(k) * 4;
      line(s * 11, -32, reach, wrist, "#273550", 8);
      oval(s * 10, -33, 5, 5, col);
      oval(reach, wrist, 4, 4, p.outfit === 7 ? "#ffc456" : "#94aac4");
      if (operate && p.work === "repair") {
        line(reach, wrist, reach + 7, wrist - 9, "#e5edf7", 3);
        glow(reach + 7, wrist - 9, 8 + 5 * Math.sin(t * 17), "#ffba47");
      }
    }
    if (tablet || p.work === "work") {
      rect(12, -39, 15, 20, "#0d1c39");
      rect(14, -37, 11, 15, "#49cfca");
    }
    c.translate(front ? -2 : 0, a.dy * 2 + Math.abs(k) * 1.6);
    const skin = ["#efb187", "#ab6447", "#ffcfaa", "#77483e"][p.look % 4];
    oval(1, -45, 13, 14, "#10192c");
    oval(3, -44, 10, 11, skin);
    oval(-1, -52, 12, 7, ["#302635", "#713f37", "#152033"][p.look % 3]);
    if (p.look % 2) oval(-8, -57, 6, 6, "#302635");
    oval(-6, -45, 5, 7, "#14233c");
    oval(-6, -45, 3, 4, col);
    if (back) {
      oval(1, -46, 11, 10, "#302635");
      line(-7, -46, 10, -46, col, 3);
    } else {
      for (const i of front ? [-2, 7] : [3, 10])
        oval(i, -44, 1.35, lose ? 0.5 : 2, "#271f2b");
      line(front ? 1 : 5, -39, front ? 5 : 8, -39, "#804139", 1);
    }
    if (p.outfit === 2 || p.outfit === 6) {
      oval(1, -46, 15, 16, "#95edff44");
      rect(-12, -60, 26, 6, col);
      line(-8, -55, -3, -53, "white");
    }
    if (p.outfit === 1 || p.outfit === 3) rect(-3, -48, 16, 7, "#19304c");
    label(String(p.i + 1), 1, -23, "#fff", 7);
    c.restore();
    label(p.name.slice(0, 18), a.x, a.y - 68, p.spy ? "#ff8493" : col);
  }
  function shuttle(u, v, t, scale) {
    c.save();
    c.translate(u, v);
    c.scale(scale, scale);
    for (const side of [-1, 1]) {
      line(-40, side * 17, -90, side * 65, "#889ab9", 19);
      rect(-108, side * 52 - 12, 94, 24, "#465b79", 10);
      rect(-102, side * 52 - 9, 78, 8, "#bccde2", 6);
      glow(-110, side * 52, 38 + 5 * Math.sin(5 * t), "#47e3ef");
      rect(-105, side * 52 - 8, 6, 16, "#8cf9ff");
    }
    oval(0, 0, 115, 37, "#8194ad");
    oval(8, -6, 104, 28, "#e0e2d3");
    rect(-50, -26, 70, 48, "#253951", 10);
    for (const side of [-1, 1])
      rect(
        -50,
        side < 0 ? -26 - 8 * Math.sin(t) : 4 + 8 * Math.sin(t),
        70,
        20,
        "#69859e",
      );
    oval(71, -7, 26, 19, "#173754");
    oval(76, -13, 14, 6, "#64cbda");
    label("K  /  07", -12, 6, "white", 12);
    c.restore();
  }
  function title(t) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    rect(0, 0, w, h, "#060e20");
    glow(w * 0.78, h * 0.15, 540, "#724592ab");
    for (let i = 0; i < 280; i++)
      oval(
        (i * 177 + t * 6) % w,
        (i * i * 43) % h,
        i % 4 === 0 ? 1.6 : 1,
        1,
        "#ffffff9a",
      );
    const radius = Math.min(w * 0.32, h * 0.45);
    glow(w * 0.86, h * 0.18, radius * 1.16, "#ffaf76");
    const g = c.createRadialGradient(
      w * 0.77,
      h * 0.05,
      0,
      w * 0.86,
      h * 0.18,
      radius,
    );
    g.addColorStop(0, "#ffa164");
    g.addColorStop(1, "#412342");
    oval(w * 0.86, h * 0.18, radius, radius, g);
    shuttle(w * 0.19, h * 0.38 + 9 * Math.sin(t), t, Math.min(1.7, w / 760));
  }
  function draw(ms) {
    frame = requestAnimationFrame(draw);
    const r = read();
    if (!r) return title(ms / 1000);
    const t = ms / 1000,
      dt = Math.min(0.1, t - prev);
    prev = t;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = Math.min(devicePixelRatio, 1.75);
    if (!w || !h) return;
    if (
      canvas.width !== Math.round(w * d) ||
      canvas.height !== Math.round(h * d)
    ) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    const key = r.code + r.round + r.phase;
    if (last !== key) {
      poses.clear();
      x = undefined;
      last = key;
    }
    const ps = r.ps.filter((p) => p.x != null);
    for (const p of ps) {
      const a = poses.get(p.id) || {
        x: p.x,
        y: p.y,
        dir: 1,
        dx: 1,
        dy: 0,
        stride: 0,
        blend: 0,
      };
      const f = dist(a, p) > 100 ? 1 : 1 - Math.exp(-dt * 21);
      const d = dist(a, p);
      if (d > 2 && d < 100) {
        const angle =
          (Math.round((Math.atan2(p.y - a.y, p.x - a.x) * 4) / Math.PI) *
            Math.PI) /
          4;
        a.dx = Math.cos(angle);
        a.dy = Math.sin(angle);
        a.stride += (d * f) / 13;
      }
      a.blend +=
        (Math.min(1.35, d > 100 ? 0 : (d * f) / (dt * 140 || 1)) - a.blend) *
        (1 - Math.exp(-dt * 12));

      if (Math.abs(p.x - a.x) > 2) a.dir = Math.sign(p.x - a.x);
      a.x += (p.x - a.x) * f;
      a.y += (p.y - a.y) * f;
      poses.set(p.id, a);
    }
    const me = r.phase === "end" ? { x: 0, y: 0 } : poses.get(r.id);
    if (!me) return;
    const f =
      x == null || Math.hypot(x - me.x, y - me.y) > 400
        ? 1
        : 1 - Math.exp(-dt * 10);
    x = (x ?? me.x) * (1 - f) + me.x * f;
    y = (y ?? me.y) * (1 - f) + me.y * f;
    const zoom = Math.max(0.69, Math.min(1.28, Math.min(w / 720, h / 510)));
    c.setTransform(d, 0, 0, d, 0, 0);
    const outdoor = r.map === 1,
      accent = outdoor ? "#fdb875" : "#61e9dc";
    rect(0, 0, w, h, outdoor ? "#38263e" : "#070e21", 0);
    glow(w * 0.7 - x * 0.04, h * 0.2, 520, outdoor ? "#fa81525c" : "#505dd052");
    if (r.effects)
      for (let i = 0; i < 340; i++) {
        const u =
            (((i * 137.31 - x * 0.24 + t * (outdoor ? 18 : 0)) % w) + w) % w,
          v = (((i * i * 73.19 - y * 0.24) % h) + h) % h;
        oval(u, v, outdoor ? 3 : 1, 1, "#ffeecd66");
      }
    c.translate(w / 2, h / 2);
    c.scale(zoom, zoom);
    c.translate(-x, -y);
    const { nodes, edges } = maps[r.map];
    const lobby = r.phase === "lobby";
    if (lobby) {
      rect(-360, -230, 720, 460, "#405771", 50);
      rect(-345, -210, 690, 420, "#19283f", 35);
      for (let i = -300; i <= 300; i += 60) line(i, -196, i, 190, "#314259");
      for (let i = -180; i <= 180; i += 60) line(-328, i, 328, i, "#314259");
      for (let i = -2; i <= 2; i++) {
        rect(i * 118 - 52, -205, 104, 54, "#090f23", 9);
        oval(i * 118, -174, 20, 22, "#253e65");
        line(i * 118 - 36, -145, i * 118 + 36, -145, accent, 4);
      }
      shuttle(0, -137, t, 0.76);
      for (const sign of [-1, 1]) {
        rect(sign * 240 - 36, -28, 72, 56, "#0f192b", 8);
        rect(sign * 240 - 33, -25, 66, 5, sign === 1 ? "#68dacc" : "#feac72");
        label(sign === 1 ? "AYAR" : "TULUM", sign * 240, 6, "#c6fcef", 12);
      }
      label("D E E P   /   O R B I T", 0, 113, "#587999", 29);
      label("KALKIŞ GÜVERTESİ    •    " + r.code, 0, 144, accent);
    } else {
      if (outdoor) {
        for (let i = 0; i < 220; i++) {
          const u = ((i * 571) % 2800) - 310,
            v = ((i * i * 431) % 1583) - 340;
          if (
            Math.abs(u - x) > w / zoom / 2 + 100 ||
            Math.abs(v - y) > h / zoom / 2 + 100
          )
            continue;
          const size = 4 + (i % 22);
          oval(u + size / 2, v + 6, size * 1.5, size * 0.7, "#160d2399");
          oval(u, v, size, size * 0.72, "#613747");
          oval(u - 2, v - size * 0.28, size * 0.82, size * 0.38, "#a45847");
          if (i % 7 === 0) {
            glow(u, v, 65, "#e385ef66");
            for (let j = -1; j <= 1; j++) {
              const a = u + j * 12,
                b = v - 36 + 15 * Math.abs(j);
              line(a, v, a, b, "#9363bf", 12);
              line(a - 3, v - 4, a - 3, b, "#ebb1ff", 4);
            }
          }
        }
      }
      for (const [a, b] of edges) {
        line(a.x, a.y, b.x, b.y, "#0b1222", 126);
        line(a.x, a.y, b.x, b.y, accent, 111);
        line(a.x, a.y, b.x, b.y, outdoor ? "#80534f" : "#24394b", 106);
        if (outdoor) {
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          for (let j = 1; j < 12; j++)
            for (const side of [-1, 1]) {
              const u =
                  a.x + ((b.x - a.x) * j) / 12 - side * 47 * Math.sin(ang),
                v = a.y + ((b.y - a.y) * j) / 12 + side * 47 * Math.cos(ang);
              oval(u, v, 6, 6, "#432d39");
              oval(u, v - 5, 4, 4, "#ffe99f");
              glow(u, v - 5, 17, "#fba75099");
            }
        }
        c.setLineDash([10, 19]);
        line(a.x, a.y, b.x, b.y, "#ffffff2a", 4);
        c.setLineDash([]);
      }
      if (r.alert === 5)
        for (const g of gates(r)) {
          rect(g.x - 44, g.y - 44, 88, 88, "#402238", 15);
          for (let k = -3; k <= 3; k++)
            line(g.x - 31, g.y + k * 11, g.x + 31, g.y + k * 11, "#fa795e", 5);
        }
      for (const n of nodes) {
        if (
          Math.abs(n.x - x) > w / zoom / 2 + 200 ||
          Math.abs(n.y - y) > h / zoom / 2 + 180
        )
          continue;
        c.save();
        c.translate(n.x, n.y);
        const col = colors[n.i],
          active =
            (r.alert && r.repairs.includes(n.i)) ||
            (!r.alert && r.tasks.includes(n.i));
        if (outdoor) {
          oval(0, 8, 201, 164, "#26163788");
          oval(0, 0, 183, 152, "#724953");
        }
        rect(-161, -133, 322, 270, "#0a1423", 22);
        rect(-157, -130, 314, 256, outdoor ? "#604149" : "#243449", 17);
        for (let i = -3; i <= 3; i++)
          for (let j = -2; j <= 2; j++)
            rect(
              i * 44 - 21,
              j * 47 - 22,
              42,
              45,
              outdoor ? "#926154" : "#30445a",
              4,
            );
        for (const s of [-1, 1]) {
          line(s * 57, 0, s * 134, 0, "#ffffff24", 2);
          for (let j = 0; j < 3; j++)
            line(s * (125 - j * 8), -20, s * (125 - j * 8), 20, "#ffcf7c50", 3);
          for (const k of [-1, 1]) {
            const u = s * 126,
              v = k * 79;
            rect(u - 15, v - 17, 30, 34, "#0d192b", 5);
            for (let a = -2; a <= 2; a++)
              line(u - 10, v + a * 5, u + 10, v + a * 5, "#546577", 3);
          }
        }
        for (const s of [-1, 1])
          for (const b of [-1, 1]) {
            rect(s * 112 - 40, b * 115 - 9, 80, 18, "#15263b");
            rect(s * 112 - 27, b * 115 - 3, 54, 4, col);
            rect(s * 151 - 6, b * 91 - 23, 12, 46, "#162339");
          }
        glow(-76, -54, 116, col + "55");
        label(String(n.i + 1).padStart(2, "0"), -91, 74, "#ffffff36", 40);
        if (r.alert)
          glow(
            0,
            -92,
            115,
            "rgba(255,55,44," + (0.25 + 0.2 * Math.sin(t * 5)) + ")",
          );
        label(n.name, 0, 98, "#fffe", 14);
        // Illustrated equipment recessed along the north wall.
        for (let j = 0; j < 3; j++) {
          const u = -116 + 35 * j;
          rect(u - 15, -105, 32, 33, "#14233b", 7);
          if (n.i % 5 === 1) {
            for (let a = -1; a < 2; a++)
              oval(u + a * 6, -94 + Math.cos(t + a) * 2, 5, 12, "#65c696");
          } else if (n.i % 5 === 2) {
            oval(u, -90, 13, 13, "#59738b");
            oval(u, -90, 9, 9, col);
            oval(u, -90, 6, 6, "#142538");
            line(u, -90, u + 10 * Math.cos(t), -90 + 10 * Math.sin(t), "white");
          } else if (n.i % 5 === 3) {
            rect(u - 12, -104, 24, 27, "#ad6947");
            line(u - 10, -102, u + 10, -80, "#e3ac74", 4);
          } else
            for (let k = 0; k < 5; k++)
              rect(
                u - 10 + 4 * k,
                -82,
                3,
                -6 - 6 * Math.sin(t * 3 + k + j),
                col,
              );
        }
        if (n.i === 7) {
          oval(0, 0, 37, 26, "#15273b");
          oval(0, 0, 29, 20, "#fe796a");
          label("SOS", 0, 4);
        }
        if ([0, 7, 14].includes(n.i)) label("⇄", 107, -67, accent, 22);
        const a = active ? "#ffdc72" : col;
        glow(76, -62, active ? 72 + 8 * Math.sin(t * 4) : 42, a + "99");
        rect(52, -88, 48, 52, "#111b31", 9);
        rect(56, -84, 40, 30, a, 5);
        rect(60, -80, 32, 22, "#193348");
        line(63, -68, 71, -68, a);
        line(71, -68, 76, -76, a);
        line(76, -76, 80, -63, a);
        line(80, -63, 88, -69, a);
        for (let i = 0; i < 4; i++) rect(60 + i * 9, -48, 6, 4, a);
        if (active) label("▼", 76, -101 + 4 * Math.sin(4 * t), a, 21);
        c.restore();
      }
    }
    if (r.ejection && r.time - r.ejection.at < 2.6) {
      const f = (r.time - r.ejection.at) / 2.6;
      rect(
        x - w / zoom,
        y - h / zoom,
        (2 * w) / zoom,
        (2 * h) / zoom,
        r.map ? "#38283b" : "#081128",
        0,
      );
      for (let i = 0; i < 130; i++)
        oval(
          x + ((i * 71) % 1400) - 700,
          y + ((i * i * 19) % 900) - 450,
          1,
          1,
          "#baecff99",
        );
      if (r.ejection.name) {
        c.save();
        c.translate(
          x + (f - 0.5) * Math.min(420, (w / zoom) * 0.6),
          y - 28 - 40 * Math.sin(f * Math.PI),
        );
        if (r.map) {
          for (const i of [-1, 1]) {
            line(i * 35, -25, i * 62, -43, "#859ab2", 6);
            oval(i * 62, -43, 18 + 9 * Math.sin(t * 28), 3, "#80efdd");
          }
        } else c.rotate(f * 0.8 - 0.4);
        glow(0, 6, 80, "#6cdaff66");
        rect(-45, -30, 90, 60, "#c2d2e7", 24);
        rect(-34, -22, 68, 40, "#152539", 14);
        oval(0, 8, 15, 9, colors[r.ejection.color]);
        oval(0, -5, 9, 10, "#e5a47c");
        rect(-21, 23, 42, 4, "#ff8567");
        c.restore();
      }
      label(r.notice, x, y + 66, "#fff", 19);
      label(
        r.map ? "VESPER  /  KARANTİNA" : "HELIOS  /  TAHLİYE",
        x,
        y + 98,
        "#80ead3",
        12,
      );
      return;
    }
    if (r.phase === "end") {
      const win = r.wonSpy === r.spy;
      rect(
        x - w / zoom,
        y - h / zoom,
        (2 * w) / zoom,
        (2 * h) / zoom,
        "#071327",
        0,
      );
      glow(x, y - 70, 350, win ? "#146c7280" : "#b4435e77");
      const team = ps.filter((q) => q.spy === r.wonSpy);
      team.forEach((q, i) => {
        const a = poses.get(q.id);
        a.x =
          x +
          ((i % 7) -
            (Math.min(7, team.length - Math.floor(i / 7) * 7) - 1) / 2) *
            Math.min(84, w / zoom / 8);
        a.y = y - 110 + Math.floor(i / 7) * 87;
        a.blend = 0;
        human({ ...q, dead: false, work: "", travel: null }, t, r);
      });
      if (r.effects)
        for (let i = 0; i < 60; i++)
          rect(
            x + ((i * 109) % 900) - 450,
            y + ((i * i * 43 + t * 70) % 800) - 400,
            4,
            7,
            colors[i % 15],
          );
      return;
    }
    for (const b of r.bodies) {
      const fall = Math.min(1, (r.time - b.at) / 0.68);
      c.save();
      c.translate(b.x, b.y);
      c.rotate(((b.style === 1 ? -1 : 1) * fall * Math.PI) / 2);
      if (b.style === 2) c.translate(0, -8 * Math.sin(Math.PI * fall));
      rect(-9, -32, 18, 29, colors[b.i], 6);
      oval(0, -40, 10, 11, "#403649");
      rect(-9, -39, 18, 4, colors[b.i]);
      c.restore();
      glow(b.x, b.y, 45 * (1 - fall), "#ff5a73aa");
      oval(b.x, b.y, 20, 6, "#e6586570");
      label("!", b.x, b.y - 18, "#ff7780", 24);
    }
    for (const p of ps.sort((a, b) => a.y - b.y))
      human({ ...p, self: p.id === r.id }, t, r);
    if (r.storm && r.effects) {
      for (let i = 0; i < 110; i++) {
        const u = x + ((i * 109 + t * 290) % 1300) - 650,
          v = y + ((i * i * 57) % 900) - 450;
        line(u, v, u + 28, v - 5, "#fbb98070", 2);
      }
    }

    if (r.phase === "play" && !r.dead) {
      const radius = sightRadius(r, r.spy);
      c.beginPath();
      c.rect(x - w / zoom, y - h / zoom, (w * 2) / zoom, (h * 2) / zoom);
      for (let i = 0; i < 160; i++) {
        const a = (i * Math.PI) / 80,
          u = Math.cos(a),
          v = Math.sin(a);
        let j = 0;
        while (j < radius && floor(r, { x: me.x + u * j, y: me.y + v * j }))
          j += 10;
        c[i ? "lineTo" : "moveTo"](me.x + u * j, me.y + v * j);
      }
      c.closePath();
      c.fillStyle = outdoor ? "#10071c99" : "#040818c9";
      c.fill("evenodd");
    }
  }
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
