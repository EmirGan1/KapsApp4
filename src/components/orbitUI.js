import { instrument, meters } from "./orbitPanels.js";
import { info } from "../shared/orbitTasks.js";
import { settings, presets } from "../shared/orbitOptions.js";
import { scene, colors } from "./orbitScene.js";
import { gates, maps, terminal, dist, puzzles } from "../shared/orbit.js";
export function mount(root, socket, exit) {
  const el = (parent, tag, cls = "", txt = "") => {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = txt;
    parent.append(e);
    return e;
  };
  const canvas = el(root, "canvas", "world"),
    hud = el(root, "div", "overlay"),
    stick = el(root, "div", "stick"),
    nub = el(stick, "div"),
    toast = el(root, "div", "notice");
  let rooms = [],
    state,
    screen = "",
    signature = "",
    timer,
    keys = new Set(),
    joy = [0, 0],
    friends = [],
    audio,
    music = null,
    wasMoving = false;
  const stop = scene(canvas, () => {
    if (state) state.tablet = screen === "map" || screen === "tasks";
    return state;
  });
  const send = (...args) => socket?.emit("orbit", ...args);
  const msg = (s) => {
    toast.textContent = s;
    clearTimeout(timer);
    timer = setTimeout(() => (toast.textContent = ""), 3000);
  };
  function beep(hz = 520) {
    if (!audio) return;
    const o = audio.createOscillator(),
      g = audio.createGain();
    o.frequency.value = hz;
    g.gain.value = 0.045;
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.2);
  }
  function button(box, label, fn, cls = "") {
    const b = el(box, "button", cls, label);
    b.onclick = () => {
      if (!audio && window.AudioContext) audio = new AudioContext();
      beep();
      fn();
    };
    return b;
  }
  const show = (s) => {
    screen = s;
    signature = "";
    render();
  };
  const panel = (title, cls = "") => {
    const box = el(hud, "section", "panel " + cls);
    el(box, "h2", "", title);
    return box;
  };
  const close = (b) =>
    button(b, "Kapat", () => {
      send("close");
      show("");
    });
  function render() {
    const r = state;
    stick.hidden =
      !r || !["play", "lobby"].includes(r.phase) || !!screen || !!r.board;
    if (!r) {
      hud.replaceChildren();
      const b = panel("KAPS   /   DEEP ORBIT", "intro");
      el(b, "p", "", "HELIOS ARK   ·   VESPER OUTPOST");
      el(
        b,
        "p",
        "",
        "İstasyonu çalışır tut. Kimin yanında olduğuna dikkat et.",
      );
      button(b, "Hızlı oyna", () => send("quick"), "primary");
      button(b, "Botlarla oyna", () => send("create", null, "practice"));
      button(b, "Oda oluştur", () => send("create"), "primary");
      const input = el(b, "input");
      input.placeholder = "8 haneli oda kodu";
      input.maxLength = 8;
      button(b, "Katıl", () => send("join", input.value.trim().toUpperCase()));
      button(b, "Açık odalar", () => send("list"));
      button(b, "Nasıl oynanır?", () => show(screen ? "" : "help"));
      if (screen === "help")
        el(
          b,
          "p",
          "",
          "WASD, oklar veya joystick ile yürü. Haritada sarı bölgelere git. Konsolun yanında E ile görev yap. Olayı R ile bildir ve toplantıda oy ver. Sızmacıysan sabotajla ekibi ayır. Tek kişilik lobide botlarla antrenmanı seçebilirsin.",
        );
      if (screen === "list") {
        if (!rooms.length) el(b, "p", "", "Şu an açık oda yok.");
        for (const l of rooms)
          button(
            b,
            (l.map ? "Vesper" : "Helios") +
              " • " +
              l.size +
              "/" +
              l.max +
              " • " +
              l.code,
            () => send("join", l.code),
          );
      }
      button(b, music ? "Müziği kapat" : "Müziği aç", () => {
        if (music) {
          clearInterval(music);
          music = null;
        } else {
          let i = 0;
          music = setInterval(
            () =>
              beep(
                [164.81, 246.94, 329.63, 293.66, 220, 246.94, 196, 146.83][
                  i++ % 8
                ],
              ),
            780,
          );
        }
        render();
      });
      button(b, "Geri", exit);
      return;
    }
    const me = r.ps.find((p) => p.id === r.id),
      host = r.host === r.id,
      ns = maps[r.map].nodes;
    const n = ns.find((n) => dist(me, terminal(n)) < 82),
      near = r.bodies.some((b) => dist(me, b) < 94);
    const sec = (t) => Math.max(0, Math.ceil(t - r.time));
    const stamp = JSON.stringify([
      screen,
      r.sensors,
      r.alert === 5 && gates(r).some((g) => dist(g, me) < 100),
      r.ejection && r.time - r.ejection.at < 2.6,
      r.phase,
      r.phase === "lobby" && [
        dist(me, { x: -240, y: 0 }) < 76,
        dist(me, { x: 240, y: 0 }) < 76,
      ],
      r.host,
      r.ps.map((p) => p.id),
      r.capacity,
      r.skill,
      r.delay,
      r.range,
      r.open,
      r.map,
      r.count,
      r.cool,
      r.speed,
      r.vision,
      r.meeting,
      r.crisis,
      r.agents,
      r.dead,
      r.board?.type === "charge" ? [r.board.type, r.board.i] : r.board,
      r.stages,
      r.tasks,
      r.preset,
      settings.map(([k]) => r[k]),
      r.time >= r.voteAt,
      r.time >= r.nextCall,
      r.alert,
      r.repairs,
      r.board ? null : r.done,
      n?.i,
      near,
      dist(me, ns[7]) < 90,
      r.vote,
      r.calls,
      r.notice,
      r.result,
      screen === "alert" ? sec(r.next) : 0,
    ]);
    if (stamp === signature && screen !== "map") {
      meters(hud, r);
      const clock = hud.querySelector(".clock");
      if (clock)
        clock.textContent =
          sec(r.phase === "vote" ? r.until : r.deadline) + " sn";
      const hit = hud.querySelector(".hit");
      if (hit) hit.textContent = "Etkisiz kıl " + (sec(r.ready) || "");
      const chat = hud.querySelector(".talk");
      if (chat) chat.textContent = r.chat.join("\n");
      return;
    }
    const scroll = hud.querySelector(".panel")?.scrollTop || 0;
    const draft = hud.querySelector(".talk + input")?.value;
    if (scroll)
      queueMicrotask(() => {
        const box = hud.querySelector(".panel");
        if (box) box.scrollTop = scroll;
      });
    signature = stamp;
    hud.replaceChildren();
    const top = el(hud, "div", "top");
    button(top, "Çık", () => {
      send("leave");
      exit();
    });
    button(top, "⛶", () =>
      document.fullscreenElement
        ? document.exitFullscreen()
        : root
            .requestFullscreen?.()
            .catch(() => msg("Tam ekran desteklenmiyor.")),
    );
    if (r.ejection && r.time - r.ejection.at < 2.6) return;
    if (r.phase === "end") {
      const b = panel(r.result, "finale");
      el(
        b,
        "p",
        "",
        "Sızmacılar • " +
          r.ps
            .filter((q) => q.spy)
            .map((q) => q.name)
            .join(", "),
      );
      if (r.ballot) el(b, "p", "", r.ballot);
      if (host) button(b, "Lobiye dön", () => send("reset"), "primary");
      return;
    }
    if (r.phase === "vote") {
      const b = panel(r.notice);
      el(b, "strong", "clock", sec(r.until) + " sn");
      el(b, "pre", "talk", r.chat.join("\n"));
      if (!r.dead) {
        const input = el(b, "input");
        input.placeholder = "Gördüklerini paylaş";
        input.value = draft || "";
        input.maxLength = 160;
        const post = () => {
          send("chat", input.value);
          input.value = "";
        };
        input.onkeydown = (e) => {
          if (e.key === "Enter") post();
        };
        button(b, "Gönder", post);
        el(
          b,
          "p",
          "",
          r.vote === null ? "Karantina oylaması" : "Oyun kaydedildi",
        );
        if (r.time < r.voteAt)
          el(
            b,
            "p",
            "",
            "Tartışma sürüyor. Son " +
              r.meeting +
              " saniye oylama için ayrıldı.",
          );
        else if (r.vote === null)
          for (const q of [
            ...r.ps.filter((p) => !p.dead),
            { id: 0, name: "Pas" },
          ])
            button(b, q.name, () => send("vote", q.id));
      }
      return;
    }
    const bar = el(hud, "div", "actions");
    if (r.phase === "lobby") {
      button(top, "Kod • " + r.code, async () => {
        try {
          await navigator.clipboard.writeText(
            location.origin + "/oyunlar?oyun=deeporbit&oda=" + r.code,
          );
          msg("Davet bağlantısı kopyalandı");
        } catch {
          msg(r.code);
        }
      });
      el(top, "span", "", r.ps.length + "/" + r.capacity);
      button(top, "Sohbet", () => show("chat"));
      button(top, "Selam", () => send("emote"));
      if (screen === "chat") {
        const b = panel("Hangar sohbeti");
        el(b, "pre", "talk", r.chat.join("\n"));
        const field = el(b, "input");
        field.placeholder = "Mesaj yaz";
        field.maxLength = 160;
        const post = () => {
          send("chat", field.value);
          field.value = "";
        };
        field.onkeydown = (e) => {
          if (e.key === "Enter") post();
        };
        button(b, "Gönder", post);
        close(b);
      }
      if (dist(me, { x: -240, y: 0 }) < 76)
        button(bar, "Dolabı aç", () => show("color"), "primary");
      if (dist(me, { x: 240, y: 0 }) < 76)
        button(bar, "Konsolu aç", () => show("settings"), "primary");
      button(bar, "Tulum", () => show("color"));
      if (screen === "color") {
        const b = panel("Tulum rengi");
        el(b, "p", "", "Saç ve yüz");
        for (let i = 0; i < 6; i++)
          button(b, String(i + 1), () => send("look", i));
        el(b, "p", "", "Ekipman");
        [
          "Standart",
          "Pilot",
          "Kask",
          "Gözlük",
          "Kargo",
          "Mont",
          "Araştırma",
          "Teknisyen",
        ].forEach((name, i) => button(b, name, () => send("outfit", i)));
        el(b, "p", "", "Tulum rengi");
        colors.forEach((col, i) => {
          const e = button(b, "●", () => {
            send("color", i);
            show("");
          });
          e.style.color = col;
          e.style.fontSize = "24px";
        });
        close(b);
      }
      button(bar, "Arkadaşlar", () => {
        show("friends");
        send("friends");
      });
      if (host) {
        if (r.ps.length === 1) button(bar, "Antrenman", () => send("practice"));
        button(bar, "+ Bot", () => send("bot"));
        button(bar, "Ayarlar", () => show("settings"));
        button(bar, "Başlat", () => send("start"), "primary");
      }
      if (screen === "friends") {
        const b = panel("Arkadaşlar");
        for (const f of friends) {
          const e = button(
            b,
            f.name +
              " • " +
              (f.status ||
                (!f.online
                  ? "Çevrimdışı"
                  : f.game === "lobby"
                    ? "Lobide"
                    : f.game
                      ? "Oyunda"
                      : "Davet et")),
            () => send("invite", f.id),
          );
          e.disabled = !f.online || !!f.game || f.status === "Bekliyor";
          if (
            f.avatar &&
            /^(https:\/\/|\/(?!\/)|data:image\/(png|jpeg|webp);base64,)/i.test(
              f.avatar,
            )
          ) {
            const img = document.createElement("img");
            img.src = f.avatar;
            img.width = 28;
            img.height = 28;
            img.style.cssText =
              "display:inline-block;border-radius:50%;margin-right:6px";
            img.referrerPolicy = "no-referrer";
            e.prepend(img);
          }
        }
        if (!friends.length) el(b, "p", "", "Listelenecek arkadaş yok.");
        close(b);
      }
      if (!host) button(bar, "Ayarlar", () => show("settings"));
      if (screen === "settings") {
        const b = panel("Uçuş ayarları");
        el(b, "p", "", presets[r.preset]?.[0] ?? "Özel Ayarlar");
        if (host)
          presets.forEach(([title], i) =>
            button(b, title, () => send("preset", i)),
          );
        for (const [k, title, values] of [
          ["map", "Bölge", [0, 1]],
          ["open", "Herkese açık", [0, 1]],
          ["capacity", "Kapasite", [4, 6, 8, 10, 12, 15]],
          ["skill", "Bot zorluğu", [0, 1, 2]],
          ["delay", "Sabotaj aralığı", [10, 25, 40, 60]],
          ["range", "Saldırı mesafesi", [70, 94, 120]],
          ["speed", "Hız", [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]],
          ["agents", "Sızmacı", [1, 2, 3]],
          ...settings.map(([k, t, , o]) => [
            k,
            t,
            typeof o[0] === "string" ? [0, 1] : o,
          ]),
          ["cool", "Saldırı aralığı", [10, 15, 25, 40, 60]],
          ["meeting", "Toplantı", [15, 40, 60, 90]],
          ["crisis", "Kriz", [35, 55, 75, 120]],
        ]) {
          const row = el(b, "label", "", title),
            s = el(row, "select");
          for (const v of values) {
            const op = el(
              s,
              "option",
              "",
              k === "map"
                ? ["Helios Ark", "Vesper Outpost"][v]
                : k === "open"
                  ? ["Hayır", "Evet"][v]
                  : typeof settings.find((a) => a[0] === k)?.[3][0] === "string"
                    ? settings.find((a) => a[0] === k)[3][v]
                    : k === "skill"
                      ? ["Kolay", "Normal", "Zor"][v]
                      : v,
            );
            op.value = v;
            op.selected = v === r[k];
          }
          s.disabled = !host;
          s.onchange = () => {
            send("set", k, +s.value);
            s.value = r[k];
          };
        }
        const preview = el(b, "canvas", "wave");
        preview.width = 420;
        preview.height = 185;
        const ctx = preview.getContext("2d");
        for (const [u, v] of maps[r.map].edges) {
          ctx.beginPath();
          ctx.strokeStyle = "#6493ac";
          ctx.lineWidth = 5;
          ctx.moveTo(22 + u.x * 0.17, 24 + u.y * 0.16);
          ctx.lineTo(22 + v.x * 0.17, 24 + v.y * 0.16);
          ctx.stroke();
        }
        for (const n of maps[r.map].nodes) {
          ctx.fillStyle = r.map ? "#ffb772" : "#62dfcd";
          ctx.fillRect(10 + n.x * 0.17, 16 + n.y * 0.16, 24, 16);
        }
        if (host) {
          button(b, "Bot ekle", () => send("bot"));
          button(b, "Bot çıkar", () => send("remove"));
        }
        close(b);
      }
      return;
    }
    el(
      top,
      "span",
      "",
      (r.dead ? "İzci • " : "") +
        (r.spy ? "Sızmacı" : "Ekip") +
        "  " +
        (r.progress ? r.done + "/" + r.total : ""),
    );
    button(top, "Görevler", () => show(screen ? "" : "tasks"));
    if (screen === "tasks") {
      const b = panel(r.spy ? "Sahte görevler" : "Görevler");
      if (r.alert === 3) el(b, "p", "", "Sinyal kesildi");
      else
        for (const i of r.tasks) {
          const k =
            r.stages[i] === 2 ? (i + r.map * 15 + 13) % 30 : i + r.map * 15;
          el(
            b,
            "p",
            "",
            ns[i].name +
              " • " +
              (info(k)?.[1] ?? puzzles[k].split("|")[0]) +
              (r.stages[i] ? " (" + r.stages[i] + "/2)" : ""),
          );
        }
      if (!r.tasks.length) el(b, "p", "", "Görevler tamamlandı.");
      if (r.ballot) el(b, "p", "", r.ballot);
      close(b);
      return;
    }
    button(top, "Harita", () => show(screen ? "" : "map"));
    if (r.alert) {
      const warn = el(
        hud,
        "div",
        "warn",
        [
          "",
          "Işıklar",
          "Reaktör",
          "İletişim",
          "Oksijen",
          "Kapılar",
          "Sensörler",
        ][r.alert] +
          " • " +
          r.repairs.map((i) => ns[i].name).join(" + ") +
          " ",
      );
      el(warn, "span", "clock", sec(r.deadline) + " sn");
    }
    if (r.board) {
      if (r.board.k != null) {
        instrument(r.board, panel, el, button, send, close);
        meters(hud, r);
        return;
      }
      const task = r.board.task ?? r.board.i + r.map * 15;
      const b = panel(puzzles[task].split("|")[0]),
        q = r.board;
      el(b, "p", "", puzzles[task].split("|")[1]);
      if (q.type === "turn")
        el(b, "p", "", "Hedef   " + ["↑", "→", "↓", "←"][q.goal[0]]);
      if (task === 27) el(b, "p", "", "1 → 6 → 2 → 5 → 3 → 4");
      if (q.type === "code")
        el(
          b,
          "p",
          "",
          (task === 28 ? [...q.order].reverse() : q.order)
            .map((i) => q.values[i])
            .join("  ·  "),
        );
      q.values.forEach((v, i) => {
        if (q.type === "dial") {
          const l = el(b, "label", "", "Hedef " + q.goal[i] + "  /  " + v),
            s = el(l, "input");
          s.type = "range";
          s.max = 10;
          s.value = v;
          s.onchange = () => send("input", i, +s.value);
        } else {
          const text =
            q.type === "turn"
              ? ["↑", "→", "↓", "←"][v]
              : q.type === "switch"
                ? v
                  ? "●"
                  : "○"
                : (v ?? "✓");
          button(b, text, () => send("input", i), "tile").disabled = v === null;
        }
      });
      close(b);
      return;
    }
    if (screen === "map" && r.alert === 3) {
      const b = panel("İletişim kesildi");
      close(b);
      return;
    }
    if (screen === "map") {
      const b = panel(r.map ? "Vesper Outpost" : "Helios Ark", "atlas");
      const map = el(b, "canvas");
      map.width = 960;
      map.height = 460;
      const c = map.getContext("2d"),
        X = (p) => 65 + p.x * 0.38,
        Y = (p) => 72 + p.y * 0.38;
      for (const [a, z] of maps[r.map].edges) {
        c.strokeStyle = "#556984";
        c.lineWidth = 9;
        c.beginPath();
        c.moveTo(X(a), Y(a));
        c.lineTo(X(z), Y(z));
        c.stroke();
      }
      for (const a of ns) {
        c.fillStyle =
          r.alert && r.repairs.includes(a.i)
            ? "#ff8076"
            : r.tasks.includes(a.i)
              ? "#ffd36a"
              : "#9dece9";
        c.fillRect(X(a) - 28, Y(a) - 18, 56, 36);
        c.font = "bold 17px system-ui";
        c.textAlign = "center";
        c.fillText(a.name, X(a), Y(a) + 40);
      }
      c.fillStyle = "#ff4182";
      c.beginPath();
      c.arc(X(me), Y(me), 10, 0, 7);
      c.fill();
      el(b, "p", "", "Pembe • sen     Sarı • görev     Mercan • kriz");
      close(b);
      return;
    }
    if (r.sensors) {
      button(bar, "Sensörler", () => show("monitor"));
      if (screen === "monitor") {
        const b = panel("Canlı bölge sayımı");
        r.sensors.forEach((v, i) =>
          el(b, "div", "", ns[i].name + "   •   " + v),
        );
        close(b);
        return;
      }
    } else if (screen === "monitor") screen = "";
    if (r.alert === 5 && gates(r).some((g) => dist(g, me) < 100))
      button(bar, "Kilidi aç", () => send("unlock"));
    if (n && (r.tasks.includes(n.i) || (r.alert && r.repairs.includes(n.i))))
      button(bar, "Kullan · E", () => send("use"), "primary");
    if (r.dead) return;
    if (near) button(bar, "Bildir · R", () => send("report"), "danger");
    if (r.time >= r.nextCall && r.calls && !r.alert && dist(me, ns[7]) < 90)
      button(bar, "Toplantı", () => send("call"));
    if (r.spy) {
      button(
        bar,
        "Etkisiz kıl " + (sec(r.ready) || ""),
        () => send("hit"),
        "hit danger",
      );
      button(bar, "Sabotaj", () => show("alert"));
      if (r.tunnel && n && [0, 7, 14].includes(n.i))
        button(bar, "Tünele gir", () => send("jump"));
      if (screen === "alert") {
        const b = panel("Sistemler");
        if (r.alert || sec(r.next))
          el(b, "p", "", "Sistem meşgul • " + sec(r.next) + " sn");
        else
          [
            "Işıklar",
            "Reaktör",
            "İletişim",
            "Oksijen",
            "Kapılar",
            "Sensörler",
          ].forEach(
            (s, i) =>
              (r.monitor || i !== 5) &&
              (!r.regional || i !== (r.map ? 1 : 3)) &&
              button(b, s, () => {
                send("alert", i + 1);
                show("");
              }),
          );
        close(b);
      }
    }
  }
  function key(e) {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.type === "keyup") {
      keys.delete(e.code);
      return;
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === "KeyE") {
      if (state?.phase === "lobby") {
        const p = state.ps.find((p) => p.id === state.id);
        if (dist(p, { x: -240, y: 0 }) < 76) show("color");
        if (dist(p, { x: 240, y: 0 }) < 76) show("settings");
      } else send("use");
    }
    if (e.code === "KeyR") send("report");
    if (e.code === "KeyM" && state?.phase === "play") show(screen ? "" : "map");
    if (e.code === "Escape") {
      send("close");
      show("");
    }
  }
  function pointer(e) {
    if (!stick.hasPointerCapture(e.pointerId)) return;
    const b = stick.getBoundingClientRect(),
      x = e.clientX - b.left - b.width / 2,
      y = e.clientY - b.top - b.height / 2,
      d = Math.max(36, Math.hypot(x, y));
    joy = [x / d, y / d];
    nub.style.transform =
      "translate(" + joy[0] * 36 + "px," + joy[1] * 36 + "px)";
  }
  const reset = () => {
    keys.clear();
    joy = [0, 0];
    nub.style.transform = "";
  };
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId);
    pointer(e);
  };
  stick.onpointermove = pointer;
  stick.onlostpointercapture = reset;
  const loop = setInterval(() => {
    const k = (a, b) => Number(keys.has(a) || keys.has(b));
    const dx = joy[0] + k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"),
      dy = joy[1] + k("KeyS", "ArrowDown") - k("KeyW", "ArrowUp");
    const moving = !!(dx || dy) && !stick.hidden;
    if (moving || wasMoving) send("move", moving ? dx : 0, moving ? dy : 0);
    wasMoving = moving;
  }, 60);
  const resume = () => send("resume");
  let code = new URLSearchParams(location.search).get("oda");
  const handlers = {
    connect: resume,
    "orbit:menu": () => {
      state = null;
      screen = "";
      signature = "";
      render();
      if (code) {
        send("join", code);
        code = null;
      }
    },
    "orbit:list": (l) => {
      rooms = l;
      show("list");
    },
    "orbit:status": (id, value) => {
      const f = friends.find((q) => q.id === id);
      if (f) {
        f.status = value;
        msg(f.name + " • " + value);
        signature = "";
        render();
      }
    },
    "orbit:error": msg,
    "orbit:friends": (list) => {
      friends = list;
      signature = "";
      render();
    },
    "orbit:state": (r) => {
      if (
        state?.phase === "play" &&
        r.tasks.length < state.tasks.length &&
        state.round === r.round
      ) {
        beep(785);
        msg(r.spy ? "Taklit tamamlandı" : "Görev tamamlandı");
      }
      if (
        state?.board &&
        r.stages?.[state.board.i] === 2 &&
        !r.board &&
        state.stages?.[state.board.i] === 1
      ) {
        msg("İkinci aşama hazır. Konsolu tekrar aç.");
        beep(650);
      }
      if (r.alert && r.alert !== state?.alert) beep(175);
      if (state?.phase !== r.phase) {
        screen = "";
        reset();
        beep(340);
      }
      if (r.notice && state?.notice !== r.notice) msg(r.notice);
      state = r;
      render();
    },
  };
  for (const [k, fn] of Object.entries(handlers)) socket?.on(k, fn);
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  window.addEventListener("blur", reset);
  render();
  if (socket?.connected) resume();
  else msg("Sunucu bağlantısı bekleniyor");
  return () => {
    send("pause");
    stop();
    clearInterval(loop);
    clearInterval(music);
    clearTimeout(timer);
    audio?.close();
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    window.removeEventListener("blur", reset);
    for (const [k, fn] of Object.entries(handlers)) socket?.off(k, fn);
    root.replaceChildren();
  };
}
