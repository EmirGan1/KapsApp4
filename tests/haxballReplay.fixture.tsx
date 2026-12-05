import React from 'react';
import { createRoot } from 'react-dom/client';
import HaxBallGame from '../src/components/games/haxball/HaxBallGame';
import { HaxBallSimulation } from '../src/games/haxball/physics';
import { createDefaultSettings } from '../src/games/haxball/stadiums';
import '../src/index.css';
const settings = { ...createDefaultSettings(), botCount: 0 };
const sim = new HaxBallSimulation(settings);
sim.addPlayer({ id: 'replay-player', userId: 1, username: 'Replay Test', team: 'red' }); sim.startMatch();
let snapshot = sim.getSnapshot(); snapshot.phase = 'playing';
const listeners = new Map<string, Set<(...args: any[]) => void>>();
const socket: any = { id: 'replay-player', connected: true,
  on(event: string, callback: any) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event)!.add(callback); },
  off(event: string, callback: any) { listeners.get(event)?.delete(callback); },
  emit(event: string, ...args: any[]) {
    if (event === 'haxball:input') document.documentElement.dataset.fixtureInput = JSON.stringify(args[0]);
    if (event === 'haxball:get_rooms') args[0]?.([]);
    if (event === 'haxball:join_room') args[1]?.({ success: true, room: { roomCode: 'REPLAY', name: 'Replay', maxPlayers: 8, hostSocketId: 'different-host', hostUserId: 999, settings, snapshot, chat: [] } });
  }
};
const emit = () => listeners.get('haxball:tick')?.forEach(cb => cb({ snapshot: structuredClone(snapshot), events: [] }));
setInterval(() => {
  snapshot.tick++; snapshot.elapsedSec += .05;
  if (snapshot.phase === 'playing') snapshot.ball.x = Math.sin(snapshot.elapsedSec) * 150;
  emit();
}, 50);
document.addEventListener('fixture-start', () => { snapshot.phase = 'kickoff'; snapshot.tick = 0; snapshot.elapsedSec = 0; emit(); });
document.addEventListener('fixture-resume', () => { snapshot.phase = 'playing'; emit(); });
document.addEventListener('fixture-kickoff', () => { snapshot.phase = 'kickoff'; emit(); });
document.addEventListener('fixture-blue-goal', () => { snapshot.scoreBlue++; snapshot.phase = 'goal_scored'; snapshot.goalBanner = { scoringTeam: 'blue', scorerName: 'Blue Scorer', assistName: null, isOwnGoal: false, scoredAtSec: snapshot.elapsedSec }; emit(); });
document.addEventListener('fixture-goal', () => { snapshot.scoreRed++; snapshot.phase = 'goal_scored'; snapshot.goalBanner = { scoringTeam: 'red', scorerName: 'Replay Test', assistName: null, isOwnGoal: false, scoredAtSec: snapshot.elapsedSec }; emit(); });
document.addEventListener('fixture-end', () => { snapshot.phase = 'match_over'; snapshot.winner = 'red'; emit(); });
document.addEventListener('fixture-restart', () => { snapshot.phase = 'playing'; snapshot.elapsedSec = 0; snapshot.scoreRed = 0; snapshot.goalBanner = null; emit(); });
createRoot(document.getElementById('root')!).render(<div className="h-screen w-screen overflow-hidden"><HaxBallGame socket={socket} targetRoomCode="REPLAY" currentUserId={1} username="Replay Test" onBack={() => {}} /></div>);
