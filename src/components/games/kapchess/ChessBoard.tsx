import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BoardThemeId,
  ChessVariantId,
  CrazyhousePocket,
  PieceColor,
  PieceStyleId,
  PieceType,
  VariantExtraState,
  VariantMove,
} from '../../../games/kapchess/types';
import {
  coordsToSquare,
  findKing,
  getLegalMoves,
  isKingInCheck,
  parseFen,
  squareToCoords,
} from '../../../games/kapchess/rules';
import { BOARD_THEMES, ChessPieceSvg } from './ChessPieceSvg';

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

export interface ChessBoardProps {
  fen: string;
  orientation?: PieceColor;
  interactive?: boolean;
  playerColor?: PieceColor | 'both';
  variant?: ChessVariantId;
  variantState?: VariantExtraState;
  boardTheme?: BoardThemeId;
  pieceStyle?: PieceStyleId;
  showCoordinates?: boolean;
  highlightLegalMoves?: boolean;
  highlightLastMove?: boolean;
  lastMove?: { from: string; to: string } | null;
  autoQueen?: boolean;
  enablePremoves?: boolean;
  view3D?: boolean;
  visibleSquares?: string[] | null; // Fog of War visible squares
  externalArrows?: BoardArrow[];
  highlightSquares?: string[];
  showEvalBar?: boolean;
  evalCp?: number | null; // from White perspective
  evalMate?: number | null;
  onMove?: (move: { from: string; to: string; promotion?: PieceType; drop?: PieceType }) => void;
  onSquareClick?: (square: string) => void; // Used by Board Editor
  selectedEditorPiece?: { type: PieceType; color: PieceColor } | null;
  announcement?: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function sqToCenterPercent(sq: string, orientation: PieceColor): { x: number; y: number } {
  const { r, c } = squareToCoords(sq);
  const vr = orientation === 'w' ? r : 7 - r;
  const vc = orientation === 'w' ? c : 7 - c;
  return { x: vc * 12.5 + 6.25, y: vr * 12.5 + 6.25 };
}

function evalToWhitePercent(cp: number | null | undefined, mate: number | null | undefined): number {
  if (typeof mate === 'number' && mate !== 0) {
    return mate > 0 ? 97 : 3;
  }
  const v = cp ?? 0;
  const clamped = Math.max(-1000, Math.min(1000, v));
  const pct = 50 + 47 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
  return Math.max(3, Math.min(97, pct));
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation = 'w',
  interactive = true,
  playerColor = 'both',
  variant = 'standard',
  variantState,
  boardTheme = 'classic_green',
  pieceStyle = 'neo',
  showCoordinates = true,
  highlightLegalMoves = true,
  highlightLastMove = true,
  lastMove = null,
  autoQueen = false,
  enablePremoves = true,
  view3D = false,
  visibleSquares = null,
  externalArrows = [],
  highlightSquares = [],
  showEvalBar = false,
  evalCp = null,
  evalMate = null,
  onMove,
  onSquareClick,
  announcement = '',
}) => {
  const theme = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.classic_green;
  const parsed = useMemo(() => parseFen(fen), [fen]);
  const visibleSet = useMemo(
    () => (visibleSquares ? new Set(visibleSquares) : null),
    [visibleSquares]
  );

  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [selectedDrop, setSelectedDrop] = useState<PieceType | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: PieceColor } | null>(null);
  const [premove, setPremove] = useState<{ from: string; to: string } | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userMarks, setUserMarks] = useState<Record<string, string>>({});
  const [dragState, setDragState] = useState<{
    from: string;
    piece: { type: PieceType; color: PieceColor };
    x: number;
    y: number;
  } | null>(null);
  const [rightDragFrom, setRightDragFrom] = useState<string | null>(null);
  const [focusedSq, setFocusedSq] = useState<string>('e2');

  const boardRef = useRef<HTMLDivElement | null>(null);

  const legalMoves = useMemo<VariantMove[]>(() => {
    if (!interactive || onSquareClick) return [];
    return getLegalMoves(fen, variant, variantState);
  }, [fen, variant, variantState, interactive, onSquareClick]);

  // Execute queued premove immediately when it becomes player's turn
  useEffect(() => {
    if (!premove || !interactive || !onMove) return;
    if (playerColor === 'both' || parsed.turn === playerColor) {
      const candidate = legalMoves.find((m) => m.from === premove.from && m.to === premove.to);
      setPremove(null);
      if (candidate) {
        onMove({
          from: candidate.from,
          to: candidate.to,
          promotion: candidate.promotion ? 'q' : undefined,
        });
      }
    }
  }, [fen, parsed.turn, playerColor, premove, legalMoves, interactive, onMove]);

  // Clear temporary selection/arrows on FEN change
  useEffect(() => {
    setSelectedSq(null);
    setSelectedDrop(null);
    setPendingPromo(null);
  }, [fen]);

  const checkKingSq = useMemo(() => {
    if (!isKingInCheck(parsed.board, parsed.turn, variant)) return null;
    const k = findKing(parsed.board, parsed.turn);
    return k ? coordsToSquare(k.r, k.c) : null;
  }, [parsed, variant]);

  const legalTargetsForSelected = useMemo(() => {
    const map = new Map<string, VariantMove[]>();
    if (selectedDrop) {
      for (const m of legalMoves) {
        if (m.drop === selectedDrop) {
          const list = map.get(m.to) ?? [];
          list.push(m);
          map.set(m.to, list);
        }
      }
      return map;
    }
    if (!selectedSq) return map;
    for (const m of legalMoves) {
      if (m.from === selectedSq) {
        const list = map.get(m.to) ?? [];
        list.push(m);
        map.set(m.to, list);
      }
    }
    return map;
  }, [selectedSq, selectedDrop, legalMoves]);

  const isMyTurn = playerColor === 'both' || parsed.turn === playerColor;

  const canInteractPiece = (color: PieceColor): boolean => {
    if (!interactive) return false;
    if (playerColor === 'both') return color === parsed.turn;
    if (color !== playerColor) return false;
    return isMyTurn || enablePremoves;
  };

  const tryCommitMove = (from: string, to: string) => {
    if (!onMove || !interactive) return false;

    if (!isMyTurn && enablePremoves) {
      if (from !== to) {
        setPremove({ from, to });
        setSelectedSq(null);
        return true;
      }
      return false;
    }

    const matching = legalMoves.filter((m) => m.from === from && m.to === to);
    if (matching.length === 0) return false;

    const hasPromo = matching.some((m) => Boolean(m.promotion));
    if (hasPromo && !autoQueen) {
      setPendingPromo({ from, to, color: parsed.turn });
      setSelectedSq(null);
      return true;
    }

    const chosen = hasPromo
      ? matching.find((m) => m.promotion === 'q') ?? matching[0]
      : matching[0];
    setSelectedSq(null);
    onMove({ from: chosen.from, to: chosen.to, promotion: chosen.promotion });
    return true;
  };

  const getSquareFromPoint = (clientX: number, clientY: number): string | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    if (relX < 0 || relX >= 1 || relY < 0 || relY >= 1) return null;
    const vc = Math.floor(relX * 8);
    const vr = Math.floor(relY * 8);
    const r = orientation === 'w' ? vr : 7 - vr;
    const c = orientation === 'w' ? vc : 7 - vc;
    return coordsToSquare(r, c);
  };

  const handleSquareLeftDown = (sq: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;

    // Clear right-click annotations on left click
    if (userArrows.length > 0 || Object.keys(userMarks).length > 0) {
      setUserArrows([]);
      setUserMarks({});
    }

    if (onSquareClick) {
      onSquareClick(sq);
      return;
    }

    if (!interactive) return;

    // Handle Crazyhouse drop
    if (selectedDrop && onMove) {
      if (legalTargetsForSelected.has(sq)) {
        onMove({ from: `@${selectedDrop}`, to: sq, drop: selectedDrop });
        setSelectedDrop(null);
        return;
      }
      setSelectedDrop(null);
    }

    const { r, c } = squareToCoords(sq);
    const piece = parsed.board[r][c];

    // If a square is already selected, try moving there
    if (selectedSq && selectedSq !== sq) {
      if (tryCommitMove(selectedSq, sq)) return;
    }

    if (piece && canInteractPiece(piece.color)) {
      setSelectedSq(sq);
      setFocusedSq(sq);
      setDragState({ from: sq, piece, x: e.clientX, y: e.clientY });
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } else {
      setSelectedSq(null);
      setPremove(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.button === 2 && rightDragFrom) {
      const targetSq = getSquareFromPoint(e.clientX, e.clientY);
      const color = e.shiftKey ? '#ef4444' : e.altKey ? '#3b82f6' : e.ctrlKey ? '#eab308' : '#22c55e';
      if (targetSq && targetSq === rightDragFrom) {
        setUserMarks((prev) => {
          const next = { ...prev };
          if (next[targetSq]) delete next[targetSq];
          else next[targetSq] = color;
          return next;
        });
      } else if (targetSq) {
        setUserArrows((prev) => {
          const exists = prev.some((a) => a.from === rightDragFrom && a.to === targetSq);
          if (exists) return prev.filter((a) => !(a.from === rightDragFrom && a.to === targetSq));
          return [...prev, { from: rightDragFrom, to: targetSq, color }];
        });
      }
      setRightDragFrom(null);
      return;
    }

    if (!dragState) return;
    const dropSq = getSquareFromPoint(e.clientX, e.clientY);
    const fromSq = dragState.from;
    setDragState(null);
    if (dropSq && dropSq !== fromSq) {
      tryCommitMove(fromSq, dropSq);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!interactive) return;
    const { r, c } = squareToCoords(focusedSq);
    const step = orientation === 'w' ? 1 : -1;
    let nr = r;
    let nc = c;
    if (e.key === 'ArrowUp') nr -= step;
    else if (e.key === 'ArrowDown') nr += step;
    else if (e.key === 'ArrowLeft') nc -= step;
    else if (e.key === 'ArrowRight') nc += step;
    else if (e.key === 'Escape') {
      setSelectedSq(null);
      setPremove(null);
      return;
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (selectedSq && selectedSq !== focusedSq) {
        if (!tryCommitMove(selectedSq, focusedSq)) setSelectedSq(focusedSq);
      } else {
        setSelectedSq(focusedSq);
      }
      return;
    } else {
      return;
    }
    e.preventDefault();
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      setFocusedSq(coordsToSquare(nr, nc));
    }
  };

  const displayRanks = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const displayFiles = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const allArrows = [...externalArrows, ...userArrows];
  const highlightSet = useMemo(() => new Set(highlightSquares), [highlightSquares]);

  const whitePct = evalToWhitePercent(evalCp, evalMate);
  const evalLabel =
    typeof evalMate === 'number' && evalMate !== 0
      ? `M${Math.abs(evalMate)}`
      : `${(evalCp ?? 0) >= 0 ? '+' : ''}${((evalCp ?? 0) / 100).toFixed(1)}`;

  const renderCrazyhousePocket = (color: PieceColor, pocket: CrazyhousePocket[PieceColor]) => {
    const types: Array<'q' | 'r' | 'b' | 'n' | 'p'> = ['q', 'r', 'b', 'n', 'p'];
    const canDrop = interactive && parsed.turn === color && (playerColor === 'both' || playerColor === color);
    return (
      <div className="flex items-center gap-1.5 px-2 py-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-700">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
          {color === 'w' ? 'White' : 'Black'} Reserve
        </span>
        {types.map((pt) => {
          const count = pocket[pt] || 0;
          const active = selectedDrop === pt && parsed.turn === color;
          return (
            <button
              key={pt}
              type="button"
              disabled={!canDrop || count <= 0}
              onClick={() => setSelectedDrop(active ? null : pt)}
              className={`relative w-8 h-8 rounded flex items-center justify-center transition ${
                active
                  ? 'ring-2 ring-emerald-500 bg-emerald-500/20'
                  : count > 0 && canDrop
                    ? 'hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer'
                    : 'opacity-35 cursor-default'
              }`}
              title={`Drop ${pt.toUpperCase()} (${count})`}
            >
              <ChessPieceSvg type={pt} color={color} style={pieceStyle} className="w-6 h-6" />
              {count > 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 text-[10px] font-bold font-mono px-1 rounded bg-slate-900 text-white leading-tight">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation === 'w' ? 'w' : 'b';

  return (
    <div className="flex flex-col gap-2 w-full select-none">
      {/* Screen reader live region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Crazyhouse Top Reserve */}
      {variant === 'crazyhouse' && variantState && renderCrazyhousePocket(topColor, variantState.pockets[topColor])}

      <div className="flex items-stretch gap-2 w-full">
        {/* Evaluation Bar */}
        {showEvalBar && (
          <div
            className="w-6 shrink-0 rounded-md overflow-hidden border border-slate-300 dark:border-slate-700 flex flex-col relative bg-slate-900"
            aria-label={`Engine evaluation ${evalLabel}`}
          >
            <div
              className="w-full bg-slate-100 transition-all duration-300"
              style={{
                height: `${orientation === 'w' ? 100 - whitePct : whitePct}%`,
                backgroundColor: orientation === 'w' ? '#1e293b' : '#f8fafc',
              }}
            />
            <div
              className="w-full flex-1 transition-all duration-300"
              style={{
                backgroundColor: orientation === 'w' ? '#f8fafc' : '#1e293b',
              }}
            />
            <span
              className={`absolute left-0 right-0 text-center text-[9px] font-mono font-bold tabular-nums leading-none px-0.5 ${
                (evalCp ?? 0) >= 0
                  ? orientation === 'w'
                    ? 'bottom-1.5 text-slate-900'
                    : 'top-1.5 text-slate-900'
                  : orientation === 'w'
                    ? 'top-1.5 text-slate-100'
                    : 'bottom-1.5 text-slate-100'
              }`}
            >
              {evalLabel}
            </span>
          </div>
        )}

        {/* Main 8x8 Board Container */}
        <div
          className="relative w-full aspect-square rounded-lg overflow-hidden shadow-lg ring-1 ring-black/15 dark:ring-white/10"
          style={
            view3D
              ? {
                  transform: 'perspective(980px) rotateX(14deg)',
                  transformOrigin: 'center 60%',
                  transition: 'transform 220ms ease',
                }
              : { transition: 'transform 220ms ease' }
          }
        >
          <div
            ref={boardRef}
            role="grid"
            tabIndex={0}
            aria-label="KapChess interactive chessboard"
            onKeyDown={handleKeyDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onContextMenu={(e) => e.preventDefault()}
            className="grid grid-cols-8 grid-rows-8 w-full h-full touch-none outline-none"
          >
            {displayRanks.map((r, vr) =>
              displayFiles.map((c, vc) => {
                const sq = coordsToSquare(r, c);
                const isLight = (r + c) % 2 === 0;
                const piece = parsed.board[r][c];
                const isLast = highlightLastMove && lastMove && (lastMove.from === sq || lastMove.to === sq);
                const isSelected = selectedSq === sq;
                const isPremoveSq = premove && (premove.from === sq || premove.to === sq);
                const isCheck = checkKingSq === sq;
                const isLegalTarget = highlightLegalMoves && legalTargetsForSelected.has(sq);
                const isFogHidden = visibleSet !== null && !visibleSet.has(sq);
                const isHighlighted = highlightSet.has(sq);
                const userMarkColor = userMarks[sq];
                const isDraggingFromHere = dragState?.from === sq;

                let bg = isLight ? theme.light : theme.dark;
                if (isLast) bg = isLight ? theme.lastMoveLight : theme.lastMoveDark;

                return (
                  <div
                    key={sq}
                    role="gridcell"
                    aria-label={`${sq}${piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}`}
                    onPointerDown={(e) => {
                      if (e.button === 2) {
                        setRightDragFrom(sq);
                        return;
                      }
                      handleSquareLeftDown(sq, e);
                    }}
                    className="relative flex items-center justify-center w-full h-full cursor-pointer"
                    style={{ backgroundColor: bg }}
                  >
                    {/* Selected / Premove / Highlight / User Mark overlays */}
                    {isSelected && (
                      <div className="absolute inset-0 pointer-events-none" style={{ backgroundColor: theme.selected }} />
                    )}
                    {isPremoveSq && (
                      <div className="absolute inset-0 pointer-events-none" style={{ backgroundColor: theme.premove }} />
                    )}
                    {isHighlighted && (
                      <div className="absolute inset-0 pointer-events-none bg-emerald-400/35 ring-2 ring-inset ring-emerald-500/70" />
                    )}
                    {userMarkColor && (
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{ backgroundColor: userMarkColor, opacity: 0.42 }}
                      />
                    )}
                    {isCheck && (
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background: 'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(220,38,38,0.35) 60%, transparent 100%)',
                        }}
                      />
                    )}
                    {focusedSq === sq && (
                      <div className="absolute inset-0 pointer-events-none ring-1 ring-inset ring-sky-400/70" />
                    )}

                    {/* Fog of War Unseen Tile */}
                    {isFogHidden && (
                      <div className="absolute inset-0 pointer-events-none bg-slate-900/78 backdrop-blur-[1px] flex items-center justify-center">
                        <div className="w-1.5 h-1.5 rounded-full bg-slate-700/60" />
                      </div>
                    )}

                    {/* Coordinates */}
                    {showCoordinates && vc === 0 && (
                      <span
                        className="absolute top-0.5 left-1 text-[10px] font-bold leading-none pointer-events-none select-none"
                        style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                      >
                        {RANKS[r]}
                      </span>
                    )}
                    {showCoordinates && vr === 7 && (
                      <span
                        className="absolute bottom-0.5 right-1 text-[10px] font-bold leading-none pointer-events-none select-none"
                        style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                      >
                        {FILES[c]}
                      </span>
                    )}

                    {/* Piece SVG */}
                    {piece && !isFogHidden && (
                      <div
                        className={`w-[86%] h-[86%] pointer-events-none transition-transform duration-100 ${
                          isDraggingFromHere ? 'opacity-25 scale-95' : 'opacity-100'
                        }`}
                      >
                        <ChessPieceSvg type={piece.type} color={piece.color} style={pieceStyle} />
                      </div>
                    )}

                    {/* Legal Move Indicator */}
                    {isLegalTarget && !isFogHidden && (
                      piece ? (
                        <div className="absolute inset-[7%] rounded-full border-[5px] border-black/22 pointer-events-none" />
                      ) : (
                        <div className="w-[28%] h-[28%] rounded-full bg-black/22 pointer-events-none" />
                      )
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* SVG Arrows Overlay (Engine + User Right-Click Arrows) */}
          {allArrows.length > 0 && (
            <svg
              viewBox="0 0 100 100"
              className="absolute inset-0 w-full h-full pointer-events-none"
              aria-hidden="true"
            >
              <defs>
                {allArrows.map((a, idx) => (
                  <marker
                    key={`m_${idx}`}
                    id={`kc-arrow-${idx}`}
                    markerWidth="4"
                    markerHeight="4"
                    refX="2.4"
                    refY="2"
                    orient="auto"
                  >
                    <path d="M0,0 L4,2 L0,4 Z" fill={a.color ?? '#22c55e'} fillOpacity="0.85" />
                  </marker>
                ))}
              </defs>
              {allArrows.map((a, idx) => {
                const start = sqToCenterPercent(a.from, orientation);
                const end = sqToCenterPercent(a.to, orientation);
                const dx = end.x - start.x;
                const dy = end.y - start.y;
                const len = Math.hypot(dx, dy) || 1;
                const trim = 2.6;
                const x2 = end.x - (dx / len) * trim;
                const y2 = end.y - (dy / len) * trim;
                return (
                  <line
                    key={`a_${idx}_${a.from}_${a.to}`}
                    x1={start.x}
                    y1={start.y}
                    x2={x2}
                    y2={y2}
                    stroke={a.color ?? '#22c55e'}
                    strokeOpacity="0.82"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    markerEnd={`url(#kc-arrow-${idx})`}
                  />
                );
              })}
            </svg>
          )}

          {/* Promotion Chooser Modal Overlay */}
          {pendingPromo && (
            <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center z-20 p-4">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-3 shadow-2xl">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2 text-center">
                  Promote Pawn
                </p>
                <div className="flex items-center gap-2">
                  {(variant === 'antichess' ? (['q', 'r', 'b', 'n', 'k'] as PieceType[]) : (['q', 'r', 'b', 'n'] as PieceType[])).map(
                    (pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => {
                          const p = pendingPromo;
                          setPendingPromo(null);
                          onMove?.({ from: p.from, to: p.to, promotion: pt });
                        }}
                        className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/20 hover:ring-2 hover:ring-emerald-500 p-1.5 transition"
                      >
                        <ChessPieceSvg type={pt} color={pendingPromo.color} style={pieceStyle} />
                      </button>
                    )
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPendingPromo(null)}
                  className="mt-2 w-full text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Crazyhouse Bottom Reserve */}
      {variant === 'crazyhouse' && variantState && renderCrazyhousePocket(bottomColor, variantState.pockets[bottomColor])}

      {/* Floating Dragged Piece */}
      {dragState && (
        <div
          className="fixed pointer-events-none z-50 w-14 h-14 -translate-x-1/2 -translate-y-1/2"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ChessPieceSvg type={dragState.piece.type} color={dragState.piece.color} style={pieceStyle} />
        </div>
      )}
    </div>
  );
};
