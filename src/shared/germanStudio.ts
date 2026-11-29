import type { PronunciationGuide } from "../components/german/types";

export const STUDIO_CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type StudioCefrLevel = (typeof STUDIO_CEFR_LEVELS)[number];

export function isStudioCefrLevel(v: unknown): v is StudioCefrLevel {
  return typeof v === "string" && (STUDIO_CEFR_LEVELS as readonly string[]).includes(v);
}

export const STUDIO_CEFR_META: Record<
  StudioCefrLevel,
  {
    level: StudioCefrLevel;
    labelTr: string;
    subtitleTr: string;
    allowsOpenSentenceWriting: boolean;
    maxWordCountPerSentence: number;
    recommendedWordBank: boolean;
  }
> = {
  A1: {
    level: "A1",
    labelTr: "Başlangıç",
    subtitleTr: "Temel kelimeler, artikeller, kısa kalıplar ve yönlendirmeli alıştırmalar",
    allowsOpenSentenceWriting: false,
    maxWordCountPerSentence: 8,
    recommendedWordBank: true,
  },
  A2: {
    level: "A2",
    labelTr: "Temel",
    subtitleTr: "Günlük diyaloglar, bağlamlı cümle kurma (kelime bankalı), temel zamanlar",
    allowsOpenSentenceWriting: false,
    maxWordCountPerSentence: 12,
    recommendedWordBank: true,
  },
  B1: {
    level: "B1",
    labelTr: "Orta",
    subtitleTr: "Bağımsız cümle çevirisi, bağlaçlar, günlük problem çözme ve diyaloglar",
    allowsOpenSentenceWriting: true,
    maxWordCountPerSentence: 18,
    recommendedWordBank: false,
  },
  B2: {
    level: "B2",
    labelTr: "Orta-Üstü",
    subtitleTr: "Doğal ifade, iş/akademik bağlam, hata düzeltme ve ayrıntılı gramer",
    allowsOpenSentenceWriting: true,
    maxWordCountPerSentence: 24,
    recommendedWordBank: false,
  },
  C1: {
    level: "C1",
    labelTr: "İleri",
    subtitleTr: "Soyut konular, incelikli nüanslar, yüksek seviye metin ve dil bilgisi",
    allowsOpenSentenceWriting: true,
    maxWordCountPerSentence: 32,
    recommendedWordBank: false,
  },
  C2: {
    level: "C2",
    labelTr: "Ustalık",
    subtitleTr: "Anadil düzeyinde üslup, deyimler, stilistik ve üst düzey bağlam",
    allowsOpenSentenceWriting: true,
    maxWordCountPerSentence: 40,
    recommendedWordBank: false,
  },
};

export type StudioSessionLengthPreset =
  | "quick"
  | "standard"
  | "comprehensive"
  | "detailed_test"
  | "master_topic";

export const STUDIO_LENGTH_PRESETS: Record<
  StudioSessionLengthPreset,
  {
    id: StudioSessionLengthPreset;
    labelTr: string;
    descriptionTr: string;
    questionCount: number;
    estimatedMinutes: string;
    adaptiveExtended?: boolean;
  }
> = {
  quick: {
    id: "quick",
    labelTr: "Hızlı Alıştırma",
    descriptionTr: "Kısa ve odaklı tekrar",
    questionCount: 10,
    estimatedMinutes: "4–6 dk",
  },
  standard: {
    id: "standard",
    labelTr: "Standart Alıştırma",
    descriptionTr: "Dengeli karma çalışma (önerilen)",
    questionCount: 20,
    estimatedMinutes: "10–14 dk",
  },
  comprehensive: {
    id: "comprehensive",
    labelTr: "Kapsamlı Alıştırma",
    descriptionTr: "Geniş alt konu ve soru çeşitliliği",
    questionCount: 35,
    estimatedMinutes: "18–25 dk",
  },
  detailed_test: {
    id: "detailed_test",
    labelTr: "Detaylı Konu Testi",
    descriptionTr: "Derinlemesine değerlendirme ve tam kapsam",
    questionCount: 50,
    estimatedMinutes: "25–35 dk",
  },
  master_topic: {
    id: "master_topic",
    labelTr: "Konuda Uzmanlaş",
    descriptionTr: "Uyarlanabilir uzatmalı seri (istediğinde duraklat veya devam et)",
    questionCount: 24,
    estimatedMinutes: "Uyarlanabilir",
    adaptiveExtended: true,
  },
};

export type StudioMode = "learning" | "exam";

export type StudioTopicCategory =
  | "vocabulary"
  | "grammar"
  | "communication"
  | "mixed";

export type StudioTopicScope = "strict" | "related_subtopics";

export type StudioRequestKind =
  | "narrow_vocab"
  | "broad_vocab"
  | "combined"
  | "communication"
  | "grammar"
  | "weakness"
  | "abstract_academic";

export type StudioRelevanceCategory =
  | "directly_relevant"
  | "contextually_relevant"
  | "supporting_practice"
  | "unrelated"
  | "uncertain";

export type StudioVisualVariant =
  | "image_to_word"
  | "word_to_image"
  | "visual_attribute"
  | "visual_sentence_completion"
  | "visual_sentence_ordering"
  | "visual_contextual";

export interface StudioVisualSpec {
  assetId: string;
  objectKey: string;
  domain: string;
  colorKey?: string | null;
  colorHex?: string | null;
  secondaryColorHex?: string | null;
  sceneVariant?: "single" | "swatch" | "scene";
  /** Accessible Turkish visual hint that NEVER reveals the German answer */
  accessibleDescTr: string;
}

export interface StudioVisualOption {
  id: string;
  value: string;
  visual: StudioVisualSpec;
}

export type StudioFocusArea =
  | "vocabulary"
  | "articles"
  | "grammar"
  | "sentence_building"
  | "listening"
  | "reading"
  | "dialogues"
  | "translation"
  | "error_correction"
  | "visual";

export const STUDIO_EXERCISE_TYPES = [
  "flashcard",
  "mc_de_tr",
  "mc_tr_de",
  "matching",
  "true_false",
  "article",
  "spelling",
  "sentence_ordering",
  "fill_blank",
  "guided_translation",
  "independent_translation",
  "contextual_scenario",
  "dialogue_completion",
  "grammar_application",
  "error_correction",
  "listening",
  "reading_comprehension",
  "practical_communication",
  "visual_recognition",
] as const;

export type StudioExerciseType = (typeof STUDIO_EXERCISE_TYPES)[number];

export interface StudioExerciseTypeMeta {
  type: StudioExerciseType;
  labelTr: string;
  shortLabelTr: string;
  countsTowardMastery: boolean;
  minLevel: StudioCefrLevel;
  maxLevel?: StudioCefrLevel;
  /** True when user writes unrestricted free-form German sentences from scratch */
  isUnrestrictedFreeWriting: boolean;
  /** Eligible in exam mode */
  examAllowed: boolean;
}

export const STUDIO_EXERCISE_META: Record<StudioExerciseType, StudioExerciseTypeMeta> = {
  flashcard: {
    type: "flashcard",
    labelTr: "Kelime Kartı",
    shortLabelTr: "Kart",
    countsTowardMastery: false,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: false,
  },
  mc_de_tr: {
    type: "mc_de_tr",
    labelTr: "Çoktan Seçmeli (DE → TR)",
    shortLabelTr: "DE → TR",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  mc_tr_de: {
    type: "mc_tr_de",
    labelTr: "Çoktan Seçmeli (TR → DE)",
    shortLabelTr: "TR → DE",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  matching: {
    type: "matching",
    labelTr: "Kelime Eşleştirme",
    shortLabelTr: "Eşleştirme",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  true_false: {
    type: "true_false",
    labelTr: "Doğru / Yanlış",
    shortLabelTr: "Doğru/Yanlış",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  article: {
    type: "article",
    labelTr: "Artikel Seçimi",
    shortLabelTr: "Artikel",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  spelling: {
    type: "spelling",
    labelTr: "Yazım / Kısa Cevap",
    shortLabelTr: "Yazım",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  sentence_ordering: {
    type: "sentence_ordering",
    labelTr: "Cümle Sıralama",
    shortLabelTr: "Sıralama",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  fill_blank: {
    type: "fill_blank",
    labelTr: "Boşluk Doldurma",
    shortLabelTr: "Boşluk",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  guided_translation: {
    type: "guided_translation",
    labelTr: "Yönlendirmeli Çeviri",
    shortLabelTr: "Yön. Çeviri",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  independent_translation: {
    type: "independent_translation",
    labelTr: "Serbest Cümle Çevirisi",
    shortLabelTr: "Çeviri",
    countsTowardMastery: true,
    minLevel: "B1",
    isUnrestrictedFreeWriting: true,
    examAllowed: true,
  },
  contextual_scenario: {
    type: "contextual_scenario",
    labelTr: "Bağlamsal Senaryo",
    shortLabelTr: "Senaryo",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  dialogue_completion: {
    type: "dialogue_completion",
    labelTr: "Diyalog Tamamlama",
    shortLabelTr: "Diyalog",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  grammar_application: {
    type: "grammar_application",
    labelTr: "Gramer Uygulama",
    shortLabelTr: "Gramer",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  error_correction: {
    type: "error_correction",
    labelTr: "Hata Düzeltme",
    shortLabelTr: "Hata Düzeltme",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false, // Guided options for A1-A2; open correction allowed B1+
    examAllowed: true,
  },
  listening: {
    type: "listening",
    labelTr: "Dinleme Anlama",
    shortLabelTr: "Dinleme",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  reading_comprehension: {
    type: "reading_comprehension",
    labelTr: "Okuduğunu Anlama",
    shortLabelTr: "Okuma",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
  practical_communication: {
    type: "practical_communication",
    labelTr: "Pratik İletişim",
    shortLabelTr: "İletişim",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false, // Guided response for A1-A2; open written response allowed B1+
    examAllowed: true,
  },
  visual_recognition: {
    type: "visual_recognition",
    labelTr: "Görsel Alıştırma",
    shortLabelTr: "Görsel",
    countsTowardMastery: true,
    minLevel: "A1",
    isUnrestrictedFreeWriting: false,
    examAllowed: true,
  },
};

export function cefrRank(level: StudioCefrLevel): number {
  return STUDIO_CEFR_LEVELS.indexOf(level);
}

/**
 * HARD SAFEGUARD: A1 and A2 NEVER require unrestricted independent German sentence writing.
 */
export function isExerciseAllowedForLevel(
  type: StudioExerciseType,
  level: StudioCefrLevel,
  mode: StudioMode,
): boolean {
  const meta = STUDIO_EXERCISE_META[type];
  if (!meta) return false;
  if (mode === "exam" && !meta.examAllowed) return false;
  if (cefrRank(level) < cefrRank(meta.minLevel)) return false;
  if ((level === "A1" || level === "A2") && meta.isUnrestrictedFreeWriting) return false;
  return true;
}

export type StudioJobStatus =
  | "idle"
  | "configuring"
  | "analyzing"
  | "generating"
  | "validating"
  | "ready"
  | "in_progress"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export type StudioFollowUpKind =
  | "mistakes"
  | "fresh"
  | "harder"
  | "vocab_review"
  | "sentence_practice"
  | "expand_topic";

export interface StudioConfigInput {
  cefrLevel: StudioCefrLevel;
  topicPrompt: string;
  lengthPreset: StudioSessionLengthPreset;
  mode: StudioMode;
  topicScope?: StudioTopicScope;
  selectedSubtopicIds?: string[];
  focusAreas?: StudioFocusArea[];
  includeMiniLesson?: boolean;
  includeNewVocab?: boolean;
  includeStudiedVocab?: boolean;
  includePersonalNotes?: boolean;
  includedTypes?: StudioExerciseType[];
  excludedTypes?: StudioExerciseType[];
  customTitle?: string;
}

export interface StudioSubtopicPlan {
  id: string;
  titleTr: string;
  titleDe: string;
  summaryTr: string;
  keyGrammarTr: string[];
  targetVocabCount: number;
}

export interface StudioTopicPlan {
  normalizedTopicKey: string;
  titleTr: string;
  titleDe: string;
  originalPrompt: string;
  cefrLevel: StudioCefrLevel;
  category: StudioTopicCategory;
  summaryTr: string;
  learningObjectivesTr: string[];
  subtopics: StudioSubtopicPlan[];
  grammarFocuses: string[];
  scenarioContextsTr: string[];
  expandedFromBroadTopic: boolean;
  /** Structured topic-grounding blueprint (v2) */
  primaryTopic?: string;
  secondaryTopics?: string[];
  combinedRelationshipTr?: string | null;
  requestKind?: StudioRequestKind;
  topicScope?: StudioTopicScope;
  coreVocabCategoriesTr?: string[];
  relevantExpressionsTr?: string[];
  permittedSupportingVocab?: string[];
  excludedTopicsTr?: string[];
  eligibleExerciseTypes?: StudioExerciseType[];
  visualSuitability?: {
    suitable: boolean;
    domain?: string | null;
    reasonTr?: string;
  };
  blueprintVersion?: string;
}

export interface StudioTopicPreviewResponse {
  plan: StudioTopicPlan;
  plannedExerciseTypes: Array<{ type: StudioExerciseType; labelTr: string }>;
  visualEnabled: boolean;
  visualReasonTr?: string;
  sampleVocab?: Array<{ de: string; tr: string; pos: string }>;
  usedAI: boolean;
}

export interface StudioVocabItem {
  id: string;
  canonicalKey: string;
  de: string;
  tr: string;
  article?: string | null;
  gender?: "m" | "f" | "n" | "pl" | null;
  plural?: string | null;
  pos: "noun" | "verb" | "adjective" | "adverb" | "phrase" | "preposition" | "conjunction" | "other";
  verbForms?: string | null;
  separable?: boolean;
  reflexive?: boolean;
  prepositionCase?: string | null;
  cefrLevel: StudioCefrLevel;
  subtopicId: string;
  exampleDe: string;
  exampleTr: string;
  notesTr?: string | null;
  source: "global" | "personal" | "ai_discovered";
  globalWordId?: string | null;
  personalVocabId?: string | null;
  savedToPersonal?: boolean;
  pronunciation?: PronunciationGuide;
  masteryStatus?: "not_learned" | "learning" | "almost_mastered" | "mastered";
  consecutiveCorrect?: number;
}

export interface StudioMiniLessonSection {
  subtopicId: string;
  titleTr: string;
  titleDe: string;
  introTr: string;
  keyVocab: Array<{
    vocabId: string;
    de: string;
    tr: string;
    article?: string | null;
    plural?: string | null;
    usageNoteTr?: string;
    pronunciation?: PronunciationGuide;
    source: "global" | "personal" | "ai_discovered";
    savedToPersonal?: boolean;
  }>;
  keyPhrases: Array<{ de: string; tr: string; contextTr?: string }>;
  grammarNotesTr: string[];
  examples: Array<{ de: string; tr: string }>;
  commonMistakesTr: Array<{ wrong: string; right: string; reasonTr: string }>;
}

export interface StudioMiniLesson {
  titleTr: string;
  overviewTr: string;
  cefrLevel: StudioCefrLevel;
  estimatedReadMinutes: number;
  sections: StudioMiniLessonSection[];
  quickTipsTr: string[];
}

export interface StudioMatchingPair {
  id: string;
  vocabId: string;
  left: string;
  right: string;
}

export type StudioInputMode =
  | "flip"
  | "choice"
  | "visual_choice"
  | "matching"
  | "true_false"
  | "article"
  | "word_tiles"
  | "short_text"
  | "open_text";

/**
 * Public question shape returned to the browser.
 * NEVER leaks correctAnswer/acceptedAnswers in Exam Mode or before answering.
 */
export interface StudioQuestionPublic {
  id: string;
  index: number;
  type: StudioExerciseType;
  typeLabelTr: string;
  inputMode: StudioInputMode;
  cefrLevel: StudioCefrLevel;
  subtopicId: string;
  subtopicTitleTr: string;
  promptTr: string;
  promptDe?: string | null;
  contextTr?: string | null;
  passageDe?: string | null;
  dialogueLines?: Array<{ speaker: string; textDe: string; isBlank?: boolean }> | null;
  options?: string[] | null;
  wordBank?: string[] | null;
  matchingLeft?: Array<{ id: string; text: string }> | null;
  matchingRight?: Array<{ id: string; text: string }> | null;
  visualVariant?: StudioVisualVariant | null;
  visual?: StudioVisualSpec | null;
  visualOptions?: StudioVisualOption[] | null;
  audioText?: string | null;
  /** Transcript is hidden until answered for listening questions */
  transcriptDe?: string | null;
  pronunciation?: PronunciationGuide | null;
  hintTr?: string | null;
  flashcardBack?: {
    de: string;
    tr: string;
    article?: string | null;
    plural?: string | null;
    exampleDe: string;
    exampleTr: string;
    grammarNoteTr?: string | null;
  } | null;
  countsTowardMastery: boolean;
  assessedVocabCount: number;
  targetVocabIds: string[];
  isAdaptiveReinforcement?: boolean;
  reinforcementReasonTr?: string | null;
  excludedFromScoring?: boolean;
  replacedByQuestionId?: string | null;
  answered: boolean;
  reported?: boolean;
  feedback?: StudioAnswerFeedback | null;
}

export interface StudioAnswerFeedback {
  questionId: string;
  userAnswer: string;
  isCorrect: boolean | null;
  evaluationStatus: "graded" | "pending_review" | "viewed";
  score: number | null;
  correctAnswer: string;
  acceptedAlternatives?: string[];
  explanationTr: string;
  grammarRuleTr?: string | null;
  exampleDe?: string | null;
  exampleTr?: string | null;
  transcriptDe?: string | null;
  mistakeCategory?:
    | "vocabulary"
    | "article"
    | "word_order"
    | "conjugation"
    | "case"
    | "spelling"
    | "comprehension"
    | "communication"
    | "none";
  spellingDiagnostics?: {
    articleIssue?: boolean;
    umlautIssue?: boolean;
    capitalizationIssue?: boolean;
    typoIssue?: boolean;
    noteTr?: string;
  } | null;
  matchingDetails?: Array<{
    left: string;
    expectedRight: string;
    userRight: string;
    isCorrect: boolean;
    vocabId: string;
  }> | null;
  masteryUpdates?: Array<{
    vocabId: string;
    de: string;
    tr: string;
    consecutiveCorrect: number;
    masteryStatus: "not_learned" | "learning" | "almost_mastered" | "mastered";
    newlyMastered: boolean;
    credited: boolean;
  }>;
  pendingReasonTr?: string | null;
  answeredAt: string;
}

export interface StudioJobProgress {
  jobId: string;
  status: StudioJobStatus;
  stageKey: string;
  stageMessageTr: string;
  generatedCount: number;
  validatedCount: number;
  targetCount: number;
  estimatedRemainingSeconds: number | null;
  canStartEarly: boolean;
  sessionId: string | null;
  errorMessageTr: string | null;
  aiMode: "ai" | "hybrid" | "deterministic_fallback";
  createdAt: string;
  updatedAt: string;
}

export interface StudioTopicProgressSummary {
  topicId: string;
  normalizedTopicKey: string;
  titleTr: string;
  titleDe: string;
  cefrLevel: StudioCefrLevel;
  totalVocab: number;
  masteredVocab: number;
  almostMasteredVocab: number;
  learningVocab: number;
  unseenVocab: number;
  masteryPercent: number;
  sessionsCompleted: number;
  sessionsTotal: number;
  averageAccuracy: number | null;
  lastStudiedAt: string | null;
  subtopics: Array<{
    subtopicId: string;
    titleTr: string;
    totalVocab: number;
    masteredVocab: number;
    accuracy: number | null;
  }>;
  weakVocab: Array<{ vocabId: string; de: string; tr: string; consecutiveCorrect: number }>;
}

export interface StudioPerformanceSummary {
  sessionId: string;
  totalQuestions: number;
  gradedQuestions: number;
  pendingReviewCount: number;
  flashcardCount: number;
  correctCount: number;
  incorrectCount: number;
  accuracyPercent: number;
  assessedVocabTotal: number;
  assessedVocabCorrect: number;
  newlyMasteredWords: Array<{ vocabId: string; de: string; tr: string }>;
  discoveredNewVocabCount: number;
  mistakeBreakdown: Array<{ category: string; labelTr: string; count: number }>;
  subtopicBreakdown: Array<{
    subtopicId: string;
    titleTr: string;
    correct: number;
    total: number;
    accuracyPercent: number;
  }>;
  exerciseTypeBreakdown: Array<{
    type: StudioExerciseType;
    labelTr: string;
    correct: number;
    total: number;
    accuracyPercent: number;
  }>;
  strongestAreasTr: string[];
  weakestAreasTr: string[];
  narrativeSummaryTr: string;
  recommendedNextStepsTr: string[];
  topicMasteryPercent: number;
  generatedByAI: boolean;
}

export interface StudioSavedExerciseSummary {
  sessionId: string;
  topicId: string;
  titleTr: string;
  topicTitleTr: string;
  cefrLevel: StudioCefrLevel;
  mode: StudioMode;
  lengthPreset: StudioSessionLengthPreset;
  status: StudioJobStatus;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  accuracyPercent: number | null;
  topicMasteryPercent: number;
  hasMiniLesson: boolean;
  followUpKind?: StudioFollowUpKind | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface StudioRecommendationItem {
  id: string;
  titleTr: string;
  topicPrompt: string;
  cefrLevel: StudioCefrLevel;
  reasonTr: string;
  suggestedLength: StudioSessionLengthPreset;
  suggestedMode: StudioMode;
  source: "weak_area" | "recent_topic" | "level_starter" | "grammar_gap";
}

export interface StudioHubResponse {
  activeJob: StudioJobProgress | null;
  continuableSessions: StudioSavedExerciseSummary[];
  savedExercises: StudioSavedExerciseSummary[];
  recentTopics: StudioTopicProgressSummary[];
  weakAreas: Array<{
    topicId?: string;
    titleTr: string;
    cefrLevel: StudioCefrLevel;
    reasonTr: string;
    topicPrompt: string;
  }>;
  recommendations: StudioRecommendationItem[];
  defaultCefrLevel: StudioCefrLevel;
  aiAvailable: boolean;
}

export interface StudioSessionDetail {
  sessionId: string;
  topicId: string;
  titleTr: string;
  cefrLevel: StudioCefrLevel;
  mode: StudioMode;
  lengthPreset: StudioSessionLengthPreset;
  status: StudioJobStatus;
  currentIndex: number;
  targetCount: number;
  totalQuestions: number;
  answeredCount: number;
  pendingReviewCount: number;
  generationInProgress: boolean;
  jobProgress: StudioJobProgress | null;
  topicPlan: StudioTopicPlan;
  vocab: StudioVocabItem[];
  miniLesson: StudioMiniLesson | null;
  miniLessonCompleted: boolean;
  questions: StudioQuestionPublic[];
  topicProgress: StudioTopicProgressSummary;
  performanceSummary: StudioPerformanceSummary | null;
  canExtendAdaptive: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface StudioExplainResponse {
  headlineTr: string;
  whyWrongOrRightTr: string;
  correctMeaningTr: string;
  ruleTr: string;
  exampleDe: string;
  exampleTr: string;
  memoryTipTr: string;
  possibleQuestionIssue: boolean;
  provider: string;
  fallbackUsed: boolean;
}
