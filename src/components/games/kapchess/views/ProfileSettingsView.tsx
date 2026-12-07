import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  Bookmark,
  Copy,
  Pause,
  Play,
  Settings,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  CHESS_VARIANTS,
  type BoardThemeId,
  type Glicko2Rating,
  type KapChessAchievement,
  type KapChessGameState,
  type KapChessSettings,
  type PieceStyleId,
  type RatingCategory,
} from '../../../../games/kapchess/types';
import { BOARD_THEMES, ChessPieceSvg, KapChessEmblemSvg } from '../ChessPieceSvg';
import { ChessBoard } from '../ChessBoard';

export interface ArchivedGameItem extends KapChessGameState {
  bookmark?: { collectionName: string; notes: string } | null;
}

export interface PlayerProfileData {
  user: { id: number; username: string; avatar: string | null; online: boolean };
  ratings: Record<RatingCategory, Glicko2Rating>;
  ratingHistory: Array<{ category: string; rating: number; delta: number; createdAt: number }>;
  insights: {
    totalCompletedGames: number;
    whiteWinRate: number;
    blackWinRate: number;
    whiteGames: number;
    blackGames: number;
    topOpenings: Array<{ eco: string; name: string; games: number; wins: number; draws: number; losses: number }>;
  };
  achievements: Array<{ id: string; unlockedAt: number }>;
}

interface ProfileSettingsViewProps {
  initialTab: 'archive' | 'profile' | 'settings';
  currentUser: { id: number; username: string };
  profileUsername: string;
  settings: KapChessSettings;
  achievements: KapChessAchievement[];
  onFetchArchive: (filters: { q: string; variant: string; mode: string }) => Promise<ArchivedGameItem[]>;
  onToggleBookmark: (gameId: string, remove: boolean, collectionName?: string) => Promise<void>;
  onFetchProfile: (username: string) => Promise<PlayerProfileData | null>;
  onSaveSettings: (next: KapChessSettings) => Promise<void>;
  onOpenReview: (game: KapChessGameState) => void;
  onOpenAnalysis: (game: KapChessGameState) => void;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  initialTab,
  currentUser,
  profileUsername,
  settings,
  achievements,
  onFetchArchive,
  onToggleBookmark,
  onFetchProfile,
  onSaveSettings,
  onOpenReview,
  onOpenAnalysis,
}) => {
  const [tab, setTab] = useState<'archive' | 'profile' | 'settings'>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Archive state
  const [games, setGames] = useState<ArchivedGameItem[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [variantFilter, setVariantFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState('all');
  const [selectedGame, setSelectedGame] = useState<ArchivedGameItem | null>(null);
  const [replayPly, setReplayPly] = useState<number>(0);
  const [autoplay, setAutoplay] = useState<boolean>(false);

  // Profile state
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [chartCategory, setChartCategory] = useState<RatingCategory>('blitz');

  useEffect(() => {
    if (tab === 'archive') {
      onFetchArchive({ q: searchQ, variant: variantFilter, mode: modeFilter }).then((list) => {
        setGames(list);
        if (!selectedGame && list[0]) {
          setSelectedGame(list[0]);
          setReplayPly(list[0].moves.length - 1);
        }
      });
    } else if (tab === 'profile') {
      onFetchProfile(profileUsername || currentUser.username).then(setProfile);
    }
  }, [tab, searchQ, variantFilter, modeFilter, profileUsername]);

  // Archive autoplay loop
  useEffect(() => {
    if (!autoplay || !selectedGame) return;
    const id = setInterval(() => {
      setReplayPly((p) => {
        if (p >= selectedGame.moves.length - 1) {
          setAutoplay(false);
          return p;
        }
        return p + 1;
      });
    }, 650);
    return () => clearInterval(id);
  }, [autoplay, selectedGame?.id]);

  const replayFen = useMemo(() => {
    if (!selectedGame) return '';
    if (replayPly < 0 || selectedGame.moves.length === 0) return selectedGame.initialFen;
    return selectedGame.moves[Math.min(replayPly, selectedGame.moves.length - 1)]?.fen ?? selectedGame.fen;
  }, [selectedGame, replayPly]);

  const chartPoints = useMemo(() => {
    if (!profile) return [];
    return profile.ratingHistory.filter((h) => h.category === chartCategory);
  }, [profile, chartCategory]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {([
          ['archive', 'Game Archive', Archive],
          ['profile', 'Profile, Insights & Achievements', BarChart3],
          ['settings', 'Settings & Engine License', Settings],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
              tab === id
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* ---------------- GAME ARCHIVE ---------------- */}
      {tab === 'archive' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_minmax(0,440px)] gap-5">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search opponent, opening, ECO..."
                className="flex-1 min-w-[160px] px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
              />
              <select
                value={variantFilter}
                onChange={(e) => setVariantFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                <option value="all">All Variants</option>
                {CHESS_VARIANTS.map((v) => (
                  <option key={v.id} value={v.id}>{v.shortName}</option>
                ))}
              </select>
              <select
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                <option value="all">All Modes</option>
                <option value="online">Online</option>
                <option value="computer">Computer</option>
                <option value="daily">Daily</option>
                <option value="tournament">Tournament</option>
              </select>
            </div>

            {games.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No archived games match these filters yet. Play an online or computer game to populate your archive!
              </p>
            ) : (
              <div className="space-y-1.5 max-h-[460px] overflow-y-auto">
                {games.map((g) => {
                  const selected = selectedGame?.id === g.id;
                  return (
                    <div
                      key={g.id}
                      onClick={() => {
                        setSelectedGame(g);
                        setReplayPly(g.moves.length - 1);
                        setAutoplay(false);
                      }}
                      className={`p-3 rounded-lg border cursor-pointer transition flex items-center justify-between gap-2 ${
                        selected
                          ? 'bg-emerald-500/10 border-emerald-500'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-transparent hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {g.white.username} ({g.white.rating}) vs {g.black.username} ({g.black.rating})
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {g.timeControl.label} · {g.variant} · {g.openingEco} {g.openingName} · {g.moves.length} plies
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {g.result}
                        </span>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await onToggleBookmark(g.id, Boolean(g.bookmark));
                            const refreshed = await onFetchArchive({ q: searchQ, variant: variantFilter, mode: modeFilter });
                            setGames(refreshed);
                          }}
                          className={`p-1 rounded ${g.bookmark ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'}`}
                          title={g.bookmark ? 'Remove bookmark' : 'Bookmark game'}
                        >
                          <Bookmark className="w-3.5 h-3.5" fill={g.bookmark ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Interactive Replay Inspector */}
          {selectedGame && (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 h-fit">
              <ChessBoard
                fen={replayFen}
                interactive={false}
                boardTheme={settings.boardTheme}
                pieceStyle={settings.pieceStyle}
                showCoordinates={settings.showCoordinates}
                lastMove={
                  replayPly >= 0 && selectedGame.moves[replayPly]
                    ? { from: selectedGame.moves[replayPly].from, to: selectedGame.moves[replayPly].to }
                    : null
                }
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  Ply {Math.max(0, replayPly + 1)} / {selectedGame.moves.length}
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setReplayPly(-1)} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">|‹</button>
                  <button type="button" onClick={() => setReplayPly((p) => Math.max(-1, p - 1))} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">‹</button>
                  <button
                    type="button"
                    onClick={() => {
                      if (replayPly >= selectedGame.moves.length - 1) setReplayPly(-1);
                      setAutoplay((a) => !a);
                    }}
                    className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                  >
                    {autoplay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
                  <button type="button" onClick={() => setReplayPly((p) => Math.min(selectedGame.moves.length - 1, p + 1))} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">›</button>
                  <button type="button" onClick={() => setReplayPly(selectedGame.moves.length - 1)} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-bold">›|</button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenReview(selectedGame)}
                  className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Game Review
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAnalysis(selectedGame)}
                  className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold whitespace-nowrap"
                >
                  Analyze
                </button>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(selectedGame.pgn || '')}
                  className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" /> PGN
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------- PROFILE, STATISTICS & ACHIEVEMENTS ---------------- */}
      {tab === 'profile' && profile && (
        <div className="space-y-4">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{profile.user.username}</h2>
                <p className="text-xs text-slate-500">
                  {profile.user.online ? 'Online now' : 'Offline'} · {profile.insights.totalCompletedGames} completed games on KapChess
                </p>
              </div>
            </div>

            {/* All 8 Glicko-2 Rating Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(['bullet', 'blitz', 'rapid', 'classical', 'daily', 'chess960', 'variants', 'puzzles'] as RatingCategory[]).map((cat) => {
                const r = profile.ratings[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setChartCategory(cat)}
                    className={`p-3 rounded-xl border text-left transition ${
                      chartCategory === cat
                        ? 'bg-emerald-500/10 border-emerald-500'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{cat}</p>
                    <p className="text-xl font-mono font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {r.rating}{r.provisional ? '?' : ''}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Peak {r.peakRating} · {r.wins}W-{r.draws}D-{r.losses}L
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Rating History Chart */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 dark:text-slate-200 capitalize">{chartCategory} Rating History</span>
                <span className="font-mono text-slate-500 tabular-nums">{chartPoints.length} rated updates</span>
              </div>
              {chartPoints.length < 2 ? (
                <p className="text-xs text-slate-500 py-5 text-center">
                  Play at least 2 rated {chartCategory} games to plot your Glicko-2 rating curve.
                </p>
              ) : (
                <svg viewBox="0 0 360 90" className="w-full h-24">
                  {(() => {
                    const vals = chartPoints.map((p) => p.rating);
                    const min = Math.min(...vals) - 20;
                    const max = Math.max(...vals) + 20;
                    const range = Math.max(1, max - min);
                    const pts = chartPoints
                      .map((p, idx) => {
                        const x = (idx / (chartPoints.length - 1)) * 340 + 10;
                        const y = 80 - ((p.rating - min) / range) * 70;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    return <polyline fill="none" stroke="#10b981" strokeWidth="2.2" points={pts} />;
                  })()}
                </svg>
              )}
            </div>

            {/* Insights: Color & Opening Performance */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Color Win Rates</h4>
                <div className="text-xs flex justify-between">
                  <span>White ({profile.insights.whiteGames} games)</span>
                  <span className="font-mono font-bold tabular-nums">{profile.insights.whiteWinRate}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div className="h-full bg-emerald-500" style={{ width: `${profile.insights.whiteWinRate}%` }} />
                </div>
                <div className="text-xs flex justify-between pt-1">
                  <span>Black ({profile.insights.blackGames} games)</span>
                  <span className="font-mono font-bold tabular-nums">{profile.insights.blackWinRate}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div className="h-full bg-sky-500" style={{ width: `${profile.insights.blackWinRate}%` }} />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Top Openings Played</h4>
                {profile.insights.topOpenings.length === 0 ? (
                  <p className="text-xs text-slate-500">Complete games to build your opening statistics.</p>
                ) : (
                  <div className="space-y-1 text-xs">
                    {profile.insights.topOpenings.slice(0, 5).map((o) => (
                      <div key={o.name} className="flex items-center justify-between gap-2">
                        <span className="truncate text-slate-800 dark:text-slate-200">
                          <span className="font-mono text-emerald-600 mr-1">{o.eco}</span>
                          {o.name}
                        </span>
                        <span className="font-mono text-slate-500 shrink-0 tabular-nums">
                          {o.wins}W-{o.draws}D-{o.losses}L
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Achievements Showcase */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-500" /> KapChess Achievements ({achievements.filter((a) => a.unlockedAt).length}/{achievements.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {achievements.map((a) => {
                const unlocked = Boolean(a.unlockedAt);
                return (
                  <div
                    key={a.id}
                    className={`p-3 rounded-xl border flex items-center gap-3 ${
                      unlocked
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-60'
                    }`}
                  >
                    <KapChessEmblemSvg emblem={a.icon} accentColor={unlocked ? '#10b981' : '#64748b'} size={38} />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{a.title}</p>
                      <p className="text-[11px] text-slate-500 line-clamp-2">{a.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- SETTINGS & ENGINE LICENSE ---------------- */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Board & Piece Appearance</h3>

            <div>
              <p className="text-xs font-semibold text-slate-500 mb-2">Board Theme</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map((id) => {
                  const t = BOARD_THEMES[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSaveSettings({ ...settings, boardTheme: id })}
                      className={`p-2 rounded-lg border text-left flex items-center gap-2 ${
                        settings.boardTheme === id ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="w-6 h-6 rounded overflow-hidden grid grid-cols-2 shrink-0">
                        <div style={{ backgroundColor: t.light }} />
                        <div style={{ backgroundColor: t.dark }} />
                        <div style={{ backgroundColor: t.dark }} />
                        <div style={{ backgroundColor: t.light }} />
                      </div>
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-500 mb-2">Piece Style</p>
              <div className="grid grid-cols-4 gap-2">
                {(['neo', 'classic', 'wood', 'minimal'] as PieceStyleId[]).map((ps) => (
                  <button
                    key={ps}
                    type="button"
                    onClick={() => onSaveSettings({ ...settings, pieceStyle: ps })}
                    className={`p-2 rounded-lg border flex flex-col items-center gap-1 ${
                      settings.pieceStyle === ps ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="w-9 h-9">
                      <ChessPieceSvg type="n" color="w" style={ps} />
                    </div>
                    <span className="text-[11px] font-semibold capitalize">{ps}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              {([
                ['soundEnabled', 'Move & alert sound effects'],
                ['showCoordinates', 'Show board coordinates (a–h, 1–8)'],
                ['highlightLegalMoves', 'Show legal move indicators'],
                ['highlightLastMove', 'Highlight last played move'],
                ['enablePremoves', 'Enable premoves in live games'],
                ['autoQueen', 'Auto-promote pawns to Queen'],
                ['showCapturedMaterial', 'Show captured pieces & material balance'],
                ['view3D', '3D board perspective tilt (2D fallback supported)'],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[key])}
                    onChange={(e) => onSaveSettings({ ...settings, [key]: e.target.checked })}
                    className="accent-emerald-600 w-4 h-4"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Audio & Engine Defaults</h3>
              <label className="block text-xs text-slate-600 dark:text-slate-300">
                Sound Volume ({Math.round(settings.soundVolume * 100)}%)
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.soundVolume}
                  onChange={(e) => onSaveSettings({ ...settings, soundVolume: Number(e.target.value) })}
                  className="w-full accent-emerald-600 mt-1"
                />
              </label>
              <label className="block text-xs text-slate-600 dark:text-slate-300">
                Default Analysis Depth ({settings.engineDepth} plies)
                <input
                  type="range"
                  min={10}
                  max={22}
                  value={settings.engineDepth}
                  onChange={(e) => onSaveSettings({ ...settings, engineDepth: Number(e.target.value) })}
                  className="w-full accent-emerald-600 mt-1"
                />
              </label>
            </div>

            {/* GPL-3.0 Attribution & Engine Transparency Notice */}
            <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Engine Attribution & Open-Source Notice</h3>
              <p>
                KapChess integrates <strong>Stockfish 19 NNUE</strong> (single-threaded WASM build via{' '}
                <code>stockfish@19.0.1</code>) executing locally in an isolated browser Web Worker via UCI.
              </p>
              <p>
                Stockfish is licensed under the <strong>GNU General Public License v3.0 (GPL-3.0)</strong>. The complete license text
                and source attribution are distributed at <code>/engines/stockfish/Copying.txt</code> and{' '}
                <code>/engines/stockfish/NOTICE.txt</code>.
              </p>
              <p>
                Upstream source code:{' '}
                <a
                  href="https://github.com/official-stockfish/Stockfish"
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-600 dark:text-emerald-400 underline"
                >
                  official-stockfish/Stockfish
                </a>{' '}
                ·{' '}
                <a
                  href="https://github.com/nmrugg/stockfish.js"
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-600 dark:text-emerald-400 underline"
                >
                  nmrugg/stockfish.js
                </a>
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
