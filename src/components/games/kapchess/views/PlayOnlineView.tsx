import './chessLobby.css';
import React, { useEffect, useState } from 'react';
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
  queueLabel?: string;
  inviteId?: string;
  queueCount: number;
  isQueued: boolean;
  onSelectGame: (game: KapChessGameState | null) => void;
  resumeGame?: KapChessGameState;
  onRefreshBootstrap: () => void;
  onCreateChallenge: (payload: {
    variant: ChessVariantId;
    timeControlId: string;
    rated: boolean;
    colorPref: string;
    customInitialMs?: number;
    customIncrementMs?: number;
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
  resumeGame,
  queueLabel,
  inviteId,
  onRefreshBootstrap,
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

  const [tab, choose] = useState<'search' | 'friend' | 'open'>('search');
  const [pending, setPending] = useState(false);
  const [link, setLink] = useState('');
  const [online, connected] = useState(!!socket?.connected);
  const [waiting, setWaiting] = useState(false);
  const [code, typeCode] = useState('');
  useEffect(() => {
    const up = () => connected(true),
      down = () => {
        connected(false);
        setWaiting(false);
      };
    const done = () => setWaiting(false);
    connected(!!socket?.connected);
    socket?.on('connect', up);
    socket?.on('disconnect', down);
    socket?.on('kapchess:queued', done);
    socket?.on('kapchess:error', done);
    return () => {
      socket?.off('connect', up);
      socket?.off('disconnect', down);
      socket?.off('kapchess:queued', done);
      socket?.off('kapchess:error', done);
    };
  }, [socket]);
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => {
      socket?.emit('kapchess:queue_leave');
      setWaiting(false);
      setChallengeFeedback('Sunucu yanıt vermedi. Tekrar dene.');
    }, 8000);
    return () => clearTimeout(id);
  }, [waiting, socket]);
  useEffect(() => {
    if (inviteId) {
      typeCode(inviteId);
      choose('open');
    }
  }, [inviteId]);
  const clock = {
    timeControlId: selectedTcId,
    customInitialMs: selectedTcId === 'custom' ? customMinutes * 60000 : undefined,
    customIncrementMs: selectedTcId === 'custom' ? customInc * 1000 : undefined,
  };
  const action = async (fn: () => Promise<unknown>) => {
    if (pending) return;
    setPending(true);
    setChallengeFeedback(null);
    try {
      await fn();
    } catch {
      setChallengeFeedback('İşlem tamamlanamadı. Tekrar dene.');
    } finally {
      setPending(false);
    }
  };
  const url = (id: string) => window.location.origin + '/oyunlar?oyun=kapchess&room=' + id;
  const send = () =>
    action(async () => {
      const target = tab === 'friend' ? targetUsername.trim().replace(/^@/, '') : undefined;
      if (tab === 'friend' && !target)
        return setChallengeFeedback('Bir kullanıcı seç veya kullanıcı adı yaz.');
      const id = await onCreateChallenge({ ...clock, variant, rated, colorPref, targetUsername: target });
      if (id) {
        setLink(url(id));
        setChallengeFeedback(
          target ? target + ' için davet gönderildi.' : 'Açık masa oluşturuldu. Bağlantıyı paylaşabilirsin.',
        );
        setTargetUsername('');
      }
    });
  const find = () => {
    if (!socket?.connected) return setChallengeFeedback('Sunucu bağlantısı bekleniyor.');
    setChallengeFeedback(null);
    setWaiting(true);
    socket.emit('kapchess:queue_join', { ...clock, variant, rated });
  };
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
    const liveWhiteMs =
      activeGame.turn === 'w' ? Math.max(0, activeGame.whiteTimeMs - elapsed) : activeGame.whiteTimeMs;
    const liveBlackMs =
      activeGame.turn === 'b' ? Math.max(0, activeGame.blackTimeMs - elapsed) : activeGame.blackTimeMs;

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
                  ({player.rating}
                  {player.provisional ? '?' : ''})
                </span>
                {typeof delta === 'number' && (
                  <span
                    className={`text-xs font-mono font-bold tabular-nums ${
                      delta > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : delta < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400'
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
      <div
        className={`grid gap-4 ${focus ? 'grid-cols-1 max-w-2xl mx-auto' : 'grid-cols-1 lg:grid-cols-[minmax(0,560px)_1fr]'}`}
      >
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
                title="Tahtayı çevir"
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
                Lobi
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
            <div className="text-xs font-medium text-rose-600 dark:text-rose-400 px-2">{moveError}</div>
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
              Double Chess · {activeGame.turn === 'w' ? 'White' : 'Black'} has{' '}
              {activeGame.variantState.doubleMovesLeft} move(s) remaining this turn.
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
                        ? 'Maç iptal edildi'
                        : activeGame.result === '1/2-1/2'
                          ? 'Berabere'
                          : activeGame.winner === 'w'
                            ? `${activeGame.white.username} kazandı`
                            : `${activeGame.black.username} kazandı`}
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
                    <Sparkles className="w-3.5 h-3.5" /> Maçı incele
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAnalysis(activeGame)}
                    className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold whitespace-nowrap"
                  >
                    Analiz
                  </button>
                  {myColor && (
                    <button
                      type="button"
                      onClick={() => socket?.emit('kapchess:offer_rematch', { gameId: activeGame.id })}
                      className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap"
                    >
                      {activeGame.rematchOfferFrom && activeGame.rematchOfferFrom !== myColor
                        ? 'Rövanşı kabul et'
                        : activeGame.rematchOfferFrom === myColor
                          ? 'Rövanş teklif edildi…'
                          : 'Rövanş'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Incoming Draw / Takeback Offer */}
            {myColor &&
              activeGame.status === 'active' &&
              activeGame.drawOfferFrom &&
              activeGame.drawOfferFrom !== myColor && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                    Rakibin beraberlik teklif etti.
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => socket?.emit('kapchess:offer_draw', { gameId: activeGame.id })}
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                    >
                      Kabul et
                    </button>
                    <button
                      type="button"
                      onClick={() => socket?.emit('kapchess:decline_draw', { gameId: activeGame.id })}
                      className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-800 text-xs font-semibold"
                    >
                      Reddet
                    </button>
                  </div>
                </div>
              )}

            {myColor &&
              activeGame.status === 'active' &&
              activeGame.takebackOfferFrom &&
              activeGame.takebackOfferFrom !== myColor && (
                <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-sky-900 dark:text-sky-200">
                    Rakibin hamlesini geri almak istiyor.
                  </span>
                  <button
                    type="button"
                    onClick={() => socket?.emit('kapchess:offer_takeback', { gameId: activeGame.id })}
                    className="px-2.5 py-1 rounded bg-sky-600 text-white text-xs font-semibold"
                  >
                    İzin ver
                  </button>
                </div>
              )}

            {/* Move List */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Hamleler ({activeGame.moves.length})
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
                      <X className="w-3.5 h-3.5" /> İptal et
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => socket?.emit('kapchess:offer_draw', { gameId: activeGame.id })}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <Handshake className="w-3.5 h-3.5" /> Beraberlik öner
                      </button>
                      {!activeGame.rated && (
                        <button
                          type="button"
                          onClick={() => socket?.emit('kapchess:offer_takeback', { gameId: activeGame.id })}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                        >
                          <Undo2 className="w-3.5 h-3.5" /> Geri al
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => socket?.emit('kapchess:resign', { gameId: activeGame.id })}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1 whitespace-nowrap ml-auto"
                      >
                        <Flag className="w-3.5 h-3.5" /> Terk et
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Game Chat */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <MessageSquare className="w-3.5 h-3.5" /> Maç sohbeti
              </div>
              <div className="h-28 overflow-y-auto p-2.5 space-y-1.5 text-xs">
                {(activeGame.chat ?? []).length === 0 ? (
                  <p className="text-slate-400">Rakibine iyi oyunlar dile.</p>
                ) : (
                  (activeGame.chat ?? []).map((m) => (
                    <div key={m.id}>
                      <span className="font-semibold text-slate-900 dark:text-white mr-1.5">
                        {m.senderName}:
                      </span>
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
                  placeholder="Mesaj yaz…"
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

  const quick = ['bullet_1_0', 'blitz_3_0', 'blitz_3_2', 'blitz_5_0', 'rapid_10_0', 'rapid_15_10'];
  const locked = pending || isQueued || waiting;
  const clockLabel = (id: string) =>
    TIME_CONTROL_PRESETS.find((t) => t.id === id)?.label.replace(/ Days?$/, ' gün') || 'Özel süre';
  const variantName = (id: string) =>
    id === 'standard' ? 'Standart' : CHESS_VARIANTS.find((v) => v.id === id)?.shortName;
  const accept = (id: string) =>
    action(async () => {
      const match = id.trim().match(/(?:^|[?&]room=)(ch_[a-f0-9]{10})(?:$|[&#])/i);
      if (!match) return setChallengeFeedback('Davet bağlantısını veya ch_ ile başlayan kodu gir.');
      await onAcceptChallenge(match[1].toLowerCase());
    });
  const copy = async (id: string) => {
    const text = url(id);
    setLink(text);
    try {
      await navigator.clipboard.writeText(text);
      setChallengeFeedback('Bağlantı kopyalandı.');
    } catch {
      setChallengeFeedback('Bağlantıyı seçip kopyalayabilirsin.');
    }
  };
  const incoming = openChallenges.filter((c) => c.targetId === currentUser.id);
  const mine = openChallenges.filter((c) => c.challengerId === currentUser.id);
  const available = openChallenges.filter((c) => !c.targetId && c.challengerId !== currentUser.id);
  const row = (c: OpenChallengeItem) => {
    const own = c.challengerId === currentUser.id;
    return (
      <div key={c.id} className="kc-item">
        <div>
          <b>{own ? c.targetUsername || 'Açık masan' : c.challengerName}</b>
          <small>
            {variantName(c.variant)} · {c.timeControl.label} · {c.rated ? 'Dereceli' : 'Dostluk'}
          </small>
        </div>
        {own ? (
          <button onClick={() => copy(c.id)} aria-label="Bağlantıyı kopyala">
            <Copy size={16} />
          </button>
        ) : (
          <button className="kc-green" disabled={locked || !online} onClick={() => accept(c.id)}>
            {c.targetId ? 'Kabul et' : 'Katıl'}
          </button>
        )}
        {(own || c.targetId) && (
          <button
            disabled={pending}
            onClick={() =>
              action(async () => {
                await onCancelChallenge(c.id);
                if (link === url(c.id)) setLink('');
              })
            }
          >
            {own ? 'İptal' : 'Reddet'}
          </button>
        )}
      </div>
    );
  };
  return (
    <div className="kc-online">
      <section className="kc-panel">
        <div className="kc-heading">
          <div>
            <small> KAPCHESS / CANLI</small>
            <h2>Çok oyunculu</h2>
          </div>
          <span className={online ? '' : 'kc-off'}>{online ? '● Bağlı' : 'Bağlantı yok'}</span>
        </div>
        {isQueued || waiting ? (
          <div className="kc-search" role="status">
            <Swords size={32} />
            <h3>{isQueued ? 'Rakip aranıyor' : 'Sıraya giriliyor…'}</h3>
            <p>{queueLabel || clockLabel(selectedTcId)}</p>
            <p>Aynı ayarları seçen bir oyuncu bulunduğunda maç otomatik başlar.</p>
            <button
              onClick={() => {
                setWaiting(false);
                socket?.emit('kapchess:queue_leave');
              }}
            >
              Aramayı durdur
            </button>
          </div>
        ) : (
          <>
            <nav>
              {(
                [
                  ['search', 'Rakip bul'],
                  ['friend', 'Davet et'],
                  ['open', 'Açık masa'],
                ] as const
              ).map(([id, title]) => (
                <button
                  key={id}
                  aria-pressed={tab === id}
                  onClick={() => {
                    choose(id);
                    setChallengeFeedback(null);
                    setLink('');
                  }}
                >
                  {title}
                </button>
              ))}
            </nav>
            {tab === 'friend' && (
              <div>
                <label>
                  Arkadaşın
                  <input
                    list="kc-friends"
                    value={targetUsername}
                    onChange={(e) => setTargetUsername(e.target.value)}
                    placeholder="Kullanıcı adı yaz veya seç"
                  />
                </label>
                <datalist id="kc-friends">
                  {friends.map((f) => (
                    <option key={f.id} value={f.username}>
                      {f.online ? 'Çevrimiçi' : 'Çevrimdışı'}
                    </option>
                  ))}
                </datalist>
                <div className="kc-chips">
                  {friends
                    .filter((f) => f.online)
                    .slice(0, 6)
                    .map((f) => (
                      <button key={f.id} onClick={() => setTargetUsername(f.username)}>
                        ● {f.username}
                      </button>
                    ))}
                </div>
              </div>
            )}
            {tab === 'open' && (
              <div className="kc-join">
                <input
                  aria-label="Davet kodu"
                  value={code}
                  onChange={(e) => typeCode(e.target.value)}
                  placeholder="Davet kodu veya bağlantısı"
                />
                <button
                  className="kc-green"
                  disabled={!code.trim() || locked || !online}
                  onClick={() => accept(code)}
                >
                  Katıl
                </button>
              </div>
            )}
            <div>
              <h3>Oyun süresi</h3>
              <div className="kc-grid">
                {quick.map((id) => (
                  <button aria-pressed={selectedTcId === id} key={id} onClick={() => setSelectedTcId(id)}>
                    {clockLabel(id)}
                    <small>
                      {id.startsWith('bullet') ? 'Ultra hızlı' : id.startsWith('blitz') ? 'Yıldırım' : 'Hızlı'}
                    </small>
                  </button>
                ))}
              </div>
              <p>5+0, oyuncu başına 5 dakika demek. İkinci sayı her hamlede eklenen saniyeyi gösterir.</p>
            </div>
            <div className="kc-pair">
              <label>
                Süre
                <select value={selectedTcId} onChange={(e) => setSelectedTcId(e.target.value)}>
                  {TIME_CONTROL_PRESETS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {clockLabel(t.id)}
                    </option>
                  ))}
                  <option value="custom">Özel süre</option>
                </select>
              </label>
              <label>
                Maç türü
                <select
                  value={rated ? 'rank' : 'casual'}
                  onChange={(e) => setRated(e.target.value === 'rank')}
                >
                  <option value="rank">Dereceli</option>
                  <option value="casual">Dostluk</option>
                </select>
              </label>
              {selectedTcId === 'custom' && (
                <>
                  <label>
                    Dakika
                    <input
                      type="number"
                      min="1"
                      max="120"
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(+e.target.value)}
                    />
                  </label>
                  <label>
                    Ek saniye
                    <input
                      type="number"
                      min="0"
                      max="180"
                      value={customInc}
                      onChange={(e) => setCustomInc(+e.target.value)}
                    />
                  </label>
                </>
              )}
              <label>
                Satranç türü
                <select value={variant} onChange={(e) => setVariant(e.target.value as ChessVariantId)}>
                  {CHESS_VARIANTS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {variantName(v.id)}
                    </option>
                  ))}
                </select>
              </label>
              {tab !== 'search' && (
                <label>
                  Taş rengin
                  <select
                    value={colorPref}
                    onChange={(e) => setColorPref(e.target.value as typeof colorPref)}
                  >
                    <option value="random">Rastgele</option>
                    <option value="white">Beyaz</option>
                    <option value="black">Siyah</option>
                  </select>
                </label>
              )}
            </div>
            <button
              className="kc-green kc-main"
              disabled={
                locked ||
                !online ||
                (selectedTcId === 'custom' &&
                  (!Number.isInteger(customMinutes) ||
                    customMinutes < 1 ||
                    customMinutes > 120 ||
                    !Number.isInteger(customInc) ||
                    customInc < 0 ||
                    customInc > 180))
              }
              onClick={tab === 'search' ? find : send}
            >
              {pending
                ? 'Gönderiliyor…'
                : tab === 'search'
                  ? 'Rakip ara'
                  : tab === 'friend'
                    ? 'Davet gönder'
                    : 'Herkese açık masa kur'}
            </button>
            {tab === 'open' && (
              <p>Bu masayı tüm oyuncular görür. Belirli bir kişiye özel maç için Davet et’i kullan.</p>
            )}
          </>
        )}
        {challengeFeedback && <p role="status">{challengeFeedback}</p>}
        {link && (
          <div className="kc-join">
            <input aria-label="Maç bağlantısı" readOnly value={link} onFocus={(e) => e.target.select()} />
            <button onClick={() => copy(link.split('room=')[1])}>Kopyala</button>
          </div>
        )}
      </section>
      <aside className="kc-panel">
        {resumeGame && (
          <button
            onClick={() => {
              onSelectGame(resumeGame);
              socket?.emit('kapchess:join_game', { gameId: resumeGame.id });
            }}
          >
            Maça dön
          </button>
        )}
        <div className="kc-heading">
          <h3>Oyun lobisi</h3>
          <button onClick={onRefreshBootstrap}>Yenile</button>
        </div>
        <p>Tüm sürelerde {queueCount} oyuncu rakip arıyor.</p>
        <h3>Gelen davetler · {incoming.length}</h3>
        {incoming.length ? incoming.map(row) : <p>Bekleyen davetin yok.</p>}
        {mine.length > 0 && (
          <>
            <h3>Gönderdiklerin</h3>
            {mine.map(row)}
          </>
        )}
        <h3>Açık masalar · {available.length}</h3>
        {available.length ? available.map(row) : <p>Henüz açık masa yok. İlk masayı sen kurabilirsin.</p>}
        {dailyGames.length > 0 && (
          <>
            <h3>Günlük maçlar</h3>
            {dailyGames.map((g) => (
              <button
                key={g.id}
                onClick={() => {
                  onSelectGame(g);
                  socket?.emit('kapchess:join_game', { gameId: g.id });
                }}
              >
                {g.white.username} – {g.black.username} · Devam et
              </button>
            ))}
          </>
        )}
        <button onClick={onSwitchToBots}>Bilgisayara karşı oyna</button>
      </aside>
    </div>
  );
};
