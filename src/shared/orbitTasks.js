// The server owns each puzzle, including timers and partially solved boards.
const modes = {
  0: [
    "wave",
    "Frekans eşleme",
    "Turkuaz dalgayı sarı referansa oturt. Frekansı ve fazı ayarla.",
  ],
  2: [
    "gears",
    "Manyetik kavrama",
    "Üç halkayı kuzeye çevir. Her halka sağındaki halkayı da döndürür.",
  ],
  5: [
    "sort",
    "Yük bandı",
    "İki kasayı seçerek yerlerini değiştir. Hafiften ağıra sırala.",
  ],
  8: [
    "balance",
    "Basınç",
    "Valflerle iki hazneyi eşitle. Birinden çıkan gaz diğerine geçer.",
  ],
  9: ["wire", "Kablo onarımı", "Soldaki uçları sağdaki eş simgelerle bağla."],
  10: [
    "memory",
    "Yıldız çiftleri",
    "İki yıldız aç. Aynı simgeli çiftleri bul.",
  ],
  12: [
    "grid",
    "Şebeke",
    "Bütün ışıkları söndür. Bir hücre kendisini ve kenar komşularını değiştirir.",
  ],
  14: [
    "sum",
    "Karşı ağırlık",
    "Kütleleri seçerek hedef ağırlığa ulaş. Tekrar dokunarak çıkarabilirsin.",
  ],
  15: [
    "slide",
    "Pist kılavuzu",
    "Boşluğa komşu parçaları kaydır. Üst sıra 1, 2, 3 ve alt sıra 4, 5, boş olmalı.",
  ],
  17: [
    "bits",
    "Kristal kodu",
    "İstenen sayıyı ikili gösterime çevir. Her açık anahtar kendi değerini ekler.",
  ],
  18: [
    "path",
    "Sondaj",
    "İşaretli sondadan başlayıp komşu karelerle damara ulaş. Kayalara girme.",
  ],
  19: [
    "pump",
    "Oksijen",
    "Pompayla basıncı yeşil aralığa getir ve orada sabitle. Basınç zamanla azalır.",
  ],
  20: ["solar", "Güneş izleyici", "Güneş yeşil çizgiye geldiğinde kilitle."],
  22: [
    "pour",
    "Su deposu",
    "5 ve 3 litrelik kapları doldur, boşalt veya birbirine aktar. Büyük kapta 4 litre bırak.",
  ],
  26: [
    "charge",
    "Batarya",
    "Şarj düğmesini belirtilen süre boyunca basılı tutup bırak.",
  ],
};
export const info = (k) => modes[k];
const neighbors = (a, b) =>
  Math.abs((a % 3) - (b % 3)) +
    Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) ===
  1;
function flip(v, i) {
  v.forEach((x, j) => {
    if (i === j || neighbors(i, j)) v[j] = 1 - x;
  });
}
export function special(k, seed, rank, time) {
  if (!modes[k]) return;
  const type = modes[k][0],
    b = {
      type,
      k,
      values: rank.slice(),
      goal: [],
      order: [],
      at: time,
      selected: -1,
    };
  const n = (seed % 5) + 1;
  switch (type) {
    case "wave":
      b.values = [1, 0];
      b.goal = [n + 1, seed % 7];
      break;
    case "gears":
      b.values = [n % 4, (n + 1) % 4, (n + 2) % 4];
      break;
    case "sort":
      if (rank.join("") === "123456") b.values.reverse();
      break;
    case "balance":
      b.values = [10 + n, 10 - n];
      break;
    case "wire":
      b.values = rank.slice(0, 4);
      b.right = [
        ...b.values.slice((n % 3) + 1),
        ...b.values.slice(0, (n % 3) + 1),
      ];
      break;
    case "memory":
      b.values = rank.map((x) => x % 3);
      b.matched = [];
      break;
    case "grid":
      b.values = Array(9).fill(0);
      for (const i of rank.slice(0, 3)) flip(b.values, i);
      break;
    case "sum":
      b.goal = [rank[0] + rank[1] + rank[2]];
      b.chosen = [];
      break;
    case "slide": {
      b.values = [1, 2, 3, 4, 5, 0];
      let pos = 5,
        last = -1;
      for (let j = 0; j < 5 + 2 * n; j++) {
        const options = [0, 1, 2, 3, 4, 5].filter(
            (i) => i !== last && neighbors(i, pos),
          ),
          next = options[(seed + j) % options.length];
        b.values[pos] = b.values[next];
        b.values[next] = 0;
        last = pos;
        pos = next;
      }
      break;
    }
    case "bits":
      b.values = [0, 0, 0, 0, 0];
      b.goal = [(seed % 30) + 1];
      break;
    case "path":
      b.values = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      b.pos = 0;
      b.values[seed % 2 ? 1 : 3] = -1;
      b.values[4] = -1;
      break;
    case "pump":
      b.values = [0];
      b.goal = [50 + n * 5];
      break;
    case "solar":
      b.goal = [20 + n * 10];
      break;
    case "pour":
      b.values = [0, 0];
      break;
    case "charge":
      b.goal = [1 + n * 0.25];
      break;
  }
  return b;
}
export const pressure = (b, t) => Math.max(0, b.values[0] - 5 * (t - b.at));
export const sunlight = (b, t) => 50 - 50 * Math.cos((t - b.at) * 2);
export function operate(b, i, w, t) {
  if (!Number.isInteger(i) || i < 0 || i > 8 || !Number.isFinite(t))
    return false;
  const v = b.values,
    j = b.selected;
  switch (b.type) {
    case "wave":
      if (i < 2 && Number.isInteger(w) && w >= (i ? 0 : 1) && w <= (i ? 6 : 6))
        v[i] = w;
      return v.every((x, z) => x === b.goal[z]);
    case "gears":
      if (i < 3) {
        v[i] = (v[i] + 1) % 4;
        if (i < 2) v[i + 1] = (v[i + 1] + 1) % 4;
      }
      return v.every((x) => !x);
    case "sort":
      if (i >= 6) return false;
      if (j < 0) b.selected = i;
      else {
        [v[i], v[j]] = [v[j], v[i]];
        b.selected = -1;
      }
      return v.every((x, z) => x === z + 1);
    case "balance":
      if (i < 2 && v[i] > 0) {
        v[i]--;
        v[1 - i]++;
      }
      return v[0] === v[1];
    case "wire":
      if (i < 4 && v[i]) b.selected = i;
      else if (i < 8 && j >= 0 && b.right[i - 4] === v[j]) {
        b.right[i - 4] = v[j] = 0;
        b.selected = -1;
      }
      return v.every((x) => !x);
    case "memory":
      if (i >= 6 || b.matched.includes(i) || j === i) return false;
      if (t < b.hideUntil) return false;
      b.second = -1;
      if (j < 0) b.selected = i;
      else {
        if (v[i] === v[j]) b.matched.push(i, j);
        else {
          b.second = i;
          b.first = j;
          b.hideUntil = t + 0.85;
        }
        b.selected = -1;
      }
      return b.matched.length === 6;
    case "grid":
      flip(v, i);
      return v.every((x) => !x);
    case "sum":
      if (i >= 6) return false;
      b.chosen = b.chosen.includes(i)
        ? b.chosen.filter((x) => x !== i)
        : [...b.chosen, i];
      return b.chosen.reduce((s, x) => s + v[x], 0) === b.goal[0];
    case "slide": {
      const z = v.indexOf(0);
      if (i < 6 && neighbors(i, z)) {
        v[z] = v[i];
        v[i] = 0;
      }
      return v.join("") === "123450";
    }
    case "bits":
      if (i < 5) v[i] = 1 - v[i];
      return v.reduce((s, x, z) => s + x * 2 ** z, 0) === b.goal[0];
    case "path":
      if (neighbors(i, b.pos) && v[i] !== -1) {
        v[b.pos] = 1;
        b.pos = i;
      }
      return b.pos === 8;
    case "pump":
      v[0] = Math.min(100, pressure(b, t) + (i === 0 ? 14 : 0));
      b.at = t;
      return i === 1 && Math.abs(v[0] - b.goal[0]) <= 6;
    case "solar":
      return i === 0 && Math.abs(sunlight(b, t) - b.goal[0]) <= 12;
    case "pour": {
      const a = i % 2,
        c = [5, 3];
      if (i < 2) v[a] = c[a];
      else if (i < 4) v[a] = 0;
      else if (i < 6) {
        const d = Math.min(v[a], c[1 - a] - v[1 - a]);
        v[a] -= d;
        v[1 - a] += d;
      }
      return v[0] === 4;
    }
    case "charge":
      if (i === 0 && b.since == null) b.since = t;
      if (i === 1 && b.since != null) {
        const d = t - b.since;
        delete b.since;
        return d >= b.goal[0];
      }
      return false;
  }
  return false;
}
