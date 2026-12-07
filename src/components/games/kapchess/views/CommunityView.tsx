import React, { useEffect, useState } from 'react';
import {
  Award,
  Eye,
  Plus,
  Shield,
  Swords,
  Trophy,
  Users,
  Vote,
} from 'lucide-react';
import {
  CHESS_VARIANTS,
  TIME_CONTROL_PRESETS,
  type ChessVariantId,
  type KapChessGameState,
  type KapChessSettings,
  type PieceType,
} from '../../../../games/kapchess/types';
import { ChessBoard } from '../ChessBoard';

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  username: string;
  avatar: string | null;
  rating: number;
  division?: string;
  provisional?: boolean;
  gamesPlayed: number;
  wins?: number;
  draws?: number;
  losses?: number;
}

export interface TournamentItem {
  id: string;
  name: string;
  format: 'arena' | 'swiss' | 'round_robin' | 'knockout';
  variant: ChessVariantId;
  timeControl: { id: string; label: string };
  rated: boolean;
  status: string;
  maxPlayers: number;
  roundsTotal: number;
  currentRound: number;
  createdBy: number;
  createdByName: string;
  players: Array<{
    userId: number;
    username: string;
    rating: number;
    score: number;
    buchholz: number;
    sbScore: number;
    wins: number;
    draws: number;
    losses: number;
  }>;
  pairings: Array<{
    round: number;
    whiteName: string;
    blackName: string;
    gameId?: string | null;
    result?: string;
  }>;
}

export interface ClubItem {
  id: string;
  name: string;
  description: string;
  isPublic: boolean;
  ownerId: number;
  ownerName: string;
  accentColor: string;
  members: Array<{ userId: number; username: string; role: string }>;
  posts: Array<{ id: string; authorName: string; kind: string; title: string; body: string; createdAt: number }>;
  voteGames: Array<{
    id: string;
    title: string;
    fen: string;
    status: string;
    turn: 'w' | 'b';
    votes: Record<string, string>;
  }>;
}

const LEAGUE_TIERS = [
  { name: 'Bronze', min: 0 },
  { name: 'Silver', min: 100 },
  { name: 'Gold', min: 250 },
  { name: 'Platinum', min: 450 },
  { name: 'Diamond', min: 700 },
  { name: 'Master', min: 1000 },
  { name: 'Grandmaster', min: 1400 },
  { name: 'Kapstreme', min: 2000 },
];

interface CommunityViewProps {
  initialTab: 'leaderboards' | 'tournaments' | 'leagues' | 'clubs' | 'watch' | 'friends';
  currentUser: { id: number; username: string };
  settings: KapChessSettings;
  league: { division: string; points: number; weekKey: string };
  liveWatchGames: KapChessGameState[];
  friends: Array<{ id: number; username: string; avatar: string | null; online: boolean }>;
  onFetchLeaderboard: (category: string, scope: 'global' | 'friends') => Promise<LeaderboardEntry[]>;
  onFetchTournaments: () => Promise<TournamentItem[]>;
  onCreateTournament: (payload: { name: string; format: string; variant: ChessVariantId; timeControlId: string; roundsTotal: number }) => Promise<void>;
  onJoinTournament: (id: string) => Promise<void>;
  onAdvanceTournament: (id: string) => Promise<void>;
  onFetchClubs: () => Promise<ClubItem[]>;
  onCreateClub: (payload: { name: string; description: string; isPublic: boolean }) => Promise<void>;
  onJoinClub: (id: string) => Promise<void>;
  onPostInClub: (clubId: string, title: string, body: string, kind: string) => Promise<void>;
  onVoteChessMove: (voteGameId: string, uci: string, executeTopVote?: boolean) => Promise<void>;
  onWatchGame: (game: KapChessGameState) => void;
  onChallengeFriend: (username: string) => void;
  onOpenProfile: (username: string) => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  initialTab,
  currentUser,
  settings,
  league,
  liveWatchGames,
  friends,
  onFetchLeaderboard,
  onFetchTournaments,
  onCreateTournament,
  onJoinTournament,
  onAdvanceTournament,
  onFetchClubs,
  onCreateClub,
  onJoinClub,
  onPostInClub,
  onVoteChessMove,
  onWatchGame,
  onChallengeFriend,
  onOpenProfile,
}) => {
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Leaderboards
  const [lbCategory, setLbCategory] = useState<string>('blitz');
  const [lbScope, setLbScope] = useState<'global' | 'friends'>('global');
  const [lbEntries, setLbEntries] = useState<LeaderboardEntry[]>([]);

  // Tournaments
  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [trnName, setTrnName] = useState('');
  const [trnFormat, setTrnFormat] = useState<'swiss' | 'arena' | 'round_robin' | 'knockout'>('swiss');
  const [trnVariant, setTrnVariant] = useState<ChessVariantId>('standard');
  const [trnTc, setTrnTc] = useState('blitz_5_0');

  // Clubs
  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [clubName, setClubName] = useState('');
  const [clubDesc, setClubDesc] = useState('');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');

  useEffect(() => {
    if (tab === 'leaderboards') {
      onFetchLeaderboard(lbCategory, lbScope).then(setLbEntries);
    } else if (tab === 'leagues') {
      onFetchLeaderboard('league', 'global').then(setLbEntries);
    } else if (tab === 'tournaments') {
      onFetchTournaments().then(setTournaments);
    } else if (tab === 'clubs') {
      onFetchClubs().then((list) => {
        setClubs(list);
        if (!selectedClubId && list[0]) setSelectedClubId(list[0].id);
      });
    }
  }, [tab, lbCategory, lbScope]);

  const selectedClub = clubs.find((c) => c.id === selectedClubId) ?? clubs[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {([
          ['leaderboards', 'Leaderboards', Trophy],
          ['tournaments', 'Tournaments', Swords],
          ['leagues', 'Weekly Leagues', Award],
          ['clubs', 'Clubs & Vote Chess', Shield],
          ['watch', `Watch Live (${liveWatchGames.length})`, Eye],
          ['friends', `Friends (${friends.length})`, Users],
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

      {/* ---------------- LEADERBOARDS ---------------- */}
      {tab === 'leaderboards' && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {['bullet', 'blitz', 'rapid', 'classical', 'daily', 'chess960', 'variants', 'puzzles', 'puzzle_rush'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setLbCategory(c)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize whitespace-nowrap ${
                    lbCategory === c ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {c.replace('_', ' ')}
                </button>
              ))}
            </div>
            <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
              {(['global', 'friends'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setLbScope(sc)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold capitalize ${
                    lbScope === sc ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
          </div>

          {lbEntries.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No ranked KapsApp players in this category yet. Complete a rated game or puzzle to claim #1!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3 text-right">Rating / Score</th>
                    <th className="py-2 text-right">W-D-L</th>
                  </tr>
                </thead>
                <tbody>
                  {lbEntries.map((e) => (
                    <tr key={e.userId} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-2.5 pr-3 font-mono font-bold text-slate-500 tabular-nums">{e.rank}</td>
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => onOpenProfile(e.username)}
                          className="font-semibold text-slate-900 dark:text-white hover:text-emerald-600"
                        >
                          {e.username}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {e.rating}{e.provisional ? '?' : ''}
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-500 tabular-nums">
                        {e.gamesPlayed > 0 ? `${e.wins ?? 0}-${e.draws ?? 0}-${e.losses ?? 0}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ---------------- TOURNAMENTS ---------------- */}
      {tab === 'tournaments' && (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-emerald-500" /> Create Tournament
            </h3>
            <input
              value={trnName}
              onChange={(e) => setTrnName(e.target.value)}
              placeholder="Tournament name..."
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
            />
            <select
              value={trnFormat}
              onChange={(e) => setTrnFormat(e.target.value as 'swiss' | 'arena' | 'round_robin' | 'knockout')}
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              <option value="swiss">Swiss (Buchholz & SB Tie-Breaks)</option>
              <option value="arena">Arena (Continuous + Win Streaks)</option>
              <option value="round_robin">Round-Robin (Berger Circle)</option>
              <option value="knockout">Knockout (Single Elimination)</option>
            </select>
            <select
              value={trnTc}
              onChange={(e) => setTrnTc(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {TIME_CONTROL_PRESETS.filter((t) => t.category !== 'daily').map((t) => (
                <option key={t.id} value={t.id}>{t.label} ({t.category})</option>
              ))}
            </select>
            <select
              value={trnVariant}
              onChange={(e) => setTrnVariant(e.target.value as ChessVariantId)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            >
              {CHESS_VARIANTS.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!trnName.trim()}
              onClick={async () => {
                await onCreateTournament({
                  name: trnName.trim(),
                  format: trnFormat,
                  variant: trnVariant,
                  timeControlId: trnTc,
                  roundsTotal: 5,
                });
                setTrnName('');
                setTournaments(await onFetchTournaments());
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-600 disabled:opacity-40 text-white text-xs font-bold"
            >
              Create & Join
            </button>
          </div>

          <div className="space-y-3">
            {tournaments.length === 0 ? (
              <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                No tournaments created yet. Launch the first KapsApp Swiss, Arena, Round-Robin, or Knockout tournament!
              </div>
            ) : (
              tournaments.map((t) => {
                const joined = t.players.some((p) => p.userId === currentUser.id);
                const isHost = t.createdBy === currentUser.id;
                return (
                  <div key={t.id} className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t.name}</h4>
                        <p className="text-xs text-slate-500 capitalize">
                          {t.format.replace('_', ' ')} · {t.timeControl.label} · {t.variant} · Round {t.currentRound}/{t.roundsTotal} · {t.status}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {!joined && t.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onJoinTournament(t.id);
                              setTournaments(await onFetchTournaments());
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                          >
                            Join
                          </button>
                        )}
                        {isHost && t.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onAdvanceTournament(t.id);
                              setTournaments(await onFetchTournaments());
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                          >
                            {t.currentRound === 0 ? 'Start Round 1' : 'Next Round'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Standings */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-slate-400 border-b border-slate-200 dark:border-slate-800">
                            <th className="py-1 text-left">Player</th>
                            <th className="py-1 text-right">Pts</th>
                            <th className="py-1 text-right">Buchholz</th>
                            <th className="py-1 text-right">W-D-L</th>
                          </tr>
                        </thead>
                        <tbody>
                          {t.players.slice(0, 8).map((p) => (
                            <tr key={p.userId} className="border-b border-slate-100 dark:border-slate-800/50">
                              <td className="py-1.5 font-medium text-slate-900 dark:text-white">
                                {p.username} <span className="font-mono text-slate-400">({p.rating})</span>
                              </td>
                              <td className="py-1.5 text-right font-mono font-bold text-emerald-600 tabular-nums">{p.score}</td>
                              <td className="py-1.5 text-right font-mono text-slate-500 tabular-nums">{p.buchholz}</td>
                              <td className="py-1.5 text-right font-mono text-slate-500 tabular-nums">
                                {p.wins}-{p.draws}-{p.losses}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ---------------- WEEKLY LEAGUES ---------------- */}
      {tab === 'leagues' && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Weekly League · {league.weekKey}
              </h3>
              <p className="text-xs text-slate-500">
                Activity progression independent of Glicko-2 rating. Earn XP from games & puzzles to climb from Bronze to Kapstreme.
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Your Division</p>
              <p className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                {league.division} · {league.points} XP
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {LEAGUE_TIERS.map((tier) => {
              const active = league.division === tier.name;
              return (
                <div
                  key={tier.name}
                  className={`p-3 rounded-lg border text-center ${
                    active
                      ? 'bg-emerald-500/10 border-emerald-500'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{tier.name}</p>
                  <p className="text-[11px] font-mono text-slate-500 tabular-nums">{tier.min}+ XP</p>
                </div>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">This Week’s Standings</h4>
            {lbEntries.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">Play games or solve puzzles this week to appear on the League board.</p>
            ) : (
              lbEntries.map((e) => (
                <div key={e.userId} className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    #{e.rank} {e.username} · {e.division}
                  </span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {e.rating} XP
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ---------------- CLUBS & VOTE CHESS ---------------- */}
      {tab === 'clubs' && (
        <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-5">
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Create a Club</h3>
              <input
                value={clubName}
                onChange={(e) => setClubName(e.target.value)}
                placeholder="Club name..."
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
              />
              <textarea
                value={clubDesc}
                onChange={(e) => setClubDesc(e.target.value)}
                placeholder="Description..."
                rows={2}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
              />
              <button
                type="button"
                disabled={!clubName.trim()}
                onClick={async () => {
                  await onCreateClub({ name: clubName.trim(), description: clubDesc.trim(), isPublic: true });
                  setClubName('');
                  setClubDesc('');
                  const list = await onFetchClubs();
                  setClubs(list);
                  if (list[0]) setSelectedClubId(list[0].id);
                }}
                className="w-full py-2 rounded-lg bg-emerald-600 disabled:opacity-40 text-white text-xs font-bold"
              >
                Create Club
              </button>
            </div>

            <div className="space-y-1.5">
              {clubs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedClubId(c.id)}
                  className={`w-full p-3 rounded-xl text-left border ${
                    selectedClub?.id === c.id
                      ? 'bg-emerald-500/10 border-emerald-500'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{c.name}</p>
                  <p className="text-[11px] text-slate-500">{c.members.length} members · by {c.ownerName}</p>
                </button>
              ))}
            </div>
          </div>

          {selectedClub ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedClub.name}</h3>
                  <p className="text-xs text-slate-500">{selectedClub.description || 'KapChess Community Club'} · {selectedClub.members.length} members</p>
                </div>
                {!selectedClub.members.some((m) => m.userId === currentUser.id) && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onJoinClub(selectedClub.id);
                      setClubs(await onFetchClubs());
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                  >
                    Join Club
                  </button>
                )}
              </div>

              {/* Club Vote Chess */}
              {selectedClub.voteGames[0] && (
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4">
                  <ChessBoard
                    fen={selectedClub.voteGames[0].fen}
                    interactive={selectedClub.voteGames[0].status === 'active'}
                    playerColor="both"
                    boardTheme={settings.boardTheme}
                    pieceStyle={settings.pieceStyle}
                    showCoordinates={false}
                    onMove={async (mv: { from: string; to: string; promotion?: PieceType }) => {
                      await onVoteChessMove(selectedClub.voteGames[0].id, `${mv.from}${mv.to}${mv.promotion ?? ''}`);
                      setClubs(await onFetchClubs());
                    }}
                  />
                  <div className="space-y-2.5">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Vote className="w-4 h-4 text-emerald-500" /> {selectedClub.voteGames[0].title}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Drag or click a legal move on the board to cast your vote for {selectedClub.voteGames[0].turn === 'w' ? 'White' : 'Black'}.
                    </p>
                    <div className="text-xs font-mono text-slate-700 dark:text-slate-300">
                      Current votes ({Object.keys(selectedClub.voteGames[0].votes).length}):{' '}
                      {Object.values(selectedClub.voteGames[0].votes).join(', ') || 'None yet'}
                    </div>
                    <button
                      type="button"
                      disabled={Object.keys(selectedClub.voteGames[0].votes).length === 0}
                      onClick={async () => {
                        await onVoteChessMove(selectedClub.voteGames[0].id, '', true);
                        setClubs(await onFetchClubs());
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 disabled:opacity-40 text-white text-xs font-semibold"
                    >
                      Execute Top Voted Move
                    </button>
                  </div>
                </div>
              )}

              {/* Club Discussions */}
              <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Announcements & Discussions</h4>
                <div className="space-y-2">
                  <input
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    placeholder="Post title..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
                  />
                  <div className="flex gap-2">
                    <input
                      value={postBody}
                      onChange={(e) => setPostBody(e.target.value)}
                      placeholder="Write a message to club members..."
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none"
                    />
                    <button
                      type="button"
                      disabled={!postTitle.trim() || !postBody.trim()}
                      onClick={async () => {
                        await onPostInClub(selectedClub.id, postTitle.trim(), postBody.trim(), 'discussion');
                        setPostTitle('');
                        setPostBody('');
                        setClubs(await onFetchClubs());
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 disabled:opacity-40 text-white text-xs font-semibold"
                    >
                      Post
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedClub.posts.map((p) => (
                    <div key={p.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {p.title} <span className="font-normal text-slate-500">· by {p.authorName}</span>
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{p.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              No clubs yet — create the first KapChess Club on the left!
            </div>
          )}
        </div>
      )}

      {/* ---------------- WATCH LIVE GAMES ---------------- */}
      {tab === 'watch' && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Live KapChess Games</h3>
          {liveWatchGames.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No live human vs human games are currently in progress. Start a match in Play Online!
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {liveWatchGames.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onWatchGame(g)}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left space-y-1"
                >
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {g.white.username} ({g.white.rating}) vs {g.black.username} ({g.black.rating})
                  </p>
                  <p className="text-xs text-slate-500">
                    {g.timeControl.label} · {g.variant} · Move {Math.ceil(g.moves.length / 2)} · {g.spectatorCount} watching
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ---------------- FRIENDS ---------------- */}
      {tab === 'friends' && (
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            KapsApp Friends ({friends.filter((f) => f.online).length} online)
          </h3>
          {friends.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Add friends in KapsApp to see their online status, compare ratings, and send instant challenges here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {friends.map((f) => (
                <div
                  key={f.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full ${f.online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    <button
                      type="button"
                      onClick={() => onOpenProfile(f.username)}
                      className="text-sm font-semibold text-slate-900 dark:text-white hover:text-emerald-600 truncate"
                    >
                      {f.username}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChallengeFriend(f.username)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Challenge
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
