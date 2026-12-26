import { cloneMotion,smoothMotion } from "../../../games/haxball/network.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import {
  ArrowLeft,
  Check,
  Copy,
  Lock,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Smartphone,
  Settings,
  Shield,
  Shuffle,
  Sliders,
  Square,
  Unlock,
  UserMinus,
  Volume2,
  VolumeX,
} from "lucide-react";
import HaxballMatchReport from "./HaxballMatchReport";
import { HaxballReplay, replaySnapshot, allGoalsReplay, type ReplayClip } from "../../../games/haxball/replay";
import { joystickState } from "../../../games/haxball/joystick";
import { HaxBallAudio } from "../../../games/haxball/audio";
import { FIXED_DT, HaxBallSimulation } from "../../../games/haxball/physics";
import { HaxBallRenderer } from "../../../games/haxball/renderer";
import { createDefaultSettings, sanitizeSettings, STADIUMS } from "../../../games/haxball/stadiums";
import {
  HaxChatMessage,
  HaxClientPrefs,
  HaxInputState,
  HaxMatchSettings,
  HaxMatchSnapshot,
  HaxRoomState,
  HaxRoomSummary,
  HaxSimEvent,
  TeamId,
} from "../../../games/haxball/types";
import HaxBallCustomizePanel, { BOT_DIFFICULTY_LABELS, KitDiscPreview } from "./HaxBallCustomizePanel";
import { createHaxballDisplay } from "../../../utils/haxballDisplay";
import HaxBallLobbyBrowser from "./HaxBallLobbyBrowser";

interface HaxBallGameProps {
  socket?: Socket | null;
  currentUserId?: number;
  username?: string;
  targetRoomCode?: string | null;
  onBack: () => void;
}

const PREFS_STORAGE_KEY = "kaps_haxball_prefs_v1";
const SETTINGS_STORAGE_KEY = "kaps_haxball_settings_v1";

function loadInitialSettings(): HaxMatchSettings {
  const defaults = createDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return sanitizeSettings(parsed, defaults);
  } catch {
    return defaults;
  }
}

function loadInitialPrefs(username: string): HaxClientPrefs {
  const fallback: HaxClientPrefs = {
    avatar: (username || "10").slice(0, 2).toUpperCase(),
    controlScheme: "both",
    zoomMode: "auto",
    showNames: true,
    showPing: true,
    showKickRing: true,
    muted: false,
    volume: 0.65,
    touchControls: "auto",
  };
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

function formatClock(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function HaxBallGame({
  socket = null,
  currentUserId = 1,
  username = "Oyuncu",
  targetRoomCode = null,
  onBack,
}: HaxBallGameProps) {
  const [prefs, setPrefs] = useState<HaxClientPrefs>(() => loadInitialPrefs(username));
  const [draftSettings, setDraftSettings] = useState<HaxMatchSettings>(() => loadInitialSettings());
  const [rooms, setRooms] = useState<HaxRoomSummary[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active mode: 'hub' | 'solo' | 'multiplayer'
  const [mode, setMode] = useState<"hub" | "solo" | "multiplayer">("hub");
  const [roomState, setRoomState] = useState<HaxRoomState | null>(null);
  const [hudSnapshot, setHudSnapshot] = useState<HaxMatchSnapshot | null>(null);
  const [chatMessages, setChatMessages] = useState<HaxChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [showRoomMenuOverlay, setShowRoomMenuOverlay] = useState(false);
  const [showPrefsModal, setShowPrefsModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const recorderRef = useRef(new HaxballReplay());
  const replayRef = useRef<{ clip: ReplayClip; startedAt: number; renderer: HaxBallRenderer; introMs?: number; stage?: string } | null>(null);
  const [replayStage, setReplayStage] = useState<'goal' | 'wipe' | 'play'>('play');
  const [replay, setReplay] = useState<ReplayClip | null>(null);
  const lastGoalPlayback = useRef(-Infinity);
  const [goalReplays, setGoalReplays] = useState<ReplayClip[]>([]);
  const [lastReplay, setLastReplay] = useState<ReplayClip | null>(null);
  useEffect(() => {
    if (mode === 'hub' || hudSnapshot?.phase !== 'match_over') setLastReplay(null);
    if (mode === 'hub' || hudSnapshot?.phase === 'kickoff' || hudSnapshot?.phase === 'playing' || hudSnapshot?.phase === 'lobby') lastGoalPlayback.current = -Infinity;
  }, [mode, hudSnapshot?.phase]);
  const stopReplay = useCallback(() => { replayRef.current = null; setReplay(null); setReplayStage('play'); }, []);
  useEffect(() => {
    if (mode === 'hub') { recorderRef.current.reset(); setGoalReplays([]); stopReplay(); }
  }, [mode, stopReplay]);

  const display = useMemo(() => createHaxballDisplay(), []);
  const [displayNotice, setDisplayNotice] = useState('');
  const enterLandscape = useCallback(() => {
    if (!window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints < 1) return;
    setDisplayNotice('');
    void display.enter().then(setDisplayNotice);
  }, [display]);
  useEffect(() => { if (mode === 'hub') display.release(); }, [mode, display]);
  useEffect(() => () => display.release(), [display]);


  // Refs for decoupled 60Hz game loop (zero React re-renders per frame!)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<HaxBallRenderer | null>(null);
  const audioRef = useRef<HaxBallAudio | null>(null);
  const soloSimRef = useRef<HaxBallSimulation | null>(null);
  const renderSnapshotRef = useRef<HaxMatchSnapshot | null>(null);
  const targetSnapshotRef = useRef<HaxMatchSnapshot | null>(null);
  const settingsRef = useRef<HaxMatchSettings>(draftSettings);
  const prefsRef = useRef<HaxClientPrefs>(prefs);
  const modeRef = useRef(mode);
  const localPlayerIdRef = useRef<string>("local_player");
  const keysHeldRef = useRef<Set<string>>(new Set());
  const touchInputRef = useRef<HaxInputState>({ up: false, down: false, left: false, right: false, kick: false });
  const lastInputSentRef = useRef<string>("");
  const lastInputAt=useRef(0);
  const snapshotAt=useRef(0);
  const lastHudDigestRef = useRef<string>("");
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const joystickOriginRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const [joystickKnob, setJoystickKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const resetJoystick = useCallback(() => {
    joystickOriginRef.current = null;
    setJoystickKnob({ x: 0, y: 0 });
    Object.assign(touchInputRef.current, { up: false, down: false, left: false, right: false });
  }, []);
  const updateJoystick = useCallback((clientX: number, clientY: number) => {
    const origin = joystickOriginRef.current;
    if (!origin) return;
    const { x, y, ...directions } = joystickState(clientX - origin.x, clientY - origin.y);
    Object.assign(touchInputRef.current, directions);
    setJoystickKnob({ x, y });
  }, []);
  useEffect(() => {
    if (mode === 'hub' || replay || showRoomMenuOverlay || hudSnapshot?.paused || hudSnapshot?.phase === 'match_over') {
      resetJoystick(); touchInputRef.current.kick = false;
    }
  }, [mode, Boolean(replay), showRoomMenuOverlay, hudSnapshot?.paused, hudSnapshot?.phase, resetJoystick]);


  useEffect(() => {
    prefsRef.current = prefs;
    audioRef.current?.setMuted(prefs.muted);
    audioRef.current?.setVolume(prefs.volume);
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(draftSettings));
    } catch {
      // ignore storage errors
    }
  }, [draftSettings]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsTouchDevice("ontouchstart" in window || navigator.maxTouchPoints > 0);
    }
    rendererRef.current = new HaxBallRenderer();
    audioRef.current = new HaxBallAudio();
    audioRef.current.setMuted(prefsRef.current.muted);
    audioRef.current.setVolume(prefsRef.current.volume);
    return () => {
      document.body.dataset.state = "";
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<HaxClientPrefs>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
    if (patch.avatar !== undefined) {
      if (modeRef.current === "multiplayer" && socket?.connected) {
        socket.emit("haxball:set_avatar", { avatar: patch.avatar });
      } else if (soloSimRef.current) {
        const p = soloSimRef.current.players.get("local_player");
        if (p) {
          p.avatar = patch.avatar.trim().slice(0, 2);
          const snap = soloSimRef.current.getSnapshot();
          renderSnapshotRef.current = snap;
          setHudSnapshot(snap);
        }
      }
    }
  }, [socket]);

  const updateDraftSettings = useCallback((patch: Partial<HaxMatchSettings>) => {
    setDraftSettings((prev) => {
      const next = sanitizeSettings(patch, prev);
      settingsRef.current = next;
      return next;
    });
  }, []);

  // Push discrete HUD updates only when scoreboard/phase/roster actually changes
  const syncHudIfChanged = useCallback((snap: HaxMatchSnapshot, force = false) => {
    const digest = [
      snap.phase,
      snap.paused ? 1 : 0,
      Math.ceil(snap.pauseCountdown),
      Math.floor(snap.elapsedSec),
      snap.overtime ? 1 : 0,
      snap.scoreRed,
      snap.scoreBlue,
      snap.winner || "",
      snap.goalBanner?.scorerName || "",
      snap.players.map((p) => `${p.id}:${p.team}:${p.avatar}:${p.goals}:${p.assists}:${p.isAdmin ? 1 : 0}`).join(","),
    ].join("|");
    if (force || digest !== lastHudDigestRef.current) {
      lastHudDigestRef.current = digest;
      setHudSnapshot(snap);
    }
  }, []);

  // Launch Solo / Offline Practice Match immediately
  const startSoloSession = useCallback(
    (autoStartMatch = true) => {
      audioRef.current?.unlock();
      setErrorMessage(null);
      const sim = new HaxBallSimulation(settingsRef.current);
      sim.addPlayer({
        id: "local_player",
        userId: currentUserId,
        username: username || "Oyuncu",
        avatar: prefsRef.current.avatar || "10",
        team: "red",
        isBot: false,
        isHost: true,
        isAdmin: true,
      });
      sim.syncBots();

      const startEvents: HaxSimEvent[] = autoStartMatch ? sim.startMatch() : [];
      soloSimRef.current = sim;
      localPlayerIdRef.current = "local_player";
      const snap = sim.getSnapshot();
      renderSnapshotRef.current = snap;
      targetSnapshotRef.current = snap;
      syncHudIfChanged(snap, true);
      if (startEvents.length) {
        audioRef.current?.playEvents(startEvents);
      }

      setRoomState({
        roomCode: "SOLO",
        name: "Tek Oyunculu Saha",
        maxPlayers: 8,
        hasPassword: false,
        hostSocketId: "local_player",
        hostUserId: currentUserId,
        settings: sim.settings,
        snapshot: snap,
        chat: [
          {
            id: "sys_solo",
            senderId: "system",
            senderName: "Sistem",
            senderTeam: "system",
            text: "Antrenman maçı başladı! WASD veya Ok tuşlarıyla hareket et, Space/X ile şut çek.",
            timestamp: Date.now(),
          },
        ],
      });
      setChatMessages([
        {
          id: "sys_solo",
          senderId: "system",
          senderName: "Sistem",
          senderTeam: "system",
          text: "Antrenman maçı başladı! /avatar 7 gibi komutları sohbette kullanabilirsin.",
          timestamp: Date.now(),
        },
      ]);
      setShowRoomMenuOverlay(!autoStartMatch);
      setMode("solo");
      document.body.dataset.state = autoStartMatch ? "playing" : "paused";
      keysHeldRef.current.clear();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [currentUserId, username, syncHudIfChanged],
  );

  // Support ?autostart=1 for instant playable verification
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("autostart") === "1") {
      startSoloSession(true);
    }
  }, [startSoloSession]);

  // Socket.IO room list & real-time multiplayer handlers
  useEffect(() => {
    if (!socket) return;

    const refresh = () => {
      lastInputSentRef.current="";lastInputAt.current=0;
      socket.emit("haxball:get_rooms", (list: HaxRoomSummary[]) => {
        if (Array.isArray(list)) setRooms(list);
      });
    };

    const onRoomsList = (list: HaxRoomSummary[]) => {
      if (Array.isArray(list)) setRooms(list);
    };

    let lastPhase = targetSnapshotRef.current?.phase;
    const followMatchStart = (snapshot: HaxMatchSnapshot) => {
      if ((snapshot.phase === 'kickoff' && (lastPhase !== 'kickoff' || snapshot.tick === 0)) ||
          (snapshot.phase === 'playing' && (lastPhase === 'lobby' || lastPhase === 'match_over')) ||
          (snapshot.phase === 'match_over' && lastPhase !== 'match_over')) {
        setShowRoomMenuOverlay(false);
        setShowPrefsModal(false);
        setChatOpen(false);
      }
      lastPhase = snapshot.phase;
    };
    const onRoomState = (state: HaxRoomState) => {
      followMatchStart(state.snapshot);
      setRoomState(state);
      settingsRef.current = state.settings;
      targetSnapshotRef.current = state.snapshot;snapshotAt.current=performance.now();
      if (!renderSnapshotRef.current || state.snapshot.phase === "lobby") {
        renderSnapshotRef.current = cloneMotion(state.snapshot);
      }
      setChatMessages(state.chat || []);
      syncHudIfChanged(state.snapshot, true);
      if (state.snapshot.phase === "lobby") {
        setShowRoomMenuOverlay(true);
      }
    };

    const onTick = (payload: { snapshot: HaxMatchSnapshot; events?: HaxSimEvent[] }) => {
      if (!payload?.snapshot) return;
      followMatchStart(payload.snapshot);
      targetSnapshotRef.current = payload.snapshot;snapshotAt.current=performance.now();
      if (!renderSnapshotRef.current) {
        renderSnapshotRef.current = cloneMotion(payload.snapshot);
      }
      if (payload.events?.length) {
        audioRef.current?.playEvents(payload.events);
        rendererRef.current?.ingestEvents(payload.events, settingsRef.current);
      }
      syncHudIfChanged(payload.snapshot, false);
    };

    const onChatMsg = (msg: HaxChatMessage) => {
      setChatMessages((prev) => [...prev.slice(-49), msg]);
    };

    const onKicked = (payload: { reason?: string }) => {
      setMode("hub");
      setRoomState(null);
      setHudSnapshot(null);
      setErrorMessage(payload?.reason || "Odadan çıkarıldın.");
    };

    socket.on("haxball:rooms_list", onRoomsList);
    socket.on("haxball:room_state", onRoomState);
    socket.on("haxball:tick", onTick);
    socket.on("haxball:chat_message", onChatMsg);
    socket.on("haxball:kicked", onKicked);
    socket.on("connect", refresh);
    refresh();

    return () => {
      socket.off("haxball:rooms_list", onRoomsList);
      socket.off("haxball:room_state", onRoomState);
      socket.off("haxball:tick", onTick);
      socket.off("haxball:chat_message", onChatMsg);
      socket.off("haxball:kicked", onKicked);
      socket.off("connect", refresh);
    };
  }, [socket, syncHudIfChanged]);

  // Auto-join targetRoomCode if launched from an invite or Open Lobbies widget
  useEffect(() => {
    if (!targetRoomCode || !socket?.connected || mode !== "hub") return;
    socket.emit(
      "haxball:join_room",
      { roomCode: targetRoomCode, avatar: prefsRef.current.avatar },
      (res: { success: boolean; room?: HaxRoomState; error?: string }) => {
        if (res?.success && res.room) {
          localPlayerIdRef.current = socket.id || "";
          setRoomState(res.room);
          settingsRef.current = res.room.settings;
          renderSnapshotRef.current = cloneMotion(res.room.snapshot);
          targetSnapshotRef.current = res.room.snapshot;snapshotAt.current=performance.now();lastInputSentRef.current="";
          setChatMessages(res.room.chat || []);
          syncHudIfChanged(res.room.snapshot, true);
          setShowRoomMenuOverlay(res.room.snapshot.phase === "lobby");
          setMode("multiplayer");
        } else if (res?.error) {
          setErrorMessage(res.error);
        }
      },
    );
  }, [targetRoomCode, socket, mode, syncHudIfChanged]);

  const handleCreateRoom = useCallback(
    (payload: { name: string; password: string; maxPlayers: number }) => {
      if (!socket?.connected) {
        setErrorMessage("Çok oyunculu oda kurmak için sunucu bağlantısı gerekli.");
        return;
      }
      audioRef.current?.unlock();
      setErrorMessage(null);
      socket.emit(
        "haxball:create_room",
        {
          name: payload.name,
          password: payload.password,
          maxPlayers: payload.maxPlayers,
          avatar: prefsRef.current.avatar,
          settings: settingsRef.current,
        },
        (res: { success: boolean; room?: HaxRoomState; error?: string }) => {
          if (res?.success && res.room) {
            localPlayerIdRef.current = socket.id || "";
            setRoomState(res.room);
            settingsRef.current = res.room.settings;
            renderSnapshotRef.current = cloneMotion(res.room.snapshot);
            targetSnapshotRef.current = res.room.snapshot;snapshotAt.current=performance.now();lastInputSentRef.current="";
            setChatMessages(res.room.chat || []);
            syncHudIfChanged(res.room.snapshot, true);
            setShowRoomMenuOverlay(true);
            setMode("multiplayer");
          } else {
            setErrorMessage(res?.error || "Oda kurulamadı.");
          }
        },
      );
    },
    [socket, syncHudIfChanged],
  );

  const handleJoinRoom = useCallback(
    (roomCode: string, password?: string) => {
      if (!socket?.connected) {
        setErrorMessage("Sunucu bağlantısı yok.");
        return;
      }
      audioRef.current?.unlock();
      setErrorMessage(null);
      socket.emit(
        "haxball:join_room",
        { roomCode, password, avatar: prefsRef.current.avatar },
        (res: { success: boolean; room?: HaxRoomState; error?: string }) => {
          if (res?.success && res.room) {
            localPlayerIdRef.current = socket.id || "";
            setRoomState(res.room);
            settingsRef.current = res.room.settings;
            renderSnapshotRef.current = cloneMotion(res.room.snapshot);
            targetSnapshotRef.current = res.room.snapshot;snapshotAt.current=performance.now();lastInputSentRef.current="";
            setChatMessages(res.room.chat || []);
            syncHudIfChanged(res.room.snapshot, true);
            setShowRoomMenuOverlay(res.room.snapshot.phase === "lobby");
            setMode("multiplayer");
          } else {
            setErrorMessage(res?.error || "Odaya katılınamadı.");
          }
        },
      );
    },
    [socket, syncHudIfChanged],
  );

  const handleLeaveRoom = useCallback(() => {
    if (modeRef.current === "multiplayer" && socket?.connected) {
      socket.emit("haxball:leave_room");
    }
    soloSimRef.current = null;
    renderSnapshotRef.current = null;
    targetSnapshotRef.current = null;
    keysHeldRef.current.clear();
    setRoomState(null);
    setHudSnapshot(null);
    setShowRoomMenuOverlay(false);
    setShowPrefsModal(false);
    setChatOpen(false);
    setMode("hub");
  }, [socket]);

  // Unified room control helpers (works identically for Solo and Multiplayer)
  const isHostOrAdmin = useMemo(() => {
    if (mode === "solo") return true;
    if (!roomState || !hudSnapshot) return false;
    const myId = socket?.id || "";
    if (roomState.hostSocketId === myId) return true;
    const me = hudSnapshot.players.find((p) => p.id === myId);
    if (me?.isAdmin || me?.isHost) return true;
    return username.trim().toLowerCase() === "emirgan";
  }, [mode, roomState, hudSnapshot, socket, username]);

  const activeSettings = roomState?.settings || draftSettings;

  const updateActiveRoomSettings = useCallback(
    (patch: Partial<HaxMatchSettings>) => {
      if (mode === "solo" && soloSimRef.current) {
        const prevBots = soloSimRef.current.settings.botCount;
        const next = sanitizeSettings(patch, soloSimRef.current.settings);
        soloSimRef.current.applySettings(next);
        if (next.botCount !== prevBots) {
          soloSimRef.current.syncBots();
        }
        settingsRef.current = next;
        setDraftSettings(next);
        const snap = soloSimRef.current.getSnapshot();
        renderSnapshotRef.current = snap;
        targetSnapshotRef.current = snap;
        setRoomState((prev) => (prev ? { ...prev, settings: next, snapshot: snap } : prev));
        syncHudIfChanged(snap, true);
      } else if (mode === "multiplayer" && socket?.connected) {
        socket.emit("haxball:update_settings", { settings: patch }, (res: any) => {
          if (res && !res.success && res.error) setErrorMessage(res.error);
        });
      }
    },
    [mode, socket, syncHudIfChanged],
  );

  const handleMoveTeam = useCallback(
    (playerId: string, team: TeamId) => {
      if (mode === "solo" && soloSimRef.current) {
        soloSimRef.current.setPlayerTeam(playerId, team);
        const snap = soloSimRef.current.getSnapshot();
        renderSnapshotRef.current = snap;
        syncHudIfChanged(snap, true);
      } else if (mode === "multiplayer" && socket?.connected) {
        socket.emit("haxball:move_team", { playerId, team }, (res: any) => {
          if (res && !res.success && res.error) setErrorMessage(res.error);
        });
      }
    },
    [mode, socket, syncHudIfChanged],
  );

  const handleStartMatch = useCallback(() => {
    audioRef.current?.unlock();
    setErrorMessage(null);
    if (mode === "solo" && soloSimRef.current) {
      soloSimRef.current.syncBots();
      const evs = soloSimRef.current.startMatch();
      audioRef.current?.playEvents(evs);
      const snap = soloSimRef.current.getSnapshot();
      renderSnapshotRef.current = snap;
      targetSnapshotRef.current = snap;
      syncHudIfChanged(snap, true);
      setShowRoomMenuOverlay(false);
    } else if (mode === "multiplayer" && socket?.connected) {
      socket.emit("haxball:start_match", (res: any) => {
        if (res?.success) {
          setShowRoomMenuOverlay(false);
        } else if (res?.error) {
          setErrorMessage(res.error);
        }
      });
    }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [mode, socket, syncHudIfChanged]);

  const handleStopMatch = useCallback(() => {
    if (mode === "solo" && soloSimRef.current) {
      soloSimRef.current.stopMatch();
      const snap = soloSimRef.current.getSnapshot();
      renderSnapshotRef.current = snap;
      syncHudIfChanged(snap, true);
      setShowRoomMenuOverlay(true);
    } else if (mode === "multiplayer" && socket?.connected) {
      socket.emit("haxball:stop_match");
      setShowRoomMenuOverlay(true);
    }
  }, [mode, socket, syncHudIfChanged]);

  const handleTogglePause = useCallback(() => {
    const snap = renderSnapshotRef.current;
    if (!snap || snap.phase === "lobby" || snap.phase === "match_over") return;
    const nextPaused = !snap.paused;
    if (mode === "solo" && soloSimRef.current) {
      if (nextPaused) soloSimRef.current.setPaused(true);
      else soloSimRef.current.resumeImmediately();
      const nextSnap = soloSimRef.current.getSnapshot();
      renderSnapshotRef.current = nextSnap;
      syncHudIfChanged(nextSnap, true);
    } else if (mode === "multiplayer" && socket?.connected) {
      socket.emit("haxball:pause_match", { paused: nextPaused });
    }
  }, [mode, socket, syncHudIfChanged]);

  const handleShuffleTeams = useCallback(() => {
    if (mode === "solo" && soloSimRef.current) {
      const me = soloSimRef.current.players.get("local_player");
      if (me) {
        soloSimRef.current.setPlayerTeam("local_player", me.team === "red" ? "blue" : "red");
        soloSimRef.current.syncBots();
        const snap = soloSimRef.current.getSnapshot();
        renderSnapshotRef.current = snap;
        syncHudIfChanged(snap, true);
      }
    } else if (mode === "multiplayer" && socket?.connected) {
      socket.emit("haxball:shuffle_teams");
    }
  }, [mode, socket, syncHudIfChanged]);

  const handleSendChat = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const text = chatInput.trim();
      if (!text) {
        setChatOpen(false);
        return;
      }
      setChatInput("");
      if (mode === "multiplayer" && socket?.connected) {
        socket.emit("haxball:chat", { text }, (res: any) => {
          if (res && !res.success && res.error) setErrorMessage(res.error);
        });
      } else if (mode === "solo" && soloSimRef.current) {
        if (text.startsWith("/avatar ")) {
          const av = text.slice(8).trim().slice(0, 2);
          updatePrefs({ avatar: av });
          setChatMessages((prev) => [
            ...prev.slice(-49),
            {
              id: `sys_${Date.now()}`,
              senderId: "system",
              senderName: "Sistem",
              senderTeam: "system",
              text: `Avatarın "${av || "boş"}" olarak güncellendi.`,
              timestamp: Date.now(),
            },
          ]);
        } else if (text === "/clear_avatar") {
          updatePrefs({ avatar: "" });
        } else {
          setChatMessages((prev) => [
            ...prev.slice(-49),
            {
              id: `local_${Date.now()}`,
              senderId: "local_player",
              senderName: username,
              senderTeam: soloSimRef.current?.players.get("local_player")?.team || "red",
              text,
              timestamp: Date.now(),
            },
          ]);
        }
      }
    },
    [chatInput, mode, socket, updatePrefs, username],
  );

  // Mirror game state to document.body.dataset.state
  useEffect(() => {
    if (mode === "hub") {
      document.body.dataset.state = "title";
    } else if (hudSnapshot?.phase === "match_over") {
      document.body.dataset.state = "gameover";
    } else if (hudSnapshot?.paused || showRoomMenuOverlay) {
      document.body.dataset.state = "paused";
    } else {
      document.body.dataset.state = "playing";
    }
  }, [mode, hudSnapshot?.phase, hudSnapshot?.paused, showRoomMenuOverlay]);

  // Compute combined keyboard + touch input state
  const readCombinedInput = useCallback((): HaxInputState => {
    const keys = keysHeldRef.current;
    const scheme = prefsRef.current.controlScheme;
    const allowWasd = scheme === "both" || scheme === "wasd";
    const allowArrows = scheme === "both" || scheme === "arrows";
    const t = touchInputRef.current;

    const up = t.up || (allowWasd && keys.has("KeyW")) || (allowArrows && keys.has("ArrowUp"));
    const down = t.down || (allowWasd && keys.has("KeyS")) || (allowArrows && keys.has("ArrowDown"));
    const left = t.left || (allowWasd && keys.has("KeyA")) || (allowArrows && keys.has("ArrowLeft"));
    const right = t.right || (allowWasd && keys.has("KeyD")) || (allowArrows && keys.has("ArrowRight"));
    const kick =
      t.kick ||
      keys.has("Space") ||
      keys.has("KeyX") ||
      keys.has("ShiftLeft") ||
      keys.has("ShiftRight") ||
      keys.has("ControlLeft") ||
      keys.has("ControlRight") ||
      keys.has("Numpad0");

    return { up, down, left, right, kick };
  }, []);

  // Keyboard listeners + focus-loss key release hygiene
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) {
        if (e.code === "Escape") {
          (e.target as HTMLElement).blur();
          setChatOpen(false);
        }
        return;
      }

      if (modeRef.current === "hub") {
        if ((e.code === "Enter" || e.code === "Space") && !document.querySelector('[role="dialog"]')) {
          e.preventDefault();
          startSoloSession(true);
        }
        return;
      }

      // Active room shortcuts
      if (e.code === "KeyT") {
        e.preventDefault();
        setChatOpen(true);
        setTimeout(() => chatInputRef.current?.focus(), 20);
        return;
      }
      if (e.code === "KeyM") {
        e.preventDefault();
        setPrefs((prev) => ({ ...prev, muted: !prev.muted }));
        return;
      }
      if (e.code === "KeyP" || e.code === "Escape") {
        e.preventDefault();
        if (showPrefsModal) {
          setShowPrefsModal(false);
        } else if (chatOpen) {
          setChatOpen(false);
        } else {
          handleTogglePause();
        }
        return;
      }

      if (
        e.code === "ArrowUp" ||
        e.code === "ArrowDown" ||
        e.code === "ArrowLeft" ||
        e.code === "ArrowRight" ||
        e.code === "Space"
      ) {
        e.preventDefault();
      }
      audioRef.current?.unlock();
      keysHeldRef.current.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const clearKeys = () => {
      keysHeldRef.current.clear();
      resetJoystick();
      touchInputRef.current = { up: false, down: false, left: false, right: false, kick: false };
      if(modeRef.current==="multiplayer"&&socket?.connected)socket.emit("haxball:input",touchInputRef.current);
      lastInputSentRef.current="";
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearKeys);
    document.addEventListener("visibilitychange", clearKeys);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
      document.removeEventListener("visibilitychange", clearKeys);
    };
  }, [startSoloSession, handleTogglePause, showPrefsModal, chatOpen, resetJoystick, socket]);

  // Dedicated 60 FPS Canvas + Physics/Interpolation loop
  useEffect(() => {
    if (mode === "hub") return;
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    // Cache layout size; do not force a layout measurement in each animation frame.
    let observedCanvas: HTMLCanvasElement | null = null;
    let cssWidth=0,cssHeight=0;
    const measure=()=>{if(observedCanvas){const rect=observedCanvas.getBoundingClientRect();cssWidth=rect.width;cssHeight=rect.height;}};
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    window.addEventListener("resize",measure);

    const loop = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      // Catch up at up to 100ms/frame: 10–20 FPS phones keep the same 60Hz physics speed.
      const dt = Math.min(0.1, Math.max(0.001, rawDt));

      const input = replayRef.current ? { up: false, down: false, left: false, right: false, kick: false } : readCombinedInput();

      if (modeRef.current === "solo" && soloSimRef.current) {
        soloSimRef.current.setInput("local_player", input);
        accumulator += dt;
        let steps = 0;
        const events: HaxSimEvent[] = [];
        while (accumulator >= FIXED_DT && steps < 8) {
          const evs = soloSimRef.current.step();
          if (evs.length) events.push(...evs);
          accumulator -= FIXED_DT;
          steps++;
        }
        if (events.length) {
          audioRef.current?.playEvents(events);
          rendererRef.current?.ingestEvents(events, settingsRef.current);
        }
        const snap = soloSimRef.current.getSnapshot();
        renderSnapshotRef.current = snap;
        syncHudIfChanged(snap, false);
      } else if (modeRef.current === "multiplayer") {
        // Send input only when changed to minimize network traffic
        const key = `${input.up ? 1 : 0}${input.down ? 1 : 0}${input.left ? 1 : 0}${input.right ? 1 : 0}${input.kick ? 1 : 0}`;
        if(socket?.connected){
          if(key!==lastInputSentRef.current){
            lastInputSentRef.current=key;lastInputAt.current=now;socket.emit("haxball:input",input);
          }else if(now-lastInputAt.current>=250){
            lastInputAt.current=now;socket.volatile.emit("haxball:input",input);
          }
        }

        const target=targetSnapshotRef.current;
        if(target)renderSnapshotRef.current=smoothMotion(renderSnapshotRef.current,target,dt,now-snapshotAt.current);

      }

      // Record real match snapshots; replays only replace the local canvas draw.
      const live = modeRef.current === 'multiplayer' ? targetSnapshotRef.current : renderSnapshotRef.current;
      if (live) {
        if (replayRef.current && live.phase !== 'match_over' && live.phase !== 'goal_scored') stopReplay();
        const clip = recorderRef.current.record(live, now);
        const goalClip = recorderRef.current.takeGoalReplay();
        if (clip) { setLastReplay(clip); setGoalReplays(recorderRef.current.getGoals()); }
        if (goalClip) setGoalReplays(recorderRef.current.getGoals());
        const autoplay = goalClip || (now - lastGoalPlayback.current > 6000 ? clip : null);
        if (autoplay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          if (goalClip) lastGoalPlayback.current = now;
          const introMs = goalClip ? 1600 : 750;
          const stage = goalClip ? 'goal' : 'wipe';
          setReplayStage(stage);
          replayRef.current = { clip: autoplay, startedAt: now, renderer: new HaxBallRenderer(), introMs, stage };
          keysHeldRef.current.clear();
          touchInputRef.current = { up: false, down: false, left: false, right: false, kick: false };
          setShowRoomMenuOverlay(false);
          setChatOpen(false);
          setReplay(autoplay);
        }
      }
      const playback = replayRef.current;
      const elapsed = playback ? now - playback.startedAt : 0;
      const introMs = playback?.introMs || 0;
      if (playback) {
        const stage = elapsed >= introMs ? 'play' : introMs > 750 && elapsed < 850 ? 'goal' : 'wipe';
        if (playback.stage !== stage) { playback.stage = stage; setReplayStage(stage); }
      }
      const replayFrame = playback && elapsed >= introMs ? replaySnapshot(playback.clip, elapsed - introMs) : null;
      if (playback && elapsed >= introMs + playback.clip.duration) stopReplay();

      // Draw to canvas
      const canvas = canvasRef.current;
      const snapToDraw = replayFrame || renderSnapshotRef.current;
      if (canvas && snapToDraw && rendererRef.current) {
        if(observedCanvas!==canvas){if(observedCanvas)observer?.unobserve(observedCanvas);observedCanvas=canvas;observer?.observe(canvas);measure();}
        if(!observer)measure();
        if (cssWidth > 10 && cssHeight > 10) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const targetW = Math.round(cssWidth * dpr);
          const targetH = Math.round(cssHeight * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            (replayFrame && playback ? playback.renderer : rendererRef.current).render(
              ctx,
              cssWidth,
              cssHeight,
              snapToDraw,
              settingsRef.current,
              replayFrame ? { ...prefsRef.current, showNames: true, showKickRing: true } : prefsRef.current,
              localPlayerIdRef.current,
              dt,
            );
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {cancelAnimationFrame(rafId);observer?.disconnect();window.removeEventListener("resize",measure);};
  }, [mode, socket, readCombinedInput, syncHudIfChanged, stopReplay]);

  // Render Hub Browser
  if (mode === "hub") {
    return (
      <HaxBallLobbyBrowser
        username={username}
        isConnected={Boolean(socket?.connected)}
        rooms={rooms}
        prefs={prefs}
        draftSettings={draftSettings}
        errorMessage={errorMessage}
        onUpdatePrefs={updatePrefs}
        onUpdateDraftSettings={updateDraftSettings}
        onRefreshRooms={() => socket?.emit("haxball:get_rooms")}
        onStartSolo={() => { enterLandscape(); startSoloSession(true); }}
        onCreateRoom={(...args) => { enterLandscape(); handleCreateRoom(...args); }}
        onJoinRoom={(...args) => { enterLandscape(); handleJoinRoom(...args); }}
        onBack={onBack}
      />
    );
  }

  const players = hudSnapshot?.players || [];
  const redPlayers = players.filter((p) => p.team === "red");
  const bluePlayers = players.filter((p) => p.team === "blue");
  const spectators = players.filter((p) => p.team === "spectator");
  const myId = mode === "solo" ? "local_player" : socket?.id || "";
  const showTouch =
    prefs.touchControls === "on" || (prefs.touchControls === "auto" && isTouchDevice);
  const stadiumSpec = STADIUMS[activeSettings.stadium] || STADIUMS.classic;

  const totalPoss = (hudSnapshot?.stats.redPossessionTicks || 0) + (hudSnapshot?.stats.bluePossessionTicks || 0);
  const redPossPct = totalPoss > 0 ? Math.round(((hudSnapshot?.stats.redPossessionTicks || 0) / totalPoss) * 100) : 50;
  const bluePossPct = 100 - redPossPct;

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#0e151d] text-slate-100 select-none"
      data-testid="haxball-game-shell"
    >
      {displayNotice && <div role="status" className="fixed top-16 inset-x-3 z-30 flex items-start gap-2 rounded-xl border border-amber-400/40 bg-slate-950/95 p-3 text-xs text-amber-100">
        <span className="flex-1">{displayNotice}</span><button type="button" aria-label="Ekran uyarısını kapat" onClick={() => setDisplayNotice('')}>Kapat</button>
      </div>}
      {/* Full-viewport 2D Pitch Canvas (isolated from HUD re-renders) */}
      <canvas
        ref={canvasRef}
        data-testid="haxball-canvas"
        className="block h-full w-full"
        aria-label="KapsBall 2D futbol sahası"
      />

      {/* Top Perimeter HUD (pointer-events-none wrapper, no backdrop-blur over canvas) */}
      <div aria-hidden={Boolean(replay)} style={{ visibility: replay ? 'hidden' : undefined }} className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-2.5 sm:p-3">
        {/* Top-left: Room menu toggle & Room code */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setShowRoomMenuOverlay((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0d141c]/92 hover:bg-[#162230] border border-slate-700/90 text-xs font-semibold text-slate-100 shadow cursor-pointer whitespace-nowrap"
          >
            <Sliders size={14} /> Oda & Takımlar
          </button>
          {mode === "multiplayer" && roomState && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                navigator.clipboard?.writeText(roomState.roomCode).catch(() => {});
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1600);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0d141c]/92 hover:bg-[#162230] border border-slate-700/90 text-xs font-mono text-emerald-300 shadow cursor-pointer"
              title="Oda kodunu kopyala"
            >
              {copiedCode ? <Check size={13} /> : <Copy size={13} />}
              {roomState.roomCode}
            </button>
          )}
        </div>

        {/* Center Broadcast Scoreboard Bar */}
        <div
          className="pointer-events-auto flex items-center gap-3 px-4 py-1.5 rounded-lg bg-[#0d141c]/95 border border-slate-700/90 shadow-lg"
          aria-label="Skor tabelası"
          data-testid="haxball-scoreboard"
        >
          <div className="flex items-center gap-2">
            <KitDiscPreview kit={activeSettings.redKit} avatar="" size={18} />
            <span className="hidden sm:inline text-xs font-bold text-rose-300">KIRMIZI</span>
            <span className="text-xl font-black tabular-nums text-white leading-none">
              {hudSnapshot?.scoreRed ?? 0}
            </span>
          </div>

          <span className="text-slate-500 font-bold">-</span>

          <div className="flex items-center gap-2">
            <span className="text-xl font-black tabular-nums text-white leading-none">
              {hudSnapshot?.scoreBlue ?? 0}
            </span>
            <span className="hidden sm:inline text-xs font-bold text-sky-300">MAVİ</span>
            <KitDiscPreview kit={activeSettings.blueKit} avatar="" size={18} />
          </div>

          <div className="h-4 w-px bg-slate-700 mx-0.5" aria-hidden="true" />

          <div className="flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums text-slate-100">
            <span className={hudSnapshot?.overtime ? "text-amber-400" : ""}>
              {formatClock(hudSnapshot?.elapsedSec ?? 0)}
            </span>
            {activeSettings.timeLimit > 0 && !hudSnapshot?.overtime && (
              <span className="text-[11px] text-slate-400 font-normal">
                /{formatClock(activeSettings.timeLimit)}
              </span>
            )}
            {hudSnapshot?.overtime && (
              <span className="text-[10px] font-sans font-black text-amber-400">UZATMA</span>
            )}
          </div>
        </div>

        {/* Top-right compact utility icon cluster */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {showTouch && <button type="button" aria-label="Yatay ekran" title="Tam ekran ve yatay görünüm"
            onClick={enterLandscape}
            className="p-2 rounded-lg bg-[#0d141c]/92 hover:bg-[#162230] border border-slate-700/90 text-emerald-300 shadow cursor-pointer">
            <Smartphone size={15} className="rotate-90" />
          </button>}

          <button
            type="button"
            tabIndex={-1}
            aria-label="Sohbet"
            title="Sohbet (T)"
            onClick={(e) => {
              e.currentTarget.blur();
              setChatOpen((v) => !v);
            }}
            className={`p-2 rounded-lg border shadow cursor-pointer ${
              chatOpen
                ? "bg-emerald-600 border-emerald-500 text-white"
                : "bg-[#0d141c]/92 hover:bg-[#162230] border-slate-700/90 text-slate-200"
            }`}
          >
            <MessageSquare size={15} />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={prefs.muted ? "Sesi aç" : "Sesi kapat"}
            title="Ses (M)"
            onClick={(e) => {
              e.currentTarget.blur();
              updatePrefs({ muted: !prefs.muted });
            }}
            className="p-2 rounded-lg bg-[#0d141c]/92 hover:bg-[#162230] border border-slate-700/90 text-slate-200 shadow cursor-pointer"
          >
            {prefs.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Duraklat"
            title="Duraklat (P)"
            onClick={(e) => {
              e.currentTarget.blur();
              handleTogglePause();
            }}
            className="p-2 rounded-lg bg-[#0d141c]/92 hover:bg-[#162230] border border-slate-700/90 text-slate-200 shadow cursor-pointer"
          >
            {hudSnapshot?.paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Kişisel ayarlar"
            title="Ayarlar"
            onClick={(e) => {
              e.currentTarget.blur();
              setShowPrefsModal(true);
            }}
            className="p-2 rounded-lg bg-[#0d141c]/92 hover:bg-[#162230] border border-slate-700/90 text-slate-200 shadow cursor-pointer"
          >
            <Settings size={15} />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Odadan çık"
            title="Lobiye Dön"
            onClick={(e) => {
              e.currentTarget.blur();
              handleLeaveRoom();
            }}
            className="px-2.5 py-2 rounded-lg bg-rose-950/90 hover:bg-rose-900 border border-rose-800 text-xs font-bold text-rose-100 shadow cursor-pointer"
          >
            Çık
          </button>
        </div>
      </div>

      {/* Goal Celebration Banner */}
      {hudSnapshot?.phase === "goal_scored" && (!replay || replayStage === 'goal') && hudSnapshot.goalBanner && (
        <div
          className="pointer-events-none fixed inset-x-0 top-[20%] z-40 flex justify-center px-4" data-testid="haxball-goal-announcement"
          role="status"
        >
          <div
            className="px-7 py-3.5 rounded-xl border-2 text-center shadow-2xl"
            style={{
              backgroundColor:
                hudSnapshot.goalBanner.scoringTeam === "red"
                  ? "rgba(153, 27, 27, 0.94)"
                  : "rgba(30, 58, 138, 0.94)",
              borderColor:
                hudSnapshot.goalBanner.scoringTeam === "red" ? "#FCA5A5" : "#93C5FD",
            }}
          >
            <div className="text-2xl sm:text-3xl font-black tracking-wide text-white">
              {hudSnapshot.goalBanner.scoringTeam === "red" ? "KIRMIZI GOL ATTI!" : "MAVİ GOL ATTI!"}
            </div>
            <div className="text-sm font-semibold text-white/95 mt-0.5">
              {hudSnapshot.goalBanner.isOwnGoal
                ? `Kendi Kalesine · ${hudSnapshot.goalBanner.scorerName}`
                : hudSnapshot.goalBanner.scorerName}
              {hudSnapshot.goalBanner.assistName && (
                <span className="text-white/80"> · Asist: {hudSnapshot.goalBanner.assistName}</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unpause Countdown Banner */}
      {hudSnapshot?.paused && hudSnapshot.pauseCountdown > 0 && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div className="px-8 py-4 rounded-xl bg-[#0d141c]/95 border border-emerald-500 text-center shadow-2xl">
            <div className="text-xs font-semibold text-slate-300">Oyun devam ediyor</div>
            <div className="text-5xl font-black tabular-nums text-emerald-400 mt-1">
              {Math.ceil(hudSnapshot.pauseCountdown)}
            </div>
          </div>
        </div>
      )}

      {/* Paused Modal (when paused without active countdown and room menu isn't covering) */}
      {hudSnapshot?.paused && hudSnapshot.pauseCountdown === 0 && !showRoomMenuOverlay && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-[#111a24] border border-slate-700 p-5 text-center space-y-4 shadow-2xl">
            <h2 className="text-xl font-black text-white">Maç Duraklatıldı</h2>
            <p className="text-xs text-slate-400">
              {stadiumSpec.name} · Skor {hudSnapshot.scoreRed} - {hudSnapshot.scoreBlue}
            </p>
            <div className="flex flex-col gap-2">
              {isHostOrAdmin && (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  Devam Et (P)
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRoomMenuOverlay(true)}
                className="w-full py-2.5 rounded-lg bg-[#1a2838] hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-100 cursor-pointer"
              >
                Takımlar & Stadyum Ayarları
              </button>
              {isHostOrAdmin && (
                <button
                  type="button"
                  onClick={handleStartMatch}
                  className="w-full py-2.5 rounded-lg bg-[#1a2838] hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 cursor-pointer"
                >
                  Maçı Yeniden Başlat
                </button>
              )}
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="w-full py-2.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-800 text-xs font-bold text-rose-100 cursor-pointer"
              >
                Oda Listesine Dön
              </button>
            </div>
          </div>
        </div>
      )}

      {replay && replayStage === 'wipe' && <div data-testid="haxball-replay-transition" className="fixed inset-0 z-50 pointer-events-none overflow-hidden"><div className="h-full w-full flex items-center justify-center bg-gradient-to-r from-slate-950 via-emerald-900 to-slate-950" style={{ animation: 'hax-replay-wipe 750ms ease-in-out both' }}><span className="text-4xl sm:text-6xl font-black tracking-[.18em] text-white">TEKRAR</span></div><style>{`@keyframes hax-replay-wipe { 0% {transform:translateX(-105%) skewX(0deg)} 22%,78% {transform:translateX(0) skewX(0deg)} 100% {transform:translateX(105%) skewX(0deg)} }`}</style></div>}
      {replay && replayStage === 'play' && <div data-testid="haxball-instant-replay" className="fixed inset-0 z-40 pointer-events-none flex flex-col justify-between p-4 sm:p-6" aria-label="Kısa pozisyon tekrarı">
        <div className="flex justify-between items-start gap-3">
          <div className="rounded-lg border-2 border-emerald-300 bg-slate-950/95 px-4 py-3 text-white shadow-xl" role="status">
            <div className="flex items-center gap-2 text-xs font-black tracking-widest"><RotateCcw size={14} className="text-emerald-300" /> TEKRAR · REPLAY</div>
            <div className="mt-1 text-[10px] text-slate-300">{replay.label} · {Math.ceil(replay.duration / 1000)} saniye</div>
          </div>
          <button type="button" autoFocus onClick={stopReplay} className="pointer-events-auto min-h-11 rounded-lg bg-slate-950/90 px-4 py-2 border border-white/30 text-sm font-bold text-white">Tekrarı geç →</button>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-white/20"><div className="h-full origin-left bg-emerald-300" style={{ animation: `hax-replay-countdown ${replay.duration}ms linear forwards` }} /></div>
        <style>{`@keyframes hax-replay-countdown { from { transform: scaleX(1) } to { transform: scaleX(0) } }`}</style>
      </div>}

      {/* Match Over Summary Modal */}
      {hudSnapshot?.phase === "match_over" && !replay && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-xl bg-[#111a24] border border-slate-700 p-4 sm:p-6 space-y-5 shadow-2xl">
            <div className="text-center space-y-1">
              <div className="text-xs font-semibold text-emerald-400">MAÇ SONA ERDİ</div>
              <h2 className="text-2xl font-black text-white">
                {hudSnapshot.winner === "red"
                  ? "Kırmızı Takım Kazandı!"
                  : hudSnapshot.winner === "blue"
                  ? "Mavi Takım Kazandı!"
                  : "Berabere Bitti!"}
              </h2>
              <div className="flex items-center justify-center gap-4 pt-2">
                <KitDiscPreview kit={activeSettings.redKit} avatar="" size={28} />
                <span className="text-4xl font-black tabular-nums text-white">
                  {hudSnapshot.scoreRed} - {hudSnapshot.scoreBlue}
                </span>
                <KitDiscPreview kit={activeSettings.blueKit} avatar="" size={28} />
              </div>
            </div>

            {/* Match Stats */}
            <div className="grid grid-cols-3 gap-2 text-center p-3 rounded-lg bg-[#0d141c] border border-slate-800 text-xs">
              <div>
                <div className="text-slate-400">Topla Oynama</div>
                <div className="font-mono font-bold text-white mt-0.5 tabular-nums">
                  %{redPossPct} / %{bluePossPct}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Şut Sayısı</div>
                <div className="font-mono font-bold text-white mt-0.5 tabular-nums">
                  {hudSnapshot.stats.redShots} / {hudSnapshot.stats.blueShots}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Süre</div>
                <div className="font-mono font-bold text-white mt-0.5 tabular-nums">
                  {formatClock(hudSnapshot.elapsedSec)}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-3 space-y-2">
              <button type="button" disabled={!lastReplay} onClick={() => {
                if (!lastReplay) return;
                replayRef.current = { clip: lastReplay, startedAt: performance.now(), renderer: new HaxBallRenderer() };
                setShowRoomMenuOverlay(false);
                setReplay(lastReplay);
              }} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
                <RotateCcw size={16} /> Son tekrarı izle
              </button>
              <p className="text-[11px] text-slate-300">{lastReplay ? `${lastReplay.label} · ${Math.ceil(lastReplay.duration / 1000)} saniye. Tekrarı kaçırdıysan buradan yeniden izle.` : 'Bu maç için yeterli tekrar kaydı yok. Maçı bu ekranda açık tutarak oyna; kayıt sonraki maçta oluşur.'}</p>
            </div>

            <div className="rounded-xl border border-sky-400/30 bg-sky-400/5 p-3 space-y-2" aria-label="Maçın gol tekrarları">
              <button type="button" disabled={!goalReplays.length} onClick={() => {
                const clip = allGoalsReplay(goalReplays); if (!clip) return;
                replayRef.current = { clip, startedAt: performance.now(), renderer: new HaxBallRenderer() };
                setReplayStage('play'); setShowRoomMenuOverlay(false); setReplay(clip);
              }} className="min-h-11 rounded-lg bg-sky-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Tüm golleri izle ({goalReplays.length})</button>
              <p className="text-xs text-slate-300">Bu ekranda takip ettiğin goller · Her gol 3 saniye. İstersen aşağıdan tek tek izle.</p>
              <div className="flex flex-wrap gap-2">{goalReplays.map((clip, i) => <button key={i} type="button" onClick={() => {
                replayRef.current = { clip, startedAt: performance.now(), renderer: new HaxBallRenderer() };
                setReplayStage('play'); setShowRoomMenuOverlay(false); setReplay(clip);
              }} className="min-h-10 rounded-lg border border-sky-300/30 bg-slate-900 px-3 py-2 text-xs text-white">{i + 1}. gol · {clip.label}</button>)}</div>
            </div>

            <HaxballMatchReport snapshot={hudSnapshot} />

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Odadan Çık
              </button>
              <button
                type="button"
                onClick={() => setShowRoomMenuOverlay(true)}
                className="px-4 py-2 rounded-lg bg-[#1c2b3b] hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                Takımları Düzenle
              </button>
              {isHostOrAdmin && (
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStartMatch}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  <RotateCcw size={14} /> Tekrar Oyna
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Authentic HaxBall Room Lobby & Team Management Overlay */}
      {showRoomMenuOverlay && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Oda lobisi ve takım yönetimi"
        >
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#111a24] border border-slate-700 p-4 sm:p-5 space-y-5 shadow-2xl">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div>
                <h2 className="text-lg font-black text-white">
                  {roomState?.name || "HaxBall Odası"}
                  {mode === "multiplayer" && roomState && (
                    <span className="ml-2 text-xs font-mono text-emerald-400">({roomState.roomCode})</span>
                  )}
                </h2>
                <p className="text-xs text-slate-400">
                  {stadiumSpec.name} ·{" "}
                  {activeSettings.scoreLimit === 0 ? "Sınırsız skor" : `${activeSettings.scoreLimit} golde biter`} ·{" "}
                  {activeSettings.timeLimit === 0 ? "Sınırsız süre" : `${Math.round(activeSettings.timeLimit / 60)} dk`}
                  {activeSettings.botCount > 0 && (
                    <>
                      {" "}·{" "}
                      <span className={activeSettings.botDifficulty === "kapstreme" ? "text-amber-300 font-semibold" : "text-slate-300"}>
                        {activeSettings.botCount} Bot ({BOT_DIFFICULTY_LABELS[activeSettings.botDifficulty]})
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hudSnapshot?.phase !== "lobby" && (
                  <button
                    type="button"
                    onClick={() => setShowRoomMenuOverlay(false)}
                    className="px-3.5 py-2 rounded-lg bg-[#1c2b3b] hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white cursor-pointer"
                  >
                    Sahaya Dön
                  </button>
                )}
                {isHostOrAdmin && hudSnapshot?.phase !== "lobby" && (
                  <button
                    type="button"
                    onClick={handleStopMatch}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/60 text-xs font-bold text-amber-200 cursor-pointer"
                  >
                    <Square size={13} /> Maçı Durdur
                  </button>
                )}
                {isHostOrAdmin && (
                  <button
                    type="button"
                    data-start="true"
                    onClick={handleStartMatch}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <Play size={14} /> {hudSnapshot?.phase === "lobby" ? "Maçı Başlat" : "Yeniden Başlat"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLeaveRoom}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-800 text-xs font-bold text-rose-100 cursor-pointer"
                >
                  <ArrowLeft size={13} /> Ayrıl
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="px-3 py-2 rounded-lg bg-rose-950/70 border border-rose-700 text-xs text-rose-200">
                {errorMessage}
              </div>
            )}

            {/* 3-Column Classic HaxBall Team Selector */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-300">Takımlar (Tıklayarak taraf seç)</h3>
                {isHostOrAdmin && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateActiveRoomSettings({ teamsLocked: !activeSettings.teamsLocked })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-semibold cursor-pointer ${
                        activeSettings.teamsLocked
                          ? "bg-amber-600/25 border-amber-500 text-amber-200"
                          : "bg-[#15212f] border-slate-700 text-slate-300 hover:text-white"
                      }`}
                    >
                      {activeSettings.teamsLocked ? <Lock size={12} /> : <Unlock size={12} />}
                      {activeSettings.teamsLocked ? "Takımlar Kilitli" : "Takımları Kilitle"}
                    </button>
                    <button
                      type="button"
                      onClick={handleShuffleTeams}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#15212f] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      <Shuffle size={12} /> Dengele / Karıştır
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(
                  [
                    { id: "red" as const, title: "Kırmızı Takım", list: redPlayers, accent: "border-rose-700/70", kit: activeSettings.redKit },
                    { id: "spectator" as const, title: "İzleyiciler", list: spectators, accent: "border-slate-700", kit: null },
                    { id: "blue" as const, title: "Mavi Takım", list: bluePlayers, accent: "border-sky-700/70", kit: activeSettings.blueKit },
                  ] as const
                ).map((col) => (
                  <div
                    key={col.id}
                    className={`rounded-lg bg-[#0d141c] border ${col.accent} p-3 flex flex-col gap-2 min-h-[140px]`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                      <div className="flex items-center gap-2">
                        {col.kit && <KitDiscPreview kit={col.kit} avatar="" size={18} />}
                        <span className="text-xs font-bold text-white">
                          {col.title} ({col.list.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={activeSettings.teamsLocked && !isHostOrAdmin}
                        onClick={() => handleMoveTeam(myId, col.id)}
                        className="px-2 py-1 rounded bg-[#182534] hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer disabled:opacity-40"
                      >
                        Katıl
                      </button>
                    </div>

                    <div className="space-y-1.5 flex-1">
                      {col.list.length === 0 ? (
                        <p className="text-[11px] text-slate-500 py-3 text-center">Oyuncu yok</p>
                      ) : (
                        col.list.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded bg-[#15202d] text-xs"
                          >
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span className="font-mono text-[10px] text-amber-300 w-5 text-center shrink-0">
                                {p.avatar || "·"}
                              </span>
                              <span className="truncate font-medium text-slate-100">
                                {p.username}
                                {p.isHost && <span className="ml-1 text-[10px] text-emerald-400">(Kurucu)</span>}
                              </span>
                            </div>

                            {isHostOrAdmin && (
                              <div className="flex items-center gap-1 shrink-0">
                                {p.isBot && <select aria-label={`${p.username} pozisyonu`} value={activeSettings.botRoles?.[p.id] || 'general'} onChange={e => updateActiveRoomSettings({ botRoles: { ...activeSettings.botRoles, [p.id]: e.target.value as 'general' | 'keeper' | 'defender' | 'attacker' } })} className="min-h-9 max-w-24 rounded border border-slate-600 bg-slate-900 px-1 text-xs text-white">
                                  <option value="general">Genel</option><option value="keeper">Kaleci</option><option value="defender">Defans</option><option value="attacker">Atak</option>
                                </select>}
                                {col.id !== "red" && (
                                  <button
                                    type="button"
                                    title="Kırmızıya taşı"
                                    onClick={() => handleMoveTeam(p.id, "red")}
                                    className="px-1.5 py-0.5 rounded bg-rose-900/70 hover:bg-rose-800 text-[10px] font-bold text-rose-100 cursor-pointer"
                                  >
                                    K
                                  </button>
                                )}
                                {col.id !== "spectator" && !p.isBot && (
                                  <button
                                    type="button"
                                    title="İzleyiciye al"
                                    onClick={() => handleMoveTeam(p.id, "spectator")}
                                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
                                  >
                                    İ
                                  </button>
                                )}
                                {col.id !== "blue" && (
                                  <button
                                    type="button"
                                    title="Maviye taşı"
                                    onClick={() => handleMoveTeam(p.id, "blue")}
                                    className="px-1.5 py-0.5 rounded bg-sky-900/70 hover:bg-sky-800 text-[10px] font-bold text-sky-100 cursor-pointer"
                                  >
                                    M
                                  </button>
                                )}
                                {mode === "multiplayer" && !p.isBot && !p.isHost && p.id !== myId && (
                                  <>
                                    <button
                                      type="button"
                                      title="Yönetici yetkisi ver/al"
                                      onClick={() => socket?.emit("haxball:toggle_admin", { playerId: p.id })}
                                      className={`p-1 rounded cursor-pointer ${
                                        p.isAdmin
                                          ? "bg-amber-600/30 text-amber-300"
                                          : "bg-slate-800 text-slate-400 hover:text-white"
                                      }`}
                                    >
                                      <Shield size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      title="Odadan at"
                                      onClick={() => socket?.emit("haxball:kick_player", { playerId: p.id })}
                                      className="p-1 rounded bg-rose-950 text-rose-300 hover:bg-rose-900 cursor-pointer"
                                    >
                                      <UserMinus size={11} />
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Room Customization Editor */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-300">Oda Özelleştirme (Stadyum, Kurallar, Formalar & Fizik)</h3>
                {!isHostOrAdmin && (
                  <span className="text-[11px] text-slate-400">Yalnızca oda sahibi düzenleyebilir</span>
                )}
              </div>
              <HaxBallCustomizePanel
                settings={activeSettings}
                disabled={!isHostOrAdmin}
                onChange={updateActiveRoomSettings}
              />
            </div>
          </div>
        </div>
      )}

      {/* Personal Preferences Modal */}
      {showPrefsModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-[#111a24] border border-slate-700 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h2 className="text-base font-bold text-white">Kişisel Oyun Ayarları</h2>
              <button
                type="button"
                onClick={() => setShowPrefsModal(false)}
                className="px-2.5 py-1 rounded text-xs text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                Kapat
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-300">Avatar / Forma Numarası (1–2 karakter)</span>
                <input
                  type="text"
                  maxLength={2}
                  value={prefs.avatar}
                  onChange={(e) => updatePrefs({ avatar: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-sm font-bold text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-300">Hareket Tuşları</span>
                <select
                  value={prefs.controlScheme}
                  onChange={(e) => updatePrefs({ controlScheme: e.target.value as HaxClientPrefs["controlScheme"] })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-xs text-white"
                >
                  <option value="both">WASD + Ok Tuşları (İkisi de aktif)</option>
                  <option value="wasd">Sadece WASD</option>
                  <option value="arrows">Sadece Ok Tuşları</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-300">Kamera Yakınlaştırma</span>
                <select
                  value={prefs.zoomMode}
                  onChange={(e) => updatePrefs({ zoomMode: e.target.value as HaxClientPrefs["zoomMode"] })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-xs text-white"
                >
                  <option value="auto">Otomatik (Sahaya göre)</option>
                  <option value="1.0">Tam Saha (1.0x)</option>
                  <option value="1.25">Yakın Takip (1.25x)</option>
                  <option value="1.5">Çok Yakın (1.5x)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-300">Ses Seviyesi</span>
                  <span className="font-mono text-emerald-400">{Math.round(prefs.volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={prefs.volume}
                  onChange={(e) => updatePrefs({ volume: Number(e.target.value), muted: false })}
                  className="w-full accent-emerald-500"
                />
              </label>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.showNames}
                    onChange={(e) => updatePrefs({ showNames: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  <span>İsimleri göster</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.showKickRing}
                    onChange={(e) => updatePrefs({ showKickRing: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  <span>Şut halkası</span>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-300">Dokunmatik Mobil Kontroller</span>
                <select
                  value={prefs.touchControls}
                  onChange={(e) => updatePrefs({ touchControls: e.target.value as HaxClientPrefs["touchControls"] })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-xs text-white"
                >
                  <option value="auto">Otomatik (Sadece dokunmatik cihazda)</option>
                  <option value="on">Her zaman açık</option>
                  <option value="off">Kapalı</option>
                </select>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom-Left Room Chat */}
      <div className="pointer-events-none fixed bottom-3 left-3 z-20 w-72 sm:w-80">
        {chatOpen ? (
          <div className="pointer-events-auto rounded-lg bg-[#0d141c]/95 border border-slate-700 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-800 text-[11px] font-semibold text-slate-300">
              <span>Oda Sohbeti (/avatar, /colors)</span>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Gizle
              </button>
            </div>
            <div className="max-h-36 overflow-y-auto px-3 py-2 space-y-1 text-xs">
              {chatMessages.slice(-20).map((m) => (
                <div key={m.id} className="leading-snug break-words">
                  {m.senderTeam === "system" ? (
                    <span className="text-emerald-400">{m.text}</span>
                  ) : (
                    <>
                      <span
                        className={`font-bold mr-1.5 ${
                          m.senderTeam === "red"
                            ? "text-rose-400"
                            : m.senderTeam === "blue"
                            ? "text-sky-400"
                            : "text-slate-300"
                        }`}
                      >
                        {m.senderName}:
                      </span>
                      <span className="text-slate-100">{m.text}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={handleSendChat} className="flex border-t border-slate-800">
              <input
                ref={chatInputRef}
                type="text"
                maxLength={200}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Mesaj yaz veya /avatar 10..."
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
              >
                Gönder
              </button>
            </form>
          </div>
        ) : (
          <div className="hidden sm:block text-[11px] text-white/75 drop-shadow">
            WASD / Oklar · Space / X Şut · P Duraklat · T Sohbet
          </div>
        )}
      </div>

      {/* Ergonomic Mobile / Touch Virtual Joystick & Kick Button */}
      {showTouch && !replay && !showRoomMenuOverlay && !hudSnapshot?.paused && hudSnapshot?.phase !== "match_over" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex items-end justify-between px-6">
          {/* Virtual Joystick */}
          <div
            aria-label="Hareket joystick’i" data-testid="haxball-joystick"
            className="pointer-events-auto relative w-[136px] h-[136px] rounded-full bg-slate-950/60 border-2 border-white/25 touch-none"
            onPointerDown={(e) => {
              if (joystickOriginRef.current) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              joystickOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: e.pointerId };
              updateJoystick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (joystickOriginRef.current?.id === e.pointerId) updateJoystick(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => { if (joystickOriginRef.current?.id === e.pointerId) resetJoystick(); }}
            onPointerCancel={(e) => { if (joystickOriginRef.current?.id === e.pointerId) resetJoystick(); }}
            onLostPointerCapture={(e) => { if (joystickOriginRef.current?.id === e.pointerId) resetJoystick(); }}
          >
            <div
              className="absolute left-1/2 top-1/2 w-[52px] h-[52px] -ml-[26px] -mt-[26px] rounded-full bg-white/85 border-2 border-slate-900 shadow"
              style={{ transform: `translate(${joystickKnob.x}px, ${joystickKnob.y}px)` }}
            />
          </div>

          {/* Dedicated Kick Button */}
          <button
            type="button"
            className="pointer-events-auto w-24 h-24 rounded-full bg-emerald-600/90 active:bg-emerald-500 border-2 border-white/70 text-sm font-black text-white shadow-lg touch-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              audioRef.current?.unlock();
              touchInputRef.current.kick = true;
            }}
            onPointerUp={() => {
              touchInputRef.current.kick = false;
            }}
            onPointerCancel={() => {
              touchInputRef.current.kick = false;
            }}
          >
            ŞUT
          </button>
        </div>
      )}
    </div>
  );
}
