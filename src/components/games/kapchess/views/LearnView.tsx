import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  Database,
  GraduationCap,
  Lightbulb,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  AcademyLesson,
  EndgameDrill,
  KapChessSettings,
  OpeningEntry,
  PieceColor,
  PieceType,
} from '../../../../games/kapchess/types';
import { ACADEMY_LESSONS } from '../../../../games/kapchess/academy';
import { detectOpening, getOpeningContinuations, OPENING_BOOK } from '../../../../games/kapchess/openings';
import { ENDGAME_DRILLS, probeSyzygyTablebase, type SyzygyProbeResult } from '../../../../games/kapchess/puzzles';
import { applyMove, STANDARD_START_FEN } from '../../../../games/kapchess/rules';
import { selectBotMove, StockfishWorkerEngine } from '../../../../games/kapchess/engine';
import { KAPCHESS_BOTS } from '../../../../games/kapchess/bots';
import { kapChessAudio } from '../../../../games/kapchess/audio';
import { ChessBoard } from '../ChessBoard';

export interface RepertoireLine {
  id: string;
  color: PieceColor;
  name: string;
  eco: string;
  movesSan: string[];
  notes: string;
  nextReviewAt: number;
}

interface LearnViewProps {
  initialTab?: 'academy' | 'openings' | 'endgames';
  engine: StockfishWorkerEngine | null;
  settings: KapChessSettings;
  academyProgress: Array<{ lessonId: string; completed: boolean; stepsCompleted: number; reviewDueAt: number }>;
  repertoires: RepertoireLine[];
  onSaveAcademyProgress: (lessonId: string, completed: boolean, stepsCompleted: number) => Promise<void>;
  onAddRepertoire: (entry: { color: PieceColor; name: string; eco: string; movesSan: string[]; notes: string }) => Promise<void>;
  onDeleteRepertoire: (id: string) => Promise<void>;
  onOpenInAnalysis: (fen: string) => void;
}

export const LearnView: React.FC<LearnViewProps> = ({
  initialTab = 'academy',
  engine,
  settings,
  academyProgress,
  repertoires,
  onSaveAcademyProgress,
  onAddRepertoire,
  onDeleteRepertoire,
  onOpenInAnalysis,
}) => {
  const [tab, setTab] = useState<'academy' | 'openings' | 'endgames'>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // --- ACADEMY STATE ---
  const [trackFilter, setTrackFilter] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [activeLesson, setActiveLesson] = useState<AcademyLesson>(ACADEMY_LESSONS[0]);
  const [lessonStepIdx, setLessonStepIdx] = useState<number>(0);
  const [lessonFen, setLessonFen] = useState<string>(ACADEMY_LESSONS[0].steps[0].fen);
  const [stepSolved, setStepSolved] = useState<boolean>(false);
  const [stepFeedback, setStepFeedback] = useState<string | null>(null);
  const [showLessonHint, setShowLessonHint] = useState<boolean>(false);

  const completedLessonIds = useMemo(
    () => new Set(academyProgress.filter((p) => p.completed).map((p) => p.lessonId)),
    [academyProgress]
  );

  const currentStep = activeLesson.steps[lessonStepIdx] ?? activeLesson.steps[0];

  useEffect(() => {
    setLessonFen(currentStep.fen);
    setStepSolved(!currentStep.expectedMovesUci || currentStep.expectedMovesUci.length === 0);
    setStepFeedback(null);
    setShowLessonHint(false);
  }, [activeLesson.id, lessonStepIdx]);

  const handleAcademyMove = (mv: { from: string; to: string; promotion?: PieceType }) => {
    if (stepSolved || !currentStep.expectedMovesUci) return;
    const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
    if (currentStep.expectedMovesUci.includes(uci.toLowerCase())) {
      const ap = applyMove(lessonFen, uci, 'standard');
      if (!ap) return;
      setLessonFen(ap.fen);
      kapChessAudio.play('puzzle_correct');
      if (currentStep.opponentReplyUci) {
        setTimeout(() => {
          const rep = applyMove(ap.fen, currentStep.opponentReplyUci!, 'standard');
          if (rep) setLessonFen(rep.fen);
        }, 320);
      }
      setStepSolved(true);
      setStepFeedback('Correct! Concept mastered.');
      const isLast = lessonStepIdx + 1 >= activeLesson.steps.length;
      onSaveAcademyProgress(activeLesson.id, isLast, lessonStepIdx + 1);
    } else {
      kapChessAudio.play('puzzle_wrong');
      setStepFeedback('Not quite — check the lesson explanation or click Hint.');
    }
  };

  // --- OPENINGS EXPLORER STATE ---
  const [openingSearch, setOpeningSearch] = useState<string>('');
  const [explorerFen, setExplorerFen] = useState<string>(STANDARD_START_FEN);
  const [explorerMovesSan, setExplorerMovesSan] = useState<string[]>([]);
  const [repNotes, setRepNotes] = useState<string>('');
  const [drillLine, setDrillLine] = useState<RepertoireLine | null>(null);
  const [drillIndex, setDrillIndex] = useState<number>(0);
  const [drillFeedback, setDrillFeedback] = useState<string | null>(null);

  const filteredOpenings = useMemo(() => {
    const q = openingSearch.trim().toLowerCase();
    if (!q) return OPENING_BOOK;
    return OPENING_BOOK.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.eco.toLowerCase().includes(q) ||
        o.family.toLowerCase().includes(q)
    );
  }, [openingSearch]);

  const detectedOpening = useMemo(() => detectOpening(explorerMovesSan), [explorerMovesSan]);
  const continuations = useMemo(() => getOpeningContinuations(explorerMovesSan), [explorerMovesSan]);

  const loadOpening = (entry: OpeningEntry) => {
    setDrillLine(null);
    setExplorerFen(entry.fen);
    setExplorerMovesSan([...entry.movesSan]);
  };

  const handleExplorerMove = (mv: { from: string; to: string; promotion?: PieceType }) => {
    const ap = applyMove(explorerFen, mv, 'standard');
    if (!ap) return;
    if (drillLine) {
      const expectedSan = drillLine.movesSan[drillIndex];
      if (ap.move.san === expectedSan) {
        kapChessAudio.play('puzzle_correct');
        let curFen = ap.fen;
        let nextIdx = drillIndex + 1;
        const nextSan = [...explorerMovesSan, ap.move.san];
        // Auto-play opponent's next repertoire reply if present
        if (nextIdx < drillLine.movesSan.length) {
          const rep = applyMove(curFen, drillLine.movesSan[nextIdx], 'standard');
          if (rep) {
            curFen = rep.fen;
            nextSan.push(rep.move.san);
            nextIdx += 1;
          }
        }
        setExplorerFen(curFen);
        setExplorerMovesSan(nextSan);
        setDrillIndex(nextIdx);
        setDrillFeedback(
          nextIdx >= drillLine.movesSan.length ? 'Repertoire line completed cleanly!' : 'Correct repertoire move!'
        );
      } else {
        kapChessAudio.play('puzzle_wrong');
        setDrillFeedback(`Expected ${expectedSan} in this repertoire line.`);
      }
      return;
    }
    kapChessAudio.play('move');
    setExplorerFen(ap.fen);
    setExplorerMovesSan((prev) => [...prev, ap.move.san]);
  };

  // --- ENDGAME TRAINING STATE ---
  const [selectedEndgame, setSelectedEndgame] = useState<EndgameDrill>(ENDGAME_DRILLS[0]);
  const [egFen, setEgFen] = useState<string>(ENDGAME_DRILLS[0].fen);
  const [egStatus, setEgStatus] = useState<string>('active');
  const [egThinking, setEgThinking] = useState<boolean>(false);
  const [syzygyRes, setSyzygyRes] = useState<SyzygyProbeResult | null>(null);
  const [probingSyzygy, setProbingSyzygy] = useState<boolean>(false);

  useEffect(() => {
    setEgFen(selectedEndgame.fen);
    setEgStatus('active');
    setSyzygyRes(null);
  }, [selectedEndgame.id]);

  const handleEndgameMove = async (mv: { from: string; to: string; promotion?: PieceType }) => {
    if (egStatus !== 'active' || egThinking) return;
    const ap = applyMove(egFen, mv, 'standard');
    if (!ap) return;
    setEgFen(ap.fen);
    setSyzygyRes(null);
    kapChessAudio.play(ap.inCheck ? 'check' : ap.move.captured ? 'capture' : 'move');

    if (ap.status === 'completed') {
      setEgStatus(`${ap.result} (${(ap.termination ?? '').replace(/_/g, ' ')})`);
      return;
    }

    setEgThinking(true);
    const strongBot = KAPCHESS_BOTS.find((b) => b.id === 'atlas') ?? KAPCHESS_BOTS[10];
    const reply = await selectBotMove(engine, ap.fen, 'standard', strongBot);
    if (reply.uci) {
      const repAp = applyMove(ap.fen, reply.uci, 'standard');
      if (repAp) {
        setEgFen(repAp.fen);
        kapChessAudio.play(repAp.inCheck ? 'check' : 'move');
        if (repAp.status === 'completed') {
          setEgStatus(`${repAp.result} (${(repAp.termination ?? '').replace(/_/g, ' ')})`);
        }
      }
    }
    setEgThinking(false);
  };

  return (
    <div className="space-y-4">
      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-1.5">
        {([
          ['academy', 'KapChess Academy', GraduationCap],
          ['openings', 'Openings Explorer & Repertoire', Compass],
          ['endgames', 'Endgame Drills & Tablebase', BookOpen],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition ${
              tab === id
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* ---------------- KAPCHESS ACADEMY ---------------- */}
      {tab === 'academy' && (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,480px)_1fr] gap-4">
          {/* Curriculum Track List */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 h-fit">
            <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              {(['beginner', 'intermediate', 'advanced'] as const).map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => {
                    setTrackFilter(tr);
                    const first = ACADEMY_LESSONS.find((l) => l.track === tr);
                    if (first) {
                      setActiveLesson(first);
                      setLessonStepIdx(0);
                    }
                  }}
                  className={`py-1 rounded text-[11px] font-semibold capitalize ${
                    trackFilter === tr ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  {tr}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              {ACADEMY_LESSONS.filter((l) => l.track === trackFilter).map((lesson) => {
                const done = completedLessonIds.has(lesson.id);
                const selected = activeLesson.id === lesson.id;
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => {
                      setActiveLesson(lesson);
                      setLessonStepIdx(0);
                    }}
                    className={`w-full p-2.5 rounded-lg text-left border transition ${
                      selected
                        ? 'bg-emerald-500/10 border-emerald-500'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-transparent hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {lesson.order}. {lesson.title}
                      </span>
                      {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{lesson.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Lesson Board */}
          <div>
            <ChessBoard
              fen={lessonFen}
              orientation={currentStep.fen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              interactive={!stepSolved}
              playerColor={currentStep.fen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              boardTheme={settings.boardTheme}
              pieceStyle={settings.pieceStyle}
              showCoordinates={settings.showCoordinates}
              highlightLegalMoves={settings.highlightLegalMoves}
              highlightSquares={currentStep.highlightSquares ?? []}
              externalArrows={currentStep.arrows ?? []}
              onMove={handleAcademyMove}
            />
          </div>

          {/* Lesson Coaching Card */}
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 h-fit">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                {activeLesson.track} · Step {lessonStepIdx + 1}/{activeLesson.steps.length}
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{currentStep.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{activeLesson.concepts.join(' · ')}</p>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{currentStep.explanation}</p>

            {currentStep.prompt && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white">
                Task: {currentStep.prompt}
              </div>
            )}

            {stepFeedback && (
              <p className={`text-xs font-semibold ${stepSolved ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                {stepFeedback}
              </p>
            )}

            {showLessonHint && currentStep.hint && (
              <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 p-2.5 rounded-lg">
                Hint: {currentStep.hint}
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {currentStep.hint && !stepSolved && (
                <button
                  type="button"
                  onClick={() => setShowLessonHint(true)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1"
                >
                  <Lightbulb className="w-3.5 h-3.5" /> Hint
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLessonFen(currentStep.fen);
                  setStepSolved(false);
                  setStepFeedback(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                Reset
              </button>
              {lessonStepIdx + 1 < activeLesson.steps.length ? (
                <button
                  type="button"
                  onClick={() => setLessonStepIdx((i) => i + 1)}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold ml-auto"
                >
                  Next Step →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const idx = ACADEMY_LESSONS.findIndex((l) => l.id === activeLesson.id);
                    const next = ACADEMY_LESSONS[(idx + 1) % ACADEMY_LESSONS.length];
                    setActiveLesson(next);
                    setTrackFilter(next.track);
                    setLessonStepIdx(0);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold ml-auto"
                >
                  Next Lesson →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- OPENINGS EXPLORER & REPERTOIRE ---------------- */}
      {tab === 'openings' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,480px)_1fr] gap-5">
          <div className="space-y-3">
            <ChessBoard
              fen={explorerFen}
              orientation={drillLine?.color ?? 'w'}
              interactive={true}
              playerColor="both"
              boardTheme={settings.boardTheme}
              pieceStyle={settings.pieceStyle}
              showCoordinates={settings.showCoordinates}
              highlightLegalMoves={settings.highlightLegalMoves}
              onMove={handleExplorerMove}
            />
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {detectedOpening.eco} · {detectedOpening.name}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    {explorerMovesSan.length > 0 ? explorerMovesSan.join(' ') : 'Starting position'}
                  </p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setDrillLine(null);
                      setDrillFeedback(null);
                      setExplorerFen(STANDARD_START_FEN);
                      setExplorerMovesSan([]);
                    }}
                    className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInAnalysis(explorerFen)}
                    className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Analyze
                  </button>
                </div>
              </div>

              {drillLine && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      Repertoire Drill: {drillLine.name} ({drillIndex}/{drillLine.movesSan.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setDrillLine(null)}
                      className="text-slate-500 underline text-[11px]"
                    >
                      Exit
                    </button>
                  </div>
                  {drillFeedback && <p className="mt-1 text-slate-700 dark:text-slate-200">{drillFeedback}</p>}
                </div>
              )}

              {continuations.length > 0 && !drillLine && (
                <div className="pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Book Continuations
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {continuations.slice(0, 8).map((c) => (
                      <button
                        key={c.san}
                        type="button"
                        onClick={() => {
                          const ap = applyMove(explorerFen, c.san, 'standard');
                          if (ap) {
                            setExplorerFen(ap.fen);
                            setExplorerMovesSan((p) => [...p, ap.move.san]);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 text-xs font-mono font-bold"
                        title={`${c.eco} ${c.name}`}
                      >
                        {c.san}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: ECO Catalog + Personal Repertoire Builder */}
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  ECO Openings Explorer ({OPENING_BOOK.length} lines)
                </h3>
                <input
                  value={openingSearch}
                  onChange={(e) => setOpeningSearch(e.target.value)}
                  placeholder="Search ECO or name..."
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none w-48"
                />
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {filteredOpenings.map((o) => (
                  <button
                    key={`${o.eco}_${o.name}`}
                    type="button"
                    onClick={() => loadOpening(o)}
                    className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-left border border-transparent hover:border-emerald-500/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        <span className="font-mono text-emerald-600 dark:text-emerald-400 mr-1.5">{o.eco}</span>
                        {o.name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">{o.movesSan.slice(0, 6).join(' ')}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{o.ideas}</p>
                    {o.trap && <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">Trap: {o.trap}</p>}
                  </button>
                ))}
              </div>
            </div>

            {/* Personal Repertoire Builder */}
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">My Opening Repertoire</h3>
                <button
                  type="button"
                  disabled={explorerMovesSan.length === 0}
                  onClick={async () => {
                    await onAddRepertoire({
                      color: explorerMovesSan.length % 2 === 1 ? 'w' : 'b',
                      name: detectedOpening.name,
                      eco: detectedOpening.eco,
                      movesSan: explorerMovesSan,
                      notes: repNotes,
                    });
                    setRepNotes('');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Save Current Line
                </button>
              </div>
              <input
                value={repNotes}
                onChange={(e) => setRepNotes(e.target.value)}
                placeholder="Optional study note for current line..."
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
              />

              {repertoires.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-3">
                  Play any line on the board and click “Save Current Line” to build your personal repertoire.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {repertoires.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {rep.eco} · {rep.name} ({rep.color === 'w' ? 'White' : 'Black'})
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate">{rep.movesSan.join(' ')}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setDrillLine(rep);
                            setExplorerFen(STANDARD_START_FEN);
                            setExplorerMovesSan([]);
                            setDrillIndex(0);
                            setDrillFeedback('Play the first move of your saved line!');
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                        >
                          Drill
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRepertoire(rep.id)}
                          className="p-1 text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- ENDGAME DRILLS & SYZYGY TABLEBASE ---------------- */}
      {tab === 'endgames' && (
        <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,480px)_1fr] gap-4">
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5 h-fit">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1 mb-1">
              Endgame Drills ({ENDGAME_DRILLS.length})
            </h3>
            {ENDGAME_DRILLS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedEndgame(d)}
                className={`w-full p-2.5 rounded-lg text-left border transition ${
                  selectedEndgame.id === d.id
                    ? 'bg-emerald-500/10 border-emerald-500'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-transparent hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">{d.title}</p>
                <p className="text-[11px] text-slate-500 capitalize">
                  {d.difficulty} · Goal: {d.goal}
                </p>
              </button>
            ))}
          </div>

          <div>
            <ChessBoard
              fen={egFen}
              orientation={selectedEndgame.playerColor}
              interactive={egStatus === 'active' && !egThinking}
              playerColor={selectedEndgame.playerColor}
              boardTheme={settings.boardTheme}
              pieceStyle={settings.pieceStyle}
              showCoordinates={settings.showCoordinates}
              highlightLegalMoves={settings.highlightLegalMoves}
              onMove={handleEndgameMove}
            />
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 h-fit">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                {selectedEndgame.category.replace(/_/g, ' ')} · Goal: {selectedEndgame.goal.toUpperCase()}
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedEndgame.title}</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{selectedEndgame.description}</p>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/80 text-xs text-slate-700 dark:text-slate-200">
              <strong>Key Principle:</strong> {selectedEndgame.keyPrinciple}
            </div>

            {egStatus !== 'active' && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                Drill Result: {egStatus}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setEgFen(selectedEndgame.fen);
                  setEgStatus('active');
                  setSyzygyRes(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Drill
              </button>
              <button
                type="button"
                disabled={probingSyzygy}
                onClick={async () => {
                  setProbingSyzygy(true);
                  const res = await probeSyzygyTablebase(egFen);
                  setSyzygyRes(res);
                  setProbingSyzygy(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Database className="w-3.5 h-3.5" /> {probingSyzygy ? 'Probing...' : 'Probe 7-Piece Syzygy'}
              </button>
            </div>

            {syzygyRes && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                <p className="font-semibold text-slate-900 dark:text-white">{syzygyRes.note}</p>
                {syzygyRes.available && (
                  <>
                    <p className="font-mono text-emerald-600 dark:text-emerald-400">
                      Exact Outcome: {syzygyRes.category}
                      {syzygyRes.dtm !== null ? ` · DTM ${syzygyRes.dtm}` : ''}
                      {syzygyRes.dtz !== null ? ` · DTZ ${syzygyRes.dtz}` : ''}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(syzygyRes.bestMoves ?? []).map((m) => (
                        <span key={m.uci} className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {m.san} ({m.category})
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
