import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  Archive,
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Compass,
  Cpu,
  Crown,
  Eye,
  GraduationCap,
  Home,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import {
  DEFAULT_KAPCHESS_SETTINGS,
  type ChessMoveRecord,
  type ChessVariantId,
  type GameResult,
  type GameTermination,
  type Glicko2Rating,
  type KapChessAchievement,
  type KapChessGameState,
  type KapChessSection,
  type KapChessSettings,
  type PieceColor,
  type RatingCategory,
  type VariantExtraState,
} from '../../../games/kapchess/types';
import { StockfishWorkerEngine } from '../../../games/kapchess/engine';
import { kapChessAudio } from '../../../games/kapchess/audio';
import { getDailyPuzzle } from '../../../games/kapchess/puzzles';
import { kapChessApiFetch } from '../../../games/kapchess/api';
import { KapChessEmblemSvg } from './ChessPieceSvg';
import { PlayOnlineView, type OpenChallengeItem } from './views/PlayOnlineView';
import { ComputerView } from './views/ComputerView';
import { PuzzlesView } from './views/PuzzlesView';
import { LearnView, type RepertoireLine } from './views/LearnView';
import { AnalysisReviewView, type SavedStudy } from './views/AnalysisReviewView';
import { CommunityView, type ClubItem, type LeaderboardEntry, type TournamentItem } from './views/CommunityView';
import { ProfileSettingsView, type ArchivedGameItem, type PlayerProfileData } from './views/ProfileSettingsView';

export interface KapChessAppProps {
  socket: Socket | null;
  currentUser: { id: number; username: string; avatar?: string | null; is_admin?: number };
  initialRoomCode?: string | null;
  onExit: () => void;
}

interface BootstrapResponse {
  user: { id: number; username: string };
  ratings: Record<RatingCategory, Glicko2Rating>;
  settings: KapChessSettings;
  league: { division: string; points: number; weekKey: string };
  botWins: Record<string, number>;
  puzzleStats: {
    rushBest3m: number;
    rushBest5m: number;
    rushBestSurvival: number;
    battleWins: number;
    battleLosses: number;
    solvedIds: string[];
    failedIds: string[];
  };
  academyProgress: Array<{ lessonId: string; completed: boolean; stepsCompleted: number; reviewDueAt: number }>;
  activeLiveGames: KapChessGameState[];
  dailyGames: KapChessGameState[];
  liveWatchGames: KapChessGameState[];
  openChallenges: OpenChallengeItem[];
  friends: Array<{ id: number; username: string; avatar: string | null; online: boolean }>;
  achievements: KapChessAchievement[];
  queueCount: number;
}

export const KapChessApp: React.FC<KapChessAppProps> = ({
  socket,
  currentUser,
  initialRoomCode,
  onExit,
}) => {
  const [section, setSection] = useState<KapChessSection>('home');
  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const bootstrapRequest = useRef(0);
  const [settings, setSettings] = useState<KapChessSettings>(DEFAULT_KAPCHESS_SETTINGS);
  const [activeGame, setActiveGame] = useState<KapChessGameState | null>(null);
  const inLobby = useRef(false);
  const activeGameRef = useRef(activeGame);
  activeGameRef.current = activeGame;
  const [isQueued, setIsQueued] = useState<boolean>(false);
  const [queueCount, setQueueCount] = useState<number>(0);

  // Cross-section handoff state
  const [reviewGame, setReviewGame] = useState<KapChessGameState | null>(null);
  const [analysisFen, setAnalysisFen] = useState<string | undefined>(undefined);
  const [computerBotId, setComputerBotId] = useState<string | undefined>(undefined);
  const [computerInitFen, setComputerInitFen] = useState<string | undefined>(undefined);
  const [profileUsername, setProfileUsername] = useState<string>(currentUser.username);
  const [repertoires, setRepertoires] = useState<RepertoireLine[]>([]);
  const [studies, setStudies] = useState<SavedStudy[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Shared Stockfish 19 WASM Web Worker engine (terminated cleanly on unmount!)
  const engineRef = useRef<StockfishWorkerEngine | null>(null);
  if (!engineRef.current && typeof window !== 'undefined') {
    engineRef.current = new StockfishWorkerEngine();
  }

  useEffect(() => {
    return () => {
      engineRef.current?.terminate();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    kapChessAudio.configure(settings.soundEnabled, settings.soundVolume);
  }, [settings.soundEnabled, settings.soundVolume]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  const apiFetch = kapChessApiFetch;

  const refreshBootstrap = useCallback(async () => {
    const request = ++bootstrapRequest.current;
    try {
      const data: BootstrapResponse = await apiFetch('/api/kapchess/bootstrap');
      if (request !== bootstrapRequest.current) return;
      if (!data?.ratings?.rapid || !data.ratings.blitz || !data.ratings.bullet || !data.ratings.puzzles || !data.settings || !data.league || !data.puzzleStats || !Array.isArray(data.activeLiveGames)) {
        throw new Error('KapChess returned an invalid startup response. Please retry.');
      }
      setBootstrap(data);
      setBootstrapError(null);
      setSettings(data.settings);
      setQueueCount(data.queueCount);
      if (!inLobby.current && !activeGameRef.current && data.activeLiveGames.length > 0) {
        const g = data.activeLiveGames[0];
        activeGameRef.current = g;
        setActiveGame(g);
        if (socket?.connected) socket.emit('kapchess:join_game', { gameId: g.id });
      }
    } catch (err) {
      if (request === bootstrapRequest.current) {
        setBootstrapError(err instanceof Error ? err.message : 'Failed to connect to KapChess.');
      }
    } finally {
      if (request === bootstrapRequest.current) setLoading(false);
    }
  }, [socket]);

  const refreshLibrary = useCallback(() => {
    apiFetch('/api/kapchess/repertoires').then((d) => setRepertoires(d.repertoires ?? [])).catch(() => {});
    apiFetch('/api/kapchess/studies').then((d) => setStudies(d.studies ?? [])).catch(() => {});
  }, []);

  const retryBootstrap = useCallback(() => {
    setLoading(true);
    refreshBootstrap();
    refreshLibrary();
  }, [refreshBootstrap, refreshLibrary]);

  useEffect(() => {
    retryBootstrap();
    const onConnect = () => {
      refreshBootstrap();
      refreshLibrary();
      if (activeGameRef.current?.status === 'active') socket?.emit('kapchess:join_game', { gameId: activeGameRef.current.id });
    };
    socket?.on('connect', onConnect);
    return () => {
      ++bootstrapRequest.current;
      socket?.off('connect', onConnect);
    };
  }, [socket, retryBootstrap, refreshBootstrap, refreshLibrary]);

  // Opening a link should never accept a rated game without a deliberate click.
  useEffect(()=>{
    if(!initialRoomCode)return;
    setSection('play');
    if(initialRoomCode.startsWith('kc_'))socket?.emit('kapchess:join_game',{gameId:initialRoomCode});
    if(initialRoomCode.startsWith('ch_'))void refreshBootstrap();
  },[initialRoomCode,socket,refreshBootstrap]);

  const [queueLabel,setQueueLabel]=useState('');
  useEffect(()=>{
    if(!socket)return;
    const disconnected=()=>{setIsQueued(false);showToast('Bağlantı kesildi. Bağlanınca tekrar rakip ara.')};
    const error=(d:{message:string})=>{setIsQueued(false);showToast(d.message)};
    let timer: ReturnType<typeof setTimeout>;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (!activeGameRef.current) void refreshBootstrap() }, 150);
    };
    const label=(d:{timeControl:{label:string};rated:boolean;variant:string})=>setQueueLabel(d.timeControl.label+' · '+(d.rated?'Dereceli':'Dostluk')+' · '+(d.variant==='standard'?'Standart':d.variant));
    socket.on('disconnect',disconnected);
    socket.on('kapchess:error',error);
    socket.on('kapchess:lobby_changed',changed);
    socket.on('kapchess:queued',label);
    return ()=>{
      socket.off('disconnect',disconnected);
      socket.off('kapchess:error',error);
      clearTimeout(timer);
      socket.off('kapchess:lobby_changed',changed);
      socket.off('kapchess:queued',label);
      if(socket.connected)socket.emit('kapchess:queue_leave');
    }
  },[socket,refreshBootstrap,showToast]);
  // Real-time Socket.IO event wiring
  useEffect(() => {
    if (!socket) return;

    const onQueued = (d: { queueSize: number }) => {
      setIsQueued(true);
      setQueueCount(d.queueSize);
    };
    const onQueueLeft = () => setIsQueued(false);
    const onQueueStatus = (d: { totalQueued: number }) => setQueueCount(d.totalQueued);
    const onMatchFound = (game: KapChessGameState) => {
      setIsQueued(false);
      setActiveGame(game);
      setSection('play');
      kapChessAudio.play('game_start');
      showToast(`Maç başladı · ${game.white.username} vs ${game.black.username}`);
    };
    const onGameState = (game: KapChessGameState) => {
      setActiveGame((prev) => {
        if (prev && prev.id === game.id && game.moves.length > prev.moves.length) {
          const last = game.moves[game.moves.length - 1];
          if (last?.san?.includes('+') || last?.san?.includes('#')) kapChessAudio.play('check');
          else if (last?.captured) kapChessAudio.play('capture');
          else kapChessAudio.play('move');
        }
        return !prev || prev.id === game.id ? game : prev;
      });
      if (game.status !== 'active') {
        kapChessAudio.play('game_end');
        refreshBootstrap();
      }
    };
    const onChat = (d: { gameId: string; message: { id: string; senderId: number | null; senderName: string; text: string; createdAt: number } }) => {
      setActiveGame((prev) =>
        prev && prev.id === d.gameId
          ? { ...prev, chat: [...(prev.chat ?? []), d.message] }
          : prev
      );
    };
    const onAchievement = (a: KapChessAchievement) => {
      kapChessAudio.play('notify');
      showToast(`Achievement Unlocked: ${a.title}!`);
      refreshBootstrap();
    };

    socket.on('kapchess:queued', onQueued);
    socket.on('kapchess:queue_left', onQueueLeft);
    socket.on('kapchess:queue_status', onQueueStatus);
    socket.on('kapchess:match_found', onMatchFound);
    socket.on('kapchess:game_state', onGameState);
    socket.on('kapchess:chat_message', onChat);
    socket.on('kapchess:achievement_unlocked', onAchievement);

    return () => {
      socket.off('kapchess:queued', onQueued);
      socket.off('kapchess:queue_left', onQueueLeft);
      socket.off('kapchess:queue_status', onQueueStatus);
      socket.off('kapchess:match_found', onMatchFound);
      socket.off('kapchess:game_state', onGameState);
      socket.off('kapchess:chat_message', onChat);
      socket.off('kapchess:achievement_unlocked', onAchievement);
    };
  }, [socket, showToast, refreshBootstrap]);

  const navItems: Array<{ id: KapChessSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'play', label: 'Çok oyunculu', icon: Swords },
    { id: 'computer', label: 'Computer', icon: Cpu },
    { id: 'puzzles', label: 'Puzzles', icon: Target },
    { id: 'learn', label: 'Academy', icon: GraduationCap },
    { id: 'openings', label: 'Openings', icon: Compass },
    { id: 'endgames', label: 'Endgames', icon: BookOpen },
    { id: 'analysis', label: 'Analysis', icon: Sparkles },
    { id: 'review', label: 'Review', icon: Award },
    { id: 'leaderboards', label: 'Ranks', icon: Trophy },
    { id: 'tournaments', label: 'Events', icon: Crown },
    { id: 'leagues', label: 'Leagues', icon: Award },
    { id: 'clubs', label: 'Clubs', icon: Shield },
    { id: 'watch', label: 'Watch', icon: Eye },
    { id: 'friends', label: 'Friends', icon: Users },
    { id: 'archive', label: 'Archive', icon: Archive },
    { id: 'profile', label: 'Stats', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const ratings = bootstrap?.ratings;
  const dailyPuzzle = getDailyPuzzle();

  return (
    <div className="flex-1 min-h-0 h-full w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
      {/* Top Bar */}
      <header className="shrink-0 px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0"
            title="Back to KapsApp Games"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <KapChessEmblemSvg emblem="crown" accentColor="#10b981" size={30} />
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                KapChess
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight truncate">
                {currentUser.username}
                {ratings ? ` · Blitz ${ratings.blitz.rating} · Rapid ${ratings.rapid.rating} · Puzzles ${ratings.puzzles.rating}` : ''}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeGame && activeGame.status === 'active' && section !== 'play' && (
            <button
              type="button"
              onClick={() => setSection('play')}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold whitespace-nowrap"
            >
              Maça dön
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setComputerBotId('kapstreme');
              setComputerInitFen(undefined);
              setSection('computer');
            }}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap"
          >
            <Crown className="w-3.5 h-3.5" /> Kapstreme
          </button>
        </div>
      </header>

      {toast && (
        <div className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split: Compact Desktop Sidebar + Content */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Navigation Rail */}
        <aside className="hidden md:flex flex-col w-44 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-2 gap-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'profile') setProfileUsername(currentUser.username);
                  setSection(item.id);
                }}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Scrollable Workspace */}
        <main className="flex-1 min-h-0 min-w-0 p-4 md:p-5 overflow-y-auto overscroll-contain">
          {/* Mobile Horizontal Section Bar */}
          <div className="flex md:hidden gap-1.5 overflow-x-auto pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                    active ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {item.label}
                </button>
              );
            })}
          </div>

          {bootstrapError && (
            <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-100">
              <p className="font-bold">KapChess could not load account data.</p>
              <p className="mt-1 break-words">{bootstrapError}</p>
              <p className="mt-1">{bootstrap ? 'Previously loaded data is shown. Retry to update it.' : 'Account features need a connection. The local analysis board is still available.'}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={loading} onClick={retryBootstrap} className="rounded-lg bg-emerald-700 text-white px-3 py-2 font-bold disabled:opacity-50">Retry connection</button>
                <button type="button" onClick={() => setSection('analysis')} className="rounded-lg border border-amber-500 px-3 py-2 font-semibold">Open analysis board</button>
              </div>
            </div>
          )}
          {loading && !bootstrap && section !== 'analysis' && section !== 'review' ? (
            <div role="status" className="py-16 text-center text-sm text-slate-500">Loading KapChess...</div>
          ) : (
            <>
              {/* ---------------- HOME DASHBOARD ---------------- */}
              {section === 'home' && bootstrap && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5">
                    {/* Quick Play Hero */}
                    <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white border border-slate-800 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                            KapsApp Chess Platform
                          </p>
                          <h2 className="text-2xl font-extrabold tracking-tight mt-0.5">
                            Welcome back, {currentUser.username}
                          </h2>
                          <p className="text-xs text-slate-300 mt-1">
                            Play rated Glicko-2 matches, train with Stockfish 19 NNUE, master openings, or challenge Kapstreme.
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[11px] text-slate-400">Weekly League</p>
                          <p className="text-sm font-mono font-bold text-emerald-400">
                            {bootstrap.league.division} · {bootstrap.league.points} XP
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          { label: 'Bullet 1+0', id: 'bullet_1_0' },
                          { label: 'Blitz 3+2', id: 'blitz_3_2' },
                          { label: 'Blitz 5+0', id: 'blitz_5_0' },
                          { label: 'Rapid 10+0', id: 'rapid_10_0' },
                        ].map((qp) => (
                          <button
                            key={qp.id}
                            type="button"
                            onClick={() => {
                              setSection('play');
                              if(!socket?.connected || activeGame?.status==='active'||isQueued)return;
                              setActiveGame(null);
                              socket.emit('kapchess:queue_join', {
                                variant: 'standard',
                                timeControlId: qp.id,
                                rated: true,
                              });
                            }}
                            className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-emerald-600 transition text-xs font-bold font-mono whitespace-nowrap"
                          >
                            {qp.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSection('play')}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Swords className="w-3.5 h-3.5" /> Çok oyunculu · {queueCount} bekliyor
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setComputerBotId('kapstreme');
                            setComputerInitFen(undefined);
                            setSection('computer');
                          }}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Crown className="w-3.5 h-3.5" /> Challenge Kapstreme (3200+)
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('analysis')}
                          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs whitespace-nowrap"
                        >
                          Analysis Board
                        </button>
                      </div>
                    </div>

                    {/* Daily Puzzle + Ratings Strip */}
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                            Daily Tactical Puzzle
                          </p>
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{dailyPuzzle.title}</p>
                          <p className="text-xs text-slate-500">Rated {dailyPuzzle.rating} · {dailyPuzzle.themes.join(', ').replace(/_/g, ' ')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSection('puzzles')}
                          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 whitespace-nowrap"
                        >
                          Solve Now
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        {(['bullet', 'blitz', 'rapid', 'puzzles'] as RatingCategory[]).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => {
                              setProfileUsername(currentUser.username);
                              setSection('profile');
                            }}
                            className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center hover:border-emerald-500/60"
                          >
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{cat}</p>
                            <p className="text-base font-mono font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                              {bootstrap.ratings[cat].rating}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Quick-Jump Platform Modules Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {([
                      ['computer', '14 Bots & Kapstreme', '350 to 3200+ NNUE', Cpu],
                      ['puzzles', 'Puzzles & Rush', 'Tactics · Rush · PvP', Target],
                      ['learn', 'KapChess Academy', '18 Interactive Lessons', GraduationCap],
                      ['openings', 'ECO Openings', 'Explorer & Repertoire', Compass],
                      ['tournaments', 'Tournaments', 'Swiss · Arena · KO', Crown],
                      ['clubs', 'Clubs & Vote Chess', 'Community & Teams', Shield],
                    ] as const).map(([sec, title, sub, Icon]) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setSection(sec)}
                        className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/60 text-left transition space-y-1.5"
                      >
                        <Icon className="w-4 h-4 text-emerald-500" />
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{title}</p>
                        <p className="text-[11px] text-slate-500">{sub}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ---------------- PLAY ONLINE ---------------- */}
              {section === 'play' && bootstrap && (
                <PlayOnlineView
                  socket={socket}
                  currentUser={currentUser}
                  settings={settings}
                  activeGame={activeGame}
                  dailyGames={bootstrap.dailyGames}
                  openChallenges={bootstrap.openChallenges}
                  friends={bootstrap.friends}
                  queueLabel={queueLabel}
                  inviteId={initialRoomCode?.startsWith('ch_')?initialRoomCode:undefined}
                  queueCount={queueCount}
                  isQueued={isQueued}
                  resumeGame={bootstrap.activeLiveGames[0]}
                  onSelectGame={(game) => {
                    inLobby.current = !game;
                    activeGameRef.current = game;
                    setActiveGame(game);
                    if (!game) void refreshBootstrap();
                  }}
                  onRefreshBootstrap={refreshBootstrap}
                  onCreateChallenge={async (payload) => {
                    try {
                      const d = await apiFetch('/api/kapchess/challenges', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      });
                      await refreshBootstrap();
                      return d.challengeId ?? null;
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Failed to create challenge');
                      return null;
                    }
                  }}
                  onAcceptChallenge={async (id) => {
                    try {
                      const d = await apiFetch(`/api/kapchess/challenges/${id}/accept`, { method: 'POST' });
                      if (d.game) {
                        setActiveGame(d.game);
                        socket?.emit('kapchess:join_game', { gameId: d.game.id });
                      }
                      await refreshBootstrap();
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Could not accept challenge');
                    }
                  }}
                  onCancelChallenge={async (id) => {
                    try {
                      await apiFetch(`/api/kapchess/challenges/${id}`, { method: 'DELETE' });
                      await refreshBootstrap();
                    } catch {showToast('Davet güncellenemedi. Tekrar dene.')}
                  }}
                  onOpenReview={(game) => {
                    setReviewGame(game);
                    setSection('review');
                  }}
                  onOpenAnalysis={(game) => {
                    setReviewGame(game);
                    setAnalysisFen(undefined);
                    setSection('analysis');
                  }}
                  onSwitchToBots={() => setSection('computer')}
                />
              )}

              {/* ---------------- PLAY COMPUTER ---------------- */}
              {section === 'computer' && bootstrap && (
                <ComputerView
                  engine={engineRef.current}
                  settings={settings}
                  currentUser={currentUser}
                  playerRating={bootstrap.ratings.rapid.rating}
                  botWins={bootstrap.botWins}
                  initialBotId={computerBotId}
                  initialFen={computerInitFen}
                  onRecordGame={async (payload: {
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
                  }) => {
                    try {
                      const d = await apiFetch('/api/kapchess/games/record-computer', {
                        method: 'POST',
                        body: JSON.stringify(payload),
                      });
                      refreshBootstrap();
                      return d.game ?? null;
                    } catch {
                      return null;
                    }
                  }}
                  onOpenReview={(game) => {
                    setReviewGame(game);
                    setSection('review');
                  }}
                  onOpenAnalysis={(game) => {
                    setReviewGame(game);
                    setAnalysisFen(undefined);
                    setSection('analysis');
                  }}
                />
              )}

              {/* ---------------- PUZZLES ---------------- */}
              {section === 'puzzles' && bootstrap && (
                <PuzzlesView
                  socket={socket}
                  currentUser={currentUser}
                  settings={settings}
                  puzzleRating={bootstrap.ratings.puzzles}
                  puzzleStats={bootstrap.puzzleStats}
                  onRecordPuzzleAttempt={async (puzzleId, solved, rated) => {
                    try {
                      const d = await apiFetch('/api/kapchess/puzzles/attempt', {
                        method: 'POST',
                        body: JSON.stringify({ puzzleId, solved, rated }),
                      });
                      refreshBootstrap();
                      return { delta: d.delta ?? 0, rating: d.rating?.rating ?? bootstrap.ratings.puzzles.rating };
                    } catch {
                      return null;
                    }
                  }}
                  onRecordRushScore={async (mode, score) => {
                    await apiFetch('/api/kapchess/puzzles/rush', {
                      method: 'POST',
                      body: JSON.stringify({ mode, score }),
                    }).catch(() => {});
                    refreshBootstrap();
                  }}
                  onOpenInAnalysis={(fen) => {
                    setReviewGame(null);
                    setAnalysisFen(fen);
                    setSection('analysis');
                  }}
                />
              )}

              {/* ---------------- LEARN / OPENINGS / ENDGAMES ---------------- */}
              {(section === 'learn' || section === 'openings' || section === 'endgames') && bootstrap && (
                <LearnView
                  initialTab={section === 'openings' ? 'openings' : section === 'endgames' ? 'endgames' : 'academy'}
                  engine={engineRef.current}
                  settings={settings}
                  academyProgress={bootstrap.academyProgress}
                  repertoires={repertoires}
                  onSaveAcademyProgress={async (lessonId, completed, stepsCompleted) => {
                    await apiFetch('/api/kapchess/academy/progress', {
                      method: 'POST',
                      body: JSON.stringify({ lessonId, completed, stepsCompleted }),
                    }).catch(() => {});
                    refreshBootstrap();
                  }}
                  onAddRepertoire={async (entry) => {
                    await apiFetch('/api/kapchess/repertoires', {
                      method: 'POST',
                      body: JSON.stringify(entry),
                    });
                    const d = await apiFetch('/api/kapchess/repertoires');
                    setRepertoires(d.repertoires ?? []);
                    showToast('Opening line saved to your repertoire!');
                  }}
                  onDeleteRepertoire={async (id) => {
                    await apiFetch(`/api/kapchess/repertoires/${id}`, { method: 'DELETE' });
                    setRepertoires((prev) => prev.filter((r) => r.id !== id));
                  }}
                  onOpenInAnalysis={(fen) => {
                    setReviewGame(null);
                    setAnalysisFen(fen);
                    setSection('analysis');
                  }}
                />
              )}

              {/* ---------------- ANALYSIS & GAME REVIEW ---------------- */}
              {(section === 'analysis' || section === 'review') && (
                <AnalysisReviewView
                  mode={section === 'review' ? 'review' : 'analysis'}
                  engine={engineRef.current}
                  settings={settings}
                  currentUser={currentUser}
                  sourceGame={reviewGame}
                  initialFen={analysisFen}
                  studies={studies}
                  onSaveStudy={async (payload) => {
                    await apiFetch('/api/kapchess/studies', {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    const d = await apiFetch('/api/kapchess/studies');
                    setStudies(d.studies ?? []);
                    showToast('Analysis study saved!');
                  }}
                  onDeleteStudy={async (id) => {
                    await apiFetch(`/api/kapchess/studies/${id}`, { method: 'DELETE' });
                    setStudies((prev) => prev.filter((s) => s.id !== id));
                  }}
                  onPlayPositionVsEngine={(fen) => {
                    setComputerInitFen(fen);
                    setComputerBotId('selin');
                    setSection('computer');
                  }}
                />
              )}

              {/* ---------------- COMMUNITY (LEADERBOARDS, TOURNAMENTS, LEAGUES, CLUBS, WATCH, FRIENDS) ---------------- */}
              {(section === 'leaderboards' ||
                section === 'tournaments' ||
                section === 'leagues' ||
                section === 'clubs' ||
                section === 'watch' ||
                section === 'friends') &&
                bootstrap && (
                  <CommunityView
                    initialTab={section}
                    currentUser={currentUser}
                    settings={settings}
                    league={bootstrap.league}
                    liveWatchGames={bootstrap.liveWatchGames}
                    friends={bootstrap.friends}
                    onFetchLeaderboard={async (category, scope) => {
                      const d = await apiFetch(`/api/kapchess/leaderboards?category=${encodeURIComponent(category)}&scope=${scope}`);
                      return (d.entries ?? []) as LeaderboardEntry[];
                    }}
                    onFetchTournaments={async () => {
                      const d = await apiFetch('/api/kapchess/tournaments');
                      return (d.tournaments ?? []) as TournamentItem[];
                    }}
                    onCreateTournament={async (payload) => {
                      await apiFetch('/api/kapchess/tournaments', { method: 'POST', body: JSON.stringify(payload) });
                      showToast('Tournament created!');
                    }}
                    onJoinTournament={async (id) => {
                      await apiFetch(`/api/kapchess/tournaments/${id}/join`, { method: 'POST' });
                      showToast('Joined tournament!');
                    }}
                    onAdvanceTournament={async (id) => {
                      await apiFetch(`/api/kapchess/tournaments/${id}/next-round`, { method: 'POST' });
                      showToast('Round pairings started!');
                    }}
                    onFetchClubs={async () => {
                      const d = await apiFetch('/api/kapchess/clubs');
                      return (d.clubs ?? []) as ClubItem[];
                    }}
                    onCreateClub={async (payload) => {
                      await apiFetch('/api/kapchess/clubs', { method: 'POST', body: JSON.stringify(payload) });
                      showToast('Club created!');
                    }}
                    onJoinClub={async (id) => {
                      await apiFetch(`/api/kapchess/clubs/${id}/join`, { method: 'POST' });
                      showToast('Joined club!');
                    }}
                    onPostInClub={async (clubId, title, body, kind) => {
                      await apiFetch(`/api/kapchess/clubs/${clubId}/posts`, {
                        method: 'POST',
                        body: JSON.stringify({ title, body, kind }),
                      });
                    }}
                    onVoteChessMove={async (voteGameId, uci, executeTopVote) => {
                      await apiFetch(`/api/kapchess/vote-chess/${voteGameId}/vote`, {
                        method: 'POST',
                        body: JSON.stringify({ uci, executeTopVote }),
                      });
                    }}
                    onWatchGame={(g) => {
                      setActiveGame(g);
                      socket?.emit('kapchess:join_game', { gameId: g.id });
                      setSection('play');
                    }}
                    onChallengeFriend={async (username) => {
                      try {
                        await apiFetch('/api/kapchess/challenges', {
                          method: 'POST',
                          body: JSON.stringify({
                            variant: 'standard',
                            timeControlId: 'blitz_5_0',
                            rated: true,
                            colorPref: 'random',
                            targetUsername: username,
                          }),
                        });
                        showToast(`Sent 5+0 challenge to ${username}!`);
                        refreshBootstrap();
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Challenge failed');
                      }
                    }}
                    onOpenProfile={(username) => {
                      setProfileUsername(username);
                      setSection('profile');
                    }}
                  />
                )}

              {/* ---------------- ARCHIVE / PROFILE / SETTINGS ---------------- */}
              {(section === 'archive' || section === 'profile' || section === 'settings') && bootstrap && (
                <ProfileSettingsView
                  initialTab={section}
                  currentUser={currentUser}
                  profileUsername={profileUsername}
                  settings={settings}
                  achievements={bootstrap.achievements}
                  onFetchArchive={async ({ q, variant, mode }) => {
                    const params = new URLSearchParams();
                    if (q) params.set('q', q);
                    if (variant !== 'all') params.set('variant', variant);
                    if (mode !== 'all') params.set('mode', mode);
                    const d = await apiFetch(`/api/kapchess/games?${params.toString()}`);
                    return (d.games ?? []) as ArchivedGameItem[];
                  }}
                  onToggleBookmark={async (gameId, remove, collectionName) => {
                    await apiFetch(`/api/kapchess/games/${gameId}/bookmark`, {
                      method: 'POST',
                      body: JSON.stringify({ remove, collectionName }),
                    });
                  }}
                  onFetchProfile={async (username) => {
                    try {
                      return (await apiFetch(`/api/kapchess/profile/${encodeURIComponent(username)}`)) as PlayerProfileData;
                    } catch {
                      return null;
                    }
                  }}
                  onSaveSettings={async (next) => {
                    setSettings(next);
                    await apiFetch('/api/kapchess/settings', {
                      method: 'PUT',
                      body: JSON.stringify({ settings: next }),
                    }).catch(() => {});
                  }}
                  onOpenReview={(game) => {
                    setReviewGame(game);
                    setSection('review');
                  }}
                  onOpenAnalysis={(game) => {
                    setReviewGame(game);
                    setAnalysisFen(undefined);
                    setSection('analysis');
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default KapChessApp;
