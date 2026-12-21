export const nodes = [
  [120, 120, 'Seralar', '☘'],
  [450, 85, 'Radar', '◉'],
  [780, 120, 'Enerji', 'ϟ'],
  [155, 330, 'Arşiv', '▤'],
  [450, 305, 'Meydan', '✦'],
  [745, 330, 'Telsiz', '⌁'],
  [120, 545, 'Hangar', '✈'],
  [450, 550, 'Çekirdek', '⬡'],
  [780, 545, 'Liman', '⚓'],
] as const;
export const paths = [
  [0, 1],
  [1, 2],
  [3, 4],
  [4, 5],
  [6, 7],
  [7, 8],
  [0, 3],
  [3, 6],
  [1, 4],
  [4, 7],
  [2, 5],
  [5, 8],
];
export const colors = [
  '#ff8662',
  '#70efd6',
  '#ffc556',
  '#beacff',
  '#76c5ff',
  '#ff89c1',
  '#c4e66d',
  '#f6f1e3',
  '#fb5264',
  '#72a2ff',
  '#eba267',
  '#a2cbd3',
];
export const limits = {
  speed: [1, 3, 1],
  agents: [1, 2, 1],
  tasks: [2, 7, 4],
  cooldown: [10, 60, 25],
  meeting: [20, 120, 45],
  calls: [0, 3, 1],
  vision: [1, 2, 1],
  crisis: [30, 90, 45],
};
export function neighbors(i: number) {
  return paths.filter((p) => p.includes(i)).map((p) => (p[0] === i ? p[1] : p[0]));
}
export const patterns = [
  [1, 2, 3, 4, 5, 6],
  [6, 5, 4, 3, 2, 1],
  [1, 3, 5, 2, 4, 6],
  [2, 4, 6, 1, 3, 5],
  [1, 2, 3, 4, 5, 6],
  [1, 6, 2, 5, 3, 4],
  [3, 4, 2, 5, 1, 6],
  [6, 1, 5, 2, 4, 3],
  [1, 4, 2, 5, 3, 6],
];
export const instructions = [
  'Fideleri küçükten büyüğe sırala',
  'Radar gücünü 6’dan 1’e indir',
  'Önce tek, sonra çift sayıları artan sırayla bağla',
  'Önce çift, sonra tek sayıları artan sırayla diz',
  '',
  'Frekansları eşleştir · 1–6, 2–5, 3–4',
  'Ortadan dışa aç · 3–4, 2–5, 1–6',
  'Basıncı dengele · 6–1, 5–2, 4–3',
  'Yükleri eşleştir · 1–4, 2–5, 3–6',
];
