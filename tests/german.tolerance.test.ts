import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { evaluatePersonalAnswer } from "../src/server/german/personalExercises";
import type { PersonalQuestion } from "../src/shared/germanPersonal";

test("Typed personal answers accept equivalents and report spelling slips without losing mastery credit", async () => {
  const db = createClient({ url: ":memory:" });
  try {
    for (const [lang, expected, entered, outcome] of [
      ["tr", "doğrudan, hemen", "direkt", "ok"],
      ["tr", "doğrudan, hemen", "hemen", "ok"],
      ["tr", "doğrudan, hemen", "diretk", "typo"],
      ["tr", "doğrudan", "dogrudan", "typo"],
      ["tr", "teşekkürler", "tesekkurler", "typo"],
      ["tr", "Ben bugün okula gidiyorum.", "Bugün ben okula gidiyorum", "ok"],
      ["de", "Ich spiele heute Fußball.", "Heute spiele ich Fußball.", "ok"],
      ["de", "die Schule", "die Shcule", "typo"],
      ["de", "die Straße", "die Strasse", "typo"],
      ["de", "die Prüfung", "die Prufung", "typo"],
      ["spelling", "die Schule", "die schule", "typo"],
      ["spelling", "die Schule", "der Schule", "no"],
      ["de", "der Mann", "die Frau", "no"],
      ["tr", "çalışıyorum", "çalışmıyorum", "no"],
      ["tr", "direkt", "direktt", "typo"],
      ["tr", "almak", "almamak", "no"],
      ["tr", "doğrudan", "direkt değil", "no"],
      ["tr", "Eve geldim, seni gördüm.", "Eve geldim", "no"],
      ["de", "Ich liebe dich.", "Du liebst mich.", "no"],
      ["de", "Ich sehe Anna.", "Anna sieht mich.", "no"],
      ["de", "Ich habe Zeit.", "Ich habe keine Zeit.", "no"],
      ["de", "gehen", "sehen", "no"],
      ["tr", "kitap", "kitaplar", "no"],
    ]) {
      const question: PersonalQuestion = {
        id: "1",
        vocabId: "1",
        vocabIds: ["1"],
        mode: lang === "spelling" ? "spelling" : lang === "tr" ? "translation_de_tr" : "translation_tr_de",
        direction: lang === "tr" ? "de_tr" : "tr_de",
        prompt: "direkt",
        expectedAnswer: expected,
        acceptableAnswers: [expected],
        displayMeta: { de: lang === "tr" ? "direkt" : expected, tr: expected },
        contextTag: "test",
        fingerprint: "test",
        cefrLevel: "A1",
        aiGenerated: false,
      };
      const result = await evaluatePersonalAnswer(db, {
        question,
        userId: 1,
        userAnswer: entered,
        useAI: false,
      });
      assert.equal(result.isCorrect, outcome !== "no", expected + " / " + entered);
      if (outcome !== "no") assert.ok(result.creditEligible);
      if (outcome === "typo") assert.match(result.feedbackTr, /yazım hatası/, entered);
    }
  } finally {
    db.close();
  }
});
