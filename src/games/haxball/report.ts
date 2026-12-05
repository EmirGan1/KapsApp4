import type { HaxMatchSnapshot } from './types';
export function matchReport(snapshot: HaxMatchSnapshot) {
  const players = snapshot.players.filter(p => p.team !== 'spectator').map(p => ({ ...p,
    shots: p.shots || 0, shotsOnTarget: p.shotsOnTarget || 0, chancesCreated: p.chancesCreated || 0,
    rating: Math.round((p.goals * 5 + p.assists * 3 + (p.shotsOnTarget || 0) * 1.5 + (p.chancesCreated || 0) + (p.shots || 0) * .2 + Math.min(p.touches, 100) * .01) * 100) / 100,
  })).sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));
  const leaders = (key: 'goals' | 'assists' | 'rating' | 'chancesCreated') => {
    const max = Math.max(0, ...players.map(p => p[key])); return max > 0 ? players.filter(p => p[key] === max) : [];
  };
  return { players, mvps: leaders('rating'), scorers: leaders('goals'), assistants: leaders('assists'), creators: leaders('chancesCreated') };
}
