import { sightRadius } from "./orbitOptions.js";
import { info, special, operate } from "./orbitTasks.js";
export const names = [
  "Gözlem Köprüsü|Botanik Halka|Manyetik Tahrik|Yatakhane|Keşif Holü|Yük Bandı|Tıp Birimi|Sinyal Kulesi|Isı Eşanjörü|Atölye|Seyir Arşivi|Kenetlenme|Güç Dağıtımı|Güvenlik|Yerçekimi".split(
    "|",
  ),
  "İniş Pisti|Keşif Evi|Jeoloji|Kristal Ocağı|Atmosfer Kulesi|Güneş Sahası|Meteoroloji|Yeraltı Deposu|Garaj|İletişim Tepesi|Biyokubbe|Yaşam Modülleri|Sığınak|Mağara|Dış Güvenlik".split(
    "|",
  ),
];
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const maps = names.map((list, m) => {
  const nodes = list.map((name, i) => ({
    name,
    i,
    x: (i % 5) * 540 + (m ? [0, 110, -40][Math.floor(i / 5)] : 0),
    y: Math.floor(i / 5) * 420 + (m ? [0, -95, 20, 75, -30][i % 5] : 0),
  }));
  const edges = [];
  for (const a of nodes)
    for (const d of [1, 5]) {
      const b = nodes[a.i + d];
      if (
        !b ||
        (d === 1 &&
          (a.i % 5 === 4 || (m ? [1, 7, 10] : [5, 8]).includes(a.i))) ||
        (d === 5 && (m ? [3, 6] : [1, 7]).includes(a.i))
      )
        continue;
      edges.push([a, b]);
    }
  return { nodes, edges };
});
export function segment(p, a, b) {
  const x = b.x - a.x,
    y = b.y - a.y,
    t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y)),
    );
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t);
}
export const terminal = (n) => ({ x: n.x + 76, y: n.y - 62 });
export function gates(r) {
  const ns = maps[r.map].nodes;
  return [
    [6, 7],
    [7, 8],
    [2, 7],
  ]
    .filter(([a, b]) =>
      maps[r.map].edges.some(([u, v]) => u.i === a && v.i === b),
    )
    .map(([a, b]) => ({
      x: (ns[a].x + ns[b].x) / 2,
      y: (ns[a].y + ns[b].y) / 2,
    }));
}
export function floor(r, p, pad = 0) {
  if (r.phase === "lobby")
    return Math.abs(p.x) < 345 - pad && Math.abs(p.y) < 210 - pad;
  if (r.alert === 5 && gates(r).some((g) => dist(p, g) < 56 + pad))
    return false;
  const { nodes, edges } = maps[r.map];
  return (
    nodes.some(
      (n) => Math.abs(p.x - n.x) < 157 - pad && Math.abs(p.y - n.y) < 126 - pad,
    ) || edges.some(([a, b]) => segment(p, a, b) < 54 - pad)
  );
}
export function move(r, p, x, y, dt) {
  const d = Math.max(1, Math.hypot(x, y)),
    k = (dt * 170 * r.speed) / d;
  for (const [axis, v] of [
    ["x", x],
    ["y", y],
  ]) {
    const q = { x: p.x, y: p.y };
    q[axis] += v * k;
    if (
      floor(r, q, 13) &&
      (r.phase === "lobby" ||
        maps[r.map].nodes.every((n) => dist(q, terminal(n)) > 33))
    )
      p[axis] = q[axis];
  }
}
export function visible(r, a, b) {
  if (r.phase !== "play" || a.dead) return true;
  const d = dist(a, b);
  if (d > sightRadius(r, a.spy)) return false;
  for (let t = 12; t < d; t += 12)
    if (
      !floor(r, {
        x: a.x + ((b.x - a.x) * t) / d,
        y: a.y + ((b.y - a.y) * t) / d,
      })
    )
      return false;
  return true;
}
export function route(map, from, to) {
  const q = [[from]],
    seen = new Set([from]);
  for (const path of q) {
    const i = path.at(-1);
    if (i === to) return path;
    for (const [a, b] of maps[map].edges) {
      const j = a.i === i ? b.i : b.i === i ? a.i : -1;
      if (j >= 0 && !seen.has(j)) {
        seen.add(j);
        q.push([...path, j]);
      }
    }
  }
  return [];
}
export const puzzles = [
  "Frekans|Dalga tepelerini eşleştir",
  "Sulama|Nemi hedefe getir",
  "Bobin|Halkaları hizala",
  "Hava filtresi|Kirli hücreleri temizle",
  "Yıldız takibi|Işıkları küçükten büyüğe seç",
  "Yük dengesi|Kasaları hafiften ağıra diz",
  "Numune|Farklı hücreyi bul",
  "Sinyal|Kodu sırayla tekrarla",
  "Basınç|Valfleri dengele",
  "Devre|Yolları yatay çevir",
  "Yörünge|İbreleri kuzeye döndür",
  "Kilit|Soldan sağa kilitle",
  "Şebeke|Tüm düğümleri aydınlat",
  "Tarama|Çift sayıları seç",
  "Yerçekimi|Sıfıra indir",
  "Pist|Çift ışıkları kapat",
  "Isıtıcı|Sıcaklığı ayarla",
  "Kristal|En yüksek değeri bul",
  "Sondaj|Derinliği ayarla",
  "Oksijen|Karışımı dengele",
  "Panel|Güneşe yönelt",
  "Rüzgâr|Okları doğuya çevir",
  "Depo|Eksik hacmi tamamla",
  "Motor|Ateşleme sırasını uygula",
  "Anten|Paraziti temizle",
  "Doku|Tek sayıları seç",
  "Batarya|Tam şarja getir",
  "Kalkan|Dıştan içe seç",
  "Yankı|Kodu tersten gir",
  "Radar|En düşük değeri bul",
];
export function puzzle(k, seed, time = 0) {
  const data = Array.from(
    { length: 6 },
    (_, i) => 1 + ((seed * (i + 3) + i * 13) % 9),
  );
  const rank = [1, 2, 3, 4, 5, 6].sort(
    (a, b) => Math.sin(seed + a) - Math.sin(seed + b),
  );
  if (info(k)) return special(k, seed, rank, time);
  const make = (type, values, goal, order = []) => ({
    type,
    values,
    goal,
    order,
  });
  if ([4, 5, 11, 27].includes(k))
    return make(
      "order",
      rank,
      [],
      (k === 27 ? [1, 6, 2, 5, 3, 4] : [1, 2, 3, 4, 5, 6]).map((x) =>
        k === 11 ? x - 1 : rank.indexOf(x),
      ),
    );
  if ([7, 23, 28].includes(k))
    return make(
      "code",
      rank,
      [],
      rank.slice(0, 4).map((x) => x - 1),
    );
  if ([6, 17, 29].includes(k))
    return make(
      "find",
      k === 6 ? rank.map((x) => (x === 1 ? "◈" : "◇")) : rank,
      [],
      [rank.indexOf(k === 17 ? 6 : 1)],
    );
  if ([13, 25, 15].includes(k))
    return make(
      "select",
      rank,
      [],
      rank.flatMap((x, i) => (x % 2 === (k === 25 ? 1 : 0) ? [i] : [])),
    );
  if ([2, 9, 10, 20, 21].includes(k))
    return make(
      "turn",
      rank.map((x) => x % 4),
      rank.map(() => (k === 10 ? 0 : 1)),
    );
  if ([3, 12, 24].includes(k))
    return make(
      "switch",
      rank.map((x) => x % 2),
      rank.map(() => (k === 12 ? 1 : 0)),
    );
  return make(
    "dial",
    k === 14 ? data.slice(0, 3) : [0, 0, 0],
    data.slice(0, 3).map((x) => (k === 26 ? 10 : k === 14 ? 0 : x)),
  );
}
export function solve(b, i, v, time = 0) {
  if (b.k != null) return operate(b, i, v, time);
  if (!Number.isInteger(i) || i < 0 || i >= b.values.length) return false;
  if (b.order.length) {
    const j = b.type === "select" ? b.order.indexOf(i) : 0;
    if (b.order[j] === i) {
      b.order.splice(j, 1);
      b.values[i] = null;
    }
    return !b.order.length;
  }
  if (b.type === "dial") {
    if (Number.isInteger(v) && v >= 0 && v <= 10) b.values[i] = v;
  } else b.values[i] = (b.values[i] + 1) % (b.type === "turn" ? 4 : 2);
  return b.values.every((x, j) => x === b.goal[j]);
}
