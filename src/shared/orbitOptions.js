const yes = ["Kapalı", "Açık"];
const counts = [0, 1, 2, 3, 4, 5];
const sight = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
export const settings = [
  ["randomMap", "Rastgele bölge", 0, yes],
  ["language", "Maç anons dili", 0, ["Türkçe", "English"]],
  ["crewView", "Ekip görüşü ×", 1, sight],
  ["spyView", "Sızmacı görüşü ×", 1.25, sight],
  ["initial", "İlk saldırı (sn)", 25, [5, 10, 15, 20, 25, 30, 45, 60]],
  ["lock", "Kapı kilidi (sn)", 12, [5, 10, 12, 15, 20, 30]],
  ["tunnel", "Geçit bekleme (sn)", 12, [0, 5, 12, 20, 30, 60]],
  ["callsMax", "Kişi başına çağrı", 1, counts],
  ["callDelay", "Çağrı aralığı (sn)", 15, [0, 10, 15, 30, 60]],
  ["discussion", "Tartışma (sn)", 0, [0, 10, 20, 30, 45, 60]],
  ["anonymous", "Gizli oy", 1, yes],
  ["reveal", "Rolü açıkla", 0, yes],
  ["short", "Kısa görev", 2, counts],
  ["medium", "Orta görev", 2, counts],
  ["multi", "İki aşamalı görev", 0, counts],
  ["progress", "Ekip ilerlemesi", 1, yes],
  ["interval", "İlerleme yenileme (sn)", 1, [1, 3, 5, 10, 30]],
  ["dust", "Vesper toz fırtınası", 1, yes],
  ["effects", "Çevre efektleri", 1, yes],
  ["monitor", "Güvenlik sensörleri", 1, yes],
  ["regional", "Bölgeye özgü kriz", 0, yes],
];
export const options = Object.fromEntries(settings.map(([k, , v]) => [k, v]));
export const presets = [
  ["Klasik", {}],
  [
    "Hızlı Oyun",
    {
      speed: 1.5,
      short: 2,
      medium: 1,
      cool: 15,
      initial: 10,
      meeting: 15,
      crisis: 35,
    },
  ],
  [
    "Rekabetçi",
    {
      skill: 2,
      crewView: 0.75,
      spyView: 1.5,
      short: 1,
      medium: 3,
      multi: 2,
      progress: 0,
      discussion: 20,
      regional: 1,
    },
  ],
  [
    "Arkadaşlarla Eğlence",
    {
      randomMap: 1,
      skill: 0,
      speed: 1.25,
      callsMax: 3,
      reveal: 1,
      anonymous: 0,
      meeting: 60,
      multi: 1,
    },
  ],
];
export function configure(r, k, v) {
  const item = settings.find((a) => a[0] === k);
  if (!item) return false;
  const choices = item[3];
  if (
    typeof choices[0] === "string" ? ![0, 1].includes(v) : !choices.includes(v)
  )
    return true;
  if (["short", "medium", "multi"].includes(k)) {
    const count = r.short + r.medium + r.multi - r[k] + v;
    if (!count) return true;
    r.count = count;
  }
  r[k] = v;
  r.preset = 4;
  return true;
}
export const sightRadius = (r, spy) =>
  r.alert === 1 && !spy
    ? 118
    : 415 * (spy ? (r.spyView ?? 1) : (r.crewView ?? 1)) * (r.storm ? 0.68 : 1);
