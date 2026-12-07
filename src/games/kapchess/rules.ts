import { Chess } from 'chess.js';
import type {
  BoardPiece,
  ChessMoveRecord,
  ChessVariantId,
  CrazyhousePocket,
  GameResult,
  GameTermination,
  PieceColor,
  PieceType,
  VariantExtraState,
  VariantMove,
} from './types';

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const HORDE_START_FEN = 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1';
export const RACING_KINGS_START_FEN = '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1';
export const ANTICHESS_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1';

const FILES = 'abcdefgh';
const PIECE_VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function createEmptyPocket(): CrazyhousePocket {
  return {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
  };
}

export function createDefaultVariantState(variant: ChessVariantId, chess960Index?: number): VariantExtraState {
  return {
    checksGiven: { w: 0, b: 0 },
    pockets: createEmptyPocket(),
    doubleMovesLeft: variant === 'double_chess' ? 1 : 1,
    chess960Index,
  };
}

export function cloneVariantState(state: VariantExtraState): VariantExtraState {
  return {
    checksGiven: { ...state.checksGiven },
    pockets: {
      w: { ...state.pockets.w },
      b: { ...state.pockets.b },
    },
    doubleMovesLeft: state.doubleMovesLeft,
    chess960Index: state.chess960Index,
    castlingRookFiles: state.castlingRookFiles
      ? {
          w: { ...state.castlingRookFiles.w },
          b: { ...state.castlingRookFiles.b },
        }
      : undefined,
  };
}

/**
 * Generate a Chess960 starting FEN from a Scharnagl index (0..959).
 * Guarantees opposite-colored bishops and king between rooks.
 */
export function generateChess960Position(index?: number): {
  index: number;
  fen: string;
  castlingRookFiles: { w: { k: number; q: number }; b: { k: number; q: number } };
} {
  const n = typeof index === 'number' ? ((Math.floor(index) % 960) + 960) % 960 : Math.floor(Math.random() * 960);
  const rank: (PieceType | null)[] = Array(8).fill(null);

  let rem = n;
  const lightBishop = (rem % 4) * 2 + 1;
  rem = Math.floor(rem / 4);
  const darkBishop = (rem % 4) * 2;
  rem = Math.floor(rem / 4);
  rank[lightBishop] = 'b';
  rank[darkBishop] = 'b';

  const queenIdx = rem % 6;
  rem = Math.floor(rem / 6);
  let emptyCount = 0;
  for (let i = 0; i < 8; i++) {
    if (!rank[i]) {
      if (emptyCount === queenIdx) {
        rank[i] = 'q';
        break;
      }
      emptyCount++;
    }
  }

  // Knight placement table for 5 remaining squares (10 combinations)
  const knightTable: [number, number][] = [
    [0, 1], [0, 2], [0, 3], [0, 4],
    [1, 2], [1, 3], [1, 4],
    [2, 3], [2, 4],
    [3, 4],
  ];
  const [n1, n2] = knightTable[rem % 10];
  const remainingSquares: number[] = [];
  for (let i = 0; i < 8; i++) if (!rank[i]) remainingSquares.push(i);
  rank[remainingSquares[n1]] = 'n';
  rank[remainingSquares[n2]] = 'n';

  // Last 3 empty squares must be R, K, R in order
  const rkr: number[] = [];
  for (let i = 0; i < 8; i++) if (!rank[i]) rkr.push(i);
  rank[rkr[0]] = 'r';
  rank[rkr[1]] = 'k';
  rank[rkr[2]] = 'r';

  const blackRank = rank.join('');
  const whiteRank = blackRank.toUpperCase();
  const fen = `${blackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteRank} w KQkq - 0 1`;

  return {
    index: n,
    fen,
    castlingRookFiles: {
      w: { q: rkr[0], k: rkr[2] },
      b: { q: rkr[0], k: rkr[2] },
    },
  };
}

export function getInitialFenForVariant(
  variant: ChessVariantId,
  chess960Index?: number
): { fen: string; variantState: VariantExtraState } {
  if (variant === 'chess960') {
    const pos = generateChess960Position(chess960Index);
    const state = createDefaultVariantState(variant, pos.index);
    state.castlingRookFiles = pos.castlingRookFiles;
    return { fen: pos.fen, variantState: state };
  }
  if (variant === 'horde') {
    return { fen: HORDE_START_FEN, variantState: createDefaultVariantState(variant) };
  }
  if (variant === 'racing_kings') {
    return { fen: RACING_KINGS_START_FEN, variantState: createDefaultVariantState(variant) };
  }
  if (variant === 'antichess') {
    return { fen: ANTICHESS_START_FEN, variantState: createDefaultVariantState(variant) };
  }
  return { fen: STANDARD_START_FEN, variantState: createDefaultVariantState(variant) };
}

export interface ParsedFen {
  board: (BoardPiece | null)[][]; // [rank 0=8th .. 7=1st][file 0=a .. 7=h]
  turn: PieceColor;
  castling: string;
  enPassant: string; // '-' or square like 'e3'
  halfmove: number;
  fullmove: number;
}

export function squareToCoords(sq: string): { r: number; c: number } {
  const c = sq.charCodeAt(0) - 97;
  const rankNum = parseInt(sq[1], 10);
  const r = 8 - rankNum;
  return { r, c };
}

export function coordsToSquare(r: number, c: number): string {
  return `${FILES[c]}${8 - r}`;
}

export function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function parseFen(fen: string): ParsedFen {
  const parts = fen.trim().split(/\s+/);
  const rows = (parts[0] || STANDARD_START_FEN.split(' ')[0]).split('/');
  const board: (BoardPiece | null)[][] = [];

  for (let r = 0; r < 8; r++) {
    const rowStr = rows[r] || '8';
    const row: (BoardPiece | null)[] = [];
    for (const ch of rowStr) {
      if (ch >= '1' && ch <= '8') {
        const count = parseInt(ch, 10);
        for (let k = 0; k < count; k++) row.push(null);
      } else {
        const lower = ch.toLowerCase() as PieceType;
        if ('pnbrqk'.includes(lower)) {
          row.push({
            type: lower,
            color: ch === ch.toUpperCase() ? 'w' : 'b',
          });
        }
      }
    }
    while (row.length < 8) row.push(null);
    board.push(row.slice(0, 8));
  }

  return {
    board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castling: parts[2] || '-',
    enPassant: parts[3] || '-',
    halfmove: Number.isFinite(Number(parts[4])) ? parseInt(parts[4], 10) : 0,
    fullmove: Number.isFinite(Number(parts[5])) ? parseInt(parts[5], 10) : 1,
  };
}

export function serializeFen(parsed: ParsedFen): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let rowStr = '';
    for (let c = 0; c < 8; c++) {
      const p = parsed.board[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  const castling = parsed.castling && parsed.castling.length > 0 ? parsed.castling : '-';
  return `${rows.join('/')} ${parsed.turn} ${castling} ${parsed.enPassant || '-'} ${parsed.halfmove} ${parsed.fullmove}`;
}

export function normalizeFenForRepetition(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]}`;
}

export function oppositeColor(color: PieceColor): PieceColor {
  return color === 'w' ? 'b' : 'w';
}

function cloneBoard(board: (BoardPiece | null)[][]): (BoardPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function findKing(board: (BoardPiece | null)[][], color: PieceColor): { r: number; c: number } | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') return { r, c };
    }
  }
  return null;
}

export function isSquareAttacked(
  board: (BoardPiece | null)[][],
  targetR: number,
  targetC: number,
  byColor: PieceColor
): boolean {
  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = targetR + pawnDir;
    const pc = targetC + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knight attacks
  const knightDeltas = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightDeltas) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = targetR + dr;
      const kc = targetC + dc;
      if (inBounds(kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal rays (rook/queen)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Diagonal rays (bishop/queen)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isKingInCheck(board: (BoardPiece | null)[][], color: PieceColor, variant: ChessVariantId): boolean {
  if (variant === 'antichess' || variant === 'fog_of_war') return false;
  if (variant === 'horde' && color === 'w') return false;
  const king = findKing(board, color);
  if (!king) return false;

  // In Atomic chess, adjacent kings cannot capture each other so neither is in check from adjacency
  if (variant === 'atomic') {
    const enemyKing = findKing(board, oppositeColor(color));
    if (enemyKing && Math.abs(king.r - enemyKing.r) <= 1 && Math.abs(king.c - enemyKing.c) <= 1) {
      return false;
    }
  }
  return isSquareAttacked(board, king.r, king.c, oppositeColor(color));
}

function kingsAdjacent(board: (BoardPiece | null)[][]): boolean {
  const wk = findKing(board, 'w');
  const bk = findKing(board, 'b');
  if (!wk || !bk) return false;
  return Math.abs(wk.r - bk.r) <= 1 && Math.abs(wk.c - bk.c) <= 1;
}

function generatePseudoMoves(
  parsed: ParsedFen,
  variant: ChessVariantId,
  variantState?: VariantExtraState
): VariantMove[] {
  const moves: VariantMove[] = [];
  const color = parsed.turn;
  const enemy = oppositeColor(color);
  const board = parsed.board;

  const promoChoices: PieceType[] =
    variant === 'antichess' ? ['q', 'r', 'b', 'n', 'k'] : ['q', 'r', 'b', 'n'];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== color) continue;
      const from = coordsToSquare(r, c);

      if (piece.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRank = color === 'w' ? 6 : 1;
        const promoRank = color === 'w' ? 0 : 7;

        // Forward 1
        const r1 = r + dir;
        if (inBounds(r1, c) && !board[r1][c]) {
          const to = coordsToSquare(r1, c);
          if (r1 === promoRank) {
            for (const promo of promoChoices) {
              moves.push({
                from, to, piece: 'p', color, promotion: promo,
                uci: `${from}${to}${promo}`, san: `${to}=${promo.toUpperCase()}`,
              });
            }
          } else {
            moves.push({ from, to, piece: 'p', color, uci: `${from}${to}`, san: to });
            // Forward 2 from starting rank (and also rank 1 for White Horde pawns)
            const canDouble = r === startRank || (variant === 'horde' && color === 'w' && r === 7);
            const r2 = r + dir * 2;
            if (canDouble && inBounds(r2, c) && !board[r2][c]) {
              const to2 = coordsToSquare(r2, c);
              moves.push({ from, to: to2, piece: 'p', color, uci: `${from}${to2}`, san: to2 });
            }
          }
        }

        // Diagonal captures & en passant
        for (const dc of [-1, 1]) {
          const tc = c + dc;
          if (!inBounds(r1, tc)) continue;
          const target = board[r1][tc];
          const to = coordsToSquare(r1, tc);
          if (target && target.color === enemy) {
            if (r1 === promoRank) {
              for (const promo of promoChoices) {
                moves.push({
                  from, to, piece: 'p', color, captured: target.type, promotion: promo,
                  uci: `${from}${to}${promo}`, san: `${from[0]}x${to}=${promo.toUpperCase()}`,
                });
              }
            } else {
              moves.push({
                from, to, piece: 'p', color, captured: target.type,
                uci: `${from}${to}`, san: `${from[0]}x${to}`,
              });
            }
          } else if (parsed.enPassant !== '-' && parsed.enPassant === to) {
            moves.push({
              from, to, piece: 'p', color, captured: 'p', isEnPassant: true,
              uci: `${from}${to}`, san: `${from[0]}x${to}`,
            });
          }
        }
      } else if (piece.type === 'n') {
        const deltas = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
        for (const [dr, dc] of deltas) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[nr][nc];
          if (!target || target.color === enemy) {
            const to = coordsToSquare(nr, nc);
            moves.push({
              from, to, piece: 'n', color, captured: target?.type,
              uci: `${from}${to}`, san: `N${target ? 'x' : ''}${to}`,
            });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs: [number, number][] = [];
        if (piece.type === 'b' || piece.type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        if (piece.type === 'r' || piece.type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        const letter = piece.type.toUpperCase();
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = board[nr][nc];
            const to = coordsToSquare(nr, nc);
            if (!target) {
              moves.push({ from, to, piece: piece.type, color, uci: `${from}${to}`, san: `${letter}${to}` });
            } else {
              if (target.color === enemy) {
                moves.push({
                  from, to, piece: piece.type, color, captured: target.type,
                  uci: `${from}${to}`, san: `${letter}x${to}`,
                });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[nr][nc];
            if (variant === 'atomic' && target) continue; // King cannot capture in Atomic
            if (!target || target.color === enemy) {
              const to = coordsToSquare(nr, nc);
              moves.push({
                from, to, piece: 'k', color, captured: target?.type,
                uci: `${from}${to}`, san: `K${target ? 'x' : ''}${to}`,
              });
            }
          }
        }

        // Castling (Standard & Chess960)
        if (variant !== 'antichess' && variant !== 'racing_kings') {
          const homeRank = color === 'w' ? 7 : 0;
          if (r === homeRank) {
            const kFlag = color === 'w' ? 'K' : 'k';
            const qFlag = color === 'w' ? 'Q' : 'q';
            const rookFiles = variantState?.castlingRookFiles?.[color];

            const tryCastle = (side: 'k' | 'q') => {
              const flag = side === 'k' ? kFlag : qFlag;
              if (!parsed.castling.includes(flag)) return;
              const rookCol = rookFiles?.[side] ?? (side === 'k' ? 7 : 0);
              const rookPiece = board[homeRank][rookCol];
              if (!rookPiece || rookPiece.color !== color || rookPiece.type !== 'r') return;
              const targetKingCol = side === 'k' ? 6 : 2;
              const targetRookCol = side === 'k' ? 5 : 3;

              // Check path empty (excluding king and castling rook)
              const minClear = Math.min(c, rookCol, targetKingCol, targetRookCol);
              const maxClear = Math.max(c, rookCol, targetKingCol, targetRookCol);
              for (let col = minClear; col <= maxClear; col++) {
                if (col === c || col === rookCol) continue;
                if (board[homeRank][col]) return;
              }

              // Check king does not start in, pass through, or land in check (except fog_of_war where check isn't enforced)
              if (variant !== 'fog_of_war') {
                const kStep = targetKingCol >= c ? 1 : -1;
                for (let col = c; ; col += kStep) {
                  if (isSquareAttacked(board, homeRank, col, enemy)) return;
                  if (col === targetKingCol) break;
                }
              }

              const toSq = coordsToSquare(homeRank, targetKingCol);
              moves.push({
                from,
                to: toSq,
                piece: 'k',
                color,
                isCastle: side,
                uci: `${from}${toSq}`,
                san: side === 'k' ? 'O-O' : 'O-O-O',
              });
            };

            tryCastle('k');
            tryCastle('q');
          }
        }
      }
    }
  }

  // Crazyhouse pocket drops
  if (variant === 'crazyhouse' && variantState) {
    const pocket = variantState.pockets[color];
    const dropTypes: Array<'p' | 'n' | 'b' | 'r' | 'q'> = ['p', 'n', 'b', 'r', 'q'];
    for (const pt of dropTypes) {
      if ((pocket[pt] || 0) <= 0) continue;
      for (let r = 0; r < 8; r++) {
        if (pt === 'p' && (r === 0 || r === 7)) continue;
        for (let c = 0; c < 8; c++) {
          if (board[r][c]) continue;
          const to = coordsToSquare(r, c);
          moves.push({
            from: `@${pt}`,
            to,
            piece: pt,
            color,
            drop: pt,
            uci: `${pt.toUpperCase()}@${to}`,
            san: `${pt === 'p' ? '' : pt.toUpperCase()}@${to}`,
          });
        }
      }
    }
  }

  return moves;
}

function applyRawMoveToBoard(
  parsed: ParsedFen,
  move: VariantMove,
  variant: ChessVariantId,
  variantState: VariantExtraState
): { nextParsed: ParsedFen; nextVariantState: VariantExtraState; explodedOwnKing: boolean; explodedEnemyKing: boolean } {
  const board = cloneBoard(parsed.board);
  const nextState = cloneVariantState(variantState);
  const color = parsed.turn;
  const enemy = oppositeColor(color);
  let castling = parsed.castling === '-' ? '' : parsed.castling;
  let enPassant = '-';
  let halfmove = parsed.halfmove + 1;
  let explodedOwnKing = false;
  let explodedEnemyKing = false;

  const { r: tr, c: tc } = squareToCoords(move.to);

  if (move.drop) {
    board[tr][tc] = { type: move.drop, color };
    const pt = move.drop as 'p' | 'n' | 'b' | 'r' | 'q';
    nextState.pockets[color][pt] = Math.max(0, (nextState.pockets[color][pt] || 0) - 1);
    if (move.drop === 'p') halfmove = 0;
  } else {
    const { r: fr, c: fc } = squareToCoords(move.from);
    const moving = board[fr][fc];
    const target = board[tr][tc];
    const isCapture = Boolean(target) || Boolean(move.isEnPassant);

    if (moving?.type === 'p' || isCapture) halfmove = 0;

    if (move.isCastle) {
      const homeRank = color === 'w' ? 7 : 0;
      const rookCol = nextState.castlingRookFiles?.[color]?.[move.isCastle] ?? (move.isCastle === 'k' ? 7 : 0);
      const targetKingCol = move.isCastle === 'k' ? 6 : 2;
      const targetRookCol = move.isCastle === 'k' ? 5 : 3;
      board[homeRank][fc] = null;
      board[homeRank][rookCol] = null;
      board[homeRank][targetKingCol] = { type: 'k', color };
      board[homeRank][targetRookCol] = { type: 'r', color };
    } else {
      board[fr][fc] = null;
      if (move.isEnPassant) {
        const capRank = color === 'w' ? tr + 1 : tr - 1;
        board[capRank][tc] = null;
      }

      if (variant === 'atomic' && isCapture) {
        board[tr][tc] = null;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const er = tr + dr;
            const ec = tc + dc;
            if (!inBounds(er, ec)) continue;
            const adj = board[er][ec];
            if (!adj) continue;
            if (dr === 0 && dc === 0) {
              board[er][ec] = null;
            } else if (adj.type !== 'p') {
              if (adj.type === 'k') {
                if (adj.color === color) explodedOwnKing = true;
                else explodedEnemyKing = true;
              }
              board[er][ec] = null;
            }
          }
        }
      } else {
        board[tr][tc] = { type: move.promotion ?? move.piece, color };
      }

      // Crazyhouse capture -> add to capturer's pocket
      if (variant === 'crazyhouse' && isCapture) {
        const capType = move.isEnPassant ? 'p' : target?.type;
        if (capType && capType !== 'k') {
          nextState.pockets[color][capType] = (nextState.pockets[color][capType] || 0) + 1;
        }
      }

      // Double pawn push sets en passant square
      if (move.piece === 'p' && Math.abs(tr - fr) === 2) {
        const epRank = (fr + tr) / 2;
        enPassant = coordsToSquare(epRank, fc);
      }
    }

    // Update castling rights
    if (move.piece === 'k') {
      castling = color === 'w' ? castling.replace(/[KQ]/g, '') : castling.replace(/[kq]/g, '');
    }
    const stripRookRight = (r: number, c: number) => {
      const wq = nextState.castlingRookFiles?.w?.q ?? 0;
      const wk = nextState.castlingRookFiles?.w?.k ?? 7;
      const bq = nextState.castlingRookFiles?.b?.q ?? 0;
      const bk = nextState.castlingRookFiles?.b?.k ?? 7;
      if (r === 7 && c === wk) castling = castling.replace('K', '');
      if (r === 7 && c === wq) castling = castling.replace('Q', '');
      if (r === 0 && c === bk) castling = castling.replace('k', '');
      if (r === 0 && c === bq) castling = castling.replace('q', '');
    };
    stripRookRight(fr, fc);
    stripRookRight(tr, tc);
  }

  // Determine next turn (Double Chess may keep same turn for second move)
  let nextTurn: PieceColor = enemy;
  let fullmove = parsed.fullmove;
  const gaveCheck = isKingInCheck(board, enemy, variant);

  if (variant === 'double_chess') {
    if (nextState.doubleMovesLeft > 1 && !gaveCheck) {
      nextState.doubleMovesLeft -= 1;
      nextTurn = color;
    } else {
      nextState.doubleMovesLeft = 2;
      nextTurn = enemy;
      if (color === 'b') fullmove += 1;
    }
  } else {
    if (color === 'b') fullmove += 1;
  }

  if (variant === 'three_check' && gaveCheck) {
    nextState.checksGiven[color] = (nextState.checksGiven[color] || 0) + 1;
  }

  const nextParsed: ParsedFen = {
    board,
    turn: nextTurn,
    castling: castling.length > 0 ? castling : '-',
    enPassant,
    halfmove,
    fullmove,
  };

  return { nextParsed, nextVariantState: nextState, explodedOwnKing, explodedEnemyKing };
}

/**
 * Get all legal moves for a given FEN and variant.
 */
export function getLegalMoves(
  fen: string,
  variant: ChessVariantId = 'standard',
  variantState?: VariantExtraState
): VariantMove[] {
  // Use chess.js fast path for standard, king_of_the_hill, three_check
  if (variant === 'standard' || variant === 'king_of_the_hill' || variant === 'three_check') {
    try {
      const chess = new Chess(fen);
      return chess.moves({ verbose: true }).map((m) => ({
        from: m.from,
        to: m.to,
        piece: m.piece as PieceType,
        color: m.color as PieceColor,
        captured: m.captured as PieceType | undefined,
        promotion: m.promotion as PieceType | undefined,
        uci: `${m.from}${m.to}${m.promotion || ''}`,
        san: m.san,
        isCastle: m.san === 'O-O' ? 'k' : m.san === 'O-O-O' ? 'q' : undefined,
        isEnPassant: m.flags.includes('e'),
      }));
    } catch {
      // Fallback to generic parser if custom FEN
    }
  }

  const parsed = parseFen(fen);
  const state = variantState ?? createDefaultVariantState(variant);
  const pseudo = generatePseudoMoves(parsed, variant, state);
  const color = parsed.turn;
  const enemy = oppositeColor(color);

  let legal: VariantMove[] = [];

  for (const mv of pseudo) {
    const res = applyRawMoveToBoard(parsed, mv, variant, state);

    if (variant === 'atomic') {
      if (res.explodedOwnKing) continue;
      if (!res.explodedEnemyKing) {
        if (!kingsAdjacent(res.nextParsed.board) && isKingInCheck(res.nextParsed.board, color, variant)) {
          continue;
        }
      }
      legal.push(mv);
      continue;
    }

    if (variant === 'antichess' || variant === 'fog_of_war') {
      legal.push(mv);
      continue;
    }

    if (variant === 'racing_kings') {
      // Neither side may give check or move into check
      if (isKingInCheck(res.nextParsed.board, color, 'standard')) continue;
      if (isKingInCheck(res.nextParsed.board, enemy, 'standard')) continue;
      legal.push(mv);
      continue;
    }

    // Standard king safety for chess960, horde (black), crazyhouse, double_chess
    if (isKingInCheck(res.nextParsed.board, color, variant)) continue;
    legal.push(mv);
  }

  // Antichess: captures are mandatory if any capture exists
  if (variant === 'antichess') {
    const captures = legal.filter((m) => Boolean(m.captured));
    if (captures.length > 0) legal = captures;
  }

  return legal;
}

export interface AppliedMoveResult {
  fen: string;
  move: VariantMove;
  variantState: VariantExtraState;
  status: 'active' | 'completed';
  result: GameResult;
  termination?: GameTermination;
  winner?: PieceColor | null;
  inCheck: boolean;
}

/**
 * Evaluate terminal game state (checkmate, stalemate, insufficient material, 5-fold, 75-move, variant wins).
 */
export function evaluatePositionStatus(
  fen: string,
  variant: ChessVariantId,
  variantState: VariantExtraState,
  fenHistory: string[] = []
): {
  status: 'active' | 'completed';
  result: GameResult;
  termination?: GameTermination;
  winner?: PieceColor | null;
  inCheck: boolean;
  threefoldClaimable: boolean;
  fiftyMoveClaimable: boolean;
} {
  const parsed = parseFen(fen);
  const turn = parsed.turn;
  const prevColor = oppositeColor(turn);
  const inCheck = isKingInCheck(parsed.board, turn, variant);

  // Variant immediate win conditions
  if (variant === 'king_of_the_hill') {
    const centerSquares = new Set(['d4', 'd5', 'e4', 'e5']);
    for (const c of ['w', 'b'] as PieceColor[]) {
      const k = findKing(parsed.board, c);
      if (k && centerSquares.has(coordsToSquare(k.r, k.c))) {
        return {
          status: 'completed',
          result: c === 'w' ? '1-0' : '0-1',
          termination: 'variant_win',
          winner: c,
          inCheck,
          threefoldClaimable: false,
          fiftyMoveClaimable: false,
        };
      }
    }
  }

  if (variant === 'three_check') {
    if (variantState.checksGiven.w >= 3) {
      return {
        status: 'completed', result: '1-0', termination: 'variant_win', winner: 'w',
        inCheck, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
    if (variantState.checksGiven.b >= 3) {
      return {
        status: 'completed', result: '0-1', termination: 'variant_win', winner: 'b',
        inCheck, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
  }

  if (variant === 'atomic' || variant === 'fog_of_war') {
    const wk = findKing(parsed.board, 'w');
    const bk = findKing(parsed.board, 'b');
    if (!bk && wk) {
      return {
        status: 'completed', result: '1-0', termination: 'variant_win', winner: 'w',
        inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
    if (!wk && bk) {
      return {
        status: 'completed', result: '0-1', termination: 'variant_win', winner: 'b',
        inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
  }

  if (variant === 'horde') {
    let whitePieces = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (parsed.board[r][c]?.color === 'w') whitePieces++;
      }
    }
    if (whitePieces === 0) {
      return {
        status: 'completed', result: '0-1', termination: 'variant_win', winner: 'b',
        inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
  }

  if (variant === 'racing_kings') {
    const wk = findKing(parsed.board, 'w');
    const bk = findKing(parsed.board, 'b');
    const wReached = wk?.r === 0;
    const bReached = bk?.r === 0;
    if (turn === 'w') {
      if (wReached && bReached) {
        return {
          status: 'completed', result: '1/2-1/2', termination: 'variant_draw', winner: null,
          inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
        };
      }
      if (wReached) {
        return {
          status: 'completed', result: '1-0', termination: 'variant_win', winner: 'w',
          inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
        };
      }
      if (bReached) {
        return {
          status: 'completed', result: '0-1', termination: 'variant_win', winner: 'b',
          inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
        };
      }
    } else if (bReached && !wReached) {
      return {
        status: 'completed', result: '0-1', termination: 'variant_win', winner: 'b',
        inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
  }

  if (variant === 'antichess') {
    let wCount = 0;
    let bCount = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = parsed.board[r][c];
        if (p?.color === 'w') wCount++;
        if (p?.color === 'b') bCount++;
      }
    }
    if (wCount === 0) {
      return {
        status: 'completed', result: '1-0', termination: 'variant_win', winner: 'w',
        inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
    if (bCount === 0) {
      return {
        status: 'completed', result: '0-1', termination: 'variant_win', winner: 'b',
        inCheck: false, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
  }

  const legalMoves = getLegalMoves(fen, variant, variantState);
  if (legalMoves.length === 0) {
    if (variant === 'antichess') {
      // Stalemated player wins in Antichess!
      return {
        status: 'completed',
        result: turn === 'w' ? '1-0' : '0-1',
        termination: 'variant_win',
        winner: turn,
        inCheck: false,
        threefoldClaimable: false,
        fiftyMoveClaimable: false,
      };
    }
    if (inCheck) {
      return {
        status: 'completed',
        result: prevColor === 'w' ? '1-0' : '0-1',
        termination: 'checkmate',
        winner: prevColor,
        inCheck: true,
        threefoldClaimable: false,
        fiftyMoveClaimable: false,
      };
    }
    return {
      status: 'completed',
      result: '1/2-1/2',
      termination: 'stalemate',
      winner: null,
      inCheck: false,
      threefoldClaimable: false,
      fiftyMoveClaimable: false,
    };
  }

  // Repetition check (3-fold claimable & online auto-draw, 5-fold FIDE mandatory)
  const norm = normalizeFenForRepetition(fen);
  let reps = 1;
  for (const prevFen of fenHistory) {
    if (normalizeFenForRepetition(prevFen) === norm) reps++;
  }
  if (reps >= 5) {
    return {
      status: 'completed', result: '1/2-1/2', termination: 'fivefold_repetition', winner: null,
      inCheck, threefoldClaimable: true, fiftyMoveClaimable: parsed.halfmove >= 100,
    };
  }
  if (reps >= 3) {
    // Online standard (Chess.com parity): auto-draw on threefold repetition
    return {
      status: 'completed', result: '1/2-1/2', termination: 'threefold_repetition', winner: null,
      inCheck, threefoldClaimable: true, fiftyMoveClaimable: parsed.halfmove >= 100,
    };
  }

  // 75-move automatic draw / 50-move draw
  if (parsed.halfmove >= 150) {
    return {
      status: 'completed', result: '1/2-1/2', termination: 'seventy_five_move_rule', winner: null,
      inCheck, threefoldClaimable: false, fiftyMoveClaimable: true,
    };
  }
  if (parsed.halfmove >= 100) {
    return {
      status: 'completed', result: '1/2-1/2', termination: 'fifty_move_rule', winner: null,
      inCheck, threefoldClaimable: false, fiftyMoveClaimable: true,
    };
  }

  // Insufficient material (standard, chess960, three_check, king_of_the_hill excluded for KotH since K can win)
  if (variant === 'standard' || variant === 'chess960') {
    if (isDeadInsufficientMaterial(parsed.board)) {
      return {
        status: 'completed', result: '1/2-1/2', termination: 'insufficient_material', winner: null,
        inCheck, threefoldClaimable: false, fiftyMoveClaimable: false,
      };
    }
  }

  return {
    status: 'active',
    result: '*',
    inCheck,
    threefoldClaimable: false,
    fiftyMoveClaimable: false,
  };
}

export function isDeadInsufficientMaterial(board: (BoardPiece | null)[][]): boolean {
  const minors: Array<{ color: PieceColor; type: PieceType; squareColor: number }> = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type === 'k') continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
      minors.push({ color: p.color, type: p.type, squareColor: (r + c) % 2 });
    }
  }
  if (minors.length === 0) return true; // K vs K
  if (minors.length === 1) return true; // K+B vs K or K+N vs K
  if (
    minors.length === 2 &&
    minors[0].type === 'b' &&
    minors[1].type === 'b' &&
    minors[0].color !== minors[1].color &&
    minors[0].squareColor === minors[1].squareColor
  ) {
    return true; // K+B vs K+B same color bishops
  }
  return false;
}

/**
 * Online / FIDE Timeout vs Insufficient Material check:
 * Returns true if `sideWithTime` has insufficient mating material to ever checkmate.
 */
export function hasInsufficientMaterialForTimeout(fen: string, sideWithTime: PieceColor): boolean {
  const { board } = parseFen(fen);
  const pieces: Array<{ type: PieceType; squareColor: number }> = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== sideWithTime || p.type === 'k') continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
      pieces.push({ type: p.type, squareColor: (r + c) % 2 });
    }
  }
  if (pieces.length === 0) return true; // bare king
  if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return true;
  if (pieces.every((p) => p.type === 'b') && new Set(pieces.map((p) => p.squareColor)).size === 1) {
    return true; // only same-color bishops
  }
  return false;
}

/**
 * Validate and apply a move (by UCI string or {from, to, promotion, drop}) authoritatively.
 */
export function applyMove(
  fen: string,
  moveInput: string | { from: string; to: string; promotion?: PieceType; drop?: PieceType },
  variant: ChessVariantId = 'standard',
  variantState?: VariantExtraState,
  fenHistory: string[] = []
): AppliedMoveResult | null {
  const state = variantState ? cloneVariantState(variantState) : createDefaultVariantState(variant);
  const legal = getLegalMoves(fen, variant, state);

  let chosen: VariantMove | undefined;
  if (typeof moveInput === 'string') {
    const trimmed = moveInput.trim();
    chosen = legal.find((m) => m.uci.toLowerCase() === trimmed.toLowerCase() || m.san === trimmed);
  } else if (moveInput.drop) {
    chosen = legal.find((m) => m.drop === moveInput.drop && m.to === moveInput.to);
  } else {
    const promo = moveInput.promotion;
    chosen = legal.find(
      (m) =>
        m.from === moveInput.from &&
        m.to === moveInput.to &&
        (!m.promotion || m.promotion === (promo ?? 'q'))
    );
  }

  if (!chosen) return null;

  // Standard fast path using chess.js for accurate SAN & castling/EP handling
  if (variant === 'standard' || variant === 'king_of_the_hill' || variant === 'three_check') {
    try {
      const chess = new Chess(fen);
      const made = chess.move({
        from: chosen.from,
        to: chosen.to,
        promotion: chosen.promotion,
      });
      if (made) {
        const nextFen = chess.fen();
        const nextState = cloneVariantState(state);
        if (variant === 'three_check' && chess.inCheck()) {
          nextState.checksGiven[chosen.color] = (nextState.checksGiven[chosen.color] || 0) + 1;
        }
        const statusRes = evaluatePositionStatus(nextFen, variant, nextState, [...fenHistory, fen]);
        return {
          fen: nextFen,
          move: { ...chosen, san: made.san },
          variantState: nextState,
          status: statusRes.status,
          result: statusRes.result,
          termination: statusRes.termination,
          winner: statusRes.winner,
          inCheck: statusRes.inCheck,
        };
      }
    } catch {
      // fallback below
    }
  }

  const parsed = parseFen(fen);
  const { nextParsed, nextVariantState } = applyRawMoveToBoard(parsed, chosen, variant, state);
  const nextFen = serializeFen(nextParsed);
  const statusRes = evaluatePositionStatus(nextFen, variant, nextVariantState, [...fenHistory, fen]);

  // Add + or # suffix to SAN when appropriate
  let san = chosen.san;
  if (statusRes.termination === 'checkmate' && !san.endsWith('#')) san += '#';
  else if (statusRes.inCheck && !san.endsWith('+') && !san.endsWith('#')) san += '+';

  return {
    fen: nextFen,
    move: { ...chosen, san },
    variantState: nextVariantState,
    status: statusRes.status,
    result: statusRes.result,
    termination: statusRes.termination,
    winner: statusRes.winner,
    inCheck: statusRes.inCheck,
  };
}

/**
 * Fog of War server-side visibility computation:
 * A player sees every square occupied by their own pieces plus every destination square
 * their pieces can legally move to (and pawn diagonal attack squares if occupied by enemy).
 */
export function getFogVisibleSquares(fen: string, viewerColor: PieceColor): string[] {
  const parsed = parseFen(fen);
  const visible = new Set<string>();
  const board = parsed.board;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== viewerColor) continue;
      visible.add(coordsToSquare(r, c));
    }
  }

  // Generate pseudo-legal moves for viewerColor regardless of whose turn it currently is
  const viewerParsed: ParsedFen = { ...parsed, turn: viewerColor };
  const moves = generatePseudoMoves(viewerParsed, 'fog_of_war');
  for (const m of moves) {
    if (m.to) visible.add(m.to);
  }

  // Also include 1-square pawn forward visibility if blocked by enemy (so player sees what blocks their pawn)
  const dir = viewerColor === 'w' ? -1 : 1;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== viewerColor || p.type !== 'p') continue;
      if (inBounds(r + dir, c)) visible.add(coordsToSquare(r + dir, c));
    }
  }

  return Array.from(visible);
}

/**
 * Mask a FEN for Fog of War so unseen enemy pieces are stripped BEFORE sending to the client.
 */
export function maskFenForFog(fen: string, viewerColor: PieceColor): { maskedFen: string; visibleSquares: string[] } {
  const visibleSquares = getFogVisibleSquares(fen, viewerColor);
  const visibleSet = new Set(visibleSquares);
  const parsed = parseFen(fen);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = coordsToSquare(r, c);
      if (!visibleSet.has(sq)) {
        const p = parsed.board[r][c];
        if (p && p.color !== viewerColor) {
          parsed.board[r][c] = null;
        }
      }
    }
  }

  return {
    maskedFen: serializeFen(parsed),
    visibleSquares,
  };
}

/**
 * Compute captured pieces and material balance relative to standard starting army.
 */
export function getCapturedAndMaterial(fen: string): {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  materialDiff: number; // positive = White ahead, negative = Black ahead
} {
  const { board } = parseFen(fen);
  const startCounts: Record<'p' | 'n' | 'b' | 'r' | 'q', number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const cur: Record<PieceColor, Record<'p' | 'n' | 'b' | 'r' | 'q', number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
  };
  let wScore = 0;
  let bScore = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type !== 'k') {
        cur[p.color][p.type]++;
      }
      if (p.color === 'w') wScore += PIECE_VALUES[p.type];
      else bScore += PIECE_VALUES[p.type];
    }
  }

  const order: Array<'q' | 'r' | 'b' | 'n' | 'p'> = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];

  for (const pt of order) {
    const missingBlack = Math.max(0, startCounts[pt] - cur.b[pt]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(pt);
    const missingWhite = Math.max(0, startCounts[pt] - cur.w[pt]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(pt);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    materialDiff: wScore - bScore,
  };
}

/**
 * Convert UCI PV array to SAN moves starting from a FEN.
 */
export function pvUciToSan(fen: string, pvUci: string[], maxMoves = 8): string[] {
  const out: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of pvUci.slice(0, maxMoves)) {
      if (uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? (uci[4] as PieceType) : undefined;
      const res = chess.move({ from, to, promotion });
      if (!res) break;
      out.push(res.san);
    }
  } catch {
    return pvUci.slice(0, maxMoves);
  }
  return out;
}

/**
 * Generate a standard PGN string from moves and game metadata.
 */
export function generatePgn(
  moves: ChessMoveRecord[],
  headers: {
    event?: string;
    white?: string;
    black?: string;
    result?: GameResult;
    date?: string;
    timeControl?: string;
    variant?: ChessVariantId;
    initialFen?: string;
    eco?: string;
    opening?: string;
  }
): string {
  const dateStr = headers.date ?? new Date().toISOString().slice(0, 10).replace(/-/g, '.');
  const lines = [
    `[Event "${headers.event ?? 'KapChess Game'}"]`,
    `[Site "KapsApp KapChess"]`,
    `[Date "${dateStr}"]`,
    `[White "${headers.white ?? 'White'}"]`,
    `[Black "${headers.black ?? 'Black'}"]`,
    `[Result "${headers.result ?? '*'}"]`,
  ];
  if (headers.timeControl) lines.push(`[TimeControl "${headers.timeControl}"]`);
  if (headers.variant && headers.variant !== 'standard') lines.push(`[Variant "${headers.variant}"]`);
  if (headers.initialFen && headers.initialFen !== STANDARD_START_FEN) {
    lines.push(`[SetUp "1"]`);
    lines.push(`[FEN "${headers.initialFen}"]`);
  }
  if (headers.eco) lines.push(`[ECO "${headers.eco}"]`);
  if (headers.opening) lines.push(`[Opening "${headers.opening}"]`);

  const moveTokens: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (i % 2 === 0) {
      moveTokens.push(`${Math.floor(i / 2) + 1}. ${m.san}`);
    } else {
      moveTokens.push(m.san);
    }
  }
  moveTokens.push(headers.result ?? '*');

  return `${lines.join('\n')}\n\n${moveTokens.join(' ')}`;
}

/**
 * Parse a PGN string into initialFen, moves, and headers.
 */
export function parsePgnToMoves(pgn: string): {
  valid: boolean;
  initialFen: string;
  moves: ChessMoveRecord[];
  headers: Record<string, string>;
  error?: string;
} {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const headers = chess.header();
    const initialFen = headers.FEN || STANDARD_START_FEN;
    const replay = new Chess(initialFen);
    const verboseHistory = chess.history({ verbose: true });
    const moves: ChessMoveRecord[] = [];

    for (let i = 0; i < verboseHistory.length; i++) {
      const h = verboseHistory[i];
      replay.move({ from: h.from, to: h.to, promotion: h.promotion });
      moves.push({
        ply: i + 1,
        uci: `${h.from}${h.to}${h.promotion || ''}`,
        san: h.san,
        from: h.from,
        to: h.to,
        piece: h.piece as PieceType,
        color: h.color as PieceColor,
        captured: h.captured as PieceType | undefined,
        promotion: h.promotion as PieceType | undefined,
        fen: replay.fen(),
        timestampMs: Date.now(),
      });
    }

    return {
      valid: true,
      initialFen,
      moves,
      headers: Object.fromEntries(
        Object.entries(headers).filter(([, v]) => typeof v === 'string') as Array<[string, string]>
      ),
    };
  } catch (err) {
    return {
      valid: false,
      initialFen: STANDARD_START_FEN,
      moves: [],
      headers: {},
      error: err instanceof Error ? err.message : 'Invalid PGN',
    };
  }
}

export function validateFenString(fen: string): { valid: boolean; error?: string } {
  try {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) return { valid: false, error: 'FEN must have at least 4 fields.' };
    const rows = parts[0].split('/');
    if (rows.length !== 8) return { valid: false, error: 'FEN board must have 8 ranks.' };
    for (const row of rows) {
      let count = 0;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') count += parseInt(ch, 10);
        else if ('pnbrqkPNBRQK'.includes(ch)) count += 1;
        else return { valid: false, error: `Invalid character '${ch}' in FEN.` };
      }
      if (count !== 8) return { valid: false, error: 'Each FEN rank must sum to 8 squares.' };
    }
    if (parts[1] !== 'w' && parts[1] !== 'b') return { valid: false, error: 'Active color must be w or b.' };
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid FEN' };
  }
}
