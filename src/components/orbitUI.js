import {arcadePanel,arcadeMeters} from "./orbitArcadeUI.js";
import {arcadeInfo} from "../shared/orbitArcade.js";
import {meetingScreen, portrait} from "./orbitMeeting.js";
import { instrument, meters } from "./orbitPanels.js";
import { info } from "../shared/orbitTasks.js";
import { settings, presets } from "../shared/orbitOptions.js";
import { scene, colors } from "./orbitScene.js";
import { gates, maps, terminal, dist, puzzles } from "../shared/orbit.js";
export function mount(root, socket, exit) {
  const viewToken=Math.random().toString(36).slice(2);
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
  let claimedCode=null, rooms = [],
    state,
    screen = "",
    signature = "",
    timer,
    keys = new Set(),
    joy = [0, 0],
    friends = [],
    audio,
    music = null,
    wasMoving = false,
    meetingView=null, roleRound="", roleUntil=0, roleTimer, lastPacket=Date.now(), awaitingResume=false, superseded=false, online=!!socket?.connected;
  const stop = scene(canvas, () => {
    if (state) state.tablet = screen === "map" || screen === "tasks";
    return state;
  });
  const send = (...args) => { if(socket?.connected)socket.emit("orbit", ...args); else if(args[0]!=="move")msg("Bağlantı yeniden kuruluyor…"); };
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
    if(superseded){
      stick.hidden=true;meetingView=null;signature="";
      hud.replaceChildren();
      const b=panel("Oyun başka sekmede açık");
      el(b,"p","","Maçın korunuyor. Bu sekmede devam etmek için bağlantıyı geri al.");
      button(b,"Buradan devam et",()=>{superseded=false;resume();render()},"primary");
      button(b,"Geri",exit);
      return;
    }
    if(r?.phase==="vote"){
      stick.hidden=true;
      meetingView=meetingScreen(hud,r,el,button,send,meetingView,online,()=>{send("leave");exit()});
      signature="meeting";
      return;
    }
    meetingView=null;
    const revealing=r?.phase==="play"&&Date.now()<roleUntil;
    stick.hidden =
      !r || !online || revealing || !["play", "lobby"].includes(r.phase) || !!screen || !!r.board || (r.ejection && r.time-r.ejection.at<2.6);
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
    if(!me || !ns)return;
    const n = ns.find((n) => dist(me, terminal(n)) < 82),
      near = r.bodies.some((b) => dist(me, b) < 94);
    const sec = (t) => Math.max(0, Math.ceil(t - r.time));
    // An active board must not be rebuilt just because a nearby player moves,
    // a sensor changes, or a kill target appears. Rebuilding cancels touches
    // and pointer capture, particularly during charge and cargo tasks.
    const stamp = JSON.stringify(r.phase==="play"&&r.board&&!revealing ? [
      "board",r.code,r.round,online,r.dead,r.board.type==="charge"
        ? [r.board.type,r.board.i,r.board.task,r.board.k,r.board.at] : r.board
    ] : [
      screen,revealing,online,r.killTarget,
      r.sensors,
      r.alert === 5 && gates(r).some((g) => dist(g, me) < 100),
      r.ejection && r.time - r.ejection.at < 2.6,
      r.phase,
      r.phase === "lobby" && [
        dist(me, { x: -240, y: 0 }) < 76,
        dist(me, { x: 240, y: 0 }) < 76,
      ],
      r.host,
      r.ps.map((p) => [p.id,p.online,p.replacement,p.i,p.look,p.outfit]),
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
    if (stamp === signature) {
      meters(hud, r);arcadeMeters(hud,r);
      const clock = hud.querySelector(".clock");
      if (clock)
        clock.textContent =
          sec(r.phase === "vote" ? r.until : r.deadline) + " sn";
      const hit = hud.querySelector(".hit");
      if (hit) {hit.querySelector(".action-caption").textContent=sec(r.ready)>0?sec(r.ready)+" sn":r.killTarget==null?"Yaklaş":"Hazır";hit.disabled=sec(r.ready)>0||r.killTarget==null;}
      const mapDot=hud.querySelector(".map-dot");if(mapDot){mapDot.style.left=(100*(me.x-mapDot.dataset.minX)/mapDot.dataset.spanX)+"%";mapDot.style.top=(100*(me.y-mapDot.dataset.minY)/mapDot.dataset.spanY)+"%";}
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
    if(revealing){
      const b=panel(r.spy?"KATİL":"MÜRETTEBAT","role-reveal "+(r.spy?"killer":"crew"));
      portrait(el,b,me,118);
      el(b,"p","",r.spy?"Kimliğini gizle. Sabotaj yap ve mürettebatı etkisiz hâle getir.":"Görevlerini bitir, şüpheli davranışları bildir ve ekibini koru.");
      if(r.spy&&r.agents>1)el(b,"p","","Ortakların: "+r.ps.filter(p=>p.spy&&p.id!==r.id).map(p=>p.name).join(", "));
      button(b,"Anladım",()=>{roleUntil=0;signature="";render()},"primary");return;
    }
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
              (arcadeInfo(k)?.[1] ?? info(k)?.[1] ?? puzzles[k].split("|")[0]) +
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
      if(r.board.type==="arcade"){arcadePanel(r.board,panel,el,button,send,close);arcadeMeters(hud,r);return;}
      if (r.board.k != null) {
        instrument(r.board, panel, el, button, send, close);
        meters(hud, r);arcadeMeters(hud,r);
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
    if (screen === "map" && r.alert === 3 && !r.spy) {
      const b = panel("İletişim kesildi");
      close(b);
      return;
    }
    if (screen === "map") {
      const b=panel(r.map?"VESPER OUTPOST":"HELIOS ARK","atlas");
      const wrap=el(b,"div","map-wrap");
      const map=el(wrap,"canvas");map.width=1080;map.height=540;
      const c=map.getContext("2d"),minX=Math.min(...ns.map(n=>n.x))-200,maxX=Math.max(...ns.map(n=>n.x))+200,minY=Math.min(...ns.map(n=>n.y))-200,maxY=Math.max(...ns.map(n=>n.y))+200;
      const X=p=>(p.x-minX)/(maxX-minX)*1080,Y=p=>(p.y-minY)/(maxY-minY)*540;
      c.fillStyle="#091527";c.fillRect(0,0,1080,540);
      for(const [a,z] of maps[r.map].edges){c.strokeStyle="#455d76";c.lineWidth=13;c.beginPath();c.moveTo(X(a),Y(a));c.lineTo(X(z),Y(z));c.stroke()}
      const list=el(b,"div","map-legend");
      for(const n of ns){
        const repair=r.alert&&r.repairs?.includes(n.i), task=r.tasks.includes(n.i);
        c.fillStyle=repair?"#a63b4d":task?"#927124":"#24445a";c.strokeStyle=repair?"#ff637d":task?"#ffdb67":"#6089a0";c.lineWidth=3;
        c.beginPath();c.roundRect(X(n)-62,Y(n)-25,124,50,10);c.fill();c.stroke();
        c.fillStyle="#fff";c.font="bold 15px system-ui";c.textAlign="center";c.fillText(n.name,X(n),Y(n)+5,119);
        if(repair||task){c.beginPath();c.arc(X(n)+50,Y(n)-22,13,0,Math.PI*2);c.fillStyle=repair?"#ff637d":"#ffd85f";c.fill();c.fillStyle="#182638";c.font="bold 17px system-ui";c.fillText("!",X(n)+50,Y(n)-16);el(list,"div",repair?"map-repair":"map-task",(repair?"⚠ ":"◆ ")+n.name)}
      }
      const dot=el(wrap,"div","map-dot");Object.assign(dot.dataset,{minX,minY,spanX:maxX-minX,spanY:maxY-minY});dot.style.left=(me.x-minX)/(maxX-minX)*100+"%";dot.style.top=(me.y-minY)/(maxY-minY)*100+"%";
      el(b,"p","","Turkuaz: sen   •   Sarı: görev   •   Kırmızı: acil onarım");close(b);return;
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
    if(r.spy){
      const action=(icon,title,subtitle,fn,cls="")=>{
        const bt=button(bar,"",fn,"killer-action "+cls);
        el(bt,"span","action-icon",icon);el(bt,"strong","",title);el(bt,"small","action-caption",subtitle);return bt;
      };
      bar.classList.add("killer-bar");
      const kill=action("✕","ÖLDÜR",sec(r.ready)>0?sec(r.ready)+" sn":r.killTarget==null?"Hedefe yaklaş":"Hazır · Q",()=>send("hit"),"hit danger");
      kill.disabled=sec(r.ready)>0||r.killTarget==null;
      action("⚡","SABOTAJ","Sistemleri boz",()=>show(screen==="alert"?"":"alert"));
      if(r.tunnel&&n&&[0,7,14].includes(n.i))action("⇄","GEÇİT","Gizli geçiş",()=>send("jump"));
      if(screen==="alert"){
        const b=panel("SABOTAJ","sabotage-panel");
        const available=!r.alert&&!sec(r.next);
        el(b,"p","",available?"Bir sistemi devre dışı bırak":r.alert?"Sabotaj sürüyor":"Yeniden kullanım: "+sec(r.next)+" sn");
        const grid=el(b,"div","sabotage-grid");
        for(const [i,icon,title,sub] of [[1,"◉","IŞIKLARI KES","Görüşü azalt"],[2,"⚠","REAKTÖR","Kritik kriz"],[3,"⌁","İLETİŞİM","Görevleri gizle"],[4,"O₂","OKSİJEN","Kritik kriz"],[5,"▥","KAPILARI KAPAT","Geçişleri kilitle"],[6,"◎","SENSÖRLER","Güvenliği boz"]]){
          if(!r.monitor&&i===6||r.regional&&i===(r.map?2:4))continue;
          const bt=button(grid,"",()=>{send("alert",i);show("")},"sabotage-tile");el(bt,"span","action-icon",icon);el(bt,"strong","",title);el(bt,"small","",sub);bt.disabled=!available;
        }
        close(b);
      }
    }
  }

  function key(e) {
    if (e.type === "keyup") {
      keys.delete(e.code);
      return;
    }
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || state?.phase==="vote" || Date.now()<roleUntil) return;
    if (e.repeat) return;
    if (state?.board || screen) {
      if (e.code === "Escape" || (screen==="map" && e.code==="KeyM")) {
        if(state?.board)send("close");
        show("");
      }
      return;
    }
    if(!online || !state)return;
    keys.add(e.code);
    if (e.code === "KeyE") {
      if (state?.phase === "lobby") {
        const p = state.ps.find((p) => p.id === state.id);
        if (dist(p, { x: -240, y: 0 }) < 76) show("color");
        if (dist(p, { x: 240, y: 0 }) < 76) show("settings");
      } else send("use");
    }
    if (e.code === "KeyR") send("report");
    if(e.code==="KeyQ"&&state?.spy&&state.phase==="play"&&!state.dead&&Date.now()>=roleUntil)send("hit");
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
    if ((moving || wasMoving)&&socket?.connected) { if(socket.volatile)socket.volatile.emit("orbit","move",moving?dx:0,moving?dy:0);else send("move",moving?dx:0,moving?dy:0); }
    wasMoving = moving;
  }, 60);
  const resume = () => { if(superseded)return;online=true; awaitingResume=true;lastPacket=Date.now();reset();send("resume",viewToken); };
  const recover=()=>{if(document.visibilityState==="visible"&&socket?.connected)resume()};
  const heartbeat=setInterval(()=>{
    if(!socket?.connected||superseded)return;
    if(Date.now()-lastPacket>2500&&state){msg("Bağlantı eşitleniyor…");resume();}
    else if(state)send("heartbeat",state.code,state.phase);
  },2000);
  document.addEventListener("visibilitychange",recover);
  window.addEventListener("pageshow",recover);
  let code = new URLSearchParams(location.search).get("oda");
  const handlers = {
    connect: resume,
    "orbit:replaced":()=>{superseded=true;online=false;reset();render()},
    disconnect:()=>{online=false;reset();signature="";msg("Bağlantı kesildi · odan korunuyor");render()},
    "orbit:menu": () => {
      lastPacket=Date.now();awaitingResume=false;claimedCode=null;state = null;
      roleRound="";roleUntil=0;clearTimeout(roleTimer);reset();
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
      if(superseded)return;
      lastPacket=Date.now();online=true;awaitingResume=false;
      if(claimedCode!==r.code){claimedCode=r.code;send("resume",viewToken);}
      const mark=r.code+":"+r.round;
      if(r.phase==="play"&&r.round>0&&roleRound!==mark){
        roleRound=mark;roleUntil=Date.now()+4600;screen="";signature="";
        clearTimeout(roleTimer);roleTimer=setTimeout(()=>{if(roleRound===mark){roleUntil=0;signature="";render()}},4650);
      }
      if(r.phase==="vote")roleUntil=0;
      if (
        state?.phase === "play" &&
        r.tasks.length < state.tasks.length &&
        state.code === r.code && state.round === r.round
      ) {
        beep(785);
        msg(r.spy ? "✓ Taklit tamamlandı" : "✓ GÖREV TAMAMLANDI");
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
    // Close only this view; the server checks the mount token.
    send("pause",viewToken);
    stop();
    clearInterval(heartbeat);clearTimeout(roleTimer);
    document.removeEventListener("visibilitychange",recover);
    window.removeEventListener("pageshow",recover);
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
