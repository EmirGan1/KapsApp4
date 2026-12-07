import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Crown,
  Flag,
  Lightbulb,
  Play,
  RotateCcw,
  Sparkles,
  Undo2,
} from 'lucide-react';
import {
  CHESS_VARIANTS,
  TIME_CONTROL_PRESETS,
  type BotPersonality,
  type ChessMoveRecord,
  type ChessVariantId,
  type GameResult,
  type GameTermination,
  type KapChessGameState,
  type KapChessSettings,
  type PieceColor,
  type PieceType,
  type VariantExtraState,
} from '../../../../games/kapchess/types';
import { KAPCHESS_BOTS, resolveBotConfig } from '../../../../games/kapchess/bots';
import {
  applyMove,
  getCapturedAndMaterial,
  getInitialFenForVariant,
  STANDARD_START_FEN,
  validateFenString,
} from '../../../../games/kapchess/rules';
import { selectBotMove, StockfishWorkerEngine } from '../../../../games/kapchess/engine';
import { detectOpening } from '../../../../games/kapchess/openings';
import { kapChessAudio } from '../../../../games/kapchess/audio';
import { ChessBoard, type BoardArrow } from '../ChessBoard';
import { ChessPieceSvg, KapChessEmblemSvg } from '../ChessPieceSvg';

interface ComputerViewProps {
  engine: StockfishWorkerEngine | null;
  settings: KapChessSettings;
  currentUser: { id: number; username: string };
  playerRating: number;
  botWins: Record<string, number>;
  initialBotId?: string;
  initialFen?: string;
  onRecordGame: (payload: {
    playerColor: PieceColor;
    variant: ChessVariantId;
    botId: string;
    botName: string;
    botElo: number;
    result: GameResult;
    termination: GameTermination;
    moves: ChessMoveRecord[];
    initialFen: string;
    finalFen: string;
    variantState: VariantExtraState;
  }) => Promise<KapChessGameState | null>;
  onOpenReview: (game: KapChessGameState) => void;
  onOpenAnalysis: (game: KapChessGameState) => void;
}

export const ComputerView: React.FC<ComputerViewProps> = ({
  engine,
  settings,
  currentUser,
  playerRating,
  botWins,
  initialBotId,
  initialFen,
  onRecordGame,
  onOpenReview,
  onOpenAnalysis,
}) => {
  const [selectedBotId, setSelectedBotId] = useState<string>(initialBotId ?? 'kerem');
  const [customElo, setCustomElo] = useState<number>(1500);
  const [customDepth, setCustomDepth] = useState<number>(9);
  const [playerSidePref, setPlayerSidePref] = useState<'w' | 'b' | 'random'>('w');
  const [variant, setVariant] = useState<ChessVariantId>('standard');
  const [customFenInput, setCustomFenInput] = useState<string>(initialFen ?? '');
  const [showEvalBar, setShowEvalBar] = useState<boolean>(false);

  // Active Match State
  const [inGame, setInGame] = useState<boolean>(Boolean(initialFen));
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');
  const [startFen, setStartFen] = useState<string>(initialFen ?? STANDARD_START_FEN);
  const [fen, setFen] = useState<string>(initialFen ?? STANDARD_START_FEN);
  const [variantState, setVariantState] = useState<VariantExtraState>(() =>
    getInitialFenForVariant('standard').variantState
  );
  const [moves, setMoves] = useState<ChessMoveRecord[]>([]);
  const [fenHistory, setFenHistory] = useState<string[]>([initialFen ?? STANDARD_START_FEN]);
  const [status, setStatus] = useState<'active' | 'completed'>('active');
  const [result, setResult] = useState<GameResult>('*');
  const [termination, setTermination] = useState<GameTermination | undefined>(undefined);
  const [botThinking, setBotThinking] = useState<boolean>(false);
  const [botMessage, setBotMessage] = useState<string>('');
  const [engineBadge, setEngineBadge] = useState<string>('Stockfish 19 NNUE');
  const [evalCp, setEvalCp] = useState<number | null>(0);
  const [hintArrows, setHintArrows] = useState<BoardArrow[]>([]);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [savedGame, setSavedGame] = useState<KapChessGameState | null>(null);
  const [fenError, setFenError] = useState<string | null>(null);

  const thinkingRef = useRef<boolean>(false);

  const rawBot = useMemo(
    () => KAPCHESS_BOTS.find((b) => b.id === selectedBotId) ?? KAPCHESS_BOTS[3],
    [selectedBotId]
  );
  const activeBot: BotPersonality = useMemo(
    () => resolveBotConfig(rawBot, { playerRating, customElo, customDepth }),
    [rawBot, playerRating, customElo, customDepth]
  );

  const turn: PieceColor = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';

  const startGame = (overrideBotId?: string) => {
    const chosenRaw = overrideBotId
      ? KAPCHESS_BOTS.find((b) => b.id === overrideBotId) ?? rawBot
      : rawBot;
    if (overrideBotId) setSelectedBotId(overrideBotId);

    const side: PieceColor =
      playerSidePref === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : playerSidePref;

    let initFen: string;
    let initVarState: VariantExtraState;

    if (customFenInput.trim()) {
      const check = validateFenString(customFenInput.trim());
      if (!check.valid) {
        setFenError(check.error ?? 'Invalid FEN');
        return;
      }
      setFenError(null);
      initFen = customFenInput.trim();
      initVarState = getInitialFenForVariant(variant).variantState;
    } else {
      const init = getInitialFenForVariant(variant);
      initFen = init.fen;
      initVarState = init.variantState;
    }

    setPlayerColor(side);
    setFlipped(false);
    setStartFen(initFen);
    setFen(initFen);
    setVariantState(initVarState);
    setMoves([]);
    setFenHistory([initFen]);
    setStatus('active');
    setResult('*');
    setTermination(undefined);
    setHintArrows([]);
    setSavedGame(null);
    setEvalCp(0);
    setBotMessage(chosenRaw.lines.greeting[Math.floor(Math.random() * chosenRaw.lines.greeting.length)]);
    setInGame(true);
    kapChessAudio.play('game_start');
  };

  // Trigger bot move whenever it's the bot's turn
  useEffect(() => {
    if (!inGame || status !== 'active') return;
    if (turn === playerColor) return;
    if (thinkingRef.current) return;

    let cancelled = false;
    thinkingRef.current = true;
    setBotThinking(true);

    const run = async () => {
      // Natural short pacing delay so board updates visibly
      await new Promise((r) => setTimeout(r, activeBot.isFlagship ? 160 : 260));
      if (cancelled) return;

      const pick = await selectBotMove(engine, fen, variant, activeBot, variantState);
      if (cancelled) return;

      setEngineBadge(pick.engineName);
      if (typeof pick.evalCp === 'number') setEvalCp(pick.evalCp);

      if (pick.uci) {
        const applied = applyMove(fen, pick.uci, variant, variantState, fenHistory);
        if (applied) {
          const rec: ChessMoveRecord = {
            ply: moves.length + 1,
            uci: applied.move.uci,
            san: applied.move.san,
            from: applied.move.from,
            to: applied.move.to,
            piece: applied.move.piece,
            color: applied.move.color,
            captured: applied.move.captured,
            promotion: applied.move.promotion,
            drop: applied.move.drop,
            fen: applied.fen,
            timestampMs: Date.now(),
          };
          const nextMoves = [...moves, rec];
          setMoves(nextMoves);
          setFen(applied.fen);
          setVariantState(applied.variantState);
          setFenHistory((h) => [...h, applied.fen]);
          setHintArrows([]);

          if (applied.inCheck) kapChessAudio.play('check');
          else if (applied.move.captured) kapChessAudio.play('capture');
          else if (applied.move.isCastle) kapChessAudio.play('castle');
          else kapChessAudio.play('move');

          if (pick.isBlunder && activeBot.lines.blunder.length > 0 && Math.random() < 0.45) {
            setBotMessage(activeBot.lines.blunder[Math.floor(Math.random() * activeBot.lines.blunder.length)]);
          } else if (Math.random() < 0.25) {
            setBotMessage(activeBot.lines.goodMove[Math.floor(Math.random() * activeBot.lines.goodMove.length)]);
          }

          if (applied.status === 'completed') {
            await finalizeGame(applied.result, applied.termination ?? 'checkmate', nextMoves, applied.fen, applied.variantState);
          }
        }
      }

      thinkingRef.current = false;
      setBotThinking(false);
    };

    run().catch(() => {
      thinkingRef.current = false;
      setBotThinking(false);
    });

    return () => {
      cancelled = true;
      thinkingRef.current = false;
    };
  }, [inGame, status, turn, playerColor, fen, variant]);

  const finalizeGame = async (
    finalResult: GameResult,
    finalTerm: GameTermination,
    allMoves: ChessMoveRecord[],
    finalFen: string,
    finalVarState: VariantExtraState
  ) => {
    setStatus('completed');
    setResult(finalResult);
    setTermination(finalTerm);
    kapChessAudio.play('game_end');

    const playerWon = (finalResult === '1-0' && playerColor === 'w') || (finalResult === '0-1' && playerColor === 'b');
    const drew = finalResult === '1/2-1/2';
    setBotMessage(
      drew
        ? activeBot.lines.draw[0]
        : playerWon
          ? activeBot.lines.loss[0]
          : activeBot.lines.win[0]
    );

    const recorded = await onRecordGame({
      playerColor,
      variant,
      botId: activeBot.id,
      botName: activeBot.name,
      botElo: activeBot.elo,
      result: finalResult,
      termination: finalTerm,
      moves: allMoves,
      initialFen: startFen,
      finalFen,
      variantState: finalVarState,
    });
    if (recorded) setSavedGame(recorded);
  };

  const handlePlayerMove = async (mv: { from: string; to: string; promotion?: PieceType; drop?: PieceType }) => {
    if (status !== 'active' || botThinking || turn !== playerColor) return;
    const applied = applyMove(fen, mv, variant, variantState, fenHistory);
    if (!applied) return;

    const rec: ChessMoveRecord = {
      ply: moves.length + 1,
      uci: applied.move.uci,
      san: applied.move.san,
      from: applied.move.from,
      to: applied.move.to,
      piece: applied.move.piece,
      color: applied.move.color,
      captured: applied.move.captured,
      promotion: applied.move.promotion,
      drop: applied.move.drop,
      fen: applied.fen,
      timestampMs: Date.now(),
    };
    const nextMoves = [...moves, rec];
    setMoves(nextMoves);
    setFen(applied.fen);
    setVariantState(applied.variantState);
    setFenHistory((h) => [...h, applied.fen]);
    setHintArrows([]);

    if (applied.inCheck) kapChessAudio.play('check');
    else if (applied.move.captured) kapChessAudio.play('capture');
    else if (applied.move.isCastle) kapChessAudio.play('castle');
    else kapChessAudio.play('move');

    if (applied.status === 'completed') {
      await finalizeGame(applied.result, applied.termination ?? 'checkmate', nextMoves, applied.fen, applied.variantState);
    }
  };

  const handleHint = async () => {
    if (status !== 'active' || botThinking || turn !== playerColor) return;
    const res = await selectBotMove(
      engine,
      fen,
      variant,
      { ...activeBot, isFlagship: true, blunderRate: 0, depth: 12, movetimeMs: 400, skillLevel: 20 },
      variantState
    );
    if (res.uci && res.uci.length >= 4 && !res.uci.includes('@')) {
      setHintArrows([{ from: res.uci.slice(0, 2), to: res.uci.slice(2, 4), color: '#22c55e' }]);
    }
  };

  const handleTakeback = () => {
    if (status !== 'active' || botThinking || moves.length < 2) return;
    const nextMoves = moves.slice(0, -2);
    const nextHist = fenHistory.slice(0, -2);
    setMoves(nextMoves);
    setFenHistory(nextHist);
    setFen(nextHist[nextHist.length - 1] ?? startFen);
    setHintArrows([]);
  };

  const handleResign = async () => {
    if (status !== 'active') return;
    const res: GameResult = playerColor === 'w' ? '0-1' : '1-0';
    await finalizeGame(res, 'resignation', moves, fen, variantState);
  };

  // Build temporary KapChessGameState for Review/Analysis even before server round-trip
  const buildLocalGameObj = (): KapChessGameState => {
    if (savedGame) return savedGame;
    const opening = detectOpening(moves.map((m) => m.san));
    return {
      id: `local_${Date.now()}`,
      mode: 'computer',
      variant,
      rated: false,
      status: 'completed',
      result,
      termination,
      timeControl: TIME_CONTROL_PRESETS[7],
      initialFen: startFen,
      fen,
      turn,
      white: playerColor === 'w' ? { id: currentUser.id, username: currentUser.username, rating: playerRating } : { id: null, username: activeBot.name, rating: activeBot.elo, isBot: true, botId: activeBot.id },
      black: playerColor === 'b' ? { id: currentUser.id, username: currentUser.username, rating: playerRating } : { id: null, username: activeBot.name, rating: activeBot.elo, isBot: true, botId: activeBot.id },
      whiteTimeMs: 600_000,
      blackTimeMs: 600_000,
      lastMoveAt: Date.now(),
      createdAt: Date.now(),
      moves,
      variantState,
      spectatorCount: 0,
      openingEco: opening.eco,
      openingName: opening.name,
    };
  };

  if (inGame) {
    const orientation: PieceColor = flipped ? (playerColor === 'w' ? 'b' : 'w') : playerColor;
    const mat = getCapturedAndMaterial(fen);
    const lastMv = moves[moves.length - 1];
    const opening = variant === 'standard' ? detectOpening(moves.map((m) => m.san)) : null;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,560px)_1fr] gap-5">
        <div className="space-y-2">
          {/* Bot Opponent Strip */}
          <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <KapChessEmblemSvg emblem={activeBot.emblem} accentColor={activeBot.accentColor} size={36} />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white truncate">{activeBot.name}</span>
                  <span className="text-xs font-mono font-semibold text-slate-500 tabular-nums">{activeBot.elo}</span>
                  <span className="text-[11px] text-slate-400">· {engineBadge}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                  {botThinking ? 'Thinking...' : botMessage}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Flip board"
            >
              <RotateCcw className="w-4 h-4 text-slate-500" />
            </button>
          </div>

          <ChessBoard
            fen={fen}
            orientation={orientation}
            interactive={status === 'active' && !botThinking}
            playerColor={playerColor}
            variant={variant}
            variantState={variantState}
            boardTheme={settings.boardTheme}
            pieceStyle={settings.pieceStyle}
            showCoordinates={settings.showCoordinates}
            highlightLegalMoves={settings.highlightLegalMoves}
            highlightLastMove={settings.highlightLastMove}
            lastMove={lastMv ? { from: lastMv.from, to: lastMv.to } : null}
            autoQueen={settings.autoQueen}
            view3D={settings.view3D}
            externalArrows={hintArrows}
            showEvalBar={showEvalBar}
            evalCp={evalCp}
            onMove={handlePlayerMove}
            announcement={lastMv ? `${lastMv.san}` : 'Computer game ready'}
          />

          {/* Player Strip */}
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-white">{currentUser.username}</span>
              <span className="text-xs font-mono text-slate-500">({playerColor === 'w' ? 'White' : 'Black'})</span>
              <div className="flex items-center gap-0.5 ml-2">
                {(playerColor === 'w' ? mat.capturedByWhite : mat.capturedByBlack).slice(0, 10).map((pt, i) => (
                  <div key={`${pt}_${i}`} className="w-3.5 h-3.5">
                    <ChessPieceSvg type={pt} color={playerColor === 'w' ? 'b' : 'w'} style={settings.pieceStyle} />
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInGame(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Change Bot
            </button>
          </div>
        </div>

        {/* Side Controls & Move List */}
        <div className="space-y-3">
          {status === 'completed' && (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {result === '1/2-1/2'
                      ? 'Draw'
                      : (result === '1-0' && playerColor === 'w') || (result === '0-1' && playerColor === 'b')
                        ? `You defeated ${activeBot.name}!`
                        : `${activeBot.name} wins`}
                  </h3>
                  <p className="text-xs text-slate-500 capitalize">
                    {result} · {(termination ?? 'completed').replace(/_/g, ' ')}
                  </p>
                </div>
                <span className="font-mono text-lg font-bold text-emerald-600">{result}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenReview(buildLocalGameObj())}
                  className="flex-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Game Review
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAnalysis(buildLocalGameObj())}
                  className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold whitespace-nowrap"
                >
                  Analyze
                </button>
                <button
                  type="button"
                  onClick={() => startGame()}
                  className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap"
                >
                  Rematch
                </button>
              </div>
            </div>
          )}

          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {opening && opening.matchedPlies > 0 ? `${opening.eco} · ${opening.name}` : CHESS_VARIANTS.find((v) => v.id === variant)?.name}
              </span>
              <label className="flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEvalBar}
                  onChange={(e) => setShowEvalBar(e.target.checked)}
                  className="accent-emerald-600"
                />
                Eval Bar
              </label>
            </div>

            <div className="h-56 overflow-y-auto p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 font-mono text-xs space-y-0.5">
              {moves.length === 0 ? (
                <p className="text-slate-400 text-center py-8 font-sans">Your move to begin.</p>
              ) : (
                Array.from({ length: Math.ceil(moves.length / 2) }).map((_, i) => (
                  <div key={i} className="grid grid-cols-[28px_1fr_1fr] gap-1">
                    <span className="text-slate-400 tabular-nums">{i + 1}.</span>
                    <span className="text-slate-900 dark:text-slate-100">{moves[i * 2]?.san}</span>
                    <span className="text-slate-900 dark:text-slate-100">{moves[i * 2 + 1]?.san ?? ''}</span>
                  </div>
                ))
              )}
            </div>

            {status === 'active' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleHint}
                  disabled={botThinking}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Lightbulb className="w-3.5 h-3.5" /> Hint
                </button>
                <button
                  type="button"
                  onClick={handleTakeback}
                  disabled={botThinking || moves.length < 2}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Takeback
                </button>
                <button
                  type="button"
                  onClick={handleResign}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1.5 ml-auto whitespace-nowrap"
                >
                  <Flag className="w-3.5 h-3.5" /> Resign
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------------- BOT SELECTOR ROSTER ----------------
  const flagshipBot = KAPCHESS_BOTS.find((b) => b.isFlagship)!;
  const standardBots = KAPCHESS_BOTS.filter((b) => !b.isFlagship);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5">
      <div className="space-y-4">
        {/* Flagship Kapstreme Banner */}
        <button
          type="button"
          onClick={() => setSelectedBotId(flagshipBot.id)}
          className={`w-full text-left p-5 rounded-xl border transition relative overflow-hidden ${
            selectedBotId === flagshipBot.id
              ? 'bg-gradient-to-br from-rose-950 via-slate-900 to-slate-950 border-rose-500 ring-2 ring-rose-500/40 text-white'
              : 'bg-slate-900 hover:bg-slate-800/95 border-slate-700 text-white'
          }`}
        >
          <div className="flex items-start gap-4">
            <KapChessEmblemSvg emblem="crown" accentColor="#ef4444" size={52} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-lg font-extrabold tracking-tight flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-rose-400" /> Kapstreme
                </span>
                <span className="font-mono text-xs font-bold text-rose-400 tabular-nums">3200+ NNUE</span>
                <span className="text-xs text-slate-400">· Flagship Stockfish 19 Engine</span>
                {(botWins.kapstreme ?? 0) > 0 && (
                  <span className="text-xs font-semibold text-amber-400">· Defeated ×{botWins.kapstreme}</span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-1">{flagshipBot.styleDescription}</p>
            </div>
          </div>
        </button>

        {/* All 13 Other Personalities */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {standardBots.map((bot) => {
            const selected = selectedBotId === bot.id;
            const wins = botWins[bot.id] ?? 0;
            return (
              <button
                key={bot.id}
                type="button"
                onClick={() => setSelectedBotId(bot.id)}
                className={`p-3 rounded-xl border text-left transition flex items-start gap-3 ${
                  selected
                    ? 'bg-emerald-500/10 border-emerald-500 ring-1 ring-emerald-500/40'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <KapChessEmblemSvg emblem={bot.emblem} accentColor={bot.accentColor} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">{bot.name}</span>
                    <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      {bot.isAdaptive ? `~${playerRating}` : bot.isCustom ? customElo : bot.elo}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {bot.title} {wins > 0 ? `· ★ ${wins}W` : ''}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-1">{bot.tagline}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Match Setup Card */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 h-fit sticky top-4">
        <div className="flex items-center gap-3">
          <KapChessEmblemSvg emblem={activeBot.emblem} accentColor={activeBot.accentColor} size={48} />
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {activeBot.name} <span className="font-mono text-emerald-600 dark:text-emerald-400">({activeBot.elo})</span>
            </h3>
            <p className="text-xs text-slate-500">{activeBot.title} · Skill Level {activeBot.skillLevel}/20</p>
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{activeBot.styleDescription}</p>

        {rawBot.isCustom && (
          <div className="space-y-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
              Target Strength: <span className="font-mono font-bold">{customElo} Elo</span>
              <input
                type="range"
                min={300}
                max={3000}
                step={50}
                value={customElo}
                onChange={(e) => setCustomElo(Number(e.target.value))}
                className="w-full accent-emerald-600 mt-1"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
              Search Depth: <span className="font-mono font-bold">{customDepth} plies</span>
              <input
                type="range"
                min={1}
                max={18}
                value={customDepth}
                onChange={(e) => setCustomDepth(Number(e.target.value))}
                className="w-full accent-emerald-600 mt-1"
              />
            </label>
          </div>
        )}

        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block mb-1.5">Play As</span>
          <div className="grid grid-cols-3 gap-2">
            {([['w', 'White'], ['random', 'Random'], ['b', 'Black']] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setPlayerSidePref(val)}
                className={`py-2 rounded-lg text-xs font-semibold border ${
                  playerSidePref === val
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block mb-1.5">Variant</span>
          <select
            value={variant}
            onChange={(e) => setVariant(e.target.value as ChessVariantId)}
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
          >
            {CHESS_VARIANTS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} {v.stockfishNative ? '(Stockfish 19)' : '(Variant Engine)'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block mb-1">
            Custom Starting FEN (Optional)
          </span>
          <input
            value={customFenInput}
            onChange={(e) => {
              setCustomFenInput(e.target.value);
              setFenError(null);
            }}
            placeholder="Leave blank for standard starting position"
            className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 outline-none"
          />
          {fenError && <p className="text-[11px] text-rose-500 mt-1">{fenError}</p>}
        </div>

        <button
          type="button"
          onClick={() => startGame()}
          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
        >
          <Play className="w-4 h-4" /> Play {activeBot.name}
        </button>

        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 shrink-0" />
          Powered locally by Stockfish 19 WASM NNUE in an isolated Web Worker. Computer games never affect rated PvP Elo.
        </p>
      </div>
    </div>
  );
};
