import React from 'react';
import type { BoardThemeId, PieceColor, PieceStyleId, PieceType } from '../../../games/kapchess/types';

export interface BoardThemePalette {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  coordLight: string;
  coordDark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  selected: string;
  premove: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemePalette> = {
  classic_green: {
    id: 'classic_green',
    name: 'Tournament Green',
    light: '#eeeed2',
    dark: '#769656',
    coordLight: '#769656',
    coordDark: '#eeeed2',
    lastMoveLight: '#f6f669',
    lastMoveDark: '#baca2b',
    selected: 'rgba(246, 246, 105, 0.72)',
    premove: 'rgba(239, 68, 68, 0.45)',
  },
  walnut: {
    id: 'walnut',
    name: 'Walnut Wood',
    light: '#f0d9b5',
    dark: '#b58863',
    coordLight: '#9c6e4b',
    coordDark: '#f0d9b5',
    lastMoveLight: '#f7ec74',
    lastMoveDark: '#dac34b',
    selected: 'rgba(247, 236, 116, 0.72)',
    premove: 'rgba(220, 38, 38, 0.45)',
  },
  slate: {
    id: 'slate',
    name: 'Slate Blue',
    light: '#dee3e6',
    dark: '#788fa6',
    coordLight: '#64798f',
    coordDark: '#dee3e6',
    lastMoveLight: '#cdd887',
    lastMoveDark: '#99b462',
    selected: 'rgba(56, 189, 248, 0.48)',
    premove: 'rgba(239, 68, 68, 0.45)',
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight Obsidian',
    light: '#94a3b8',
    dark: '#334155',
    coordLight: '#1e293b',
    coordDark: '#cbd5e1',
    lastMoveLight: '#60a5fa',
    lastMoveDark: '#2563eb',
    selected: 'rgba(96, 165, 250, 0.52)',
    premove: 'rgba(244, 63, 94, 0.5)',
  },
  sand: {
    id: 'sand',
    name: 'Warm Sandstone',
    light: '#f5ebd6',
    dark: '#c29b6d',
    coordLight: '#8c6b43',
    coordDark: '#f5ebd6',
    lastMoveLight: '#f4e06d',
    lastMoveDark: '#d6b647',
    selected: 'rgba(245, 158, 11, 0.48)',
    premove: 'rgba(220, 38, 38, 0.45)',
  },
  emerald: {
    id: 'emerald',
    name: 'Kaps Emerald',
    light: '#e6f4ee',
    dark: '#2f7d5b',
    coordLight: '#256348',
    coordDark: '#e6f4ee',
    lastMoveLight: '#bef264',
    lastMoveDark: '#65a30d',
    selected: 'rgba(132, 204, 22, 0.5)',
    premove: 'rgba(239, 68, 68, 0.45)',
  },
};

interface ChessPieceSvgProps {
  type: PieceType;
  color: PieceColor;
  style?: PieceStyleId;
  className?: string;
}

/**
 * Original vector chess pieces in 4 crisp styles (neo, classic, wood, minimal).
 * Crafted for high contrast on all board themes at both thumbnail and full-board sizes.
 */
export const ChessPieceSvg: React.FC<ChessPieceSvgProps> = ({
  type,
  color,
  style = 'neo',
  className = 'w-full h-full',
}) => {
  const isWhite = color === 'w';

  const palette = (() => {
    if (style === 'wood') {
      return isWhite
        ? { fill: '#fdf3dc', accent: '#e5cc99', stroke: '#4a3219', detail: '#6e4c28' }
        : { fill: '#5b371b', accent: '#3d220e', stroke: '#1c0f06', detail: '#c99b66' };
    }
    if (style === 'classic') {
      return isWhite
        ? { fill: '#ffffff', accent: '#e2e8f0', stroke: '#111827', detail: '#334155' }
        : { fill: '#1f2937', accent: '#111827', stroke: '#030712', detail: '#e2e8f0' };
    }
    if (style === 'minimal') {
      return isWhite
        ? { fill: '#f8fafc', accent: '#cbd5e1', stroke: '#0f172a', detail: '#0f172a' }
        : { fill: '#0f172a', accent: '#334155', stroke: '#020617', detail: '#f8fafc' };
    }
    // neo (default)
    return isWhite
      ? { fill: '#ffffff', accent: '#dde6ef', stroke: '#1e293b', detail: '#475569' }
      : { fill: '#27272a', accent: '#18181b', stroke: '#09090b', detail: '#d4d4d8' };
  })();

  const sw = style === 'minimal' ? 2.1 : 1.7;

  return (
    <svg
      viewBox="0 0 45 45"
      className={className}
      aria-hidden="true"
      style={{ filter: 'drop-shadow(0 1.5px 1.2px rgba(0,0,0,0.28))' }}
    >
      {type === 'p' && (
        <g stroke={palette.stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="13.5" r="5" fill={palette.fill} />
          <path d="M17.5 22c0-2.6 2.2-4.5 5-4.5s5 1.9 5 4.5c0 1.4-.6 2.6-1.5 3.4 2.8 1.5 5 5.2 5.5 10.6H13.5c.5-5.4 2.7-9.1 5.5-10.6-.9-.8-1.5-2-1.5-3.4z" fill={palette.fill} />
          <rect x="11.5" y="36" width="22" height="3.5" rx="1.5" fill={palette.accent} />
        </g>
      )}

      {type === 'r' && (
        <g stroke={palette.stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 10h4.5v3.5h4.5V10h5v3.5h4.5V10H34v7l-3 2.5H14L11 17v-7z" fill={palette.fill} />
          <path d="M14 19.5h17l1.5 12.5h-20L14 19.5z" fill={palette.fill} />
          <rect x="10.5" y="32" width="24" height="3.5" rx="1" fill={palette.accent} />
          <rect x="9" y="35.5" width="27" height="4" rx="1.5" fill={palette.fill} />
          <line x1="14" y1="19.5" x2="31" y2="19.5" stroke={palette.detail} strokeWidth="1.2" />
        </g>
      )}

      {type === 'n' && (
        <g stroke={palette.stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M14 35.5c.5-7 3.5-10.5 6.5-13-2.5.4-4.5 1.8-6.5 3-1.5.9-3.6-.3-3.2-2.2.6-2.8 2.8-6.2 5.2-8.8L14.5 9.5l4.2 1.8c2-.8 4.4-.9 6.8-.3 5.2 1.3 8.5 6.6 8.5 14.5 0 4.2-.8 7.5-1.5 10H14z"
            fill={palette.fill}
          />
          <circle cx="18.2" cy="15.5" r="1.3" fill={palette.detail} stroke="none" />
          <path d="M24.5 13.5c3.2 2 5 6.2 5 12.5" fill="none" stroke={palette.detail} strokeWidth="1.3" />
          <rect x="10.5" y="35.5" width="24" height="4" rx="1.5" fill={palette.accent} />
        </g>
      )}

      {type === 'b' && (
        <g stroke={palette.stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="8.5" r="2.6" fill={palette.accent} />
          <path
            d="M22.5 11.5c-5.2 2.4-8 7.5-7 13.5.6 3.2 2.4 5.5 3.5 7h7c1.1-1.5 2.9-3.8 3.5-7 1-6-1.8-11.1-7-13.5z"
            fill={palette.fill}
          />
          <path d="M18.5 20.5l8-4.5" stroke={palette.detail} strokeWidth="1.5" />
          <path d="M22.5 16v7" stroke={palette.detail} strokeWidth="1.4" />
          <path d="M19 19.5h7" stroke={palette.detail} strokeWidth="1.4" />
          <path d="M11 36.5c3.5-2.2 7.5-2.8 11.5-2.8s8 .6 11.5 2.8l-1.5 3H12.5l-1.5-3z" fill={palette.accent} />
        </g>
      )}

      {type === 'q' && (
        <g stroke={palette.stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="14" r="2.2" fill={palette.accent} />
          <circle cx="15" cy="10.5" r="2.2" fill={palette.accent} />
          <circle cx="22.5" cy="9" r="2.4" fill={palette.accent} />
          <circle cx="30" cy="10.5" r="2.2" fill={palette.accent} />
          <circle cx="37" cy="14" r="2.2" fill={palette.accent} />
          <path
            d="M9 16.5l4.2 15.5h18.6L36 16.5l-6.2 8.2L29.5 13l-4.8 10.5L22.5 11.8l-2.2 11.7L15.5 13l-.3 11.7L9 16.5z"
            fill={palette.fill}
          />
          <rect x="11.5" y="32" width="22" height="3.5" rx="1.2" fill={palette.accent} />
          <rect x="10" y="35.5" width="25" height="4" rx="1.5" fill={palette.fill} />
        </g>
      )}

      {type === 'k' && (
        <g stroke={palette.stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 6v7.5M19 9.2h7" stroke={palette.stroke} strokeWidth="2.3" />
          <path
            d="M22.5 14.5c-4.5-2.5-11.5-.8-11.5 6.2 0 4.8 3.2 8.2 5 11.3h13c1.8-3.1 5-6.5 5-11.3 0-7-7-8.7-11.5-6.2z"
            fill={palette.fill}
          />
          <path d="M22.5 15.5v16" stroke={palette.detail} strokeWidth="1.4" />
          <rect x="12" y="32" width="21" height="3.5" rx="1.2" fill={palette.accent} />
          <rect x="10.5" y="35.5" width="24" height="4" rx="1.5" fill={palette.fill} />
        </g>
      )}
    </svg>
  );
};

interface EmblemBadgeProps {
  emblem: 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'crown' | 'spark' | 'shield' | 'flame' | 'trophy' | 'star' | 'target' | 'bolt' | 'book';
  accentColor: string;
  size?: number;
}

/**
 * Original geometric SVG emblem for KapChess bots and achievements.
 */
export const KapChessEmblemSvg: React.FC<EmblemBadgeProps> = ({
  emblem,
  accentColor,
  size = 40,
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="40" height="40" rx="10" fill={accentColor} fillOpacity="0.16" stroke={accentColor} strokeWidth="1.8" />
      {emblem === 'crown' && (
        <path d="M11 30h22l2-13-7 5-6-8-6 8-7-5 2 13z" fill={accentColor} />
      )}
      {emblem === 'flame' && (
        <path d="M22 10c4 5 8 8.5 8 14a8 8 0 1 1-16 0c0-3.2 1.8-6.4 4-8.5-.2 2.4.8 3.8 2 4.5-1-3.5.3-7.2 2-10z" fill={accentColor} />
      )}
      {emblem === 'shield' && (
        <path d="M22 10l10 4v7c0 6.5-4.3 11.4-10 13-5.7-1.6-10-6.5-10-13v-7l10-4z" fill={accentColor} />
      )}
      {emblem === 'spark' && (
        <path d="M22 9l3.2 9.8L35 22l-9.8 3.2L22 35l-3.2-9.8L9 22l9.8-3.2L22 9z" fill={accentColor} />
      )}
      {emblem === 'trophy' && (
        <path d="M14 12h16v6a8 8 0 0 1-16 0v-6zm6 15h4v4h-4v-4zm-4 4h12v3H16v-3z" fill={accentColor} />
      )}
      {emblem === 'star' && (
        <path d="M22 10l3.5 7.4 8.1 1.1-5.9 5.7 1.4 8.1L22 28.5 14.9 32.3l1.4-8.1-5.9-5.7 8.1-1.1L22 10z" fill={accentColor} />
      )}
      {emblem === 'target' && (
        <g fill="none" stroke={accentColor} strokeWidth="2.4">
          <circle cx="22" cy="22" r="10" />
          <circle cx="22" cy="22" r="5.5" />
          <circle cx="22" cy="22" r="2" fill={accentColor} />
        </g>
      )}
      {emblem === 'bolt' && (
        <path d="M24 9L13 24h8l-1 11 11-15h-8l1-11z" fill={accentColor} />
      )}
      {emblem === 'book' && (
        <path d="M12 13h9c1.5 0 2.5 1 2.5 2.5V32c-1.2-1-2.5-1.5-4-1.5H12V13zm20 0h-7c-1.5 0-2.5 1-2.5 2.5V32c1.2-1 2.5-1.5 4-1.5H32V13z" fill={accentColor} />
      )}
      {(emblem === 'pawn' || emblem === 'knight' || emblem === 'bishop' || emblem === 'rook' || emblem === 'queen') && (
        <g transform="translate(6, 6) scale(0.71)">
          <ChessPieceSvg
            type={
              emblem === 'pawn'
                ? 'p'
                : emblem === 'knight'
                  ? 'n'
                  : emblem === 'bishop'
                    ? 'b'
                    : emblem === 'rook'
                      ? 'r'
                      : 'q'
            }
            color="w"
            style="minimal"
          />
        </g>
      )}
    </svg>
  );
};
