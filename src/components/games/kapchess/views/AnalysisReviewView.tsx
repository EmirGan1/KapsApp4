import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Copy,
  Cpu,
  Edit3,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ChessMoveRecord,
  EngineEvalUpdate,
  GameReviewReport,
  KapChessGameState,
  KapChessSettings,
  MoveClassification,
  PieceColor,
  PieceType,
  ReviewedMove,
} from '../../../../games/kapchess/types';
import {
  applyMove,
  generatePgn,
  parseFen,
  parsePgnToMoves,
  serializeFen,
  squareToCoords,
  STANDARD_START_FEN,
  validateFenString,
} from '../../../../games/kapchess/rules';
import { StockfishWorkerEngine } from '../../../../games/kapchess/engine';
import { analyzeGameForReview } from '../../../../games/kapchess/review';
import { detectOpening } from '../../../../games/kapchess/openings';
import { kapChessAudio } from '../../../../games/kapchess/audio';
import { ChessBoard, type BoardArrow } from '../ChessBoard';
import { ChessPieceSvg } from '../ChessPieceSvg';

export interface SavedStudy {
  id: string;
  ownerId: number;
  ownerName: string;
  title: string;
  description: string;
  isPublic: boolean;
  initialFen: string;
  moves: ChessMoveRecord[];
  updatedAt: number;
}

interface AnalysisReviewViewProps {
  mode: 'analysis' | 'review';
  engine: StockfishWorkerEngine | null;
  settings: KapChessSettings;
  currentUser: { id: number; username: string };
  sourceGame: KapChessGameState | null;
  initialFen?: string;
  studies: SavedStudy[];
  onSaveStudy: (payload: {
    title: string;
    description: string;
    isPublic: boolean;
    initialFen: string;
    moves: ChessMoveRecord[];
  }) => Promise<void>;
  onDeleteStudy: (id: string) => Promise<void>;
  onPlayPositionVsEngine: (fen: string) => void;
}

const CLASSIFICATION_STYLES: Record<MoveClassification, { label: string; color: string }> = {
  brilliant: { label: 'Brilliant !!', color: 'text-cyan-500' },
  great: { label: 'Great !', color: 'text-sky-500' },
  best: { label: 'Best ★', color: 'text-emerald-500' },
  excellent: { label: 'Excellent', color: 'text-emerald-400' },
  good: { label: 'Good', color: 'text-lime-500' },
  book: { label: 'Book', color: 'text-amber-500' },
  inaccuracy: { label: 'Inaccuracy ?!', color: 'text-yellow-500' },
  mistake: { label: 'Mistake ?', color: 'text-orange-500' },
  miss: { label: 'Miss', color: 'text-rose-400' },
  blunder: { label: 'Blunder ??', color: 'text-rose-600' },
};

export const AnalysisReviewView: React.FC<AnalysisReviewViewProps> = ({
  mode,
  engine,
  settings,
  currentUser,
  sourceGame,
  initialFen,
  studies,
  onSaveStudy,
  onDeleteStudy,
  onPlayPositionVsEngine,
}) => {
  const [activeTab, setActiveTab] = useState<'analysis' | 'review' | 'editor'>(mode === 'review' ? 'review' : 'analysis');
  useEffect(() => {
    setActiveTab(mode === 'review' ? 'review' : 'analysis');
  }, [mode, sourceGame?.id]);

  // Board / Moves state
  const [startFen, setStartFen] = useState<string>(sourceGame?.initialFen ?? initialFen ?? STANDARD_START_FEN);
  const [moves, setMoves] = useState<ChessMoveRecord[]>(sourceGame?.moves ?? []);
  const [plyIdx, setPlyIdx] = useState<number>(sourceGame ? sourceGame.moves.length - 1 : -1);
  const [flipped, setFlipped] = useState<boolean>(false);

  // Stockfish 19 live analysis state
  const [engineEnabled, setEngineEnabled] = useState<boolean>(true);
  const [multiPv, setMultiPv] = useState<number>(settings.engineMultiPv);
  const [depthLimit, setDepthLimit] = useState<number>(settings.engineDepth);
  const [evalUpdate, setEvalUpdate] = useState<EngineEvalUpdate | null>(null);
  const [importText, setImportText] = useState<string>('');
  const [importErr, setImportErr] = useState<string | null>(null);
  const [studyTitle, setStudyTitle] = useState<string>('');
  const [studyPublic, setStudyPublic] = useState<boolean>(true);

  // Board Editor state
  const [editorBrush, setEditorBrush] = useState<{ type: PieceType; color: PieceColor } | 'erase'>({ type: 'q', color: 'w' });

  // Game Review state
  const [reviewing, setReviewing] = useState<boolean>(false);
  const [reviewProgress, setReviewProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [report, setReport] = useState<GameReviewReport | null>(null);
  const [retryMove, setRetryMove] = useState<ReviewedMove | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (sourceGame) {
      setStartFen(sourceGame.initialFen);
      setMoves(sourceGame.moves);
      setPlyIdx(sourceGame.moves.length - 1);
      setReport(null);
      setRetryMove(null);
    } else if (initialFen) {
      setStartFen(initialFen);
      setMoves([]);
      setPlyIdx(-1);
    }
  }, [sourceGame?.id, initialFen]);

  const currentFen = useMemo(() => {
    if (retryMove) return retryMove.fenBefore;
    if (plyIdx < 0 || moves.length === 0) return startFen;
    return moves[Math.min(plyIdx, moves.length - 1)]?.fen ?? startFen;
  }, [startFen, moves, plyIdx, retryMove]);

  // Run Stockfish 19 Web Worker on current FEN in Analysis tab
  useEffect(() => {
    if (activeTab !== 'analysis' || !engineEnabled) {
      engine?.stop();
      return;
    }
    let cancelled = false;
    const run = async () => {
      if (!engine) return;
      await engine.search(currentFen, {
        depth: depthLimit,
        movetimeMs: 2200,
        multiPv,
        onUpdate: (u) => {
          if (!cancelled) setEvalUpdate(u);
        },
      });
    };
    run().catch(() => {});
    return () => {
      cancelled = true;
      engine?.stop();
    };
  }, [activeTab, engineEnabled, currentFen, multiPv, depthLimit, engine]);

  const runGameReview = async () => {
    if (moves.length === 0 || reviewing) return;
    setReviewing(true);
    setReviewProgress({ done: 0, total: moves.length });
    setRetryMove(null);
    try {
      const rep = await analyzeGameForReview(startFen, moves, {
        engine,
        depth: 11,
        movetimeMs: 140,
        gameId: sourceGame?.id,
        onProgress: (p) => setReviewProgress({ done: p.completedPlies, total: p.totalPlies }),
      });
      setReport(rep);
      setPlyIdx(0);
    } finally {
      setReviewing(false);
    }
  };

  // Auto-run review when opening Review mode with a game
  useEffect(() => {
    if (activeTab === 'review' && moves.length > 0 && !report && !reviewing) {
      runGameReview();
    }
  }, [activeTab, moves.length]);

  const handleAnalysisMove = (mv: { from: string; to: string; promotion?: PieceType }) => {
    if (retryMove) {
      const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      if (uci.toLowerCase() === retryMove.bestMoveUci.toLowerCase()) {
        kapChessAudio.play('puzzle_correct');
        setRetryFeedback(`Excellent! ${retryMove.bestMoveSan} was the top engine move.`);
        setRetryMove(null);
      } else {
        kapChessAudio.play('puzzle_wrong');
        setRetryFeedback(`Try again! Look for ${retryMove.bestMoveSan[0]}...`);
      }
      return;
    }

    const baseFen = currentFen;
    const ap = applyMove(baseFen, mv, 'standard');
    if (!ap) return;
    kapChessAudio.play(ap.inCheck ? 'check' : ap.move.captured ? 'capture' : 'move');
    const prefix = plyIdx >= 0 ? moves.slice(0, plyIdx + 1) : [];
    const rec: ChessMoveRecord = {
      ply: prefix.length + 1,
      uci: ap.move.uci,
      san: ap.move.san,
      from: ap.move.from,
      to: ap.move.to,
      piece: ap.move.piece,
      color: ap.move.color,
      captured: ap.move.captured,
      promotion: ap.move.promotion,
      fen: ap.fen,
      timestampMs: Date.now(),
    };
    const next = [...prefix, rec];
    setMoves(next);
    setPlyIdx(next.length - 1);
  };

  const handleEditorSquareClick = (sq: string) => {
    const parsed = parseFen(startFen);
    const { r, c } = squareToCoords(sq);
    if (editorBrush === 'erase') {
      parsed.board[r][c] = null;
    } else {
      parsed.board[r][c] = { ...editorBrush };
    }
    const nextFen = serializeFen(parsed);
    setStartFen(nextFen);
    setMoves([]);
    setPlyIdx(-1);
  };

  const handleImport = () => {
    const trimmed = importText.trim();
    if (!trimmed) return;
    const fenCheck = validateFenString(trimmed);
    if (fenCheck.valid) {
      setStartFen(trimmed);
      setMoves([]);
      setPlyIdx(-1);
      setImportErr(null);
      setReport(null);
      return;
    }
    const pgnRes = parsePgnToMoves(trimmed);
    if (pgnRes.valid) {
      setStartFen(pgnRes.initialFen);
      setMoves(pgnRes.moves);
      setPlyIdx(pgnRes.moves.length - 1);
      setImportErr(null);
      setReport(null);
      return;
    }
    setImportErr('Could not parse input as valid FEN or PGN.');
  };

  const activeReviewedMove: ReviewedMove | null =
    report && plyIdx >= 0 ? report.moves[plyIdx] ?? null : null;

  const topLine = evalUpdate?.lines[0];
  const displayEvalCp =
    activeTab === 'review' && activeReviewedMove
      ? activeReviewedMove.evalAfterCp
      : topLine?.scoreCp ?? 0;
  const displayEvalMate =
    activeTab === 'review' && activeReviewedMove
      ? activeReviewedMove.mateAfter
      : topLine?.mate ?? null;

  const engineArrows: BoardArrow[] = useMemo(() => {
    if (activeTab === 'analysis' && engineEnabled && topLine?.bestMove && topLine.bestMove.length >= 4) {
      return [{ from: topLine.bestMove.slice(0, 2), to: topLine.bestMove.slice(2, 4), color: '#22c55e' }];
    }
    if (activeTab === 'review' && activeReviewedMove && !retryMove && activeReviewedMove.bestMoveUci.length >= 4) {
      return [{ from: activeReviewedMove.bestMoveUci.slice(0, 2), to: activeReviewedMove.bestMoveUci.slice(2, 4), color: '#22c55e' }];
    }
    return [];
  }, [activeTab, engineEnabled, topLine?.bestMove, activeReviewedMove, retryMove]);

  const opening = useMemo(() => detectOpening(moves.slice(0, Math.max(0, plyIdx + 1)).map((m) => m.san)), [moves, plyIdx]);

  return (
    <div className="space-y-4">
      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {([
            ['analysis', 'Analysis Board', Cpu],
            ['review', 'Game Review & Coach', Sparkles],
            ['editor', 'Board Editor', Edit3],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Flip
          </button>
          <button
            type="button"
            onClick={() => onPlayPositionVsEngine(currentFen)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" /> Play vs Engine
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,550px)_1fr] gap-5">
        {/* Left: Board + Navigation */}
        <div className="space-y-2.5">
          <ChessBoard
            fen={activeTab === 'editor' ? startFen : currentFen}
            orientation={flipped ? 'b' : 'w'}
            interactive={activeTab !== 'editor'}
            playerColor="both"
            boardTheme={settings.boardTheme}
            pieceStyle={settings.pieceStyle}
            showCoordinates={settings.showCoordinates}
            highlightLegalMoves={settings.highlightLegalMoves}
            lastMove={
              plyIdx >= 0 && moves[plyIdx] && !retryMove
                ? { from: moves[plyIdx].from, to: moves[plyIdx].to }
                : null
            }
            externalArrows={engineArrows}
            showEvalBar={activeTab !== 'editor'}
            evalCp={displayEvalCp}
            evalMate={displayEvalMate}
            onMove={handleAnalysisMove}
            onSquareClick={activeTab === 'editor' ? handleEditorSquareClick : undefined}
          />

          {/* Move Stepper */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-500 truncate">
              {opening.eco} · {opening.name}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button type="button" onClick={() => setPlyIdx(-1)} className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">
                |‹
              </button>
              <button type="button" onClick={() => setPlyIdx((p) => Math.max(-1, p - 1))} className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">
                ‹
              </button>
              <button type="button" onClick={() => setPlyIdx((p) => Math.min(moves.length - 1, p + 1))} className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">
                ›
              </button>
              <button type="button" onClick={() => setPlyIdx(moves.length - 1)} className="px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">
                ›|
              </button>
            </div>
          </div>
        </div>

        {/* Right: Tab-Specific Workspace */}
        <div className="space-y-4 min-w-0">
          {/* ---------------- ANALYSIS WORKSPACE ---------------- */}
          {activeTab === 'analysis' && (
            <>
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-emerald-500" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {evalUpdate?.engineName ?? 'Stockfish 19 NNUE'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      d{evalUpdate?.depth ?? 0}
                      {topLine?.nps ? ` · ${Math.round(topLine.nps / 1000)}k nps` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={engineEnabled}
                        onChange={(e) => setEngineEnabled(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      Engine
                    </label>
                    <select
                      value={multiPv}
                      onChange={(e) => setMultiPv(Number(e.target.value))}
                      className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs"
                    >
                      <option value={1}>1 Line</option>
                      <option value={3}>3 Lines</option>
                      <option value={5}>5 Lines</option>
                    </select>
                    <select
                      value={depthLimit}
                      onChange={(e) => setDepthLimit(Number(e.target.value))}
                      className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs"
                    >
                      <option value={12}>Depth 12</option>
                      <option value={16}>Depth 16</option>
                      <option value={20}>Depth 20</option>
                    </select>
                  </div>
                </div>

                {/* MultiPV Engine Lines */}
                <div className="space-y-1.5">
                  {!engineEnabled ? (
                    <p className="text-xs text-slate-400">Engine paused.</p>
                  ) : (evalUpdate?.lines ?? []).length === 0 ? (
                    <p className="text-xs text-slate-400">Calculating Stockfish 19 lines...</p>
                  ) : (
                    evalUpdate!.lines.map((line) => {
                      const scoreText =
                        line.mate !== null
                          ? `M${line.mate > 0 ? '+' : '-'}${Math.abs(line.mate)}`
                          : `${(line.scoreCp ?? 0) >= 0 ? '+' : ''}${((line.scoreCp ?? 0) / 100).toFixed(2)}`;
                      return (
                        <div
                          key={line.multipv}
                          className="flex items-baseline gap-2.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-xs font-mono"
                        >
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 w-12 shrink-0 tabular-nums">
                            {scoreText}
                          </span>
                          <span className="text-slate-700 dark:text-slate-200 truncate">
                            {(line.pvSan ?? line.pv).join(' ')}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Move List */}
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Move List ({moves.length} plies)</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(currentFen)}
                      className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> FEN
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigator.clipboard?.writeText(
                          generatePgn(moves, { initialFen: startFen, eco: opening.eco, opening: opening.name })
                        )
                      }
                      className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> PGN
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 max-h-36 overflow-y-auto font-mono text-xs">
                  {moves.map((m, idx) => (
                    <button
                      key={`${m.ply}_${m.uci}`}
                      type="button"
                      onClick={() => setPlyIdx(idx)}
                      className={`px-1.5 py-0.5 rounded ${
                        plyIdx === idx
                          ? 'bg-emerald-600 text-white font-bold'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                      {m.san}
                    </button>
                  ))}
                </div>
              </div>

              {/* FEN/PGN Import & Save Study */}
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex gap-2">
                  <input
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder="Paste FEN or PGN to import..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleImport}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" /> Import
                  </button>
                </div>
                {importErr && <p className="text-xs text-rose-500">{importErr}</p>}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 items-center">
                  <input
                    value={studyTitle}
                    onChange={(e) => setStudyTitle(e.target.value)}
                    placeholder="Save as study title..."
                    className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
                  />
                  <label className="text-xs text-slate-500 flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={studyPublic} onChange={(e) => setStudyPublic(e.target.checked)} className="accent-emerald-600" />
                    Public
                  </label>
                  <button
                    type="button"
                    disabled={!studyTitle.trim()}
                    onClick={async () => {
                      await onSaveStudy({
                        title: studyTitle.trim(),
                        description: `${opening.eco} ${opening.name}`,
                        isPublic: studyPublic,
                        initialFen: startFen,
                        moves,
                      });
                      setStudyTitle('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Study
                  </button>
                </div>

                {studies.length > 0 && (
                  <div className="space-y-1 max-h-32 overflow-y-auto pt-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Saved Studies</p>
                    {studies.map((st) => (
                      <div key={st.id} className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setStartFen(st.initialFen);
                            setMoves(st.moves);
                            setPlyIdx(st.moves.length - 1);
                          }}
                          className="text-left truncate font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="truncate">{st.title}</span>
                          <span className="text-slate-400">by {st.ownerName}</span>
                        </button>
                        {st.ownerId === currentUser.id && (
                          <button type="button" onClick={() => onDeleteStudy(st.id)} className="text-slate-400 hover:text-rose-500">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ---------------- GAME REVIEW & COACH ---------------- */}
          {activeTab === 'review' && (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-emerald-500" /> KapChess Game Review
                  </h3>
                  <p className="text-xs text-slate-500">
                    Engine-grounded accuracy & move classifications powered by Stockfish 19 NNUE.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={reviewing || moves.length === 0}
                  onClick={runGameReview}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap"
                >
                  {reviewing ? `Reviewing ${reviewProgress.done}/${reviewProgress.total}...` : report ? 'Re-run Review' : 'Run Review'}
                </button>
              </div>

              {moves.length === 0 && (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Import a PGN in Analysis or open any completed game from your Archive to run Game Review.
                </p>
              )}

              {report && (
                <>
                  {/* Accuracy Cards */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                      <p className="text-xs text-slate-500">White Accuracy</p>
                      <p className="text-2xl font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {report.whiteAccuracy}%
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        Est. {report.whiteEstimatedElo} · Op {report.whitePhaseAccuracy.opening}% · Mid {report.whitePhaseAccuracy.middlegame}%
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                      <p className="text-xs text-slate-500">Black Accuracy</p>
                      <p className="text-2xl font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {report.blackAccuracy}%
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        Est. {report.blackEstimatedElo} · Op {report.blackPhaseAccuracy.opening}% · Mid {report.blackPhaseAccuracy.middlegame}%
                      </p>
                    </div>
                  </div>

                  {/* Interactive SVG Evaluation Graph */}
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <svg viewBox="0 0 300 72" className="w-full h-16">
                      <line x1="0" y1="36" x2="300" y2="36" stroke="#475569" strokeWidth="0.8" strokeDasharray="3 3" />
                      {report.moves.length > 1 && (
                        <polyline
                          fill="none"
                          stroke="#22c55e"
                          strokeWidth="1.8"
                          points={report.moves
                            .map((m, i) => {
                              const x = (i / Math.max(1, report.moves.length - 1)) * 300;
                              const clamped = Math.max(-700, Math.min(700, m.evalAfterCp));
                              const y = 36 - (clamped / 700) * 32;
                              return `${x.toFixed(1)},${y.toFixed(1)}`;
                            })
                            .join(' ')}
                        />
                      )}
                      {plyIdx >= 0 && report.moves[plyIdx] && (
                        <circle
                          cx={(plyIdx / Math.max(1, report.moves.length - 1)) * 300}
                          cy={36 - (Math.max(-700, Math.min(700, report.moves[plyIdx].evalAfterCp)) / 700) * 32}
                          r="3.2"
                          fill="#facc15"
                        />
                      )}
                    </svg>
                  </div>

                  {/* Coach Commentary Card */}
                  {activeReviewedMove && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900 dark:text-white font-mono">
                          {activeReviewedMove.moveNumber}.{activeReviewedMove.color === 'b' ? '..' : ''} {activeReviewedMove.san}
                        </span>
                        <span className={`text-xs font-extrabold ${CLASSIFICATION_STYLES[activeReviewedMove.classification].color}`}>
                          {CLASSIFICATION_STYLES[activeReviewedMove.classification].label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-200">{activeReviewedMove.coachComment}</p>
                      {(activeReviewedMove.classification === 'mistake' ||
                        activeReviewedMove.classification === 'blunder' ||
                        activeReviewedMove.classification === 'miss') && (
                        <button
                          type="button"
                          onClick={() => {
                            setRetryMove(activeReviewedMove);
                            setRetryFeedback('Play the better move on the board!');
                          }}
                          className="mt-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                        >
                          Retry This Mistake
                        </button>
                      )}
                    </div>
                  )}

                  {retryFeedback && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center justify-between">
                      <span>{retryFeedback}</span>
                      {retryMove && (
                        <button type="button" onClick={() => setRetryMove(null)} className="underline text-[11px]">
                          Skip
                        </button>
                      )}
                    </div>
                  )}

                  {/* Classification Tally */}
                  <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
                    {(['brilliant', 'great', 'best', 'mistake', 'blunder'] as MoveClassification[]).map((k) => (
                      <div key={k} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                        <div className={`font-bold capitalize ${CLASSIFICATION_STYLES[k].color}`}>{k}</div>
                        <div className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                          {report.counts.w[k]} / {report.counts.b[k]}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Key Moments Jump List */}
                  {report.keyMoments.length > 0 && (
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Key Moments</p>
                      {report.keyMoments.map((km) => (
                        <button
                          key={km.ply}
                          type="button"
                          onClick={() => {
                            setRetryMove(null);
                            setPlyIdx(km.ply - 1);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs text-left"
                        >
                          <span className="font-mono font-bold">
                            {km.moveNumber}.{km.color === 'b' ? '..' : ''} {km.san}
                          </span>
                          <span className={`font-bold ${CLASSIFICATION_STYLES[km.classification].color}`}>
                            {CLASSIFICATION_STYLES[km.classification].label}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ---------------- BOARD EDITOR ---------------- */}
          {activeTab === 'editor' && (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Interactive Board Editor</h3>
              <p className="text-xs text-slate-500">Select a piece (or Eraser) and click any square on the board to build a custom position.</p>

              {(['w', 'b'] as PieceColor[]).map((col) => (
                <div key={col} className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-500 w-12">{col === 'w' ? 'White' : 'Black'}</span>
                  {(['k', 'q', 'r', 'b', 'n', 'p'] as PieceType[]).map((pt) => {
                    const active = editorBrush !== 'erase' && editorBrush.color === col && editorBrush.type === pt;
                    return (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => setEditorBrush({ type: pt, color: col })}
                        className={`w-10 h-10 p-1 rounded-lg border ${
                          active ? 'bg-emerald-500/20 border-emerald-500' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <ChessPieceSvg type={pt} color={col} style={settings.pieceStyle} />
                      </button>
                    );
                  })}
                </div>
              ))}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setEditorBrush('erase')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    editorBrush === 'erase' ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-100 dark:bg-slate-800 border-transparent'
                  }`}
                >
                  Eraser
                </button>
                <button
                  type="button"
                  onClick={() => setStartFen('8/8/8/8/8/8/8/8 w - - 0 1')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  Clear Board
                </button>
                <button
                  type="button"
                  onClick={() => setStartFen(STANDARD_START_FEN)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  Start Position
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = parseFen(startFen);
                    p.turn = p.turn === 'w' ? 'b' : 'w';
                    setStartFen(serializeFen(p));
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  Turn: {parseFen(startFen).turn === 'w' ? 'White' : 'Black'}
                </button>
              </div>

              <div className="text-xs font-mono p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 break-all">
                {startFen}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('analysis')}
                  className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                >
                  Analyze This Position
                </button>
                <button
                  type="button"
                  onClick={() => onPlayPositionVsEngine(startFen)}
                  className="flex-1 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold"
                >
                  Play vs Engine
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
