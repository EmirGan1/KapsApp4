import React, { useEffect, useMemo, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  CheckCircle2,
  Flame,
  Lightbulb,
  RotateCcw,
  Swords,
  Target,
  Timer,
  XCircle,
} from 'lucide-react';
import type {
  ChessPuzzle,
  Glicko2Rating,
  KapChessSettings,
  PieceColor,
  PieceType,
  PuzzleTheme,
} from '../../../../games/kapchess/types';
import {
  getDailyPuzzle,
  getPuzzleRushDeck,
  getPuzzlesByTheme,
  PUZZLE_THEME_LABELS,
  VERIFIED_PUZZLE_CATALOG,
} from '../../../../games/kapchess/puzzles';
import { applyMove } from '../../../../games/kapchess/rules';
import { kapChessAudio } from '../../../../games/kapchess/audio';
import { ChessBoard, type BoardArrow } from '../ChessBoard';

interface PuzzleBattleState {
  id: string;
  status: 'active' | 'completed';
  startedAt: number;
  endsAt: number;
  winnerId: number | null;
  players: Array<{
    userId: number;
    username: string;
    score: number;
    strikes: number;
    puzzleIndex: number;
    stepIndex: number;
    finished: boolean;
  }>;
  puzzles: Array<{
    id: string;
    title: string;
    fen: string;
    rating: number;
    themes: PuzzleTheme[];
    solutionLength: number;
  }>;
}

interface PuzzlesViewProps {
  socket: Socket | null;
  currentUser: { id: number; username: string };
  settings: KapChessSettings;
  puzzleRating: Glicko2Rating;
  puzzleStats: {
    rushBest3m: number;
    rushBest5m: number;
    rushBestSurvival: number;
    battleWins: number;
    battleLosses: number;
    solvedIds: string[];
    failedIds: string[];
  };
  onRecordPuzzleAttempt: (puzzleId: string, solved: boolean, rated: boolean) => Promise<{ delta: number; rating: number } | null>;
  onRecordRushScore: (mode: '3m' | '5m' | 'survival', score: number) => Promise<void>;
  onOpenInAnalysis: (fen: string) => void;
}

export const PuzzlesView: React.FC<PuzzlesViewProps> = ({
  socket,
  currentUser,
  settings,
  puzzleRating,
  puzzleStats,
  onRecordPuzzleAttempt,
  onRecordRushScore,
  onOpenInAnalysis,
}) => {
  const [subMode, setSubMode] = useState<'tactics' | 'rush' | 'battle' | 'daily'>('tactics');
  const [themeFilter, setThemeFilter] = useState<PuzzleTheme | 'all' | 'failed'>('all');
  const [rated, setRated] = useState<boolean>(true);

  // Tactics / Daily puzzle state
  const filteredPool = useMemo(() => {
    if (subMode === 'daily') return [getDailyPuzzle()];
    if (themeFilter === 'failed') {
      const failedSet = new Set(puzzleStats.failedIds);
      const list = VERIFIED_PUZZLE_CATALOG.filter((p) => failedSet.has(p.id));
      return list.length > 0 ? list : VERIFIED_PUZZLE_CATALOG;
    }
    return getPuzzlesByTheme(themeFilter);
  }, [subMode, themeFilter, puzzleStats.failedIds]);

  const [puzzleIdx, setPuzzleIdx] = useState<number>(0);
  const currentPuzzle: ChessPuzzle = filteredPool[puzzleIdx % filteredPool.length] ?? VERIFIED_PUZZLE_CATALOG[0];

  const [fen, setFen] = useState<string>(currentPuzzle.fen);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [puzzleStatus, setPuzzleStatus] = useState<'solving' | 'solved' | 'failed'>('solving');
  const [hadMistake, setHadMistake] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const [hintArrows, setHintArrows] = useState<BoardArrow[]>([]);
  const [lastMoveSq, setLastMoveSq] = useState<{ from: string; to: string } | null>(null);

  // Puzzle Rush state
  const [rushType, setRushType] = useState<'3m' | '5m' | 'survival'>('3m');
  const [rushActive, setRushActive] = useState<boolean>(false);
  const [rushDeck, setRushDeck] = useState<ChessPuzzle[]>([]);
  const [rushIndex, setRushIndex] = useState<number>(0);
  const [rushStep, setRushStep] = useState<number>(0);
  const [rushFen, setRushFen] = useState<string>(VERIFIED_PUZZLE_CATALOG[0].fen);
  const [rushScore, setRushScore] = useState<number>(0);
  const [rushStrikes, setRushStrikes] = useState<number>(0);
  const [rushTimeLeftMs, setRushTimeLeftMs] = useState<number>(180_000);

  // Puzzle Battle PvP state
  const [battleQueued, setBattleQueued] = useState<boolean>(false);
  const [battleState, setBattleState] = useState<PuzzleBattleState | null>(null);
  const [battleFen, setBattleFen] = useState<string>(VERIFIED_PUZZLE_CATALOG[0].fen);
  const [battleNow, setBattleNow] = useState<number>(Date.now());

  useEffect(() => {
    setFen(currentPuzzle.fen);
    setStepIdx(0);
    setPuzzleStatus('solving');
    setHadMistake(false);
    setShowHint(false);
    setLastDelta(null);
    setHintArrows([]);
    setLastMoveSq(null);
  }, [currentPuzzle.id, subMode]);

  // Puzzle Rush countdown timer
  useEffect(() => {
    if (!rushActive || rushType === 'survival') return;
    const id = setInterval(() => {
      setRushTimeLeftMs((prev) => {
        if (prev <= 250) {
          setRushActive(false);
          onRecordRushScore(rushType, rushScore);
          return 0;
        }
        return prev - 250;
      });
    }, 250);
    return () => clearInterval(id);
  }, [rushActive, rushType, rushScore]);

  // Puzzle Battle socket listeners
  useEffect(() => {
    if (!socket) return;
    const onQueued = () => setBattleQueued(true);
    const onState = (st: PuzzleBattleState) => {
      setBattleQueued(false);
      setBattleState(st);
      const me = st.players.find((p) => p.userId === currentUser.id);
      if (me) {
        const pz = st.puzzles[me.puzzleIndex % st.puzzles.length];
        if (pz) {
          // Reconstruct current puzzle FEN if mid-puzzle
          const full = VERIFIED_PUZZLE_CATALOG.find((x) => x.id === pz.id);
          let curFen = pz.fen;
          if (full) {
            for (let s = 0; s < me.stepIndex; s++) {
              const ap = applyMove(curFen, full.solutionUci[s], 'standard');
              if (ap) curFen = ap.fen;
            }
          }
          setBattleFen(curFen);
        }
      }
    };
    socket.on('kapchess:puzzle_battle_queued', onQueued);
    socket.on('kapchess:puzzle_battle_state', onState);
    return () => {
      socket.off('kapchess:puzzle_battle_queued', onQueued);
      socket.off('kapchess:puzzle_battle_state', onState);
    };
  }, [socket, currentUser.id]);

  useEffect(() => {
    if (!battleState || battleState.status !== 'active') return;
    const id = setInterval(() => setBattleNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [battleState?.id, battleState?.status]);

  const handleTacticsMove = async (mv: { from: string; to: string; promotion?: PieceType }) => {
    if (puzzleStatus !== 'solving') return;
    const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
    const expected = currentPuzzle.solutionUci[stepIdx];

    if (uci.toLowerCase() === expected?.toLowerCase()) {
      const applied = applyMove(fen, uci, 'standard');
      if (!applied) return;
      setFen(applied.fen);
      setLastMoveSq({ from: mv.from, to: mv.to });
      setHintArrows([]);
      kapChessAudio.play('puzzle_correct');

      const nextIdx = stepIdx + 1;
      if (nextIdx >= currentPuzzle.solutionUci.length) {
        setPuzzleStatus('solved');
        const res = await onRecordPuzzleAttempt(currentPuzzle.id, !hadMistake, rated && subMode === 'tactics');
        if (res) setLastDelta(res.delta);
      } else {
        // Play forced opponent reply automatically
        setStepIdx(nextIdx);
        setTimeout(() => {
          const replyUci = currentPuzzle.solutionUci[nextIdx];
          const replyApplied = applyMove(applied.fen, replyUci, 'standard');
          if (replyApplied) {
            setFen(replyApplied.fen);
            setLastMoveSq({ from: replyUci.slice(0, 2), to: replyUci.slice(2, 4) });
            const afterReply = nextIdx + 1;
            setStepIdx(afterReply);
            if (afterReply >= currentPuzzle.solutionUci.length) {
              setPuzzleStatus('solved');
              onRecordPuzzleAttempt(currentPuzzle.id, !hadMistake, rated && subMode === 'tactics').then((r) => {
                if (r) setLastDelta(r.delta);
              });
            }
          }
        }, 320);
      }
    } else {
      kapChessAudio.play('puzzle_wrong');
      if (!hadMistake) {
        setHadMistake(true);
        const res = await onRecordPuzzleAttempt(currentPuzzle.id, false, rated && subMode === 'tactics');
        if (res) setLastDelta(res.delta);
      }
      setPuzzleStatus('failed');
    }
  };

  const startRush = (mode: '3m' | '5m' | 'survival') => {
    const deck = getPuzzleRushDeck();
    setRushType(mode);
    setRushDeck(deck);
    setRushIndex(0);
    setRushStep(0);
    setRushFen(deck[0].fen);
    setRushScore(0);
    setRushStrikes(0);
    setRushTimeLeftMs(mode === '5m' ? 300_000 : 180_000);
    setRushActive(true);
    kapChessAudio.play('game_start');
  };

  const handleRushMove = (mv: { from: string; to: string; promotion?: PieceType }) => {
    if (!rushActive) return;
    const pz = rushDeck[rushIndex % rushDeck.length];
    const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
    const expected = pz.solutionUci[rushStep];

    if (uci.toLowerCase() === expected?.toLowerCase()) {
      const applied = applyMove(rushFen, uci, 'standard');
      if (!applied) return;
      kapChessAudio.play('puzzle_correct');
      const nextStep = rushStep + 1;
      if (nextStep >= pz.solutionUci.length) {
        const nextScore = rushScore + 1;
        const nextIdx = rushIndex + 1;
        setRushScore(nextScore);
        setRushIndex(nextIdx);
        setRushStep(0);
        setRushFen(rushDeck[nextIdx % rushDeck.length].fen);
      } else {
        const reply = applyMove(applied.fen, pz.solutionUci[nextStep], 'standard');
        if (reply) {
          if (nextStep + 1 >= pz.solutionUci.length) {
            const nextScore = rushScore + 1;
            const nextIdx = rushIndex + 1;
            setRushScore(nextScore);
            setRushIndex(nextIdx);
            setRushStep(0);
            setRushFen(rushDeck[nextIdx % rushDeck.length].fen);
          } else {
            setRushFen(reply.fen);
            setRushStep(nextStep + 1);
          }
        }
      }
    } else {
      kapChessAudio.play('puzzle_wrong');
      const nextStrikes = rushStrikes + 1;
      setRushStrikes(nextStrikes);
      if (nextStrikes >= 3) {
        setRushActive(false);
        onRecordRushScore(rushType, rushScore);
      } else {
        const nextIdx = rushIndex + 1;
        setRushIndex(nextIdx);
        setRushStep(0);
        setRushFen(rushDeck[nextIdx % rushDeck.length].fen);
      }
    }
  };

  const playerTurnColor: PieceColor =
    (subMode === 'rush' ? rushFen : subMode === 'battle' ? battleFen : fen).split(/\s+/)[1] === 'b' ? 'b' : 'w';

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['tactics', 'Tactics', Target],
            ['daily', 'Daily Puzzle', CheckCircle2],
            ['rush', 'Puzzle Rush', Flame],
            ['battle', 'Puzzle Battle (PvP)', Swords],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubMode(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition ${
                subMode === id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
          Puzzle Rating: <strong className="text-emerald-600 dark:text-emerald-400">{puzzleRating.rating}</strong>
          {' · '}Solved: <strong>{puzzleStats.solvedIds.length}</strong>/{VERIFIED_PUZZLE_CATALOG.length}
        </div>
      </div>

      {/* ---------------- TACTICS & DAILY PUZZLE ---------------- */}
      {(subMode === 'tactics' || subMode === 'daily') && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,540px)_1fr] gap-5">
          <div className="space-y-2">
            <ChessBoard
              fen={fen}
              orientation={currentPuzzle.fen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              interactive={puzzleStatus === 'solving'}
              playerColor={currentPuzzle.fen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              boardTheme={settings.boardTheme}
              pieceStyle={settings.pieceStyle}
              showCoordinates={settings.showCoordinates}
              highlightLegalMoves={settings.highlightLegalMoves}
              lastMove={lastMoveSq}
              externalArrows={hintArrows}
              autoQueen={false}
              onMove={handleTacticsMove}
              announcement={`Puzzle ${currentPuzzle.title}: ${playerTurnColor === 'w' ? 'White' : 'Black'} to move`}
            />
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 h-fit">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  {subMode === 'daily' ? 'Daily Puzzle' : `Puzzle #${puzzleIdx + 1} · Rated ${currentPuzzle.rating}`}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{currentPuzzle.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {currentPuzzle.fen.split(/\s+/)[1] === 'b' ? 'Black' : 'White'} to move
                  {' · '}
                  {currentPuzzle.themes.map((t) => PUZZLE_THEME_LABELS[t]).join(' · ')}
                </p>
              </div>
              {subMode === 'tactics' && (
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={rated}
                    onChange={(e) => setRated(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Rated
                </label>
              )}
            </div>

            {subMode === 'tactics' && (
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                  Theme Filter (17 Themes)
                </label>
                <select
                  value={themeFilter}
                  onChange={(e) => {
                    setThemeFilter(e.target.value as PuzzleTheme | 'all' | 'failed');
                    setPuzzleIdx(0);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Themes ({VERIFIED_PUZZLE_CATALOG.length})</option>
                  <option value="failed">Retry Failed Puzzles ({puzzleStats.failedIds.length})</option>
                  {(Object.keys(PUZZLE_THEME_LABELS) as PuzzleTheme[]).map((t) => (
                    <option key={t} value={t}>
                      {PUZZLE_THEME_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Status Feedback */}
            {puzzleStatus === 'solved' && (
              <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Puzzle Solved!
                  </span>
                  {lastDelta !== null && (
                    <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {lastDelta >= 0 ? `+${lastDelta}` : lastDelta}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300">{currentPuzzle.explanation}</p>
              </div>
            )}

            {puzzleStatus === 'failed' && (
              <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <XCircle className="w-4 h-4" /> Not the best move
                  </span>
                  {lastDelta !== null && (
                    <span className="font-mono text-xs font-bold text-rose-500">{lastDelta}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPuzzleStatus('solving')}
                  className="text-xs font-semibold text-rose-700 dark:text-rose-300 underline"
                >
                  Try again
                </button>
              </div>
            )}

            {showHint && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                <strong>Hint:</strong> {currentPuzzle.hint}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {puzzleStatus === 'solving' && (
                <button
                  type="button"
                  onClick={() => {
                    setShowHint(true);
                    const nextUci = currentPuzzle.solutionUci[stepIdx];
                    if (nextUci) {
                      setHintArrows([{ from: nextUci.slice(0, 2), to: nextUci.slice(2, 4), color: '#f59e0b' }]);
                    }
                  }}
                  className="px-3 py-2 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Lightbulb className="w-3.5 h-3.5" /> Hint
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setFen(currentPuzzle.fen);
                  setStepIdx(0);
                  setPuzzleStatus('solving');
                }}
                className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
              <button
                type="button"
                onClick={() => onOpenInAnalysis(currentPuzzle.fen)}
                className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                Analyze
              </button>
              {subMode === 'tactics' && (
                <button
                  type="button"
                  onClick={() => setPuzzleIdx((i) => (i + 1) % filteredPool.length)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold ml-auto whitespace-nowrap"
                >
                  Next Puzzle →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- PUZZLE RUSH ---------------- */}
      {subMode === 'rush' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,540px)_1fr] gap-5">
          <div>
            <ChessBoard
              fen={rushFen}
              orientation={rushFen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              interactive={rushActive}
              playerColor={rushFen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              boardTheme={settings.boardTheme}
              pieceStyle={settings.pieceStyle}
              showCoordinates={settings.showCoordinates}
              highlightLegalMoves={settings.highlightLegalMoves}
              onMove={handleRushMove}
            />
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 h-fit">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Flame className="w-5 h-5 text-orange-500" /> Puzzle Rush
            </h3>
            <p className="text-xs text-slate-500">
              Solve puzzles rapidly as difficulty climbs. Three strikes ends your run.
            </p>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <p className="text-[11px] text-slate-500">Score</p>
                <p className="text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {rushScore}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <p className="text-[11px] text-slate-500">Strikes</p>
                <p className="text-2xl font-mono font-extrabold text-rose-500 tabular-nums">
                  {rushStrikes}/3
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <p className="text-[11px] text-slate-500">Clock</p>
                <p className="text-xl font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {rushType === 'survival'
                    ? '∞'
                    : `${Math.floor(rushTimeLeftMs / 60000)}:${String(Math.floor((rushTimeLeftMs % 60000) / 1000)).padStart(2, '0')}`}
                </p>
              </div>
            </div>

            {!rushActive && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ['3m', '3 Min', puzzleStats.rushBest3m],
                    ['5m', '5 Min', puzzleStats.rushBest5m],
                    ['survival', 'Survival', puzzleStats.rushBestSurvival],
                  ] as const).map(([m, label, best]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => startRush(m)}
                      className="p-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-center transition"
                    >
                      <div className="text-xs font-bold">{label}</div>
                      <div className="text-[11px] text-emerald-100 font-mono">Best: {best}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {rushActive && (
              <button
                type="button"
                onClick={() => {
                  setRushActive(false);
                  onRecordRushScore(rushType, rushScore);
                }}
                className="w-full py-2 rounded-lg bg-rose-500/15 text-rose-600 text-xs font-semibold"
              >
                End Run
              </button>
            )}
          </div>
        </div>
      )}

      {/* ---------------- PUZZLE BATTLE (REAL-TIME PvP) ---------------- */}
      {subMode === 'battle' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,540px)_1fr] gap-5">
          <div>
            <ChessBoard
              fen={battleFen}
              orientation={battleFen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              interactive={Boolean(battleState && battleState.status === 'active')}
              playerColor={battleFen.split(/\s+/)[1] === 'b' ? 'b' : 'w'}
              boardTheme={settings.boardTheme}
              pieceStyle={settings.pieceStyle}
              showCoordinates={settings.showCoordinates}
              highlightLegalMoves={settings.highlightLegalMoves}
              onMove={(mv) => {
                if (!battleState || battleState.status !== 'active' || !socket) return;
                socket.emit('kapchess:puzzle_battle_move', {
                  battleId: battleState.id,
                  uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
                });
              }}
            />
          </div>

          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Swords className="w-5 h-5 text-emerald-500" /> Puzzle Battle (PvP)
              </h3>
              <span className="text-xs font-mono text-slate-500">
                {puzzleStats.battleWins}W - {puzzleStats.battleLosses}L
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Race head-to-head against another live KapsApp player on the exact same tactical puzzle sequence for 3 minutes (3 strikes max).
            </p>

            {battleState ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800 font-mono text-sm">
                  <span className="flex items-center gap-1.5">
                    <Timer className="w-4 h-4 text-emerald-500" />
                    {battleState.status === 'completed'
                      ? 'Finished'
                      : `${Math.max(0, Math.floor((battleState.endsAt - battleNow) / 1000))}s`}
                  </span>
                  {battleState.status === 'completed' && (
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {battleState.winnerId === null
                        ? 'Draw!'
                        : battleState.winnerId === currentUser.id
                          ? 'Victory!'
                          : 'Defeat'}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  {battleState.players.map((p) => (
                    <div
                      key={p.userId}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                    >
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {p.username} {p.userId === currentUser.id ? '(You)' : ''}
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">{p.score} pts</span>
                        {' · '}
                        <span className="text-rose-500">{p.strikes}/3 ✕</span>
                      </span>
                    </div>
                  ))}
                </div>

                {battleState.status === 'completed' && (
                  <button
                    type="button"
                    onClick={() => {
                      setBattleState(null);
                      socket?.emit('kapchess:puzzle_battle_join');
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    Find Next Battle
                  </button>
                )}
              </div>
            ) : battleQueued ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Searching for a live Puzzle Battle opponent...
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBattleQueued(false);
                    socket?.emit('kapchess:puzzle_battle_leave');
                  }}
                  className="px-3 py-1 rounded bg-rose-600 text-white text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => socket?.emit('kapchess:puzzle_battle_join')}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
              >
                Join Real-Time Puzzle Battle Queue
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
