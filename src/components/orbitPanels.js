import { info, pressure, sunlight } from "../shared/orbitTasks.js";
export function instrument(q, panel, el, button, send, close) {
  const [, title, hint] = info(q.k),
    b = panel(title,"instrument-panel instrument-"+q.type),
    v = q.values;
  el(b, "p", "", hint);
  const press = (i, s, on = false) =>
    button(b, String(s), () => send("input", i), on ? "tile primary" : "tile");
  const symbols = ["✓", "◆", "●", "▲", "■", "★", "✚"];
  switch (q.type) {
    case "wave": {
      const c = el(b, "canvas", "wave");
      c.width = 400;
      c.height = 110;
      const g = c.getContext("2d");
      function draw() {
        g.clearRect(0, 0, 400, 110);
        for (const pair of [q.goal, v]) {
          g.strokeStyle = pair === v ? "#58f8e3" : "#ffcb56";
          g.lineWidth = pair === v ? 2 : 5;
          g.beginPath();
          for (let x = 0; x < 400; x++)
            g.lineTo(
              x,
              55 +
                42 * Math.sin((x * pair[0] * Math.PI) / 200 + pair[1] * 0.85),
            );
          g.stroke();
        }
      }
      draw();
      v.forEach((x, i) => {
        const s = el(el(b, "label", "", i ? "Faz" : "Frekans"), "input");
        s.type = "range";
        s.min = i ? 0 : 1;
        s.max = 6;
        s.value = x;
        s.oninput = () => {
          v[i] = +s.value;
          draw();
        };
        s.onchange = () => send("input", i, +s.value);
      });
      break;
    }
    case "gears":
      v.forEach((x, i) => press(i, ["↑", "→", "↓", "←"][x], !x));
      break;
    case "balance":
      v.forEach((x, i) => {
        const m = el(b, "meter");
        m.max = 20;
        m.value = x;
        button(b, x + " L   →", () => send("input", i));
      });
      break;
    case "wire":
      const patch=el(b,"div","wire-board");
      const left=el(patch,"div","wire-side"),right=el(patch,"div","wire-side");
      const shades=["#374151","#47efae","#ffcb64","#f46687","#74aefc","#bfa1ff","#f7aff9"];
      function plug(parent,i,x){
        const bt=button(parent,x?symbols[x]:"✓",()=>send("input",i),"wire-plug "+(i===q.selected?"chosen":""));
        bt.style.setProperty("--wire",shades[x]);bt.disabled=!x;
      }
      v.forEach((x,i)=>plug(left,i,x));q.right.forEach((x,i)=>plug(right,i+4,x));
      const cable=el(patch,"div","wire-cables");
      for(let i=0;i<4;i++){const band=el(cable,"div");band.style.background=v[i]?shades[v[i]]:"#557764";band.style.opacity=v[i]?".4":"1"}
      el(b,"small","","Önce bir kablo ucu, ardından eşleşen soket.");break;
    case "memory":
      v.forEach((x, i) =>
        press(
          i,
          q.matched.includes(i) ||
            i === q.selected ||
            q.second === i ||
            q.first === i
            ? ["☀", "☾", "✦"][x]
            : "?",
          q.matched.includes(i),
        ),
      );
      break;
    case "grid":
      v.forEach((x, i) => press(i, x ? "●" : "○", x));
      break;
    case "sum":
      el(
        b,
        "p",
        "",
        q.chosen.reduce((s, i) => s + v[i], 0) + " / " + q.goal[0] + " kg",
      );
      v.forEach((x, i) => press(i, x, q.chosen.includes(i)));
      break;
    case "bits":
      el(b, "p", "", "Hedef " + q.goal[0]);
      v.forEach((x, i) => press(i, 2 ** i, x));
      break;
    case "sort":
    case "slide":
      v.forEach((x, i) => press(i, x || "·", q.selected === i));
      break;
    case "path":
      v.forEach((x, i) =>
        press(
          i,
          i === q.pos ? "▼" : i === 8 ? "◆" : x < 0 ? "▩" : x ? "•" : "·",
          i === q.pos,
        ),
      );
      break;
    case "solar":
    case "pump": {
      const track = el(b, "div", "gauge"),
        tol = q.type === "solar" ? 12 : 6;
      const target = el(track, "div", "zone");
      target.style.left = q.goal[0] - tol + "%";
      target.style.width = tol * 2 + "%";
      el(track, "div", "needle");
      if (q.type === "pump") button(b, "Pompala", () => send("input", 0));
      button(
        b,
        "Kilitle",
        () => send("input", q.type === "pump" ? 1 : 0),
        "primary",
      );
      break;
    }
    case "pour":
      v.forEach((x, i) => {
        const row = el(b, "div");
        el(row, "strong", "", x + " / " + [5, 3][i] + " L ");
        ["Doldur", "Boşalt", "Aktar"].forEach((s, j) =>
          button(row, s, () => send("input", 2 * j + i)),
        );
      });
      break;
    case "charge": {
      const h = button(
        b,
        "Basılı tut · " + q.goal[0] + " sn",
        () => {},
        "primary",
      );
      h.style.touchAction = "none";
      h.onpointerdown = (e) => {
        h.setPointerCapture(e.pointerId);
        send("input", 0);
      };
      h.onlostpointercapture = () => send("input", 1);
      el(b, "progress", "held").max = q.goal[0];
      break;
    }
  }
  close(b);
}
export function meters(hud, r) {
  const q = r.board,
    needle = hud.querySelector(".needle"),
    held = hud.querySelector(".held");
  if (needle && q)
    needle.style.left =
      (q.type === "pump" ? pressure(q, r.time) : sunlight(q, r.time)) + "%";
  if (held && q) held.value = q.since == null ? 0 : r.time - q.since;
}
