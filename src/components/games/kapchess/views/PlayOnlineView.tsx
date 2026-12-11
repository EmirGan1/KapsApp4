import { getAppShareUrl } from '../../../../utils/presentationDemoSession';
import React, { useEffect, useMemo, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  Check,
  Clock,
  Copy,
  Flag,
  Handshake,
  Maximize2,
  MessageSquare,
  Minimize2,
  RotateCcw,
  Send,
  Sparkles,
  Swords,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import {
  CHESS_VARIANTS,
  TIME_CONTROL_PRESETS,
  type ChessVariantId,
  type KapChessGameState,
  type KapChessSettings,
  type PieceColor,
  type PieceType,
} from '../../../../games/kapchess/types';
import { getCapturedAndMaterial } from '../../../../games/kapchess/rules';
import { kapChessAudio } from '../../../../games/kapchess/audio';
import { ChessBoard } from '../ChessBoard';
import { ChessPieceSvg } from '../ChessPieceSvg';

export interface OpenChallengeItem {
  id: string;
  challengerId: number;
  challengerName: string;
  challengerRating: number;
  targetId: number | null;
  targetUsername: string | null;
  variant: ChessVariantId;
  timeControl: { id: string; label: string; category: string };
  rated: boolean;
  colorPref: string;
  createdAt: number;
}

interface PlayOnlineViewProps {
  socket: Socket | null;
  currentUser: { id: number; username: string };
  settings: KapChessSettings;
  activeGame: KapChessGameState | null;
  dailyGames: KapChessGameState[];
  openChallenges: OpenChallengeItem[];
  friends: Array<{ id: number; username: string; online: boolean }>;
  queueCount: number;
  isQueued: boolean;
  onSelectGame: (game: KapChessGameState | null) => void;
  onRefreshBootstrap: () => void;
  onCreateChallenge: (payload: {
    variant: ChessVariantId;
    timeControlId: string;
    rated: boolean;
    colorPref: string;
    targetUsername?: string;
  }) => Promise<string | null>;
  onAcceptChallenge: (id: string) => Promise<void>;
  onCancelChallenge: (id: string) => Promise<void>;
  onOpenReview: (game: KapChessGameState) => void;
  onOpenAnalysis: (game: KapChessGameState) => void;
  onSwitchToBots: () => void;
}

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped >= 86_400_000) {
    const days = Math.floor(clamped / 86_400_000);
    const hrs = Math.floor((clamped % 86_400_000) / 3_600_000);
    return `${days}d ${hrs}h`;
  }
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (clamped < 20_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const PlayOnlineView: React.FC<PlayOnlineViewProps> = ({
  socket,
  currentUser,
  settings,
  activeGame,
  dailyGames,
  openChallenges,
  friends,
  queueCount,
  isQueued,
  onSelectGame,
  onCreateChallenge,
  onAcceptChallenge,
  onCancelChallenge,
  onOpenReview,
  onOpenAnalysis,
  onSwitchToBots,
}) => {
  const [selectedTcId, setSelectedTcId] = useState<string>('blitz_5_0');
  const [customMinutes, setCustomMinutes] = useState<number>(10);
  const [customInc, setCustomInc] = useState<number>(3);
  const [variant, setVariant] = useState<ChessVariantId>('standard');
  const [rated, setRated] = useState<boolean>(true);
  const [colorPref, setColorPref] = useState<'random' | 'white' | 'black'>('random');
  const [targetUsername, setTargetUsername] = useState<string>('');
  const [inviteCopied, setInviteCopied] = useState<string | null>(null);
  const [challengeFeedback, setChallengeFeedback] = useState<string | null>(null);

  // Active Match UI state
  const [flipped, setFlipped] = useState<boolean>(false);
  const [focus, setFocus] = useState<boolean>(false);
  const [chatText, setChatText] = useState<string>('');
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [clockTick, setClockTick] = useState<number>(Date.now());
  const [moveError, setMoveError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeGame || activeGame.status !== 'active' || activeGame.mode === 'daily') return;
    const id = setInterval(() => setClockTick(Date.now()), 100);
    return () => clearInterval(id);
  }, [activeGame?.id, activeGame?.status, activeGame?.mode]);

  useEffect(() => {
    setViewPly(null);
    setMoveError(null);
  }, [activeGame?.id, activeGame?.moves.length]);

  useEffect(() => {
    if (!socket) return;
    const onRej = (data: { gameId: string; error: string }) => {
      if (data.gameId === activeGame?.id) {
        setMoveError(data.error);
        setTimeout(() => setMoveError(null), 2600);
      }
    };
    socket.on('kapchess:move_rejected', onRej);
    return () => {
      socket.off('kapchess:move_rejected', onRej);
    };
  }, [socket, activeGame?.id]);

  const handleJoinQueue = () => {
    if (!socket) return;
    const isDaily = selectedTcId.startsWith('daily_');
    if (isDaily) {
      handleSendChallenge();
      return;
    }
    socket.emit('kapchess:queue_join', {
      variant,
      timeControlId: selectedTcId,
      customInitialMs: selectedTcId === 'custom' ? customMinutes * 60_000 : undefined,
      customIncrementMs: selectedTcId === 'custom' ? customInc * 1000 : undefined,
      rated,
    });
  };

  const handleLeaveQueue = () => {
    socket?.emit('kapchess:queue_leave');
  };

  const handleSendChallenge = async (explicitUser?: string) => {
    setChallengeFeedback(null);
    const id = await onCreateChallenge({
      variant,
      timeControlId: selectedTcId === 'custom' ? 'rapid_10_0' : selectedTcId,
      rated,
      colorPref,
      targetUsername: explicitUser ?? (targetUsername.trim() || undefined),
    });
    if (id) {
      setTargetUsername('');
      const url = getAppShareUrl(`/?oyun=kapchess&room=${id}`);
      setChallengeFeedback(
        explicitUser || targetUsername.trim()
          ? `Challenge sent! Waiting for opponent to accept.`
          : `Open challenge created! Share invite link: ${url}`
      );
      try {
        await navigator.clipboard.writeText(url);
        setInviteCopied(id);
        setTimeout(() => setInviteCopied(null), 2500);
      } catch {
        // clipboard optional
      }
    }
  };

  // ---------------- LIVE / DAILY GAME ARENA ----------------
  if (activeGame) {
    const isWhite = activeGame.white.id === currentUser.id;
    const isBlack = activeGame.black.id === currentUser.id;
    const myColor: PieceColor | null = isWhite ? 'w' : isBlack ? 'b' : null;
    const baseOrientation: PieceColor = myColor ?? 'w';
    const orientation: PieceColor = flipped ? (baseOrientation === 'w' ? 'b' : 'w') : baseOrientation;
    const topSide: PieceColor = orientation === 'w' ? 'b' : 'w';
    const bottomSide: PieceColor = orientation === 'w' ? 'w' : 'b';

    const elapsed =
      activeGame.status === 'active' && activeGame.mode !== 'daily' && activeGame.moves.length >= 2
        ? Math.max(0, clockTick - activeGame.lastMoveAt)
        : 0;
    const liveWhiteMs = activeGame.turn === 'w' ? Math.max(0, activeGame.whiteTimeMs - elapsed) : activeGame.whiteTimeMs;
    const liveBlackMs = activeGame.turn === 'b' ? Math.max(0, activeGame.blackTimeMs - elapsed) : activeGame.blackTimeMs;

    const shownFen =
      viewPly !== null && viewPly >= 0 && viewPly < activeGame.moves.length
        ? activeGame.moves[viewPly].fen
        : activeGame.fen;
    const isInspectingHistory = viewPly !== null && viewPly < activeGame.moves.length - 1;
    const lastMv =
      viewPly !== null && viewPly >= 0
        ? activeGame.moves[viewPly]
        : activeGame.moves[activeGame.moves.length - 1];
    const material = getCapturedAndMaterial(shownFen);

    const handleBoardMove = (mv: { from: string; to: string; promotion?: PieceType; drop?: PieceType }) => {
      if (!socket || !myColor || activeGame.status !== 'active' || isInspectingHistory) return;
      kapChessAudio.play('move');
      socket.emit('kapchess:move', {
        gameId: activeGame.id,
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion,
        drop: mv.drop,
      });
    };

    const renderPlayerStrip = (side: PieceColor) => {
      const player = side === 'w' ? activeGame.white : activeGame.black;
      const ms = side === 'w' ? liveWhiteMs : liveBlackMs;
      const isTurn = activeGame.status === 'active' && activeGame.turn === side;
      const lowTime = activeGame.mode !== 'daily' && ms < 20_000 && activeGame.status === 'active';
      const captured = side === 'w' ? material.capturedByWhite : material.capturedByBlack;
      const adv = side === 'w' ? material.materialDiff : -material.materialDiff;
      const delta = side === 'w' ? activeGame.whiteRatingDelta : activeGame.blackRatingDelta;

      return (
        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="min-w-0 flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-md flex items-center justify-center font-bold text-xs shrink-0 ${
                side === 'w'
                  ? 'bg-slate-100 text-slate-900 border border-slate-300'
                  : 'bg-slate-800 text-slate-100 border border-slate-700'
              }`}
            >
              {player.username.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                <span className="truncate">{player.username}</span>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  ({player.rating}{player.provisional ? '?' : ''})
                </span>
                {typeof delta === 'number' && (
                  <span
                    className={`text-xs font-mono font-bold tabular-nums ${
                      delta > 0 ? 'text-emerald-600 dark:text-emerald-400' : delta < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'
                    }`}
                  >
                    {delta >= 0 ? `+${delta}` : delta}
                  </span>
                )}
              </div>
              {settings.showCapturedMaterial && (
                <div className="flex items-center gap-0.5 h-4">
                  {captured.slice(0, 12).map((pt, i) => (
                    <div key={`${pt}_${i}`} className="w-3.5 h-3.5">
                      <ChessPieceSvg type={pt} color={side === 'w' ? 'b' : 'w'} style={settings.pieceStyle} />
                    </div>
                  ))}
                  {adv > 0 && (
                    <span className="ml-1 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                      +{adv}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div
            className={`px-3 py-1.5 rounded-md font-mono text-base font-bold tabular-nums shrink-0 transition ${
              lowTime
                ? 'bg-rose-600 text-white'
                : isTurn
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {formatClockMs(ms)}
          </div>
        </div>
      );
    };

    return (
      <div className={`grid gap-4 ${focus ? 'grid-cols-1 max-w-2xl mx-auto' : 'grid-cols-1 lg:grid-cols-[minmax(0,560px)_1fr]'}`}>
        {/* Board Column */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
            <span className="truncate">
              {CHESS_VARIANTS.find((v) => v.id === activeGame.variant)?.name ?? activeGame.variant}
              {' · '}
              {activeGame.timeControl.label}
              {' · '}
              {activeGame.rated ? 'Rated' : 'Casual'}
              {activeGame.openingName ? ` · ${activeGame.openingEco} ${activeGame.openingName}` : ''}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
                title="Flip board"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFocus((f) => !f)}
                className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
                title={focus ? 'Exit focus mode' : 'Focus mode'}
              >
                {focus ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  socket?.emit('kapchess:leave_game', { gameId: activeGame.id });
                  onSelectGame(null);
                }}
                className="px-2 py-1 rounded text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                Lobby
              </button>
            </div>
          </div>

          {renderPlayerStrip(topSide)}

          <ChessBoard
            fen={shownFen}
            orientation={orientation}
            interactive={Boolean(myColor) && activeGame.status === 'active' && !isInspectingHistory}
            playerColor={myColor ?? 'w'}
            variant={activeGame.variant}
            variantState={activeGame.variantState}
            boardTheme={settings.boardTheme}
            pieceStyle={settings.pieceStyle}
            showCoordinates={settings.showCoordinates}
            highlightLegalMoves={settings.highlightLegalMoves}
            highlightLastMove={settings.highlightLastMove}
            lastMove={lastMv && lastMv.from !== '??' ? { from: lastMv.from, to: lastMv.to } : null}
            autoQueen={settings.autoQueen}
            enablePremoves={settings.enablePremoves}
            view3D={settings.view3D}
            visibleSquares={activeGame.visibleSquares ?? null}
            onMove={handleBoardMove}
            announcement={lastMv ? `Move ${lastMv.ply}: ${lastMv.san}` : 'Game started'}
          />

          {renderPlayerStrip(bottomSide)}

          {moveError && (
            <div className="text-xs font-medium text-rose-600 dark:text-rose-400 px-2">
              {moveError}
            </div>
          )}

          {/* Variant Extra Info */}
          {activeGame.variant === 'three_check' && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-xs font-mono">
              <span>White Checks: {activeGame.variantState.checksGiven.w}/3</span>
              <span>Black Checks: {activeGame.variantState.checksGiven.b}/3</span>
            </div>
          )}
          {activeGame.variant === 'double_chess' && activeGame.status === 'active' && (
            <div className="text-xs font-medium text-amber-600 dark:text-amber-400 px-2">
              Double Chess · {activeGame.turn === 'w' ? 'White' : 'Black'} has {activeGame.variantState.doubleMovesLeft} move(s) remaining this turn.
            </div>
          )}
        </div>

        {/* Right Side Control Panel */}
        {!focus && (
          <div className="flex flex-col gap-3 min-w-0">
            {/* Result Banner */}
            {activeGame.status !== 'active' && (
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-base font-bold text-slate-900 dark:text-white">
                      {activeGame.status === 'aborted'
                        ? 'Game Aborted'
                        : activeGame.result === '1/2-1/2'
                          ? 'Draw'
                          : activeGame.winner === 'w'
                            ? `${activeGame.white.username} wins`
                            : `${activeGame.black.username} wins`}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {activeGame.result} · {(activeGame.termination ?? 'completed').replace(/_/g, ' ')}
                    </p>
                  </div>
                  <span className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {activeGame.result}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenReview(activeGame)}
                    className="flex-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Game Review
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAnalysis(activeGame)}
                    className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold whitespace-nowrap"
                  >
                    Analysis
                  </button>
                  {myColor && (
                    <button
                      type="button"
                      onClick={() => socket?.emit('kapchess:offer_rematch', { gameId: activeGame.id })}
                      className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap"
                    >
                      {activeGame.rematchOfferFrom && activeGame.rematchOfferFrom !== myColor
                        ? 'Accept Rematch'
                        : activeGame.rematchOfferFrom === myColor
                          ? 'Rematch Offered...'
                          : 'Rematch'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Incoming Draw / Takeback Offer */}
            {myColor && activeGame.status === 'active' && activeGame.drawOfferFrom && activeGame.drawOfferFrom !== myColor && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                  Opponent offered a draw.
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => socket?.emit('kapchess:offer_draw', { gameId: activeGame.id })}
                    className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => socket?.emit('kapchess:decline_draw', { gameId: activeGame.id })}
                    className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-xs font-semibold"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

            {myColor && activeGame.status === 'active' && activeGame.takebackOfferFrom && activeGame.takebackOfferFrom !== myColor && (
              <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-800 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-sky-900 dark:text-sky-200">
                  Opponent requested a takeback.
                </span>
                <button
                  type="button"
                  onClick={() => socket?.emit('kapchess:offer_takeback', { gameId: activeGame.id })}
                  className="px-2.5 py-1 rounded bg-sky-600 text-white text-xs font-semibold"
                >
                  Allow
                </button>
              </div>
            )}

            {/* Move List */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Moves ({activeGame.moves.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setViewPly((p) => Math.max(0, (p ?? activeGame.moves.length - 1) - 1))}
                    className="px-2 py-0.5 text-xs rounded bg-slate-100 dark:bg-slate-800"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewPly(null)}
                    className="px-2 py-0.5 text-xs rounded bg-slate-100 dark:bg-slate-800"
                  >
                    Live
                  </button>
                </div>
              </div>
              <div className="h-44 overflow-y-auto p-2 font-mono text-xs space-y-0.5">
                {activeGame.moves.length === 0 ? (
                  <p className="text-slate-400 text-center py-6 font-sans">No moves yet.</p>
                ) : (
                  Array.from({ length: Math.ceil(activeGame.moves.length / 2) }).map((_, rowIdx) => {
                    const wMv = activeGame.moves[rowIdx * 2];
                    const bMv = activeGame.moves[rowIdx * 2 + 1];
                    return (
                      <div key={rowIdx} className="grid grid-cols-[28px_1fr_1fr] gap-1 items-center">
                        <span className="text-slate-400 tabular-nums">{rowIdx + 1}.</span>
                        <button
                          type="button"
                          onClick={() => setViewPly(rowIdx * 2)}
                          className={`text-left px-1.5 py-0.5 rounded ${
                            (viewPly ?? activeGame.moves.length - 1) === rowIdx * 2
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {wMv?.san}
                        </button>
                        {bMv ? (
                          <button
                            type="button"
                            onClick={() => setViewPly(rowIdx * 2 + 1)}
                            className={`text-left px-1.5 py-0.5 rounded ${
                              (viewPly ?? activeGame.moves.length - 1) === rowIdx * 2 + 1
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {bMv.san}
                          </button>
                        ) : (
                          <span />
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Action Bar */}
              {myColor && activeGame.status === 'active' && (
                <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  {activeGame.moves.length < 2 ? (
                    <button
                      type="button"
                      onClick={() => socket?.emit('kapchess:abort', { gameId: activeGame.id })}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-500/15 hover:text-rose-600 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" /> Abort
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => socket?.emit('kapchess:offer_draw', { gameId: activeGame.id })}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <Handshake className="w-3.5 h-3.5" /> Offer Draw
                      </button>
                      {!activeGame.rated && (
                        <button
                          type="button"
                          onClick={() => socket?.emit('kapchess:offer_takeback', { gameId: activeGame.id })}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                        >
                          <Undo2 className="w-3.5 h-3.5" /> Takeback
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => socket?.emit('kapchess:resign', { gameId: activeGame.id })}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1 whitespace-nowrap ml-auto"
                      >
                        <Flag className="w-3.5 h-3.5" /> Resign
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Game Chat */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <MessageSquare className="w-3.5 h-3.5" /> Match Chat
              </div>
              <div className="h-28 overflow-y-auto p-2.5 space-y-1.5 text-xs">
                {(activeGame.chat ?? []).length === 0 ? (
                  <p className="text-slate-400">Say good luck to your opponent.</p>
                ) : (
                  (activeGame.chat ?? []).map((m) => (
                    <div key={m.id}>
                      <span className="font-semibold text-slate-900 dark:text-white mr-1.5">{m.senderName}:</span>
                      <span className="text-slate-700 dark:text-slate-300">{m.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim() || !socket) return;
                  socket.emit('kapchess:chat', { gameId: activeGame.id, text: chatText.trim() });
                  setChatText('');
                }}
                className="p-2 border-t border-slate-200 dark:border-slate-800 flex gap-1.5"
              >
                <input
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Type a message..."
                  maxLength={240}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- MATCHMAKING & CHALLENGES LOBBY ----------------
  const groupedPresets = useMemo(() => {
    return {
      bullet: TIME_CONTROL_PRESETS.filter((t) => t.category === 'bullet'),
      blitz: TIME_CONTROL_PRESETS.filter((t) => t.category === 'blitz'),
      rapid: TIME_CONTROL_PRESETS.filter((t) => t.category === 'rapid'),
      classical: TIME_CONTROL_PRESETS.filter((t) => t.category === 'classical'),
      daily: TIME_CONTROL_PRESETS.filter((t) => t.category === 'daily'),
    };
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-5">
      {/* Left: Quick Matchmaking & Custom Time Control */}
      <div className="space-y-4">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Play Online</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real human matchmaking · {queueCount} player{queueCount === 1 ? '' : 's'} currently in queue
              </p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setRated(true)}
                className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap ${
                  rated ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-slate-500'
                }`}
              >
                Rated
              </button>
              <button
                type="button"
                onClick={() => setRated(false)}
                className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap ${
                  !rated ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                }`}
              >
                Casual
              </button>
            </div>
          </div>

          {/* Time Control Grid */}
          <div className="space-y-3">
            {(['bullet', 'blitz', 'rapid', 'classical', 'daily'] as const).map((cat) => (
              <div key={cat}>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {cat}
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {groupedPresets[cat].map((tc) => (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => setSelectedTcId(tc.id)}
                      className={`py-2 px-2 rounded-lg text-xs font-mono font-bold transition border whitespace-nowrap ${
                        selectedTcId === tc.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-500/60'
                      }`}
                    >
                      {tc.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {/* Custom Time Control */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setSelectedTcId('custom')}
                className={`text-xs font-semibold flex items-center gap-1.5 ${
                  selectedTcId === 'custom' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" /> Custom Time Control
              </button>
              {selectedTcId === 'custom' && (
                <div className="mt-2 grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <label className="text-xs text-slate-600 dark:text-slate-300">
                    Minutes ({customMinutes})
                    <input
                      type="range"
                      min={1}
                      max={90}
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(Number(e.target.value))}
                      className="w-full accent-emerald-600 mt-1"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-300">
                    Increment sec ({customInc})
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={customInc}
                      onChange={(e) => setCustomInc(Number(e.target.value))}
                      className="w-full accent-emerald-600 mt-1"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Variant Selector */}
          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1.5">
              Chess Variant
            </label>
            <select
              value={variant}
              onChange={(e) => setVariant(e.target.value as ChessVariantId)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none"
            >
              {CHESS_VARIANTS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.tagline}
                </option>
              ))}
            </select>
          </div>

          {/* Primary Play / Cancel Queue Action */}
          {isQueued ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    Searching for a real KapsApp opponent...
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Rating window expands automatically. Never matched with fake bots.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLeaveQueue}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
              <div className="flex items-center justify-between text-xs pt-2 border-t border-emerald-500/20">
                <span className="text-slate-500">Prefer an instant AI opponent?</span>
                <button
                  type="button"
                  onClick={() => {
                    handleLeaveQueue();
                    onSwitchToBots();
                  }}
                  className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Play Computer Bots →
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleJoinQueue}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                <Swords className="w-4 h-4" />
                {selectedTcId.startsWith('daily_') ? 'Create Daily Challenge' : 'Find Opponent'}
              </button>
              <button
                type="button"
                onClick={() => handleSendChallenge()}
                className="py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-sm flex items-center gap-1.5 whitespace-nowrap"
              >
                {inviteCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                Invite Link
              </button>
            </div>
          )}

          {challengeFeedback && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium break-all">
              {challengeFeedback}
            </p>
          )}
        </div>

        {/* Active Daily Games */}
        {dailyGames.length > 0 && (
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Your Active Daily Games ({dailyGames.length})
            </h3>
            <div className="space-y-2">
              {dailyGames.map((g) => {
                const isMyTurn = (g.turn === 'w' && g.white.id === currentUser.id) || (g.turn === 'b' && g.black.id === currentUser.id);
                const opp = g.white.id === currentUser.id ? g.black : g.white;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      socket?.emit('kapchess:join_game', { gameId: g.id });
                      onSelectGame(g);
                    }}
                    className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-left"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        vs {opp.username} ({opp.rating})
                      </p>
                      <p className="text-xs text-slate-500">
                        {g.timeControl.label} · Move {Math.ceil(g.moves.length / 2)} · {g.variant}
                      </p>
                    </div>
                    <span className={`text-xs font-bold ${isMyTurn ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                      {isMyTurn ? 'Your Turn' : 'Waiting'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right: Direct Friend Challenge & Open Lobby */}
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-500" /> Challenge a KapsApp Player
          </h3>
          <div className="flex gap-2">
            <input
              value={targetUsername}
              onChange={(e) => setTargetUsername(e.target.value)}
              placeholder="Enter KapsApp username..."
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 outline-none"
            />
            <select
              value={colorPref}
              onChange={(e) => setColorPref(e.target.value as 'random' | 'white' | 'black')}
              className="px-2 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value="random">Random</option>
              <option value="white">White</option>
              <option value="black">Black</option>
            </select>
            <button
              type="button"
              disabled={!targetUsername.trim()}
              onClick={() => handleSendChallenge()}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
            >
              Send
            </button>
          </div>

          {friends.length > 0 && (
            <div className="pt-1 space-y-1.5 max-h-40 overflow-y-auto">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                KapsApp Friends ({friends.filter((f) => f.online).length} online)
              </p>
              {friends.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full ${f.online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{f.username}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSendChallenge(f.username)}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
                  >
                    Challenge
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Open Challenges Lobby */}
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Open Challenges ({openChallenges.length})
          </h3>
          {openChallenges.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No open challenges right now. Create one or share an invite link!
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {openChallenges.map((c) => {
                const isMine = c.challengerId === currentUser.id;
                const canAccept = !isMine && (!c.targetId || c.targetId === currentUser.id);
                return (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {c.challengerName} ({c.challengerRating})
                        {c.targetUsername ? ` → ${c.targetUsername}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {c.timeControl.label} · {c.variant} · {c.rated ? 'Rated' : 'Casual'}
                      </p>
                    </div>
                    {isMine ? (
                      <button
                        type="button"
                        onClick={() => onCancelChallenge(c.id)}
                        className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-700 text-xs font-semibold whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    ) : canAccept ? (
                      <button
                        type="button"
                        onClick={() => onAcceptChallenge(c.id)}
                        className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                      >
                        Accept
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
