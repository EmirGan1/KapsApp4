// Append only. Existing profiles store answers by index.
export const questions = [
  "Takım sporlarını sever mi?",
  "Bilgisayarda oyun oynamaktan hoşlanır mı?",
  "Sabahları erken kalkmayı sever mi?",
  "Kedileri köpeklere tercih eder mi?",
  "Boş zamanında kitap okur mu?",
  "Bir müzik aleti çalar mı?",
  "Tatlı yerine tuzlu atıştırmalıkları seçer mi?",
  "Yeni insanlarla ilk konuşmayı genelde o mu başlatır?",
  "Matematik bulmacalarını sever mi?",
  "Deniz tatilini dağ tatiline tercih eder mi?",
  "Fotoğraf çekmeyi sever mi?",
  "Arkadaş grubunda planı genelde o mu yapar?",
  "Korku filmi izlemekten hoşlanır mı?",
  "Toplu taşımada müzik dinler mi?",
  "Yemek yapmayı sever mi?",
  "Çizim yapmaktan hoşlanır mı?",
  "Satranç oynamayı sever mi?",
  "Yazın yerine kışı tercih eder mi?",
  "Bir konuyu anlatırken sık sık şaka yapar mı?",
  "Programlama veya robotikle ilgilenir mi?",
];
// Tie breakers are derived only from the public game name, never the account name.
const nameRules: [string, (name: string) => boolean][] = [
  ["Oyun adı en az beş harfli mi?", (name) => Array.from(name).length >= 5],
  [
    "Oyun adı bir sesli harfle mi başlıyor?",
    (name) => /^[aeıioöuü]/.test(name),
  ],
  [
    "Oyun adının ilk harfi Türk alfabesinde A ile K arasında mı?",
    (name) => /^[a-kçğıİ]/.test(name),
  ],
  ["Oyun adının son harfi sesli mi?", (name) => /[aeıioöuü]$/.test(name)],
  [
    "Oyun adında aynı harf birden fazla kez var mı?",
    (name) => new Set(name).size < name.length,
  ],
  ["Oyun adında A harfi var mı?", (name) => name.includes("a")],
];
export const gameQuestions = [...questions, ...nameRules.map(([q]) => q)];
export function responseFor(p: Person, index: number) {
  if (index < questions.length) return p.answers[index] ?? 2;
  const name = p.name.toLocaleLowerCase("tr").replace(/[^a-zçğıöşü]/g, "");
  return name ? (nameRules[index - questions.length][1](name) ? 4 : 0) : 2;
}
export const choices = ["Hayır", "Sanmıyorum", "Bilmiyorum", "Sanırım", "Evet"];
export type Person = { name: string; answers: number[] };
export type Turn = { index: number; value: number };
export type Step =
  | { index: number; remaining: number; guess?: never }
  | { guess: string[]; remaining: number; index?: never };
export const samples: Person[] = [
  {
    name: "Duru",
    answers: [0, 1, 4, 4, 4, 4, 0, 1, 3, 4, 4, 0, 1, 4, 4, 4, 0, 0, 1, 0],
  },
  {
    name: "Atlas",
    answers: [4, 4, 0, 0, 0, 0, 4, 4, 4, 0, 1, 4, 4, 4, 0, 0, 4, 4, 4, 4],
  },
  {
    name: "Ece",
    answers: [4, 0, 4, 4, 4, 0, 4, 4, 1, 4, 0, 4, 0, 1, 4, 0, 4, 0, 4, 0],
  },
  {
    name: "Mert",
    answers: [0, 4, 0, 0, 4, 4, 0, 0, 4, 0, 4, 0, 4, 0, 0, 4, 0, 4, 0, 4],
  },
];
// A neutral answer carries no evidence. Ask the question with the greatest
// weighted variance among likely candidates, discounting unknown attributes.
export function decide(pool: Person[], history: Turn[]): Step {
  if (!pool.length) throw Error("Empty pool");
  const ranked = pool
    .map((p) => {
      let loss = 0;
      for (const { index, value } of history) {
        const a = responseFor(p, index);
        if (value !== 2) loss += a === 2 ? 0.55 : Math.abs(value - a) * 0.64;
      }
      return { p, loss };
    })
    .sort((a, b) => a.loss - b.loss);
  const weights = ranked.map((r) => Math.exp(ranked[0].loss - r.loss));
  const sum = weights.reduce((x, y) => x + y, 0);
  const remaining = weights.filter((w) => w > 0.08).length;
  let index = -1,
    best = 1e-8;
  const asked = new Set(history.map((h) => h.index));
  gameQuestions.forEach((_, i) => {
    if (asked.has(i)) return;
    let a = 0,
      b = 0,
      n = 0;
    ranked.forEach(({ p }, k) => {
      const x = responseFor(p, i) - 2;
      if (x === 0) return;
      const w = weights[k];
      a += x * w;
      b += x * x * w;
      n += w;
    });
    const spread = n
      ? ((b - (a * a) / n) / sum) * (i < questions.length ? 1 : 0.025)
      : 0;
    if (spread > best) {
      best = spread;
      index = i;
    }
  });
  const known = history.filter((t) => t.value !== 2).length;
  if (index < 0 || (known >= 3 && 1 / sum > 0.94) || history.length >= 14) {
    const tied = ranked.filter((r) => r.loss - ranked[0].loss < 0.001);
    return {
      remaining,
      guess: known && tied.length <= 3 ? tied.map((r) => r.p.name) : [],
    };
  }
  return { index, remaining };
}
