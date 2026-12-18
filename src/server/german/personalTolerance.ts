import type { PersonalQuestion } from "../../shared/germanPersonal";
import type { GradedPersonalAnswer } from "./personalExercises";

// Equivalents apply to entire glosses, never to arbitrary substrings.
const equivalents = {
  tr: [
    ["direkt", "doğrudan", "dolaysız", "doğrudan doğruya"],
    ["hemen", "derhal", "anında"],
    ["ama", "fakat", "ancak", "lakin"],
    ["veya", "ya da"],
    ["çünkü", "zira"],
    ["örneğin", "mesela"],
    ["elbette", "tabii ki", "tabi ki"],
    ["yanıt", "cevap"],
    ["soru", "sual"],
    ["kıyafet", "giysi"],
    ["araba", "otomobil"],
    ["hızlı", "çabuk"],
    ["gerekli", "lazım"],
    ["öğrenci", "talebe"],
    ["yardım etmek", "yardımcı olmak"],
    ["teşekkür ederim", "teşekkürler"],
  ],
  de: [
    ["direkt", "unmittelbar"],
    ["zum Beispiel", "beispielsweise"],
    ["das Auto", "der Wagen"],
    ["das Fahrrad", "das Rad"],
    ["sofort", "umgehend"],
    ["danke", "vielen Dank"],
  ],
};

function fold(s: string) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i").replaceAll("ß", "ss");
}

// Optimal string alignment with adjacent transpositions. Only short words reach this step.
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => i + j),
  );
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

function typo(target: string, answer: string, lang: "de" | "tr") {
  const words = target.split(" "),
    typed = answer.split(" ");
  if (words.length !== typed.length) return false;
  let edits = 0;
  for (let i = 0; i < words.length; i++) {
    const a = words[i],
      b = typed[i];
    if (a === b) continue;
    if (!/^\p{L}+$/u.test(a) || !/^\p{L}+$/u.test(b) || Math.max(a.length, b.length) > 48) return false;
    if (
      lang === "de" &&
      [a, b].some((x) => /^(der|die|das|dem|den|des|ein|eine|kein\w*|nicht|nie|ohne|mit)$/.test(x))
    )
      return false;
    const x = fold(a),
      y = fold(b);
    if (x === y) {
      if (
        [
          "schon",
          "wurde",
          "konnte",
          "musste",
          "durfte",
          "wollte",
          "hatte",
          "ol",
          "kar",
          "sik",
          "dis",
        ].includes(x)
      )
        return false;
      continue;
    }
    const min = Math.min(x.length, y.length);
    if (min < 4 || Math.abs(x.length - y.length) > 2) return false;
    if (lang === "tr" && /m[ae]m[ae]k$/.test(x) !== /m[ae]m[ae]k$/.test(y)) return false;
    // Keep inflection changes, negation and short real-word substitutions out of fuzzy grading.
    if (lang === "tr") {
      const negative = /m(?:[iu]yor|[ae](?:di|du|z|yacak|yecek|mak|mek|dim|mis))/;
      if (negative.test(x) !== negative.test(y)) return false;
    }
    if (x.startsWith(y) || y.startsWith(x)) {
      if (y === x + x.at(-1) && ++edits === 1) continue;
      return false;
    }
    const swapped = x.length === y.length && [...x].sort().join("") === [...y].sort().join("");
    if (!swapped && (min < 5 || x[0] !== y[0] || x.at(-1) !== y.at(-1))) return false;
    edits += distance(x, y);
    if (edits > (min >= 10 ? 2 : 1)) return false;
  }
  return true;
}

export function tolerantAnswer(q: PersonalQuestion, raw: string): GradedPersonalAnswer | undefined {
  const lang = q.direction === "de_tr" ? "tr" : "de";
  const clean = (s: string) =>
    s
      .normalize("NFC")
      .trim()
      .replace(/\s+/gu, " ")
      .replace(/[.!?]+$/u, "");
  const norm = (s: string) => clean(s).toLocaleLowerCase(lang);
  const typed = norm(raw);
  if (!typed || typed.length > 400) return;
  const forms = new Set([q.expectedAnswer, ...q.acceptableAnswers]);
  const translation = q.mode === "flashcards" || q.mode.startsWith("translation_");
  if (
    translation &&
    lang === "tr" &&
    !/[.!?]/.test(q.displayMeta.de) &&
    q.expectedAnswer === q.displayMeta.tr &&
    !/[.!?]/.test(q.expectedAnswer)
  ) {
    for (const part of q.expectedAnswer.split(/[,;]/)) if (part.trim()) forms.add(part.trim());
  }
  if (translation) {
    // Move only time expressions, preserving subject, verb, objects and negation.
    for (const form of [...forms]) {
      const parts = clean(form).split(" ");
      if (parts.length < 3 || /[,;:]/.test(form)) continue;
      if (
        lang === "tr" &&
        /^(ben|sen|o|biz|siz|onlar)$/iu.test(parts[0]) &&
        /^(bugün|yarın|dün|şimdi|bazen|genellikle)$/iu.test(parts[1])
      ) {
        forms.add([parts[1], parts[0], ...parts.slice(2)].join(" "));
      }
      if (
        lang === "tr" &&
        /^(bugün|yarın|dün|şimdi|bazen|genellikle)$/iu.test(parts[0]) &&
        /^(ben|sen|o|biz|siz|onlar)$/iu.test(parts[1])
      ) {
        forms.add([parts[1], parts[0], ...parts.slice(2)].join(" "));
      }
      if (
        lang === "de" &&
        /^(ich|du|er|sie|es|wir|ihr)$/iu.test(parts[0]) &&
        /^(heute|morgen|gestern|jetzt|oft|manchmal)$/iu.test(parts[2])
      ) {
        forms.add(
          [
            parts[2][0].toUpperCase() + parts[2].slice(1),
            parts[1],
            parts[0].toLowerCase(),
            ...parts.slice(3),
          ].join(" "),
        );
      }
      if (
        lang === "de" &&
        /^(heute|morgen|gestern|jetzt|oft|manchmal)$/iu.test(parts[0]) &&
        /^(ich|du|er|sie|es|wir|ihr)$/iu.test(parts[2])
      ) {
        forms.add(
          [
            parts[2][0].toUpperCase() + parts[2].slice(1),
            parts[1],
            parts[0].toLowerCase(),
            ...parts.slice(3),
          ].join(" "),
        );
      }
    }
    const original = new Set([...forms].map(norm));
    for (const group of equivalents[lang]) {
      if (group.some((s) => original.has(norm(s)))) group.forEach((s) => forms.add(s));
    }
  }
  const exact = [...forms].find((s) => norm(s) === typed);
  const candidate = exact ?? [...forms].find((s) => typo(norm(s), typed, lang));
  if (!candidate) return;
  const correction = !exact || (lang === "de" && clean(candidate) !== clean(raw));
  if (!correction && candidate === q.expectedAnswer) return;
  return {
    isCorrect: true,
    creditEligible: true,
    selfAssessed: false,
    skipped: false,
    aiEvaluated: false,
    feedbackTr: correction
      ? `Anlam doğru, küçük bir yazım hatası var. Doğru yazılış: „${candidate}“. Yanıtın doğru sayıldı.`
      : `Doğru! „${candidate}“ de kabul edilir. Notlarındaki karşılık: „${q.expectedAnswer}“.`,
    errorTags: correction ? ["yazım"] : [],
  };
}
