import type { Client } from "@libsql/client";
import type { PersonalVocabItemDTO as Word, PersonalQuestion } from "../../shared/germanPersonal";
import { deterministicShuffle as shuffle } from "./distractors";
import { createHash, randomUUID } from "node:crypto";

const colors: Record<string, string> = {
  rot: "#dc2626",
  blau: "#135ce5",
  grün: "#169447",
  gelb: "#ffda00",
  schwarz: "#111111",
  weiß: "#ffffff",
  grau: "#888888",
  rosa: "#ffafcd",
  lila: "#b477eb",
  violett: "#7818c9",
  orange: "#ff8100",
  braun: "#864822",
};
const clothes: Record<string, string> = {
  Kleid: "👗",
  Hemd: "👔",
  Schuh: "👞",
  Socke: "🧦",
  Handschuh: "🧤",
  Jeans: "👖",
  Schal: "🧣",
  Hose: "👖",
  Jacke: "🧥",
  Hut: "🎩",
  "T-Shirt": "👕",
  Stiefel: "👢",
};
const gaps: Record<string, [string, string]> = {
  wenn: ["___ ich Zeit habe, spiele ich Fußball.", "Zamanım olduğunda futbol oynarım."],
  aber: ["Ich bin müde, ___ ich kann nicht schlafen.", "Yorgunum ama uyuyamıyorum."],
  und: ["Ich kaufe Brot ___ Milch.", "Ekmek ve süt alıyorum."],
  oder: ["Möchtest du Tee ___ Kaffee?", "Çay mı yoksa kahve mi istersin?"],
  damit: ["Ich spreche langsam, ___ du mich verstehst.", "Beni anlaman için yavaş konuşuyorum."],
  weil: ["Ich bleibe zu Hause, ___ ich krank bin.", "Hasta olduğum için evde kalıyorum."],
  mit: ["Ich fahre ___ dem Bus.", "Otobüsle gidiyorum."],
  ohne: ["Ich trinke Kaffee ___ Zucker.", "Şekersiz kahve içiyorum."],
  seit: ["Ich lerne ___ einem Jahr Deutsch.", "Bir yıldır Almanca öğreniyorum."],
  zwischen: ["Der Stuhl steht ___ den Tischen.", "Sandalye masaların arasında."],
  nach: ["Wir fahren ___ Berlin.", "Berlin’e gidiyoruz."],
  wo: ["___ wohnst du?", "Nerede oturuyorsun?"],
  wann: ["___ beginnt der Kurs?", "Kurs ne zaman başlıyor?"],
  warum: ["___ lernst du Deutsch?", "Neden Almanca öğreniyorsun?"],
};
const key = (w: Word) =>
  w.de
    .trim()
    .toLowerCase()
    .replace(/^(der|die|das) /, "");
function topic(w: Word) {
  if (Object.hasOwn(colors, key(w))) return "Farben";
  if (Object.hasOwn(gaps, key(w))) return "Lücken";
  return w.category || w.partOfSpeech;
}

// Keep mastery priority within each freshness tier. Interleave categories without
// discarding the user's filters or requiring a fixed number of topics.
export async function rotateTargets(db: Client, userId: number, ranked: Word[], limit: number) {
  const rows = (
    await db.execute({
      sql: `SELECT vocab_id, MAX(created_at) AS last_seen
    FROM german_personal_question_history WHERE user_id=? GROUP BY vocab_id ORDER BY last_seen DESC`,
      args: [userId],
    })
  ).rows;
  const age = new Map(rows.map((r) => [String(r.vocab_id), String(r.last_seen)]));
  const recent = new Set(rows.slice(0, limit * 2).map((r) => String(r.vocab_id)));
  const groups = new Map<string, Word[]>();
  for (const w of ranked) {
    const group = groups.get(topic(w)) ?? [];
    group.push(w);
    groups.set(topic(w), group);
  }
  const random = new Map(ranked.map((w) => [w.id, Math.random()]));
  const priority = new Map(ranked.map((w, i) => [w.id, i]));
  const score = (w: Word) => (priority.get(w.id)! / ranked.length) * 0.5 + random.get(w.id)!;
  const ordered = [...groups.values()].map((list) => list.sort((a, b) => score(a) - score(b)));
  const candidates = ordered.flatMap((list) => list.map((w, i) => ({ w, i })));
  candidates.sort(
    (a, b) =>
      Number(recent.has(a.w.id)) - Number(recent.has(b.w.id)) ||
      (age.get(a.w.id) ?? "").localeCompare(age.get(b.w.id) ?? "") ||
      a.i - b.i ||
      score(a.w) - score(b.w),
  );
  const result: Word[] = [];
  const used = new Set<string>();
  while (candidates.length && result.length < limit) {
    const first = candidates[0].w;
    const j = candidates.findIndex(
      ({ w }) =>
        recent.has(first.id) === recent.has(w.id) &&
        age.get(first.id) === age.get(w.id) &&
        (!result.length || topic(w) !== topic(result[result.length - 1])),
    );
    const [{ w }] = candidates.splice(Math.max(0, j), 1);
    if (used.has(key(w))) continue;
    result.push(w);
    used.add(key(w));
  }
  return result;
}

export function themed(w: Word, pool: Word[], seed: string): PersonalQuestion[] {
  const tasks: PersonalQuestion[] = [];
  const de = w.de.trim(),
    noun = de.replace(/^(der|die|das) /, ""),
    word = key(w);
  function choice(
    tag: string,
    prompt: string,
    subPrompt: string,
    answer: string,
    others: string[],
    swatch?: string,
  ) {
    const options = [...new Set(others.filter((x) => x && x !== answer))];
    if (options.length < 2) return;
    const salt = seed + w.id + tag;
    tasks.push({
      id: randomUUID(),
      vocabId: w.id,
      vocabIds: [w.id],
      mode: "multiple_choice",
      direction: "tr_de",
      prompt,
      subPrompt,
      swatch,
      contextTag: tag,
      cefrLevel: w.cefrLevel,
      variant: "choice",
      aiGenerated: false,
      options: shuffle([answer, ...shuffle(options, salt).slice(0, 3)], salt + "opts"),
      expectedAnswer: answer,
      acceptableAnswers: [answer],
      displayMeta: { de, tr: w.tr },
      fingerprint: createHash("sha256")
        .update(JSON.stringify([w.id, tag, prompt, answer]))
        .digest("hex"),
    });
  }
  if (w.notes?.startsWith("Falsch: ") && w.notes.slice(8) !== de) {
    const valid = shuffle([true, false], seed + w.id)[0];
    const prompt = valid ? de : w.notes.slice(8);
    const answer = valid ? "Doğru" : "Yanlış";
    tasks.push({
      id: randomUUID(),
      vocabId: w.id,
      vocabIds: [w.id],
      mode: "true_false",
      direction: "de_tr",
      prompt,
      subPrompt: "Bu cümle dil bilgisi açısından doğru mu?",
      contextTag: "correction",
      cefrLevel: w.cefrLevel,
      variant: "choice",
      aiGenerated: false,
      statementIsTrue: valid,
      options: ["Doğru", "Yanlış"],
      expectedAnswer: answer,
      acceptableAnswers: [answer],
      displayMeta: { de, tr: w.tr },
      fingerprint: createHash("sha256")
        .update(JSON.stringify([w.id, prompt, answer]))
        .digest("hex"),
    });
  }
  if (Object.hasOwn(colors, word))
    choice(
      "color",
      "Bu hangi renk?",
      "Farben · Almanca karşılığını seç.",
      de,
      Object.keys(colors).filter((x) => x !== word && !["lila", "violett"].includes(x)),
      colors[word],
    );
  if (Object.hasOwn(clothes, noun))
    choice(
      "outfit",
      clothes[noun] + "  " + w.tr,
      "Kleidung · Giysiyi artikeliyle seç.",
      de,
      pool.filter((x) => x.category === w.category && key(x) !== word && x.tr !== w.tr).map((x) => x.de),
    );
  if (Object.hasOwn(gaps, word)) {
    const [sentence, tr] = gaps[word];
    const options = ["wenn", "aber", "und", "oder", "damit", "weil"].includes(word)
      ? ["wenn", "aber", "und", "oder", "damit", "weil"]
      : word.startsWith("w")
        ? ["wann", "warum", "wo", "wie"]
        : ["mit", "seit", "ohne", "zwischen", "nach"];
    const format = (s: string) => (sentence.startsWith("_") ? s[0].toUpperCase() + s.slice(1) : s);
    choice("gap", sentence, tr, format(word), options.map(format));
  }
  if (/^(der|die|das) /.test(de)) {
    choice("article", "___ " + noun, w.tr + " · Doğru artikeli seç.", de.split(" ")[0], [
      "der",
      "die",
      "das",
    ]);
    if (/^die [\p{L}-]+$/u.test(w.plural))
      choice(
        "plural",
        de + " → ?",
        "Çoğul biçimini seç.",
        w.plural,
        pool.map((x) => x.plural).filter((x) => /^die [\p{L}-]+$/u.test(x)),
      );
  }
  return tasks;
}
