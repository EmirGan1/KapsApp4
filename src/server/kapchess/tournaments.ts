/**
 * KapChess Tournament Engine
 * Supports: Arena, Swiss, Round-Robin, and Knockout formats
 * Includes:
 *   - Duplicate-pairing prevention
 *   - Automatic bye handling (never assigning two byes to the same player)
 *   - Buchholz & Sonneborn-Berger tie-break computation
 *   - Arena win-streak scoring
 */

export type TournamentFormat = 'arena' | 'swiss' | 'round_robin' | 'knockout';

export interface TournamentPlayer {
  userId: number;
  username: string;
  rating: number;
  score: number;
  buchholz: number;
  sbScore: number;
  streak: number;
  wins: number;
  draws: number;
  losses: number;
  hadBye: boolean;
  opponents: number[]; // opponent userIds played so far
}

export interface TournamentPairing {
  round: number;
  whiteId: number;
  whiteName: string;
  blackId: number | null; // null = bye
  blackName: string;
  gameId?: string | null;
  result?: '1-0' | '0-1' | '1/2-1/2' | 'BYE' | '*';
}

/**
 * Sort standings by Score -> Buchholz -> Sonneborn-Berger -> Wins -> Rating.
 */
export function sortStandings(players: TournamentPlayer[]): TournamentPlayer[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.buchholz !== a.buchholz) return b.buchholz - a.buchholz;
    if (b.sbScore !== a.sbScore) return b.sbScore - a.sbScore;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return b.rating - a.rating;
  });
}

/**
 * Recompute Buchholz and Sonneborn-Berger tie-breaks from completed pairings.
 */
export function recomputeTieBreaks(
  players: TournamentPlayer[],
  completedPairings: TournamentPairing[]
): TournamentPlayer[] {
  const scoreMap = new Map<number, number>();
  for (const p of players) scoreMap.set(p.userId, p.score);

  return players.map((p) => {
    let buchholz = 0;
    let sbScore = 0;
    for (const pair of completedPairings) {
      if (pair.result === 'BYE' || pair.blackId === null || pair.result === '*') continue;
      if (pair.whiteId === p.userId) {
        const oppScore = scoreMap.get(pair.blackId) ?? 0;
        buchholz += oppScore;
        if (pair.result === '1-0') sbScore += oppScore;
        else if (pair.result === '1/2-1/2') sbScore += oppScore * 0.5;
      } else if (pair.blackId === p.userId) {
        const oppScore = scoreMap.get(pair.whiteId) ?? 0;
        buchholz += oppScore;
        if (pair.result === '0-1') sbScore += oppScore;
        else if (pair.result === '1/2-1/2') sbScore += oppScore * 0.5;
      }
    }
    return {
      ...p,
      buchholz: Math.round(buchholz * 100) / 100,
      sbScore: Math.round(sbScore * 100) / 100,
    };
  });
}

/**
 * Swiss pairing algorithm:
 * - Sorts by score, then rating
 * - Assigns bye to lowest-ranked player who has not yet had a bye (when odd count)
 * - Pairs top vs next avoiding rematches whenever possible
 */
export function generateSwissRound(players: TournamentPlayer[], round: number): TournamentPairing[] {
  const ordered = sortStandings(players);
  const pool = [...ordered];
  const pairings: TournamentPairing[] = [];

  if (pool.length % 2 === 1) {
    // Pick lowest-ranked player without prior bye
    let byeIdx = pool.length - 1;
    for (let i = pool.length - 1; i >= 0; i--) {
      if (!pool[i].hadBye) {
        byeIdx = i;
        break;
      }
    }
    const [byePlayer] = pool.splice(byeIdx, 1);
    pairings.push({
      round,
      whiteId: byePlayer.userId,
      whiteName: byePlayer.username,
      blackId: null,
      blackName: 'BYE',
      result: 'BYE',
    });
  }

  const used = new Set<number>();
  for (let i = 0; i < pool.length; i++) {
    const p1 = pool[i];
    if (used.has(p1.userId)) continue;

    // Prefer an opponent not previously played
    let opponentIdx = -1;
    for (let j = i + 1; j < pool.length; j++) {
      if (used.has(pool[j].userId)) continue;
      if (!p1.opponents.includes(pool[j].userId)) {
        opponentIdx = j;
        break;
      }
    }
    // Fallback if all remaining opponents were already played (small field)
    if (opponentIdx === -1) {
      for (let j = i + 1; j < pool.length; j++) {
        if (!used.has(pool[j].userId)) {
          opponentIdx = j;
          break;
        }
      }
    }
    if (opponentIdx === -1) break;

    const p2 = pool[opponentIdx];
    used.add(p1.userId);
    used.add(p2.userId);

    const swapColors = round % 2 === 0;
    const white = swapColors ? p2 : p1;
    const black = swapColors ? p1 : p2;

    pairings.push({
      round,
      whiteId: white.userId,
      whiteName: white.username,
      blackId: black.userId,
      blackName: black.username,
      result: '*',
    });
  }

  return pairings;
}

/**
 * Round-Robin pairing using the Berger circle algorithm.
 * Returns all pairings for a specific 1-indexed round.
 */
export function generateRoundRobinRound(players: TournamentPlayer[], round: number): TournamentPairing[] {
  const list: Array<TournamentPlayer | null> = [...players].sort((a, b) => a.userId - b.userId);
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  if (n < 2) return [];

  const totalRounds = n - 1;
  const rIdx = ((round - 1) % totalRounds + totalRounds) % totalRounds;

  const rotated: Array<TournamentPlayer | null> = [list[0]];
  const rest = list.slice(1);
  for (let i = 0; i < rest.length; i++) {
    rotated.push(rest[(i + rIdx) % rest.length]);
  }

  const pairings: TournamentPairing[] = [];
  for (let i = 0; i < n / 2; i++) {
    const a = rotated[i];
    const b = rotated[n - 1 - i];
    if (!a && !b) continue;
    if (!a && b) {
      pairings.push({
        round,
        whiteId: b.userId,
        whiteName: b.username,
        blackId: null,
        blackName: 'BYE',
        result: 'BYE',
      });
    } else if (a && !b) {
      pairings.push({
        round,
        whiteId: a.userId,
        whiteName: a.username,
        blackId: null,
        blackName: 'BYE',
        result: 'BYE',
      });
    } else if (a && b) {
      const flip = (round + i) % 2 === 0;
      const white = flip ? b : a;
      const black = flip ? a : b;
      pairings.push({
        round,
        whiteId: white.userId,
        whiteName: white.username,
        blackId: black.userId,
        blackName: black.username,
        result: '*',
      });
    }
  }
  return pairings;
}

/**
 * Knockout single-elimination pairing:
 * Round 1 seeds highest vs lowest (with byes if not power of 2).
 * Subsequent rounds pair surviving undefeated players.
 */
export function generateKnockoutRound(players: TournamentPlayer[], round: number): TournamentPairing[] {
  const active =
    round === 1
      ? [...players].sort((a, b) => b.rating - a.rating)
      : [...players].filter((p) => p.losses === 0).sort((a, b) => b.score - a.score || b.rating - a.rating);

  const pairings: TournamentPairing[] = [];
  if (active.length <= 1) return pairings;

  // Next power of 2 for byes in round 1
  const nextPow2 = Math.pow(2, Math.ceil(Math.log2(active.length)));
  const byeCount = round === 1 ? nextPow2 - active.length : active.length % 2;

  for (let i = 0; i < byeCount; i++) {
    const p = active[i];
    pairings.push({
      round,
      whiteId: p.userId,
      whiteName: p.username,
      blackId: null,
      blackName: 'BYE',
      result: 'BYE',
    });
  }

  const remaining = active.slice(byeCount);
  const half = Math.floor(remaining.length / 2);
  for (let i = 0; i < half; i++) {
    const high = remaining[i];
    const low = remaining[remaining.length - 1 - i];
    pairings.push({
      round,
      whiteId: high.userId,
      whiteName: high.username,
      blackId: low.userId,
      blackName: low.username,
      result: '*',
    });
  }

  return pairings;
}

/**
 * Arena pairing: pairs idle players closest in score, avoiding immediate repeat opponent.
 */
export function generateArenaPairings(
  idlePlayers: TournamentPlayer[],
  round: number
): TournamentPairing[] {
  const ordered = sortStandings(idlePlayers);
  const used = new Set<number>();
  const pairings: TournamentPairing[] = [];

  for (let i = 0; i < ordered.length; i++) {
    const p1 = ordered[i];
    if (used.has(p1.userId)) continue;
    const lastOpp = p1.opponents[p1.opponents.length - 1];

    let pick = -1;
    for (let j = i + 1; j < ordered.length; j++) {
      if (used.has(ordered[j].userId)) continue;
      if (ordered[j].userId !== lastOpp) {
        pick = j;
        break;
      }
    }
    if (pick === -1) {
      for (let j = i + 1; j < ordered.length; j++) {
        if (!used.has(ordered[j].userId)) {
          pick = j;
          break;
        }
      }
    }
    if (pick === -1) break;

    const p2 = ordered[pick];
    used.add(p1.userId);
    used.add(p2.userId);
    const swap = Math.random() < 0.5;
    pairings.push({
      round,
      whiteId: swap ? p2.userId : p1.userId,
      whiteName: swap ? p2.username : p1.username,
      blackId: swap ? p1.userId : p2.userId,
      blackName: swap ? p1.username : p2.username,
      result: '*',
    });
  }

  return pairings;
}

/**
 * Apply a pairing result to update players' score, streak, wins/draws/losses, and opponent list.
 */
export function applyTournamentResult(
  players: TournamentPlayer[],
  format: TournamentFormat,
  whiteId: number,
  blackId: number | null,
  result: '1-0' | '0-1' | '1/2-1/2' | 'BYE'
): TournamentPlayer[] {
  return players.map((p) => {
    if (result === 'BYE' && p.userId === whiteId) {
      return {
        ...p,
        score: p.score + (format === 'arena' ? 2 : 1),
        hadBye: true,
      };
    }
    if (blackId === null) return p;

    if (p.userId === whiteId) {
      const won = result === '1-0';
      const drew = result === '1/2-1/2';
      const nextStreak = won ? p.streak + 1 : 0;
      const pts = format === 'arena'
        ? (won ? (p.streak >= 2 ? 3 : 2) : drew ? 1 : 0)
        : (won ? 1 : drew ? 0.5 : 0);
      return {
        ...p,
        score: p.score + pts,
        streak: nextStreak,
        wins: p.wins + (won ? 1 : 0),
        draws: p.draws + (drew ? 1 : 0),
        losses: p.losses + (!won && !drew ? 1 : 0),
        opponents: [...p.opponents, blackId],
      };
    }

    if (p.userId === blackId) {
      const won = result === '0-1';
      const drew = result === '1/2-1/2';
      const nextStreak = won ? p.streak + 1 : 0;
      const pts = format === 'arena'
        ? (won ? (p.streak >= 2 ? 3 : 2) : drew ? 1 : 0)
        : (won ? 1 : drew ? 0.5 : 0);
      return {
        ...p,
        score: p.score + pts,
        streak: nextStreak,
        wins: p.wins + (won ? 1 : 0),
        draws: p.draws + (drew ? 1 : 0),
        losses: p.losses + (!won && !drew ? 1 : 0),
        opponents: [...p.opponents, whiteId],
      };
    }

    return p;
  });
}
