import { randomUUID } from "node:crypto";
import type {
  StudioCefrLevel,
  StudioTopicPlan,
  StudioVisualOption,
  StudioVisualSpec,
  StudioVisualVariant,
  StudioVocabItem,
} from "../../shared/germanStudio";
import { computeQuestionFingerprint, extractStemTokens, type StoredStudioQuestion } from "./studioStore";

export interface VisualColorDef {
  key: string;
  de: string;
  tr: string;
  hex: string;
  secondaryHex: string;
  /** German adjective forms: nominative m / f / n */
  adjM: string;
  adjF: string;
  adjN: string;
}

export interface VisualObjectDef {
  key: string;
  domain:
    | "clothing"
    | "animal"
    | "food"
    | "furniture"
    | "transport"
    | "weather"
    | "place"
    | "body"
    | "school";
  de: string;
  article: "der" | "die" | "das";
  bareDe: string;
  tr: string;
  /** Whether this object can be deterministically recolored cleanly for color/combined exercises */
  recolorable: boolean;
  defaultColorKey: string;
  /** Canonical match tokens (German + Turkish) */
  aliases: string[];
  /** Natural contextual German prompt/question snippet for visual_contextual */
  contextHintTr?: string;
}

export const STUDIO_VISUAL_COLORS: VisualColorDef[] = [
  { key: "red", de: "rot", tr: "kırmızı", hex: "#E11D48", secondaryHex: "#9F1239", adjM: "roter", adjF: "rote", adjN: "rotes" },
  { key: "blue", de: "blau", tr: "mavi", hex: "#2563EB", secondaryHex: "#1E40AF", adjM: "blauer", adjF: "blaue", adjN: "blaues" },
  { key: "green", de: "grün", tr: "yeşil", hex: "#16A34A", secondaryHex: "#166534", adjM: "grüner", adjF: "grüne", adjN: "grünes" },
  { key: "yellow", de: "gelb", tr: "sarı", hex: "#EAB308", secondaryHex: "#A16207", adjM: "gelber", adjF: "gelbe", adjN: "gelbes" },
  { key: "black", de: "schwarz", tr: "siyah", hex: "#18181B", secondaryHex: "#3F3F46", adjM: "schwarzer", adjF: "schwarze", adjN: "schwarzes" },
  { key: "white", de: "weiß", tr: "beyaz", hex: "#F8FAFC", secondaryHex: "#CBD5E1", adjM: "weißer", adjF: "weiße", adjN: "weißes" },
  { key: "orange", de: "orange", tr: "turuncu", hex: "#F97316", secondaryHex: "#C2410C", adjM: "oranger", adjF: "orange", adjN: "oranges" },
  { key: "purple", de: "lila", tr: "mor", hex: "#9333EA", secondaryHex: "#6B21A8", adjM: "lila", adjF: "lila", adjN: "lila" },
  { key: "pink", de: "rosa", tr: "pembe", hex: "#EC4899", secondaryHex: "#BE185D", adjM: "rosa", adjF: "rosa", adjN: "rosa" },
  { key: "brown", de: "braun", tr: "kahverengi", hex: "#92400E", secondaryHex: "#78350F", adjM: "brauner", adjF: "braune", adjN: "braunes" },
  { key: "gray", de: "grau", tr: "gri", hex: "#64748B", secondaryHex: "#334155", adjM: "grauer", adjF: "graue", adjN: "graues" },
];

export const STUDIO_VISUAL_OBJECTS: VisualObjectDef[] = [
  // Clothing
  { key: "shirt", domain: "clothing", de: "das Hemd", article: "das", bareDe: "Hemd", tr: "gömlek", recolorable: true, defaultColorKey: "blue", aliases: ["hemd", "gömlek"] },
  { key: "tshirt", domain: "clothing", de: "das T-Shirt", article: "das", bareDe: "T-Shirt", tr: "tişört", recolorable: true, defaultColorKey: "red", aliases: ["t-shirt", "tshirt", "tişört", "tisort"] },
  { key: "jacket", domain: "clothing", de: "die Jacke", article: "die", bareDe: "Jacke", tr: "ceket", recolorable: true, defaultColorKey: "green", aliases: ["jacke", "ceket", "mont"] },
  { key: "coat", domain: "clothing", de: "der Mantel", article: "der", bareDe: "Mantel", tr: "palto", recolorable: true, defaultColorKey: "brown", aliases: ["mantel", "palto", "kaban"] },
  { key: "pants", domain: "clothing", de: "die Hose", article: "die", bareDe: "Hose", tr: "pantolon", recolorable: true, defaultColorKey: "blue", aliases: ["hose", "pantolon"] },
  { key: "dress", domain: "clothing", de: "das Kleid", article: "das", bareDe: "Kleid", tr: "elbise", recolorable: true, defaultColorKey: "red", aliases: ["kleid", "elbise"] },
  { key: "sweater", domain: "clothing", de: "der Pullover", article: "der", bareDe: "Pullover", tr: "kazak", recolorable: true, defaultColorKey: "yellow", aliases: ["pullover", "kazak"] },
  { key: "skirt", domain: "clothing", de: "der Rock", article: "der", bareDe: "Rock", tr: "etek", recolorable: true, defaultColorKey: "purple", aliases: ["rock", "etek"] },
  { key: "shoe", domain: "clothing", de: "der Schuh", article: "der", bareDe: "Schuh", tr: "ayakkabı", recolorable: true, defaultColorKey: "black", aliases: ["schuh", "schuhe", "ayakkabı", "ayakkabi"] },
  { key: "scarf", domain: "clothing", de: "der Schal", article: "der", bareDe: "Schal", tr: "atkı", recolorable: true, defaultColorKey: "red", aliases: ["schal", "atkı", "atki"] },
  { key: "hat", domain: "clothing", de: "die Mütze", article: "die", bareDe: "Mütze", tr: "bere", recolorable: true, defaultColorKey: "orange", aliases: ["mütze", "mutze", "bere", "hut", "şapka", "sapka"] },
  { key: "socks", domain: "clothing", de: "die Socke", article: "die", bareDe: "Socke", tr: "çorap", recolorable: true, defaultColorKey: "white", aliases: ["socke", "socken", "çorap", "corap"] },

  // Animals
  { key: "dog", domain: "animal", de: "der Hund", article: "der", bareDe: "Hund", tr: "köpek", recolorable: false, defaultColorKey: "brown", aliases: ["hund", "köpek", "kopek"] },
  { key: "cat", domain: "animal", de: "die Katze", article: "die", bareDe: "Katze", tr: "kedi", recolorable: false, defaultColorKey: "orange", aliases: ["katze", "kedi"] },
  { key: "bird", domain: "animal", de: "der Vogel", article: "der", bareDe: "Vogel", tr: "kuş", recolorable: true, defaultColorKey: "blue", aliases: ["vogel", "kuş", "kus"] },
  { key: "fish", domain: "animal", de: "der Fisch", article: "der", bareDe: "Fisch", tr: "balık", recolorable: true, defaultColorKey: "orange", aliases: ["fisch", "balık", "balik"] },
  { key: "rabbit", domain: "animal", de: "der Hase", article: "der", bareDe: "Hase", tr: "tavşan", recolorable: false, defaultColorKey: "gray", aliases: ["hase", "kaninchen", "tavşan", "tavsan"] },
  { key: "bear", domain: "animal", de: "der Bär", article: "der", bareDe: "Bär", tr: "ayı", recolorable: false, defaultColorKey: "brown", aliases: ["bär", "bar", "ayı", "ayi"] },

  // Food, Fruits & Drinks
  { key: "apple", domain: "food", de: "der Apfel", article: "der", bareDe: "Apfel", tr: "elma", recolorable: true, defaultColorKey: "red", aliases: ["apfel", "elma"] },
  { key: "banana", domain: "food", de: "die Banane", article: "die", bareDe: "Banane", tr: "muz", recolorable: false, defaultColorKey: "yellow", aliases: ["banane", "muz"] },
  { key: "bread", domain: "food", de: "das Brot", article: "das", bareDe: "Brot", tr: "ekmek", recolorable: false, defaultColorKey: "brown", aliases: ["brot", "ekmek"] },
  { key: "cheese", domain: "food", de: "der Käse", article: "der", bareDe: "Käse", tr: "peynir", recolorable: false, defaultColorKey: "yellow", aliases: ["käse", "kase", "peynir"] },
  { key: "coffee", domain: "food", de: "der Kaffee", article: "der", bareDe: "Kaffee", tr: "kahve", recolorable: false, defaultColorKey: "brown", aliases: ["kaffee", "kahve"] },
  { key: "water", domain: "food", de: "das Wasser", article: "das", bareDe: "Wasser", tr: "su", recolorable: false, defaultColorKey: "blue", aliases: ["wasser", "su"] },
  { key: "tomato", domain: "food", de: "die Tomate", article: "die", bareDe: "Tomate", tr: "domates", recolorable: false, defaultColorKey: "red", aliases: ["tomate", "domates"] },
  { key: "carrot", domain: "food", de: "die Karotte", article: "die", bareDe: "Karotte", tr: "havuç", recolorable: false, defaultColorKey: "orange", aliases: ["karotte", "möhre", "havuç", "havuc"] },
  { key: "cake", domain: "food", de: "der Kuchen", article: "der", bareDe: "Kuchen", tr: "pasta / kek", recolorable: false, defaultColorKey: "pink", aliases: ["kuchen", "torte", "pasta", "kek"] },

  // Furniture & Household
  { key: "table", domain: "furniture", de: "der Tisch", article: "der", bareDe: "Tisch", tr: "masa", recolorable: true, defaultColorKey: "brown", aliases: ["tisch", "masa"] },
  { key: "chair", domain: "furniture", de: "der Stuhl", article: "der", bareDe: "Stuhl", tr: "sandalye", recolorable: true, defaultColorKey: "brown", aliases: ["stuhl", "sandalye"] },
  { key: "bed", domain: "furniture", de: "das Bett", article: "das", bareDe: "Bett", tr: "yatak", recolorable: true, defaultColorKey: "blue", aliases: ["bett", "yatak"] },
  { key: "sofa", domain: "furniture", de: "das Sofa", article: "das", bareDe: "Sofa", tr: "koltuk / kanepe", recolorable: true, defaultColorKey: "gray", aliases: ["sofa", "couch", "kanepe", "koltuk"] },
  { key: "lamp", domain: "furniture", de: "die Lampe", article: "die", bareDe: "Lampe", tr: "lamba", recolorable: true, defaultColorKey: "yellow", aliases: ["lampe", "lamba"] },
  { key: "cup", domain: "furniture", de: "die Tasse", article: "die", bareDe: "Tasse", tr: "fincan", recolorable: true, defaultColorKey: "white", aliases: ["tasse", "fincan", "kupa"] },
  { key: "clock", domain: "furniture", de: "die Uhr", article: "die", bareDe: "Uhr", tr: "saat", recolorable: false, defaultColorKey: "gray", aliases: ["uhr", "saat"] },
  { key: "key", domain: "furniture", de: "der Schlüssel", article: "der", bareDe: "Schlüssel", tr: "anahtar", recolorable: false, defaultColorKey: "yellow", aliases: ["schlüssel", "schlussel", "anahtar"] },
  { key: "window", domain: "furniture", de: "das Fenster", article: "das", bareDe: "Fenster", tr: "pencere", recolorable: false, defaultColorKey: "blue", aliases: ["fenster", "pencere"] },
  { key: "door", domain: "furniture", de: "die Tür", article: "die", bareDe: "Tür", tr: "kapı", recolorable: true, defaultColorKey: "brown", aliases: ["tür", "tur", "kapı", "kapi"] },

  // School & Study
  { key: "book", domain: "school", de: "das Buch", article: "das", bareDe: "Buch", tr: "kitap", recolorable: true, defaultColorKey: "blue", aliases: ["buch", "kitap"] },
  { key: "pen", domain: "school", de: "der Stift", article: "der", bareDe: "Stift", tr: "kalem", recolorable: true, defaultColorKey: "red", aliases: ["stift", "kugelschreiber", "bleistift", "kalem"] },
  { key: "backpack", domain: "school", de: "der Rucksack", article: "der", bareDe: "Rucksack", tr: "sırt çantası", recolorable: true, defaultColorKey: "green", aliases: ["rucksack", "tasche", "çanta", "canta"] },
  { key: "notebook", domain: "school", de: "das Heft", article: "das", bareDe: "Heft", tr: "defter", recolorable: true, defaultColorKey: "yellow", aliases: ["heft", "defter"] },

  // Transportation
  { key: "car", domain: "transport", de: "das Auto", article: "das", bareDe: "Auto", tr: "araba", recolorable: true, defaultColorKey: "red", aliases: ["auto", "wagen", "araba", "otomobil"] },
  { key: "bus", domain: "transport", de: "der Bus", article: "der", bareDe: "Bus", tr: "otobüs", recolorable: true, defaultColorKey: "yellow", aliases: ["bus", "otobüs", "otobus"] },
  { key: "train", domain: "transport", de: "der Zug", article: "der", bareDe: "Zug", tr: "tren", recolorable: true, defaultColorKey: "red", aliases: ["zug", "bahn", "s-bahn", "u-bahn", "tren"] },
  { key: "bicycle", domain: "transport", de: "das Fahrrad", article: "das", bareDe: "Fahrrad", tr: "bisiklet", recolorable: true, defaultColorKey: "green", aliases: ["fahrrad", "rad", "bisiklet"] },
  { key: "airplane", domain: "transport", de: "das Flugzeug", article: "das", bareDe: "Flugzeug", tr: "uçak", recolorable: false, defaultColorKey: "blue", aliases: ["flugzeug", "uçak", "ucak"] },
  { key: "ship", domain: "transport", de: "das Schiff", article: "das", bareDe: "Schiff", tr: "gemi", recolorable: false, defaultColorKey: "blue", aliases: ["schiff", "boot", "gemi", "tekne"] },

  // Weather
  { key: "sun", domain: "weather", de: "die Sonne", article: "die", bareDe: "Sonne", tr: "güneş", recolorable: false, defaultColorKey: "yellow", aliases: ["sonne", "sonnig", "güneş", "gunes"] },
  { key: "rain", domain: "weather", de: "der Regen", article: "der", bareDe: "Regen", tr: "yağmur", recolorable: false, defaultColorKey: "blue", aliases: ["regen", "regnen", "yağmur", "yagmur"] },
  { key: "snow", domain: "weather", de: "der Schnee", article: "der", bareDe: "Schnee", tr: "kar", recolorable: false, defaultColorKey: "white", aliases: ["schnee", "schneien", "kar"] },
  { key: "cloud", domain: "weather", de: "die Wolke", article: "die", bareDe: "Wolke", tr: "bulut", recolorable: false, defaultColorKey: "gray", aliases: ["wolke", "bewölkt", "bulut"] },
  { key: "wind", domain: "weather", de: "der Wind", article: "der", bareDe: "Wind", tr: "rüzgâr", recolorable: false, defaultColorKey: "blue", aliases: ["wind", "windig", "rüzgar", "ruzgar"] },

  // Places & Body
  { key: "house", domain: "place", de: "das Haus", article: "das", bareDe: "Haus", tr: "ev", recolorable: true, defaultColorKey: "red", aliases: ["haus", "ev"] },
  { key: "tree", domain: "place", de: "der Baum", article: "der", bareDe: "Baum", tr: "ağaç", recolorable: false, defaultColorKey: "green", aliases: ["baum", "ağaç", "agac"] },
  { key: "flower", domain: "place", de: "die Blume", article: "die", bareDe: "Blume", tr: "çiçek", recolorable: true, defaultColorKey: "pink", aliases: ["blume", "çiçek", "cicek"] },
  { key: "heart", domain: "body", de: "das Herz", article: "das", bareDe: "Herz", tr: "kalp", recolorable: true, defaultColorKey: "red", aliases: ["herz", "kalp"] },
  { key: "hand", domain: "body", de: "die Hand", article: "die", bareDe: "Hand", tr: "el", recolorable: false, defaultColorKey: "orange", aliases: ["hand", "el"] },
  { key: "eye", domain: "body", de: "das Auge", article: "das", bareDe: "Auge", tr: "göz", recolorable: true, defaultColorKey: "blue", aliases: ["auge", "augen", "göz", "goz"] },
];

const COLOR_BY_KEY = new Map(STUDIO_VISUAL_COLORS.map((c) => [c.key, c]));
const COLOR_BY_DE = new Map(STUDIO_VISUAL_COLORS.map((c) => [c.de.toLowerCase(), c]));

function normalizeToken(s: string): string {
  return String(s || "")
    .trim()
    .toLocaleLowerCase("de")
    .replace(/^(der|die|das|ein|eine)\s+/i, "")
    .replace(/[^\p{L}\p{N}-]+/gu, "")
    .trim();
}

export function matchVisualColorFromVocab(v: StudioVocabItem): VisualColorDef | null {
  const deNorm = normalizeToken(v.de);
  const trNorm = v.tr.toLocaleLowerCase("tr");
  for (const c of STUDIO_VISUAL_COLORS) {
    if (deNorm === c.de.toLowerCase() || trNorm.includes(c.tr.toLocaleLowerCase("tr"))) {
      return c;
    }
  }
  return null;
}

export function matchVisualObjectFromVocab(v: StudioVocabItem): VisualObjectDef | null {
  const deNorm = normalizeToken(v.de);
  const trParts = v.tr
    .toLocaleLowerCase("tr")
    .split(/[\/,;]+/)
    .map((p) => p.trim());
  for (const obj of STUDIO_VISUAL_OBJECTS) {
    if (obj.aliases.includes(deNorm) || normalizeToken(obj.bareDe) === deNorm) {
      return obj;
    }
    if (trParts.some((p) => obj.aliases.includes(p))) {
      return obj;
    }
  }
  return null;
}

/**
 * Dynamically detects whether a topic + vocabulary set genuinely benefits from visual exercises.
 * NEVER enables visuals for abstract, grammar-only, academic, or conversational topics.
 */
export function assessVisualSuitability(
  plan: Pick<StudioTopicPlan, "originalPrompt" | "titleTr" | "titleDe" | "category" | "requestKind">,
  vocab: StudioVocabItem[],
): {
  suitable: boolean;
  isColorTopic: boolean;
  hasVisualObjects: boolean;
  domain: string | null;
  matchedColors: Array<{ vocab: StudioVocabItem; color: VisualColorDef }>;
  matchedObjects: Array<{ vocab: StudioVocabItem; obj: VisualObjectDef }>;
  reasonTr: string;
} {
  if (
    plan.requestKind === "grammar" ||
    plan.requestKind === "abstract_academic" ||
    plan.category === "grammar"
  ) {
    return {
      suitable: false,
      isColorTopic: false,
      hasVisualObjects: false,
      domain: null,
      matchedColors: [],
      matchedObjects: [],
      reasonTr: "Soyut veya gramer odaklı konular için görsel sorular yerine dil bilgisi soruları tercih edilir.",
    };
  }

  const matchedColors: Array<{ vocab: StudioVocabItem; color: VisualColorDef }> = [];
  const matchedObjects: Array<{ vocab: StudioVocabItem; obj: VisualObjectDef }> = [];

  for (const v of vocab) {
    const col = matchVisualColorFromVocab(v);
    if (col) matchedColors.push({ vocab: v, color: col });
    const obj = matchVisualObjectFromVocab(v);
    if (obj) matchedObjects.push({ vocab: v, obj });
  }

  const text = `${plan.originalPrompt} ${plan.titleTr} ${plan.titleDe}`.toLocaleLowerCase("tr");
  const explicitlyColor = /\b(renk|renkler|farbe|farben|color|colors|colour)\b/i.test(text);
  const isColorTopic = explicitlyColor || matchedColors.length >= 4;
  const hasVisualObjects = matchedObjects.length >= 3;

  // Determine dominant domain
  const domainCounts = new Map<string, number>();
  for (const m of matchedObjects) {
    domainCounts.set(m.obj.domain, (domainCounts.get(m.obj.domain) || 0) + 1);
  }
  const topDomain = Array.from(domainCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || (isColorTopic ? "colors" : null);

  if (isColorTopic && hasVisualObjects) {
    return {
      suitable: true,
      isColorTopic: true,
      hasVisualObjects: true,
      domain: `${topDomain}+colors`,
      matchedColors,
      matchedObjects,
      reasonTr: "Renk ve görsel nesne kombinasyonu için renkli nesne soruları etkinleştirildi.",
    };
  }

  if (isColorTopic && matchedColors.length >= 3) {
    return {
      suitable: true,
      isColorTopic: true,
      hasVisualObjects: false,
      domain: "colors",
      matchedColors,
      matchedObjects,
      reasonTr: "Renk tanıma ve renkli nesne eşleştirme soruları etkinleştirildi.",
    };
  }

  if (hasVisualObjects) {
    return {
      suitable: true,
      isColorTopic: false,
      hasVisualObjects: true,
      domain: topDomain,
      matchedColors,
      matchedObjects,
      reasonTr: "Görsel olarak tanınabilir somut kelimeler için görsel alıştırmalar etkinleştirildi.",
    };
  }

  return {
    suitable: false,
    isColorTopic: false,
    hasVisualObjects: false,
    domain: null,
    matchedColors,
    matchedObjects,
    reasonTr: "Bu konu için metin, diyalog ve bağlam soruları daha etkilidir.",
  };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function derange(tokens: string[]): string[] {
  if (tokens.length <= 1) return [...tokens];
  for (let i = 0; i < 8; i++) {
    const s = shuffle(tokens);
    if (s.join(" ") !== tokens.join(" ")) return s;
  }
  return [...tokens.slice(1), tokens[0]];
}

function colorAdjectiveForNoun(color: VisualColorDef, article: "der" | "die" | "das"): string {
  if (article === "der") return color.adjM;
  if (article === "die") return color.adjF;
  return color.adjN;
}

function indefiniteArticleFor(article: "der" | "die" | "das"): string {
  return article === "die" ? "eine" : "ein";
}

/**
 * Generates an opaque, non-leaking asset ID so filenames/IDs NEVER reveal the German answer.
 */
function opaqueAssetId(seed: string): string {
  return `vis_${seed.slice(0, 6)}_${randomUUID().slice(0, 6)}`;
}

/**
 * Deterministic visual question validator:
 * - Verifies visual metadata exists and color/object match the answer
 * - Ensures accessibleDescTr / assetId NEVER leak the German answer
 * - Ensures all visualOptions have distinct visuals and unambiguous single answer
 */
export function verifyVisualQuestion(q: StoredStudioQuestion): { valid: boolean; reason?: string } {
  if (q.type !== "visual_recognition") return { valid: true };
  const ansNorm = q.correctAnswer.trim().toLocaleLowerCase("de");
  const bareAns = normalizeToken(q.correctAnswer);

  const checkNoLeak = (spec: StudioVisualSpec): boolean => {
    const desc = (spec.accessibleDescTr || "").toLocaleLowerCase("de");
    // Ensure German answer word is never leaked inside accessibleDescTr or assetId
    if (bareAns.length >= 3 && (desc.includes(bareAns) || spec.assetId.toLowerCase().includes(bareAns))) {
      return false;
    }
    return Boolean(spec.objectKey && spec.domain);
  };

  if (q.visualVariant === "word_to_image") {
    if (!q.visualOptions || q.visualOptions.length < 3) {
      return { valid: false, reason: "word_to_image requires at least 3 distinct visual options" };
    }
    const sigs = new Set<string>();
    let matchCount = 0;
    for (const opt of q.visualOptions) {
      const sig = `${opt.visual.objectKey}:${opt.visual.colorKey || ""}:${opt.visual.sceneVariant || ""}`;
      if (sigs.has(sig)) return { valid: false, reason: "Duplicate visual option detected" };
      sigs.add(sig);
      if (!checkNoLeak(opt.visual)) return { valid: false, reason: "Visual metadata leaked answer or invalid" };
      if (opt.value.trim().toLocaleLowerCase("de") === ansNorm) matchCount++;
    }
    if (matchCount !== 1) return { valid: false, reason: `Expected 1 matching visual option, got ${matchCount}` };
    return { valid: true };
  }

  if (!q.visual || !checkNoLeak(q.visual)) {
    return { valid: false, reason: "Visual question missing verified visual spec or leaked answer" };
  }

  return { valid: true };
}

/**
 * Builds a verified, strictly topic-grounded visual question across all 6 visual formats:
 *   1. image_to_word
 *   2. word_to_image
 *   3. visual_attribute (e.g. color of a deterministically colored object!)
 *   4. visual_sentence_completion
 *   5. visual_sentence_ordering (A1/A2 guided sentence production with visual cue!)
 *   6. visual_contextual
 */
export function buildDeterministicVisualQuestion(params: {
  slotIndex: number;
  subtopicId: string;
  subtopicTitleTr: string;
  plan: StudioTopicPlan;
  vocab: StudioVocabItem[];
  preferredVariant?: StudioVisualVariant;
  variantSeed?: number;
}): StoredStudioQuestion | null {
  const { slotIndex, subtopicId, subtopicTitleTr, plan, vocab, variantSeed = 0 } = params;
  const level: StudioCefrLevel = plan.cefrLevel;
  const assessment = assessVisualSuitability(plan, vocab);
  if (!assessment.suitable) return null;

  const { isColorTopic, hasVisualObjects, matchedColors, matchedObjects } = assessment;

  const finalize = (
    partial: Omit<StoredStudioQuestion, "fingerprint" | "stemTokens">,
  ): StoredStudioQuestion | null => {
    const fingerprint = computeQuestionFingerprint(
      partial.type,
      partial.promptTr,
      partial.promptDe,
      partial.correctAnswer,
      partial.targetVocabIds,
    );
    const stemTokens = extractStemTokens(
      `${partial.promptTr} ${partial.promptDe || ""} ${partial.correctAnswer} ${partial.visual?.objectKey || ""} ${partial.visual?.colorKey || ""}`,
    );
    const built: StoredStudioQuestion = { ...partial, fingerprint, stemTokens };
    const check = verifyVisualQuestion(built);
    return check.valid ? built : null;
  };

  // Pick variant dynamically based on topic composition (pure colors vs combined colors+objects vs concrete objects)
  const availableVariants: StudioVisualVariant[] = [];
  if (isColorTopic && hasVisualObjects) {
    availableVariants.push(
      "visual_attribute",
      "visual_sentence_completion",
      "visual_sentence_ordering",
      "word_to_image",
      "image_to_word",
      "visual_contextual",
    );
  } else if (isColorTopic) {
    availableVariants.push(
      "image_to_word",
      "word_to_image",
      "visual_attribute",
      "visual_sentence_completion",
      "visual_sentence_ordering",
    );
  } else if (hasVisualObjects) {
    availableVariants.push(
      "image_to_word",
      "word_to_image",
      "visual_sentence_completion",
      "visual_sentence_ordering",
      "visual_contextual",
    );
  }

  const variant: StudioVisualVariant =
    params.preferredVariant && availableVariants.includes(params.preferredVariant)
      ? params.preferredVariant
      : availableVariants[(slotIndex + variantSeed) % availableVariants.length];

  const qId = `stq_${randomUUID().slice(0, 10)}`;

  // CASE A: Combined Colors + Objects (e.g. "Renkler ve Giysiler")
  if (isColorTopic && hasVisualObjects && matchedColors.length >= 3 && matchedObjects.length >= 2) {
    const recolorableObjs = matchedObjects.filter((m) => m.obj.recolorable);
    const poolObjs = recolorableObjs.length > 0 ? recolorableObjs : matchedObjects;
    const pickedObj = poolObjs[(slotIndex + variantSeed) % poolObjs.length];
    const pickedColor = matchedColors[(slotIndex * 2 + variantSeed) % matchedColors.length];
    const otherColors = shuffle(matchedColors.filter((c) => c.color.key !== pickedColor.color.key)).slice(0, 3);
    const otherObjs = shuffle(poolObjs.filter((o) => o.obj.key !== pickedObj.obj.key)).slice(0, 3);

    const visual: StudioVisualSpec = {
      assetId: opaqueAssetId(`comb${slotIndex}`),
      objectKey: pickedObj.obj.key,
      domain: pickedObj.obj.domain,
      colorKey: pickedColor.color.key,
      colorHex: pickedColor.color.hex,
      secondaryColorHex: pickedColor.color.secondaryHex,
      sceneVariant: "single",
      accessibleDescTr: "Tek renkli bir giysi veya nesne görseli",
    };

    const indef = indefiniteArticleFor(pickedObj.obj.article);
    const adjForm = colorAdjectiveForNoun(pickedColor.color, pickedObj.obj.article);
    const combinedPhraseDe = `${indef} ${adjForm} ${pickedObj.obj.bareDe}`;
    const fullSentenceDe = `${pickedObj.obj.de} ist ${pickedColor.color.de}.`;
    const fullSentenceTr = `${pickedObj.obj.tr.charAt(0).toUpperCase() + pickedObj.obj.tr.slice(1)} ${pickedColor.color.tr} renktedir.`;

    if (variant === "visual_attribute") {
      const options = shuffle([pickedColor.color.de, ...otherColors.map((c) => c.color.de)]);
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: "visual_attribute",
        visual,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr: `Görseldeki nesnenin (${pickedObj.obj.de}) rengi Almanca nedir?`,
        promptDe: `Welche Farbe hat ${pickedObj.obj.de}?`,
        options,
        correctAnswer: pickedColor.color.de,
        acceptedAnswers: [pickedColor.color.de],
        explanationTr: `Görseldeki ${pickedObj.obj.tr} ${pickedColor.color.tr} renktedir: "${fullSentenceDe}"`,
        exampleDe: fullSentenceDe,
        exampleTr: fullSentenceTr,
        audioText: fullSentenceDe,
        countsTowardMastery: true,
        targetVocabIds: [pickedColor.vocab.id, pickedObj.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          secondaryTopics: plan.secondaryTopics,
          subtopicId,
          targetVocabKeys: [pickedColor.vocab.canonicalKey, pickedObj.vocab.canonicalKey],
          learningObjective: `Görsel nesnenin rengini Almanca tanımlamak (${pickedObj.obj.de} + ${pickedColor.color.de})`,
          relevanceJustification: "Birleşik renk ve nesne konusunu görsel nitelik sorusuyla doğrudan ölçer.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    if (variant === "visual_sentence_completion") {
      const options = shuffle([
        combinedPhraseDe,
        ...otherColors.slice(0, 2).map((c) => `${indef} ${colorAdjectiveForNoun(c.color, pickedObj.obj.article)} ${pickedObj.obj.bareDe}`),
        ...(otherObjs[0]
          ? [`${indefiniteArticleFor(otherObjs[0].obj.article)} ${colorAdjectiveForNoun(pickedColor.color, otherObjs[0].obj.article)} ${otherObjs[0].obj.bareDe}`]
          : []),
      ]);
      if (options.length >= 3) {
        return finalize({
          id: qId,
          index: slotIndex,
          type: "visual_recognition",
          visualVariant: "visual_sentence_completion",
          visual,
          cefrLevel: level,
          subtopicId,
          subtopicTitleTr,
          promptTr: "Görsele bakarak Almanca cümleyi doğru renk ve nesne ifadesiyle tamamla:",
          promptDe: "Auf dem Bild sehe ich _____.",
          options: Array.from(new Set(options)).slice(0, 4),
          correctAnswer: combinedPhraseDe,
          acceptedAnswers: [combinedPhraseDe],
          explanationTr: `Görselde ${pickedColor.color.tr} bir ${pickedObj.obj.tr} yer alıyor: "${combinedPhraseDe}".`,
          exampleDe: `Das ist ${combinedPhraseDe}.`,
          exampleTr: `Bu ${pickedColor.color.tr} bir ${pickedObj.obj.tr}.`,
          audioText: `Das ist ${combinedPhraseDe}.`,
          countsTowardMastery: true,
          targetVocabIds: [pickedObj.vocab.id, pickedColor.vocab.id],
          relevanceMeta: {
            primaryTopic: plan.primaryTopic || plan.titleTr,
            secondaryTopics: plan.secondaryTopics,
            subtopicId,
            targetVocabKeys: [pickedObj.vocab.canonicalKey, pickedColor.vocab.canonicalKey],
            learningObjective: `Renk sıfatı ve nesneyi cümlede birlikte kullanmak (${combinedPhraseDe})`,
            relevanceJustification: "İstenen birleşik konuyu (renk + nesne) görsel cümle tamamlama ile doğrudan test eder.",
            relevanceCategory: "directly_relevant",
          },
        });
      }
    }

    if (variant === "visual_sentence_ordering") {
      const sentenceDe = `${pickedObj.obj.de} ist ${pickedColor.color.de}`;
      const tokens = sentenceDe.split(/\s+/);
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: "visual_sentence_ordering",
        visual,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr: "Görseli doğru tarif eden Almanca cümleyi kelimeleri sıraya dizerek oluştur:",
        wordBank: derange(tokens),
        correctAnswer: sentenceDe,
        acceptedAnswers: [sentenceDe, `${sentenceDe}.`],
        explanationTr: `Görseli anlatan doğru cümle: "${fullSentenceDe}" (${fullSentenceTr}).`,
        exampleDe: fullSentenceDe,
        exampleTr: fullSentenceTr,
        audioText: fullSentenceDe,
        countsTowardMastery: true,
        targetVocabIds: [pickedObj.vocab.id, pickedColor.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          secondaryTopics: plan.secondaryTopics,
          subtopicId,
          targetVocabKeys: [pickedObj.vocab.canonicalKey, pickedColor.vocab.canonicalKey],
          learningObjective: `Görseldeki renkli nesneyi Almanca cümleyle tarif etmek (${fullSentenceDe})`,
          relevanceJustification: "Görsel ipucuyla yönlendirmeli cümle kurarak birleşik konuyu ölçer.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    if (variant === "word_to_image") {
      const visualOptions: StudioVisualOption[] = shuffle([
        { id: "vopt_1", value: combinedPhraseDe, visual },
        ...otherColors.slice(0, 2).map((c, idx) => ({
          id: `vopt_c${idx}`,
          value: `${indef} ${colorAdjectiveForNoun(c.color, pickedObj.obj.article)} ${pickedObj.obj.bareDe}`,
          visual: {
            assetId: opaqueAssetId(`optc${slotIndex}${idx}`),
            objectKey: pickedObj.obj.key,
            domain: pickedObj.obj.domain,
            colorKey: c.color.key,
            colorHex: c.color.hex,
            secondaryColorHex: c.color.secondaryHex,
            sceneVariant: "single" as const,
            accessibleDescTr: `Seçenek görseli ${idx + 2}`,
          },
        })),
        ...(otherObjs[0]
          ? [
              {
                id: "vopt_o1",
                value: `${indefiniteArticleFor(otherObjs[0].obj.article)} ${colorAdjectiveForNoun(pickedColor.color, otherObjs[0].obj.article)} ${otherObjs[0].obj.bareDe}`,
                visual: {
                  assetId: opaqueAssetId(`opto${slotIndex}`),
                  objectKey: otherObjs[0].obj.key,
                  domain: otherObjs[0].obj.domain,
                  colorKey: pickedColor.color.key,
                  colorHex: pickedColor.color.hex,
                  secondaryColorHex: pickedColor.color.secondaryHex,
                  sceneVariant: "single" as const,
                  accessibleDescTr: "Alternatif görsel seçeneği",
                },
              },
            ]
          : []),
      ]);
      if (visualOptions.length >= 3) {
        return finalize({
          id: qId,
          index: slotIndex,
          type: "visual_recognition",
          visualVariant: "word_to_image",
          visualOptions,
          cefrLevel: level,
          subtopicId,
          subtopicTitleTr,
          promptTr: `Aşağıdaki Almanca ifadeye uyan doğru görseli seç:`,
          promptDe: combinedPhraseDe,
          options: visualOptions.map((o) => o.value),
          correctAnswer: combinedPhraseDe,
          acceptedAnswers: [combinedPhraseDe],
          explanationTr: `"${combinedPhraseDe}" = ${pickedColor.color.tr} bir ${pickedObj.obj.tr}.`,
          exampleDe: `Ich suche ${combinedPhraseDe}.`,
          exampleTr: `${pickedColor.color.tr} bir ${pickedObj.obj.tr} arıyorum.`,
          audioText: combinedPhraseDe,
          countsTowardMastery: true,
          targetVocabIds: [pickedObj.vocab.id, pickedColor.vocab.id],
          relevanceMeta: {
            primaryTopic: plan.primaryTopic || plan.titleTr,
            secondaryTopics: plan.secondaryTopics,
            subtopicId,
            targetVocabKeys: [pickedObj.vocab.canonicalKey, pickedColor.vocab.canonicalKey],
            learningObjective: `Almanca renk + nesne ifadesini doğru görselle eşleştirmek (${combinedPhraseDe})`,
            relevanceJustification: "Hem nesne hem renk bilgisini tek görsel seçimde doğrudan test eder.",
            relevanceCategory: "directly_relevant",
          },
        });
      }
    }
  }

  // CASE B: Pure Color Topic (e.g. "Renkler", "Farben") — supports neutral swatch or neutral supporting object!
  if (isColorTopic && matchedColors.length >= 3) {
    const picked = matchedColors[(slotIndex + variantSeed) % matchedColors.length];
    const distractors = shuffle(matchedColors.filter((c) => c.color.key !== picked.color.key)).slice(0, 3);
    const neutralSupportObjs = STUDIO_VISUAL_OBJECTS.filter((o) =>
      ["ball", "shirt", "car", "apple", "book", "cup", "house", "flower"].includes(o.key),
    );
    const supportObj = neutralSupportObjs[(slotIndex + variantSeed) % neutralSupportObjs.length];

    if (variant === "word_to_image") {
      const allCols = [picked, ...distractors];
      const visualOptions: StudioVisualOption[] = shuffle(
        allCols.map((c, idx) => ({
          id: `vcol_${idx}`,
          value: c.color.de,
          visual: {
            assetId: opaqueAssetId(`sw${slotIndex}${idx}`),
            objectKey: "color_swatch",
            domain: "colors",
            colorKey: c.color.key,
            colorHex: c.color.hex,
            secondaryColorHex: c.color.secondaryHex,
            sceneVariant: "swatch" as const,
            accessibleDescTr: `Renk kartı seçeneği ${idx + 1}`,
          },
        })),
      );
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: "word_to_image",
        visualOptions,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr: "Aşağıdaki Almanca rengi gösteren doğru renk kartını seç:",
        promptDe: picked.color.de,
        options: visualOptions.map((o) => o.value),
        correctAnswer: picked.color.de,
        acceptedAnswers: [picked.color.de],
        explanationTr: `"${picked.color.de}" Türkçede "${picked.color.tr}" rengidir.`,
        exampleDe: picked.vocab.exampleDe,
        exampleTr: picked.vocab.exampleTr,
        audioText: picked.color.de,
        countsTowardMastery: true,
        targetVocabIds: [picked.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          subtopicId,
          targetVocabKeys: [picked.vocab.canonicalKey],
          learningObjective: `Almanca renk kelimesini görsel renkle eşleştirmek (${picked.color.de})`,
          relevanceJustification: "Kullanıcının istediği renkler konusunu görsel renk eşleştirme ile doğrudan ölçer.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    if (variant === "visual_attribute" || variant === "visual_sentence_completion") {
      const visual: StudioVisualSpec = {
        assetId: opaqueAssetId(`colobj${slotIndex}`),
        objectKey: supportObj.key,
        domain: "colors",
        colorKey: picked.color.key,
        colorHex: picked.color.hex,
        secondaryColorHex: picked.color.secondaryHex,
        sceneVariant: "single",
        accessibleDescTr: "Tek renkli nesne görseli",
      };
      const options = shuffle([picked.color.de, ...distractors.map((c) => c.color.de)]);
      const sentenceDe = `${supportObj.de} ist ${picked.color.de}.`;
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: variant,
        visual,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr:
          variant === "visual_attribute"
            ? "Görseldeki nesnenin rengi Almanca hangisidir?"
            : "Görsele bakarak renk cümlesindeki boşluğu tamamla:",
        promptDe: variant === "visual_attribute" ? "Welche Farbe siehst du?" : `${supportObj.de} ist _____.`,
        options,
        correctAnswer: picked.color.de,
        acceptedAnswers: [picked.color.de],
        explanationTr: `Görseldeki renk "${picked.color.de}" (${picked.color.tr}): "${sentenceDe}"`,
        exampleDe: sentenceDe,
        exampleTr: `${supportObj.tr} ${picked.color.tr} renktedir.`,
        audioText: sentenceDe,
        countsTowardMastery: true,
        targetVocabIds: [picked.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          subtopicId,
          targetVocabKeys: [picked.vocab.canonicalKey],
          learningObjective: `Bir nesnenin rengini Almanca ifade etmek (${picked.color.de})`,
          relevanceJustification: "Destekleyici nesne yalnızca rengi göstermek içindir; soru doğrudan rengi ölçer.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    if (variant === "visual_sentence_ordering") {
      const visual: StudioVisualSpec = {
        assetId: opaqueAssetId(`colord${slotIndex}`),
        objectKey: supportObj.key,
        domain: "colors",
        colorKey: picked.color.key,
        colorHex: picked.color.hex,
        secondaryColorHex: picked.color.secondaryHex,
        sceneVariant: "single",
        accessibleDescTr: "Renkli nesne görseli",
      };
      const sentenceDe = `${supportObj.de} ist ${picked.color.de}`;
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: "visual_sentence_ordering",
        visual,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr: "Görseldeki rengi anlatan Almanca cümleyi kelimeleri sıraya dizerek oluştur:",
        wordBank: derange(sentenceDe.split(/\s+/)),
        correctAnswer: sentenceDe,
        acceptedAnswers: [sentenceDe, `${sentenceDe}.`],
        explanationTr: `Doğru cümle: "${sentenceDe}." (${supportObj.tr} ${picked.color.tr} renktedir.)`,
        exampleDe: `${sentenceDe}.`,
        exampleTr: `${supportObj.tr} ${picked.color.tr} renktedir.`,
        audioText: `${sentenceDe}.`,
        countsTowardMastery: true,
        targetVocabIds: [picked.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          subtopicId,
          targetVocabKeys: [picked.vocab.canonicalKey],
          learningObjective: `Renk sıfatıyla basit Almanca cümle kurmak (${picked.color.de})`,
          relevanceJustification: "Görsel rengi cümle dizimiyle doğrudan pekiştirir.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    // Default color image_to_word
    const swatch: StudioVisualSpec = {
      assetId: opaqueAssetId(`swi${slotIndex}`),
      objectKey: "color_swatch",
      domain: "colors",
      colorKey: picked.color.key,
      colorHex: picked.color.hex,
      secondaryColorHex: picked.color.secondaryHex,
      sceneVariant: "swatch",
      accessibleDescTr: "Tek renkli renk kartı",
    };
    return finalize({
      id: qId,
      index: slotIndex,
      type: "visual_recognition",
      visualVariant: "image_to_word",
      visual: swatch,
      cefrLevel: level,
      subtopicId,
      subtopicTitleTr,
      promptTr: "Görseldeki rengin Almanca karşılığı hangisidir?",
      options: shuffle([picked.color.de, ...distractors.map((c) => c.color.de)]),
      correctAnswer: picked.color.de,
      acceptedAnswers: [picked.color.de],
      explanationTr: `Bu renk Almancada "${picked.color.de}" (${picked.color.tr}) olarak adlandırılır.`,
      exampleDe: picked.vocab.exampleDe,
      exampleTr: picked.vocab.exampleTr,
      audioText: picked.color.de,
      countsTowardMastery: true,
      targetVocabIds: [picked.vocab.id],
      relevanceMeta: {
        primaryTopic: plan.primaryTopic || plan.titleTr,
        subtopicId,
        targetVocabKeys: [picked.vocab.canonicalKey],
        learningObjective: `Görsel rengi Almanca olarak tanımak (${picked.color.de})`,
        relevanceJustification: "Doğrudan renk tanıma hedefini ölçer.",
        relevanceCategory: "directly_relevant",
      },
    });
  }

  // CASE C: Concrete Visual Object Topic (Clothing, Animals, Food, Furniture, Transport, Weather, School, etc.)
  if (hasVisualObjects && matchedObjects.length >= 3) {
    const picked = matchedObjects[(slotIndex + variantSeed) % matchedObjects.length];
    const distractors = shuffle(matchedObjects.filter((m) => m.obj.key !== picked.obj.key)).slice(0, 3);
    const colorDef = COLOR_BY_KEY.get(picked.obj.defaultColorKey) || STUDIO_VISUAL_COLORS[0];
    const visual: StudioVisualSpec = {
      assetId: opaqueAssetId(`obj${slotIndex}`),
      objectKey: picked.obj.key,
      domain: picked.obj.domain,
      colorKey: colorDef.key,
      colorHex: colorDef.hex,
      secondaryColorHex: colorDef.secondaryHex,
      sceneVariant: "single",
      accessibleDescTr: "Konuya ait görsel nesne",
    };

    if (variant === "word_to_image") {
      const visualOptions: StudioVisualOption[] = shuffle([
        { id: "vo_0", value: picked.obj.de, visual },
        ...distractors.map((d, idx) => {
          const dc = COLOR_BY_KEY.get(d.obj.defaultColorKey) || STUDIO_VISUAL_COLORS[(idx + 1) % STUDIO_VISUAL_COLORS.length];
          return {
            id: `vo_${idx + 1}`,
            value: d.obj.de,
            visual: {
              assetId: opaqueAssetId(`objd${slotIndex}${idx}`),
              objectKey: d.obj.key,
              domain: d.obj.domain,
              colorKey: dc.key,
              colorHex: dc.hex,
              secondaryColorHex: dc.secondaryHex,
              sceneVariant: "single" as const,
              accessibleDescTr: `Görsel seçenek ${idx + 2}`,
            },
          };
        }),
      ]);
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: "word_to_image",
        visualOptions,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr: "Verilen Almanca kelimeye karşılık gelen doğru görseli seç:",
        promptDe: picked.obj.de,
        options: visualOptions.map((o) => o.value),
        correctAnswer: picked.obj.de,
        acceptedAnswers: [picked.obj.de],
        explanationTr: `"${picked.obj.de}" Türkçede "${picked.obj.tr}" anlamına gelir.`,
        exampleDe: picked.vocab.exampleDe,
        exampleTr: picked.vocab.exampleTr,
        audioText: picked.obj.de,
        countsTowardMastery: true,
        targetVocabIds: [picked.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          subtopicId,
          targetVocabKeys: [picked.vocab.canonicalKey],
          learningObjective: `Konuya ait Almanca kelimeyi görseliyle eşleştirmek (${picked.obj.de})`,
          relevanceJustification: "Kullanıcının seçtiği konudaki somut kelimeyi görsel tanıma ile doğrudan ölçer.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    if (variant === "visual_sentence_completion") {
      const indef = indefiniteArticleFor(picked.obj.article);
      const ans = `${indef} ${picked.obj.bareDe}`;
      const options = shuffle([
        ans,
        ...distractors.map((d) => `${indefiniteArticleFor(d.obj.article)} ${d.obj.bareDe}`),
      ]);
      const fullDe = `Das ist ${ans}.`;
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: "visual_sentence_completion",
        visual,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr: "Görsele bakarak Almanca cümleyi doğru kelimeyle tamamla:",
        promptDe: "Das ist _____.",
        options,
        correctAnswer: ans,
        acceptedAnswers: [ans],
        explanationTr: `Görseldeki nesne "${picked.obj.de}" (${picked.obj.tr}) olduğu için: "${fullDe}"`,
        exampleDe: fullDe,
        exampleTr: `Bu bir ${picked.obj.tr}.`,
        audioText: fullDe,
        countsTowardMastery: true,
        targetVocabIds: [picked.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          subtopicId,
          targetVocabKeys: [picked.vocab.canonicalKey],
          learningObjective: `Görseldeki nesneyi belirsiz artikeliyle cümlede kullanmak (${ans})`,
          relevanceJustification: "Konu kelimesini görsel destekli cümle tamamlama ile doğrudan ölçer.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    if (variant === "visual_sentence_ordering") {
      const sentenceDe =
        picked.vocab.exampleDe &&
        picked.vocab.exampleDe.toLocaleLowerCase("de").includes(picked.obj.bareDe.toLocaleLowerCase("de")) &&
        picked.vocab.exampleDe.split(/\s+/).length <= 9
          ? picked.vocab.exampleDe.replace(/[.!?]+$/, "")
          : `Das ist ${indefiniteArticleFor(picked.obj.article)} ${picked.obj.bareDe}`;
      return finalize({
        id: qId,
        index: slotIndex,
        type: "visual_recognition",
        visualVariant: "visual_sentence_ordering",
        visual,
        cefrLevel: level,
        subtopicId,
        subtopicTitleTr,
        promptTr: "Görselle eşleşen Almanca cümleyi kelimeleri doğru sıraya dizerek kur:",
        wordBank: derange(sentenceDe.split(/\s+/)),
        correctAnswer: sentenceDe,
        acceptedAnswers: [sentenceDe, `${sentenceDe}.`],
        explanationTr: `Doğru cümle: "${sentenceDe}." (${picked.vocab.exampleTr || picked.obj.tr})`,
        exampleDe: `${sentenceDe}.`,
        exampleTr: picked.vocab.exampleTr || picked.obj.tr,
        audioText: `${sentenceDe}.`,
        countsTowardMastery: true,
        targetVocabIds: [picked.vocab.id],
        relevanceMeta: {
          primaryTopic: plan.primaryTopic || plan.titleTr,
          subtopicId,
          targetVocabKeys: [picked.vocab.canonicalKey],
          learningObjective: `Görseldeki konu öğesini cümle içinde doğru sıralamak (${picked.obj.de})`,
          relevanceJustification: "Görsel konu öğesini yönlendirmeli cümle kurma ile pekiştirir.",
          relevanceCategory: "directly_relevant",
        },
      });
    }

    // Default image_to_word / visual_contextual
    return finalize({
      id: qId,
      index: slotIndex,
      type: "visual_recognition",
      visualVariant: variant === "visual_contextual" ? "visual_contextual" : "image_to_word",
      visual,
      cefrLevel: level,
      subtopicId,
      subtopicTitleTr,
      promptTr:
        variant === "visual_contextual"
          ? `Bu görseli günlük hayatta Almanca nasıl adlandırırsın?`
          : "Görseldeki nesnenin doğru Almanca karşılığı (artikeliyle) hangisidir?",
      options: shuffle([picked.obj.de, ...distractors.map((d) => d.obj.de)]),
      correctAnswer: picked.obj.de,
      acceptedAnswers: [picked.obj.de],
      explanationTr: `Görseldeki öğe "${picked.obj.de}" (${picked.obj.tr}).`,
      exampleDe: picked.vocab.exampleDe,
      exampleTr: picked.vocab.exampleTr,
      audioText: picked.obj.de,
      countsTowardMastery: true,
      targetVocabIds: [picked.vocab.id],
      relevanceMeta: {
        primaryTopic: plan.primaryTopic || plan.titleTr,
        subtopicId,
        targetVocabKeys: [picked.vocab.canonicalKey],
        learningObjective: `Görseldeki konu nesnesini Almanca artikeliyle tanımak (${picked.obj.de})`,
        relevanceJustification: "Konunun çekirdek görsel kelimesini doğrudan ölçer.",
        relevanceCategory: "directly_relevant",
      },
    });
  }

  return null;
}

export function lookupColorByGerman(de: string): VisualColorDef | null {
  return COLOR_BY_DE.get(de.trim().toLowerCase()) || null;
}
