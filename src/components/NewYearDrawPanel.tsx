import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Socket } from "socket.io-client";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  FlaskConical,
  Gift,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Timer,
  Trophy,
  UserCheck,
  Users,
  WifiOff,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import Avatar from "./Avatar";
import CinematicDrawStage from "./newYearDraw/CinematicDrawStage";
import DevTimelineScrubber from "./newYearDraw/DevTimelineScrubber";
import DrawCountdownBanner from "./newYearDraw/DrawCountdownBanner";
import { useNewYearDrawAudio } from "../utils/useNewYearDrawAudio";
import { getApiUrl, getAuthHeaders } from "../utils/api";
import {
  FILM_TITLE_TR,
  FILM_TOTAL_DURATION_MS,
  getActiveShowMoment,
  getRealCountdownSecondsLeft,
  getRevealedBoxCountAt,
  NewYearDrawAssignableUser,
  NewYearDrawCountdownTest,
  NewYearDrawParticipantPublic,
  NewYearDrawPublicState,
  NewYearDrawResetEvent,
  NewYearDrawRevealResult,
  NewYearDrawShowPlan,
  NewYearDrawStartedEvent,
} from "../shared/newYearDraw";

export interface NewYearDrawPanelProps {
  socket: Socket | null;
  currentUserId: number;
  currentUsername: string;
  onBackToMain: () => void;
  isGlobalOverlay?: boolean;
  initialCountdownTest?: NewYearDrawCountdownTest | null;
}

interface DemoSessionLocal {
  sessionId: string;
  startedAtMs: number;
  serverNowMs: number;
  timing: {
    countdownMs: number;
    stepIntervalMs: number;
    totalDurationMs: number;
  };
  showPlan?: NewYearDrawShowPlan | null;
  participants: Array<{
    id: number;
    fullName: string;
    displayOrder: number;
  }>;
}

/** Constant placeholder glyphs so every concealed box has identical geometry and width */
const CONCEALED_MASK_TEXT = "İSİM SOYİSİM";

function normalizeTr(value: string): string {
  return value.toLocaleLowerCase("tr-TR").trim();
}

export default function NewYearDrawPanel({
  socket,
  onBackToMain,
  isGlobalOverlay = false,
  initialCountdownTest = null,
}: NewYearDrawPanelProps) {
  const stageRootRef = useRef<HTMLDivElement | null>(null);

  const [drawState, setDrawState] = useState<NewYearDrawPublicState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [socketDisconnected, setSocketDisconnected] = useState<boolean>(
    socket ? !socket.connected : false
  );

  // Clock offset to synchronize countdown & sequential reveal with server time
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(() =>
    initialCountdownTest && typeof initialCountdownTest.serverNowMs === "number"
      ? initialCountdownTest.serverNowMs - Date.now()
      : 0
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Fullscreen presentation mode
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Official draw start / reset confirmation & loading
  const [showStartConfirm, setShowStartConfirm] = useState<boolean>(false);
  const [startingOfficial, setStartingOfficial] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [resettingOfficial, setResettingOfficial] = useState<boolean>(false);

  // Demo mode (Emirgan exclusive — never touches official DB or broadcasts)
  const [demoSession, setDemoSession] = useState<DemoSessionLocal | null>(null);
  const [startingDemo, setStartingDemo] = useState<boolean>(false);
  // Strictly dev/demo-only virtual timeline controls (never active during official draw)
  const [demoPaused, setDemoPaused] = useState<boolean>(false);
  const [demoSpeed, setDemoSpeed] = useState<1 | 2 | 4>(1);
  const [demoAnchorElapsedMs, setDemoAnchorElapsedMs] = useState<number>(0);
  const [demoAnchorRealMs, setDemoAnchorRealMs] = useState<number>(() => Date.now());
  const [demoReconnectNonce, setDemoReconnectNonce] = useState<number>(0);
  const [demoReconnectNotice, setDemoReconnectNotice] = useState<string | null>(null);

  // Global Countdown Finish Rehearsal (Emirgan triggered -> broadcasts to ALL connected users, reverts on finish)
  const [countdownTest, setCountdownTest] = useState<NewYearDrawCountdownTest | null>(
    initialCountdownTest
  );
  const [countdownTestBusy, setCountdownTestBusy] = useState<boolean>(false);

  // Private reveal modal state (cleared immediately on close)
  const [revealResult, setRevealResult] = useState<NewYearDrawRevealResult | null>(null);
  const [revealingParticipantId, setRevealingParticipantId] = useState<number | null>(null);

  // Emirgan participant management drawer
  const [isManageOpen, setIsManageOpen] = useState<boolean>(false);
  const [assignableUsers, setAssignableUsers] = useState<NewYearDrawAssignableUser[]>([]);
  const [usersLoading, setUsersLoading] = useState<boolean>(false);
  const [manageFilter, setManageFilter] = useState<"all" | "unassigned" | "assigned">("all");
  const [manageSearch, setManageSearch] = useState<string>("");
  const [savingParticipantId, setSavingParticipantId] = useState<number | null>(null);
  const [openSelectorForId, setOpenSelectorForId] = useState<number | null>(null);
  const [newParticipantUserId, setNewParticipantUserId] = useState("");
  const [rosterSaving, setRosterSaving] = useState(false);
  const [selectorQuery, setSelectorQuery] = useState<string>("");

  const isDemoMode = demoSession !== null;

  const fetchOfficialState = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/new-year-draw/state"), {
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Çekiliş durumu yüklenemedi.");
        return;
      }
      const typed = data as NewYearDrawPublicState;
      setDrawState(typed);
      setClockOffsetMs(typed.serverNowMs - Date.now());
      setNowMs(Date.now());
      setCountdownTest(typed.countdownTest ?? null);
      setErrorMessage(null);
    } catch {
      setErrorMessage("Sunucuya bağlanılamadı. Bağlantınızı kontrol edip yeniden deneyin.");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAssignableUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/new-year-draw/users"), {
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Kullanıcı listesi yüklenemedi.");
        return;
      }
      setAssignableUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setErrorMessage("Kullanıcı listesi alınırken bağlantı hatası oluştu.");
    } finally {
      setUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOfficialState(true);
  }, [fetchOfficialState]);

  // Load assignable users whenever Emirgan opens management drawer
  useEffect(() => {
    if (isManageOpen && drawState?.viewer.canManageParticipants) {
      fetchAssignableUsers();
    }
  }, [isManageOpen, drawState?.viewer.canManageParticipants, fetchAssignableUsers]);

  // Real-time Socket.IO synchronization & reconnect recovery
  useEffect(() => {
    if (!socket) return;

    setSocketDisconnected(!socket.connected);

    const handleConnect = () => {
      setSocketDisconnected(false);
      fetchOfficialState(false);
    };

    const handleDisconnect = () => {
      setSocketDisconnected(true);
    };

    const handleDrawStarted = (payload: NewYearDrawStartedEvent) => {
      // Never leak pairings (none exist in payload); sync official start timestamp & showPlan immediately
      setDrawState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          status: payload.status || "drawing",
          startedAt: payload.startedAt,
          startedAtMs: payload.startedAtMs,
          startedByUsername: payload.startedByUsername,
          assignmentsLocked: true,
          timing: payload.timing || prev.timing,
          showPlan: payload.showPlan ?? prev.showPlan ?? null,
        };
      });
      setNowMs(Date.now());
      // Follow up with authoritative server state to align serverNowMs clock offset
      fetchOfficialState(false);
    };

    const handleDrawCompleted = () => {
      fetchOfficialState(false);
    };

    const handleDrawReset = (_payload?: NewYearDrawResetEvent) => {
      setRevealResult(null);
      setShowStartConfirm(false);
      setShowResetConfirm(false);
      fetchOfficialState(false);
    };

    const handleAssignmentsUpdated = () => {
      fetchOfficialState(false);
      if (isManageOpen) {
        fetchAssignableUsers();
      }
    };

    const handleCountdownTestStarted = (payload: NewYearDrawCountdownTest) => {
      if (payload && typeof payload.targetMs === "number") {
        setDemoSession(null);
        setCountdownTest(payload);
        if (typeof payload.serverNowMs === "number") {
          setClockOffsetMs(payload.serverNowMs - Date.now());
        }
        setNowMs(Date.now());
      }
    };

    const handleCountdownTestEnded = () => {
      setCountdownTest(null);
      if (isGlobalOverlay && drawState?.status !== "drawing") {
        onBackToMain();
      }
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("new_year_draw:started", handleDrawStarted);
    socket.on("new_year_draw:completed", handleDrawCompleted);
    socket.on("new_year_draw:reset", handleDrawReset);
    socket.on("new_year_draw:assignments_updated", handleAssignmentsUpdated);
    socket.on("new_year_draw:countdown_test_started", handleCountdownTestStarted);
    socket.on("new_year_draw:countdown_test_ended", handleCountdownTestEnded);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("new_year_draw:started", handleDrawStarted);
      socket.off("new_year_draw:completed", handleDrawCompleted);
      socket.off("new_year_draw:reset", handleDrawReset);
      socket.off("new_year_draw:assignments_updated", handleAssignmentsUpdated);
      socket.off("new_year_draw:countdown_test_started", handleCountdownTestStarted);
      socket.off("new_year_draw:countdown_test_ended", handleCountdownTestEnded);
    };
  }, [socket, fetchOfficialState, fetchAssignableUsers, isManageOpen, isGlobalOverlay, drawState?.status, onBackToMain]);

  // Resync when browser tab becomes visible again (e.g., mobile wake / refresh recovery)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchOfficialState(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [fetchOfficialState]);

  // Listen to native fullscreen changes and Escape key
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (revealResult) {
          setRevealResult(null);
        } else if (showResetConfirm) {
          setShowResetConfirm(false);
        } else if (showStartConfirm) {
          setShowStartConfirm(false);
        } else if (openSelectorForId !== null) {
          setOpenSelectorForId(null);
        } else if (isFullscreen && !document.fullscreenElement) {
          setIsFullscreen(false);
        }
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isFullscreen, revealResult, showStartConfirm, showResetConfirm, openSelectorForId]);

  const toggleFullscreen = useCallback(async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    try {
      if (next) {
        if (stageRootRef.current && stageRootRef.current.requestFullscreen) {
          await stageRootRef.current.requestFullscreen();
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback CSS fixed fullscreen overlay stays active cleanly
    }
  }, [isFullscreen]);

  // Determine active ceremony timeline (Private Demo vs Global Countdown Test vs Official)
  const serverNowEstimate = nowMs + clockOffsetMs;
  const activeGlobalTest =
    !isDemoMode &&
    drawState?.status !== "drawing" &&
    countdownTest &&
    serverNowEstimate < countdownTest.endsAtMs
      ? countdownTest
      : null;
  const isGlobalTestShowActive = Boolean(
    activeGlobalTest && serverNowEstimate >= activeGlobalTest.targetMs
  );
  const isAnyDemoPresentation = isDemoMode || isGlobalTestShowActive;

  // Auto-revert global countdown test to normal 3 Aralık 10:46 countdown when animation finishes
  useEffect(() => {
    if (!countdownTest) return;
    const remaining = countdownTest.endsAtMs - (Date.now() + clockOffsetMs);
    if (remaining <= 0) {
      setCountdownTest(null);
      if (isGlobalOverlay && drawState?.status !== "drawing") {
        onBackToMain();
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdownTest(null);
      if (isGlobalOverlay && drawState?.status !== "drawing") {
        onBackToMain();
      }
    }, remaining + 120);
    return () => window.clearTimeout(timer);
  }, [countdownTest, clockOffsetMs, isGlobalOverlay, drawState?.status, onBackToMain]);

  const activeTiming = isDemoMode
    ? demoSession.timing
    : activeGlobalTest
    ? activeGlobalTest.timing
    : drawState?.timing ?? {
        countdownMs: 3_000,
        stepIntervalMs: 750,
        totalDurationMs: FILM_TOTAL_DURATION_MS,
      };

  const demoVirtualElapsedMs = useMemo(() => {
    if (!isDemoMode) return 0;
    const raw = demoPaused
      ? demoAnchorElapsedMs
      : demoAnchorElapsedMs + (nowMs - demoAnchorRealMs) * demoSpeed;
    return Math.max(0, Math.min(demoSession.timing.totalDurationMs + 500, raw));
  }, [isDemoMode, demoPaused, demoAnchorElapsedMs, nowMs, demoAnchorRealMs, demoSpeed, demoSession]);

  const activeStartedAtMs = isDemoMode
    ? demoPaused || demoSpeed !== 1
      ? null
      : demoAnchorRealMs - demoAnchorElapsedMs
    : isGlobalTestShowActive && activeGlobalTest
    ? activeGlobalTest.targetMs
    : drawState?.startedAtMs ?? null;

  const activeOffsetMs = isDemoMode ? 0 : clockOffsetMs;

  const effectiveStatus: "waiting" | "drawing" | "completed" = useMemo(() => {
    if (isDemoMode) {
      return demoVirtualElapsedMs >= demoSession.timing.totalDurationMs ? "completed" : "drawing";
    }
    if (activeGlobalTest) {
      const serverNow = nowMs + clockOffsetMs;
      if (serverNow < activeGlobalTest.targetMs) return "waiting";
      const elapsed = serverNow - activeGlobalTest.targetMs;
      return elapsed >= activeGlobalTest.timing.totalDurationMs ? "completed" : "drawing";
    }
    if (!drawState) return "waiting";
    if (drawState.status === "waiting") return "waiting";
    if (drawState.status === "completed") return "completed";
    if (drawState.startedAtMs !== null) {
      const elapsed = nowMs + clockOffsetMs - drawState.startedAtMs;
      if (elapsed >= drawState.timing.totalDurationMs) return "completed";
    }
    return "drawing";
  }, [isDemoMode, demoVirtualElapsedMs, demoSession, activeGlobalTest, drawState, nowMs, clockOffsetMs]);

  // Lightweight 10fps HUD clock while drawing or counting down during global test
  const isAnimating =
    (effectiveStatus === "drawing" && !(isDemoMode && demoPaused)) || activeGlobalTest !== null;
  useEffect(() => {
    if (!isAnimating) return;
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(intervalId);
  }, [isAnimating]);

  // Sync authoritative server state right when official 220s film finishes (retrying until server confirms completed)
  useEffect(() => {
    if (isDemoMode || activeGlobalTest || drawState?.status !== "drawing" || effectiveStatus !== "completed") {
      return;
    }
    fetchOfficialState(false);
    const retryTimer = window.setInterval(() => {
      fetchOfficialState(false);
    }, 900);
    return () => window.clearInterval(retryTimer);
  }, [isDemoMode, activeGlobalTest, drawState?.status, effectiveStatus, fetchOfficialState]);

  const elapsedMs = useMemo(() => {
    if (isDemoMode) {
      return demoVirtualElapsedMs;
    }
    if (activeStartedAtMs === null) return 0;
    return Math.max(0, nowMs + activeOffsetMs - activeStartedAtMs);
  }, [isDemoMode, demoVirtualElapsedMs, activeStartedAtMs, nowMs, activeOffsetMs]);

  const activeShowPlan: NewYearDrawShowPlan | null = isDemoMode
    ? demoSession.showPlan ?? null
    : isGlobalTestShowActive && activeGlobalTest
    ? activeGlobalTest.showPlan
    : drawState?.showPlan ?? null;

  const countdownSecondsLeft = useMemo(
    () =>
      getRealCountdownSecondsLeft(
        elapsedMs,
        effectiveStatus,
        activeTiming,
        activeShowPlan
      ),
    [elapsedMs, effectiveStatus, activeTiming, activeShowPlan]
  );

  const visibleParticipants: Array<{
    id: number;
    fullName: string;
    displayOrder: number;
    isAssigned: boolean;
    isCurrentUser: boolean;
    assignedUsername?: string | null;
  }> = useMemo(() => {
    if (isDemoMode) {
      return [...demoSession.participants]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((p) => ({
          id: p.id,
          fullName: p.fullName,
          displayOrder: p.displayOrder,
          isAssigned: true,
          isCurrentUser: false,
        }));
    }
    if (isGlobalTestShowActive && activeGlobalTest) {
      return [...activeGlobalTest.participants]
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((p) => ({
          id: p.id,
          fullName: p.fullName,
          displayOrder: p.displayOrder,
          isAssigned: true,
          isCurrentUser: false,
        }));
    }
    if (!drawState) return [];
    return [...drawState.participants].sort((a, b) => a.displayOrder - b.displayOrder);
  }, [isDemoMode, demoSession, isGlobalTestShowActive, activeGlobalTest, drawState]);

  // Number of concealed boxes revealed sequentially left-to-right, top-to-bottom (independent of pairings!)
  const revealedBoxCount = useMemo(
    () =>
      getRevealedBoxCountAt(
        elapsedMs,
        effectiveStatus,
        visibleParticipants.length,
        activeTiming,
        activeShowPlan
      ),
    [effectiveStatus, elapsedMs, activeTiming, activeShowPlan, visibleParticipants.length]
  );

  const activeShowMoment = useMemo(
    () => getActiveShowMoment(effectiveStatus, elapsedMs, activeShowPlan),
    [effectiveStatus, elapsedMs, activeShowPlan]
  );

  const activePulseIndex =
    effectiveStatus === "drawing" && revealedBoxCount > 0 && revealedBoxCount <= visibleParticipants.length
      ? revealedBoxCount - 1
      : -1;

  const ceremonyKey = isDemoMode
    ? `${demoSession.sessionId}:r${demoReconnectNonce}`
    : isGlobalTestShowActive && activeGlobalTest
    ? `cdtest:${activeGlobalTest.testId}`
    : activeStartedAtMs === null
    ? null
    : `official:${activeStartedAtMs}`;

  const drawAudio = useNewYearDrawAudio({
    ceremony: ceremonyKey,
    status: effectiveStatus,
    countdown: countdownSecondsLeft,
    placed: revealedBoxCount,
    elapsedMs,
  });

  // Actions
  const handleStartOfficialDraw = async () => {
    void drawAudio.unlockSilent();
    setStartingOfficial(true);
    setErrorMessage(null);
    try {
      const res = await fetch(getApiUrl("/api/new-year-draw/start"), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Resmi çekiliş başlatılamadı.");
        setShowStartConfirm(false);
        return;
      }
      setShowStartConfirm(false);
      setDemoSession(null);
      setIsManageOpen(false);
      const nextState = (data?.participants ? data : data?.state) as
        | NewYearDrawPublicState
        | undefined;
      if (nextState) {
        setDrawState(nextState);
        setClockOffsetMs(nextState.serverNowMs - Date.now());
        setNowMs(Date.now());
      } else {
        await fetchOfficialState(false);
      }
    } catch {
      setErrorMessage("Çekiliş başlatılırken ağ hatası oluştu.");
    } finally {
      setStartingOfficial(false);
    }
  };

  const handleResetOfficialDraw = async () => {
    setResettingOfficial(true);
    setErrorMessage(null);
    try {
      const res = await fetch(getApiUrl("/api/new-year-draw/reset"), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Resmi çekiliş sıfırlanamadı.");
        setShowResetConfirm(false);
        return;
      }
      setShowResetConfirm(false);
      setRevealResult(null);
      setDemoSession(null);
      const nextState = (data?.participants ? data : data?.state) as
        | NewYearDrawPublicState
        | undefined;
      if (nextState) {
        setDrawState(nextState);
        setClockOffsetMs(nextState.serverNowMs - Date.now());
        setNowMs(Date.now());
      } else {
        await fetchOfficialState(false);
      }
    } catch {
      setErrorMessage("Resmi çekiliş sıfırlanırken ağ hatası oluştu.");
    } finally {
      setResettingOfficial(false);
    }
  };

  const handleStartDemoDraw = async () => {
    void drawAudio.unlockSilent();
    setStartingDemo(true);
    setErrorMessage(null);
    setRevealResult(null);
    try {
      const res = await fetch(getApiUrl("/api/new-year-draw/demo/start"), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Deneme çekilişi başlatılamadı.");
        return;
      }
      const localStart = Date.now();
      const demoParticipants = Array.isArray(data.participants)
        ? data.participants
        : (drawState?.participants || []).map((p) => ({
            id: p.id,
            fullName: p.fullName,
            displayOrder: p.displayOrder,
          }));
      setIsManageOpen(false);
      setDemoPaused(false);
      setDemoSpeed(1);
      setDemoAnchorElapsedMs(0);
      setDemoAnchorRealMs(localStart);
      setDemoReconnectNonce(0);
      setDemoReconnectNotice(null);
      setDemoSession({
        sessionId: String(data.demoId || data.sessionId || localStart),
        startedAtMs: localStart,
        serverNowMs: localStart,
        timing: data.timing,
        showPlan: data.showPlan ?? null,
        participants: demoParticipants,
      });
      setNowMs(localStart);
    } catch {
      setErrorMessage("Deneme çekilişi başlatılırken bağlantı hatası oluştu.");
    } finally {
      setStartingDemo(false);
    }
  };

  const handleDemoSeekMs = useCallback((targetMs: number) => {
    const now = Date.now();
    const clamped = Math.max(0, Math.min(activeTiming.totalDurationMs, targetMs));
    setDemoAnchorElapsedMs(clamped);
    setDemoAnchorRealMs(now);
    setNowMs(now);
    setDemoReconnectNotice(null);
  }, [activeTiming.totalDurationMs]);

  const handleDemoTogglePause = useCallback(() => {
    const now = Date.now();
    if (!demoPaused) {
      setDemoAnchorElapsedMs(demoVirtualElapsedMs);
      setDemoAnchorRealMs(now);
      setDemoPaused(true);
    } else {
      setDemoAnchorRealMs(now);
      setDemoPaused(false);
    }
    setNowMs(now);
  }, [demoPaused, demoVirtualElapsedMs]);

  const handleDemoChangeSpeed = useCallback((nextSpeed: 1 | 2 | 4) => {
    const now = Date.now();
    setDemoAnchorElapsedMs(demoVirtualElapsedMs);
    setDemoAnchorRealMs(now);
    setDemoSpeed(nextSpeed);
    setNowMs(now);
  }, [demoVirtualElapsedMs]);

  const handleDemoSimulateReconnect = useCallback((targetMs: number, labelTr: string) => {
    const now = Date.now();
    const clamped = Math.max(0, Math.min(activeTiming.totalDurationMs - 1000, targetMs));
    setDemoPaused(false);
    setDemoSpeed(1);
    setDemoAnchorElapsedMs(clamped);
    setDemoAnchorRealMs(now);
    setDemoReconnectNonce((n) => n + 1);
    setDemoReconnectNotice(
      `Yeniden bağlanma simülasyonu: ${labelTr} sahnesine geçildi (geçmiş ses efektleri tekrarlanmaz).`
    );
    setNowMs(now);
  }, [activeTiming.totalDurationMs]);

  const handleExitDemoMode = async () => {
    setRevealResult(null);
    setDemoSession(null);
    setDemoPaused(false);
    setDemoSpeed(1);
    setDemoReconnectNotice(null);
    try {
      await fetch(getApiUrl("/api/new-year-draw/demo/reset"), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
      });
    } catch {
      // Safe to ignore reset network failure; demo is strictly ephemeral
    }
    fetchOfficialState(false);
  };

  const handleStartGlobalCountdownTest = async () => {
    void drawAudio.unlockSilent();
    setCountdownTestBusy(true);
    setErrorMessage(null);
    setRevealResult(null);
    try {
      const res = await fetch(getApiUrl("/api/new-year-draw/countdown-test/start"), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ leadSeconds: 10 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Sayaç bitiş denemesi başlatılamadı.");
        return;
      }
      setDemoSession(null);
      setIsManageOpen(false);
      if (data?.countdownTest) {
        setCountdownTest(data.countdownTest as NewYearDrawCountdownTest);
        if (typeof data.countdownTest.serverNowMs === "number") {
          setClockOffsetMs(data.countdownTest.serverNowMs - Date.now());
        }
        setNowMs(Date.now());
      }
    } catch {
      setErrorMessage("Sayaç denemesi başlatılırken bağlantı hatası oluştu.");
    } finally {
      setCountdownTestBusy(false);
    }
  };

  const handleStopGlobalCountdownTest = async () => {
    setCountdownTestBusy(true);
    setErrorMessage(null);
    try {
      await fetch(getApiUrl("/api/new-year-draw/countdown-test/stop"), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
      });
      setCountdownTest(null);
    } catch {
      setErrorMessage("Sayaç denemesi durdurulurken hata oluştu.");
    } finally {
      setCountdownTestBusy(false);
    }
  };

  const handleRevealBox = async (participantId: number) => {
    const isUnlocked = isDemoMode
      ? effectiveStatus === "completed"
      : drawState?.status === "completed";
    if (!isUnlocked) return;
    setRevealingParticipantId(participantId);
    setErrorMessage(null);
    try {
      const endpoint = isDemoMode
        ? "/api/new-year-draw/demo/reveal"
        : "/api/new-year-draw/reveal";
      const res = await fetch(getApiUrl(endpoint), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ participantId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Sonuç açılamadı.");
        return;
      }
      setRevealResult(data as NewYearDrawRevealResult);
      drawAudio.play("reveal");
      if (!isDemoMode) {
        setDrawState((prev) =>
          prev
            ? {
                ...prev,
                viewer: {
                  ...prev.viewer,
                  hasRevealed: true,
                },
              }
            : prev
        );
      }
    } catch {
      setErrorMessage("Eşleşme bilgisi alınırken bağlantı hatası oluştu.");
    } finally {
      setRevealingParticipantId(null);
    }
  };

  const handleAssignUser = async (participantId: number, assignedUserId: number | null) => {
    setSavingParticipantId(participantId);
    setErrorMessage(null);
    try {
      const res = await fetch(getApiUrl("/api/new-year-draw/assign"), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ participantId, userId: assignedUserId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.error || "Katılımcı ataması kaydedilemedi.");
        return;
      }
      const nextState = (data?.participants ? data : data?.state) as
        | NewYearDrawPublicState
        | undefined;
      if (nextState) {
        setDrawState(nextState);
        setClockOffsetMs(nextState.serverNowMs - Date.now());
      }
      setOpenSelectorForId(null);
      setSelectorQuery("");
      await fetchAssignableUsers();
    } catch {
      setErrorMessage("Atama kaydedilirken bağlantı hatası oluştu.");
    } finally {
      setSavingParticipantId(null);
    }
  };

  // Filtered management list
  const changeRoster = async (participantId?: number, included?: boolean) => {
    setRosterSaving(true);
    try {
      const response = await fetch(getApiUrl(participantId === undefined
        ? "/api/new-year-draw/participants" : `/api/new-year-draw/participants/${participantId}`), {
        method: participantId === undefined ? "POST" : "PATCH",
        headers: getAuthHeaders({"Content-Type":"application/json"}),
        body: JSON.stringify(participantId === undefined ? {userId:Number(newParticipantUserId)} : {included}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Katılımcı güncellenemedi.");
      setDrawState(data); setNewParticipantUserId(""); await fetchAssignableUsers();
    } catch (error) { setErrorMessage(error instanceof Error ? error.message : "Katılımcı güncellenemedi."); }
    finally { setRosterSaving(false); }
  };

  const managedParticipants: NewYearDrawParticipantPublic[] = useMemo(() => {
    if (!drawState) return [];
    const query = normalizeTr(manageSearch);
    return [...(drawState.managementParticipants ?? drawState.participants)]
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "tr-TR"))
      .filter((p) => {
        if (manageFilter === "assigned" && !p.isAssigned) return false;
        if (manageFilter === "unassigned" && p.isAssigned) return false;
        if (!query) return true;
        return (
          normalizeTr(p.fullName).includes(query) ||
          normalizeTr(p.assignedUsername || "").includes(query)
        );
      });
  }, [drawState, manageFilter, manageSearch]);

  const statusText = useMemo(() => {
    if (isDemoMode) {
      if (effectiveStatus === "drawing") {
        if (activeShowMoment.scene) {
          return `Deneme Gösterisi · ${activeShowMoment.scene.titleTr}`;
        }
        return countdownSecondsLeft > 0
          ? `Deneme Geri Sayımı (${countdownSecondsLeft})`
          : `Deneme Çekilişi (${revealedBoxCount}/${visibleParticipants.length})`;
      }
      return "Deneme Tamamlandı · Herhangi Bir Kutuya Dokun";
    }
    if (effectiveStatus === "waiting") return "Kura Başlangıcı Bekleniyor";
    if (effectiveStatus === "drawing") {
      if (activeShowMoment.stage === "real_countdown" && countdownSecondsLeft > 0) {
        return `Geri Sayım (${countdownSecondsLeft})`;
      }
      if (activeShowMoment.stage === "drawing") {
        return `Kutular Mühürleniyor (${revealedBoxCount}/${visibleParticipants.length})`;
      }
      if (activeShowMoment.scene) {
        return `${FILM_TITLE_TR} · ${activeShowMoment.scene.titleTr}`;
      }
    }
    return "Resmi Çekiliş Tamamlandı";
  }, [
    isDemoMode,
    effectiveStatus,
    activeShowMoment,
    countdownSecondsLeft,
    revealedBoxCount,
    visibleParticipants.length,
  ]);

  const canManage = Boolean(drawState?.viewer.canManageParticipants);
  const canStartOfficial = Boolean(drawState?.viewer.canStartDraw);
  const canResetOfficial = Boolean(drawState?.viewer.canResetDraw);
  const canRunDemo = Boolean(drawState?.viewer.canRunDemo);

  return (
    <div
      ref={stageRootRef}
      className={
        isFullscreen
          ? "fixed inset-0 z-[9990] flex flex-col overflow-y-auto bg-[#04060c] text-white"
          : isGlobalOverlay
          ? "fixed inset-0 z-[9980] flex flex-col overflow-y-auto bg-[#04060c] text-white"
          : "relative flex-1 flex flex-col min-h-0 overflow-y-auto bg-[#04060c] text-white"
      }
    >
      {/* Subtle outer studio ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background:
            "radial-gradient(70% 45% at 50% 0%, rgba(243, 187, 76, 0.11) 0%, rgba(10, 14, 26, 0.28) 46%, transparent 78%), linear-gradient(180deg, #04060c 0%, #070b15 55%, #03050a 100%)",
        }}
      />

      {/* Top Stage Header Bar */}
      <header className="relative z-20 border-b border-amber-300/15 bg-[#050d20]/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={isFullscreen ? toggleFullscreen : onBackToMain}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 transition-colors hover:border-amber-300/40 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
              aria-label={
                isFullscreen
                  ? "Tam Ekrandan Çık"
                  : isGlobalOverlay
                  ? "Canlı Sahneyi Kapat"
                  : "Ana Sayfaya Dön"
              }
              title={
                isFullscreen
                  ? "Tam Ekrandan Çık"
                  : isGlobalOverlay
                  ? "Canlı Sahneyi Kapat"
                  : "Ana Sayfaya Dön"
              }
            >
              {isFullscreen ? (
                <Minimize2 size={18} />
              ) : isGlobalOverlay ? (
                <X size={18} />
              ) : (
                <ArrowLeft size={18} />
              )}
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300/90">
                <Trophy size={12} className="shrink-0 text-amber-300" />
                <span>KAPSAPP KURA GECESİ</span>
                {isDemoMode && (
                  <>
                    <span aria-hidden="true" className="text-amber-300/40">·</span>
                    <span className="text-amber-200 font-black">DEMO MODU</span>
                  </>
                )}
              </div>
              <h1 className="truncate text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Yılbaşı Çekilişi 2026
              </h1>
            </div>
          </div>

          {/* Right Stage Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={drawAudio.toggle} disabled={drawAudio.loading}
                aria-pressed={drawAudio.enabled}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300/35 bg-amber-300/10 px-3 text-xs font-bold text-amber-200 disabled:opacity-50 cursor-pointer">
                {drawAudio.enabled ? <Volume2 size={16}/> : <VolumeX size={16}/>}
                {drawAudio.loading ? "Sesler yükleniyor…" : drawAudio.enabled ? "Sesi Kapat" : "Sesi Aç"}
              </button>
              {drawAudio.enabled && <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Ses</span><input type="range" min="0" max="100" value={Math.round(drawAudio.volume*100)}
                  aria-label="Çekiliş ses seviyesi" className="w-20 accent-amber-300"
                  onChange={e=>drawAudio.changeVolume(Number(e.target.value)/100)}/>
              </label>}
              {drawAudio.error && <span role="status" className="max-w-xs text-xs text-amber-200">{drawAudio.error}</span>}
            </div>
            {canManage && !isDemoMode && (
              <button
                type="button"
                onClick={() => setIsManageOpen((prev) => !prev)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  isManageOpen
                    ? "border-amber-300/60 bg-amber-300/15 text-amber-200"
                    : "border-white/15 bg-white/5 text-slate-100 hover:border-amber-300/40 hover:bg-white/10"
                }`}
              >
                <Users size={15} className="shrink-0 text-amber-300" />
                <span>Katılımcı Yönetimi</span>
                {drawState && (
                  <span className="font-mono text-xs text-amber-300 tabular-nums">
                    {drawState.assignedCount}/{drawState.participantCount}
                  </span>
                )}
              </button>
            )}

            {canRunDemo && !isDemoMode && drawState?.status !== "drawing" && (
              <button
                type="button"
                onClick={activeGlobalTest ? handleStopGlobalCountdownTest : handleStartGlobalCountdownTest}
                disabled={countdownTestBusy}
                title="Herkesin ekranında sayacı 10 saniyede bitirip tüm animasyonu canlı oynatır, animasyon bitince sayaç 3 Aralık 10:46'ya geri döner"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                  activeGlobalTest
                    ? "border-rose-400/55 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                    : "border-amber-300/45 bg-amber-400/12 text-amber-200 hover:border-amber-300/75 hover:bg-amber-400/20"
                }`}
              >
                {countdownTestBusy ? (
                  <Loader2 size={15} className="animate-spin shrink-0" />
                ) : activeGlobalTest ? (
                  <Square size={14} className="shrink-0" />
                ) : (
                  <Timer size={15} className="shrink-0" />
                )}
                <span>{activeGlobalTest ? "Sayaç Denemesini Durdur" : "Sayacı Deneme Bitir (Herkese)"}</span>
              </button>
            )}

            {canRunDemo && !isDemoMode && (
              <button
                type="button"
                onClick={handleStartDemoDraw}
                disabled={startingDemo}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/10 px-3.5 py-2 text-xs sm:text-sm font-bold text-sky-200 transition-colors hover:border-sky-300/60 hover:bg-sky-500/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {startingDemo ? (
                  <Loader2 size={15} className="animate-spin shrink-0" />
                ) : (
                  <FlaskConical size={15} className="shrink-0" />
                )}
                <span>Deneme Çekilişi</span>
              </button>
            )}

            {canStartOfficial && !isDemoMode && drawState?.status === "waiting" && (
              <button
                type="button"
                onClick={() => setShowStartConfirm(true)}
                disabled={!drawState.allAssigned || startingOfficial}
                title={
                  drawState.allAssigned
                    ? "Resmi Yılbaşı Çekilişini Başlat"
                    : `Başlatmak için tüm katılımcılar atanmalıdır (${drawState.assignedCount}/${drawState.participantCount})`
                }
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-400 px-4 py-2 text-xs sm:text-sm font-extrabold text-[#040a18] shadow-[0_8px_24px_-8px_rgba(251,191,36,0.65)] transition-all hover:from-amber-200 hover:to-amber-300 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                <Play size={15} className="shrink-0 fill-current" />
                <span>Resmi Çekilişi Başlat</span>
              </button>
            )}

            {canResetOfficial && !isDemoMode && drawState && drawState.status !== "waiting" && (
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                disabled={resettingOfficial}
                title="Mevcut resmi çekilişi yok say, giden çekiliş bildirimlerini sil ve yeniden resmi çekilişe hazırla"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-400/45 bg-rose-500/15 px-3.5 py-2 text-xs sm:text-sm font-bold text-rose-200 transition-colors hover:border-rose-300/70 hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {resettingOfficial ? (
                  <Loader2 size={15} className="animate-spin shrink-0" />
                ) : (
                  <RotateCcw size={15} className="shrink-0" />
                )}
                <span>Resmi Çekilişi Sıfırla</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-200 transition-colors hover:border-amber-300/40 hover:bg-white/10 hover:text-white cursor-pointer whitespace-nowrap"
              title={isFullscreen ? "Tam Ekrandan Çık" : "Sunum Modu (Tam Ekran)"}
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              <span className="hidden sm:inline">
                {isFullscreen ? "Normal Görünüm" : "Sunum Modu"}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6">
        {/* DEMO MODE Banner (Emirgan Exclusive) */}
        {isDemoMode && (
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/50 bg-amber-500/12 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <FlaskConical size={20} className="mt-0.5 shrink-0 text-amber-300" />
              <div className="space-y-0.5">
                <div className="text-xs font-black uppercase tracking-[0.16em] text-amber-300">
                  DEMO MODU — YALNIZCA EMİRGAN GÖRÜNÜMÜ
                </div>
                <p className="text-sm text-amber-100/90">
                  Geçici deneme eşleşmeleri kullanılıyor. Resmi veritabanı, katılımcı atamaları ve
                  diğer kullanıcılar bu testten kesinlikle etkilenmez.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleStartDemoDraw}
                disabled={startingDemo}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-300 px-3.5 py-2 text-xs font-extrabold text-[#040a18] hover:bg-amber-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={14} />
                <span>Demoyu Yeniden Başlat</span>
              </button>
              <button
                type="button"
                onClick={handleExitDemoMode}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-amber-300/40 bg-[#040a18]/60 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-[#040a18] cursor-pointer whitespace-nowrap"
              >
                <X size={14} />
                <span>Resmi Sahneye Dön</span>
              </button>
            </div>
          </div>
        )}

        {/* Strictly Dev/Demo-Only Timeline Scrubber & Reconnect Simulator (NEVER rendered in official live draw) */}
        {isDemoMode && (
          <div className="space-y-2">
            <DevTimelineScrubber
              elapsedMs={elapsedMs}
              totalDurationMs={activeTiming.totalDurationMs}
              paused={demoPaused}
              speed={demoSpeed}
              onSeekMs={handleDemoSeekMs}
              onTogglePause={handleDemoTogglePause}
              onChangeSpeed={handleDemoChangeSpeed}
              onSimulateReconnectAt={handleDemoSimulateReconnect}
            />
            {demoReconnectNotice && (
              <div
                role="status"
                className="rounded-xl border border-sky-400/35 bg-sky-950/45 px-3.5 py-2 text-xs font-medium text-sky-100"
              >
                {demoReconnectNotice}
              </div>
            )}
          </div>
        )}

        {/* Socket Disconnect Warning */}
        {socketDisconnected && !isDemoMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
            <div className="flex items-center gap-2.5">
              <WifiOff size={16} className="shrink-0 text-amber-300" />
              <span>Canlı bağlantı geçici olarak kesildi. Bağlantı geri geldiğinde sahne otomatik eşitlenecektir.</span>
            </div>
            <button
              type="button"
              onClick={() => fetchOfficialState(false)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400/25 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw size={13} />
              <span>Durumu Yenile</span>
            </button>
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-rose-400/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-100"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-rose-300" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="p-1.5 text-rose-200 hover:text-white cursor-pointer"
              aria-label="Hata mesajını kapat"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Stage Status & Info Strip (Clean inline typography — zero pill clutter) */}
        <section className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#081530]/75 px-5 py-4 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-300 tabular-nums">
              <span className="font-bold text-amber-300">{statusText}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>{visibleParticipants.length} Katılımcı</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>{visibleParticipants.length} Gizli Hediye Ataması</span>
              {!isDemoMode && drawState && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className={drawState.allAssigned ? "text-emerald-300" : "text-amber-200"}>
                    {drawState.assignedCount}/{drawState.participantCount} Hesap Hazır
                  </span>
                </>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-300/90">
              {isDemoMode
                ? effectiveStatus === "completed"
                  ? "Deneme animasyonu tamamlandı. Önizleme için herhangi bir katılımcının gizli kutusuna dokunabilirsiniz."
                  : "Deneme çekilişi sıralı olarak ilerliyor..."
                : effectiveStatus === "waiting"
                ? canStartOfficial && drawState && !drawState.allAssigned
                  ? `Resmi çekilişi başlatmadan önce dahil edilen tüm katılımcıların hesabı eşleştirilmelidir (${drawState.assignedCount}/${drawState.participantCount} tamamlandı).`
                  : "Yetkili yönetici kura törenini başlattığında geri sayım tüm bağlı cihazlarda aynı anda başlayacaktır."
                : effectiveStatus === "drawing"
                ? "Kura töreni canlı olarak ilerliyor. Her katılımcının altındaki gizli sonuç kutusu sırayla mühürleniyor."
                : drawState?.viewer.myParticipantName
                ? `${drawState.viewer.myParticipantName} — Kendi adının altındaki altın kutuya dokunarak yılbaşı eşini yalnızca sen görebilirsin.`
                : "Resmi çekiliş tamamlandı. Sonuçlar yalnızca ilgili katılımcının kendi KapsApp hesabından görüntülenebilir."}
            </p>
          </div>

          {!isDemoMode && drawState?.status === "completed" && drawState.viewer.myParticipantId && (
            <button
              type="button"
              onClick={() => handleRevealBox(drawState.viewer.myParticipantId!)}
              disabled={revealingParticipantId !== null}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-400 px-4 py-2.5 text-sm font-extrabold text-[#040a18] shadow-[0_10px_28px_-10px_rgba(251,191,36,0.65)] transition-all hover:from-amber-200 hover:to-amber-300 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {revealingParticipantId === drawState.viewer.myParticipantId ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Gift size={16} />
              )}
              <span>Eşimi Göster</span>
            </button>
          )}
        </section>

        {/* Live Scheduled Countdown to 3 Aralık 2026 · 10:46 (TR) + Final-60s Uğur Creep-Out (or Emirgan Global Test) */}
        {!isDemoMode && effectiveStatus === "waiting" && (
          <DrawCountdownBanner
            clockOffsetMs={clockOffsetMs}
            variant="stage"
            targetMs={activeGlobalTest ? activeGlobalTest.targetMs : undefined}
            creepWindowMs={activeGlobalTest ? activeGlobalTest.leadMs : undefined}
            isTestMode={Boolean(activeGlobalTest)}
          />
        )}

        {/* EMIRGAN PARTICIPANT MANAGEMENT PANEL */}
        {canManage && isManageOpen && !isDemoMode && drawState && (
          <section
            aria-label="Katılımcı Hesap Yönetimi"
            className="rounded-2xl border border-amber-300/30 bg-[#081530]/95 p-4 sm:p-5 shadow-2xl"
          >
            <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-amber-300">
                  <ShieldCheck size={14} />
                  <span>Emirgan Katılımcı Yönetimi</span>
                </div>
                <h2 className="mt-0.5 text-lg font-extrabold text-white">
                  Katılımcı — KapsApp Hesap Eşleştirme
                </h2>
                <p className="text-xs text-slate-300">
                  {drawState.assignmentsLocked
                    ? "Resmi çekiliş tamamlandığı için hesap eşleştirmeleri kalıcı olarak kilitlenmiştir."
                    : "Her katılımcıyı benzersiz bir KapsApp kullanıcı hesabına bağlayın. Dahil edilen herkes atanmadan resmi çekiliş başlatılamaz."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsManageOpen(false)}
                className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer sm:self-center"
              >
                <X size={14} />
                <span>Paneli Kapat</span>
              </button>
            </div>

            {!drawState.assignmentsLocked && (
              <div className="mt-4 flex flex-wrap gap-2">
                <select aria-label="Çekilişe eklenecek hesap" value={newParticipantUserId}
                  onChange={e => setNewParticipantUserId(e.target.value)}
                  className="min-h-[44px] flex-1 rounded-xl bg-[#040a18] border border-white/20 px-3 text-white">
                  <option value="">KapsApp hesabı seç...</option>
                  {assignableUsers.filter(u => u.assignedParticipantId === null).map(u => <option key={u.id} value={u.id}>@{u.username}</option>)}
                </select>
                <button type="button" disabled={!newParticipantUserId || rosterSaving}
                  onClick={() => changeRoster()} className="rounded-xl bg-amber-300 px-4 py-2 font-bold text-slate-950 disabled:opacity-40">Çekilişe Ekle</button>
              </div>
            )}
            {/* Filter & Search Bar */}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all" as const, label: `Tümü (${(drawState.managementParticipants ?? drawState.participants).length})` },
                  {
                    id: "unassigned" as const,
                    label: `Atanmamış (${drawState.participantCount - drawState.assignedCount})`,
                  },
                  { id: "assigned" as const, label: `Atanmış (${drawState.assignedCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setManageFilter(tab.id)}
                    className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      manageFilter === tab.id
                        ? "bg-amber-300 text-[#040a18]"
                        : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={manageSearch}
                  onChange={(e) => setManageSearch(e.target.value)}
                  placeholder="Katılımcı veya kullanıcı ara..."
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#040a18] pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                />
              </div>
            </div>

            {/* Participant Rows */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {managedParticipants.map((participant) => {
                const isOpen = openSelectorForId === participant.id;
                const isSaving = savingParticipantId === participant.id;
                const filteredUsers = assignableUsers.filter((u) => {
                  if (!selectorQuery.trim()) return true;
                  return normalizeTr(u.username).includes(normalizeTr(selectorQuery));
                });

                return (
                  <div
                    key={participant.id}
                    data-managed-participant-id={participant.id}
                    className={`relative flex flex-col gap-2 rounded-xl border p-3 transition-colors ${
                      participant.isAssigned
                        ? "border-emerald-400/25 bg-emerald-950/20"
                        : "border-white/10 bg-[#050d20]/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-white">
                          {participant.fullName}
                          {participant.included === false && <span className="ml-2 text-xs text-rose-300">Çekiliş dışında</span>}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                          {participant.isAssigned ? (
                            <>
                              <CheckCircle2 size={12} className="shrink-0 text-emerald-400" />
                              <span className="font-mono text-emerald-300">
                                @{participant.assignedUsername}
                              </span>
                            </>
                          ) : (
                            <span className="text-amber-300/80">Hesap atanmadı</span>
                          )}
                        </div>
                      </div>

                      {!drawState.assignmentsLocked && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button type="button" disabled={rosterSaving || isSaving}
                            onClick={() => changeRoster(participant.id, participant.included === false)}
                            className="min-h-[38px] rounded-lg border border-amber-300/40 px-2 text-xs text-amber-200 disabled:opacity-40">
                            {participant.included === false ? "Çekilişe Dahil Et" : "Çekilişten Çıkar"}
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => {
                              setOpenSelectorForId(isOpen ? null : participant.id);
                              setSelectorQuery("");
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-100 hover:border-amber-300/50 hover:bg-white/10 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            {isSaving ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <UserCheck size={13} className="text-amber-300" />
                            )}
                            <span>{participant.isAssigned ? "Değiştir" : "Hesap Seç"}</span>
                            <ChevronDown size={13} />
                          </button>

                          {participant.isAssigned && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleAssignUser(participant.id, null)}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-rose-400/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                              title="Atamayı kaldır"
                              aria-label={`${participant.fullName} atamasını kaldır`}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Searchable Username Selector Dropdown */}
                    {isOpen && !drawState.assignmentsLocked && (
                      <div className="mt-1 rounded-xl border border-amber-300/35 bg-[#040a18] p-2.5 shadow-2xl">
                        <div className="relative">
                          <Search
                            size={14}
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                          />
                          <input
                            type="text"
                            autoFocus
                            value={selectorQuery}
                            onChange={(e) => setSelectorQuery(e.target.value)}
                            placeholder="Kullanıcı adı ara (@username)..."
                            className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#081530] pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-300/60 focus:outline-none"
                          />
                        </div>

                        <div className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1">
                          {usersLoading ? (
                            <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-400">
                              <Loader2 size={14} className="animate-spin" />
                              <span>Kullanıcılar yükleniyor...</span>
                            </div>
                          ) : filteredUsers.length === 0 ? (
                            <div className="py-4 text-center text-xs text-slate-400">
                              Eşleşen KapsApp kullanıcısı bulunamadı.
                            </div>
                          ) : (
                            filteredUsers.map((u) => {
                              const assignedElsewhere =
                                u.assignedParticipantId !== null &&
                                u.assignedParticipantId !== participant.id;
                              const isCurrentSelection =
                                u.assignedParticipantId === participant.id;
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  disabled={assignedElsewhere || isSaving}
                                  onClick={() => handleAssignUser(participant.id, u.id)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                                    isCurrentSelection
                                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                                      : assignedElsewhere
                                      ? "opacity-45 cursor-not-allowed bg-white/[0.02] text-slate-400"
                                      : "hover:bg-amber-300/15 text-slate-100 cursor-pointer"
                                  }`}
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <Avatar
                                      url={u.avatar}
                                      name={u.username}
                                      color={u.color || undefined}
                                      size={6}
                                    />
                                    <span className="truncate font-mono font-semibold">
                                      @{u.username}
                                    </span>
                                  </div>
                                  {isCurrentSelection ? (
                                    <Check size={14} className="shrink-0 text-emerald-300" />
                                  ) : assignedElsewhere ? (
                                    <span className="truncate text-[10px] text-slate-400 max-w-[120px]">
                                      {u.assignedParticipantName}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold text-amber-300 shrink-0">
                                      Seç
                                    </span>
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* CINEMATIC BROADCAST DRAW STAGE + EXISTING 24-PARTICIPANT DRAW TABLE */}
        {loading && !drawState ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-20 text-slate-300">
            <Loader2 size={28} className="animate-spin text-amber-300" />
            <span className="text-sm font-medium">Yılbaşı Çekilişi sahnesi hazırlanıyor...</span>
          </div>
        ) : (
          <CinematicDrawStage
            ceremonyKey={ceremonyKey}
            status={effectiveStatus}
            elapsedMs={elapsedMs}
            timelineStartedAtMs={activeStartedAtMs}
            timelineOffsetMs={isDemoMode ? 0 : activeOffsetMs}
            isPaused={isDemoMode && demoPaused}
            playbackSpeed={isDemoMode ? demoSpeed : 1}
            countdownMs={activeTiming.countdownMs}
            totalDurationMs={activeTiming.totalDurationMs}
            countdownSecondsLeft={countdownSecondsLeft}
            revealedBoxCount={revealedBoxCount}
            totalParticipants={visibleParticipants.length}
            isDemoMode={isAnyDemoPresentation}
            showPlan={activeShowPlan}
            onCinematicCue={drawAudio.playFx}
          >
            {/* Existing 24-Card Responsive Draw Table (logic & rules 100% preserved) */}
            <div
              aria-label="Katılımcı Kura Tablosu"
              className="grid grid-cols-2 gap-2 sm:gap-2.5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {visibleParticipants.map((participant, index) => {
                const isBoxPlaced = index < revealedBoxCount;
                const isJustPlaced = index === activePulseIndex;
                const isMyOfficialCard = !isAnyDemoPresentation && participant.isCurrentUser;
                // Strictly lock official results until server confirms status === "completed"
                const canClickToReveal =
                  !isGlobalTestShowActive &&
                  (isDemoMode
                    ? effectiveStatus === "completed"
                    : drawState?.status === "completed" && isMyOfficialCard);
                const isRevealingThis = revealingParticipantId === participant.id;

                return (
                  <article
                    data-draw-participant-id={participant.id}
                    key={participant.id}
                    className={`group relative flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition-all duration-300 ${
                      isMyOfficialCard
                        ? "border-amber-300/70 bg-gradient-to-b from-[#17284f]/95 to-[#0b1530]/95 shadow-[0_12px_30px_-14px_rgba(245,198,92,0.55)]"
                        : isJustPlaced
                        ? "border-amber-300/85 bg-gradient-to-b from-[#202c4d]/95 to-[#0d162e]/95 shadow-[0_0_28px_-4px_rgba(245,198,92,0.65)] scale-[1.015]"
                        : "border-white/10 bg-[#081226]/82 hover:border-amber-300/25"
                    }`}
                  >
                    {/* Participant Header Row */}
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 tabular-nums">
                          <span>#{String(index + 1).padStart(2, "0")}</span>
                          {isMyOfficialCard && (
                            <>
                              <span aria-hidden="true" className="text-amber-300/40">·</span>
                              <span className="text-amber-300">SENİN ADIN</span>
                            </>
                          )}
                        </div>
                        <h3 className="mt-0.5 text-[13px] sm:text-[13.5px] font-extrabold leading-snug text-white break-words">
                          {participant.fullName}
                        </h3>
                      </div>
                      {!isDemoMode && participant.isAssigned && effectiveStatus === "waiting" && (
                        <CheckCircle2
                          size={13}
                          className="mt-0.5 shrink-0 text-emerald-400/80"
                          aria-label="Hesap eşleştirildi"
                        />
                      )}
                    </div>

                    {/* UNIFORM CONCEALED RESULT BOX — STRICTLY IDENTICAL GEOMETRY & TIMING FOR ALL 24 PARTICIPANTS */}
                    {canClickToReveal ? (
                      <button
                        type="button"
                        onClick={() => handleRevealBox(participant.id)}
                        disabled={revealingParticipantId !== null}
                        className="relative flex h-9 w-full items-center justify-center gap-1.5 overflow-hidden rounded-lg border border-amber-300/75 bg-gradient-to-r from-amber-300 via-amber-200 to-amber-300 px-2.5 text-xs font-extrabold text-[#040a18] shadow-[0_6px_20px_-6px_rgba(251,191,36,0.7)] transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          className="nyd-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                        />
                        {isRevealingThis ? (
                          <Loader2 size={14} className="animate-spin shrink-0" />
                        ) : (
                          <Eye size={14} className="shrink-0" />
                        )}
                        <span aria-hidden="true" className="absolute w-28 sm:w-36 select-none text-center font-mono tracking-widest blur-[7px] opacity-40">{CONCEALED_MASK_TEXT}</span>
                        <span className="relative z-10 truncate">
                          {isDemoMode ? "Deneme Eşini Gör" : "Eşini Gör"}
                        </span>
                      </button>
                    ) : (
                      <div
                        aria-label={isBoxPlaced ? "Gizli eşleşme mühürlendi" : "Kura bekleniyor"}
                        className={`relative flex h-9 w-full items-center justify-center gap-1.5 overflow-hidden rounded-lg border px-2.5 transition-all duration-[420ms] ease-out ${
                          isBoxPlaced
                            ? "border-amber-300/40 bg-gradient-to-r from-[#112247] via-[#1a2f60] to-[#112247] opacity-100 translate-y-0"
                            : "border-dashed border-white/12 bg-[#040a18]/65 opacity-60"
                        }`}
                      >
                        {isBoxPlaced ? (
                          <>
                            <Lock size={12} className="shrink-0 text-amber-300/85" />
                            <span
                              aria-hidden="true"
                              className="select-none font-mono text-[11px] inline-block w-28 sm:w-36 text-center tracking-[0.2em] text-amber-100/75 blur-[7px]"
                            >
                              {CONCEALED_MASK_TEXT}
                            </span>
                          </>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400">Kura Bekleniyor</span>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </CinematicDrawStage>
        )}
      </main>

      {/* OFFICIAL DRAW CONFIRMATION MODAL (Emirgan & Ugur only) */}
      {showStartConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nyd-confirm-title"
          className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-amber-300/40 bg-[#07142e] p-6 text-white shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-amber-300">
              <Trophy size={15} />
              <span>Resmi Kura Onayı</span>
            </div>
            <h2 id="nyd-confirm-title" className="mt-2 text-xl font-extrabold text-white">
              Resmi Yılbaşı Çekilişi Başlatılsın mı?
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Çekiliş başlatıldığında <strong className="text-white">tüm bağlı kullanıcıların ekranında</strong> canlı kura sahnesi otomatik olarak açılır.
              Uğur Uğurlu&apos;nun özel yılbaşı açılış sahnesiyle başlayıp %100 eşit ve adil gizli eşleşmeler kalıcı olarak kaydedilir.
            </p>

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={startingOfficial}
                onClick={() => setShowStartConfirm(false)}
                className="min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={startingOfficial}
                onClick={handleStartOfficialDraw}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-400 px-5 py-2.5 text-sm font-extrabold text-[#040a18] hover:from-amber-200 hover:to-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {startingOfficial ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Sparkles size={16} />
                )}
                <span>Evet, Resmi Çekilişi Başlat</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OFFICIAL DRAW RESET CONFIRMATION MODAL (Emirgan exclusive) */}
      {showResetConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nyd-reset-confirm-title"
          className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-rose-400/45 bg-[#091229] p-6 text-white shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-rose-300">
              <RotateCcw size={15} />
              <span>Emirgan Yetkili Sıfırlama</span>
            </div>
            <h2 id="nyd-reset-confirm-title" className="mt-2 text-xl font-extrabold text-white">
              Mevcut Resmi Çekiliş Yok Sayılsın mı?
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Bu işlem mevcut resmi çekiliş eşleşmelerini tamamen temizler ve önceki çekilişten{" "}
              <strong className="text-white">tüm kullanıcılara giden çekiliş bildirimlerini kalıcı olarak siler</strong>.
              Katılımcı — hesap eşleştirmeleri korunur ve hemen yeni bir resmi çekiliş başlatılabilir.
            </p>

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={resettingOfficial}
                onClick={() => setShowResetConfirm(false)}
                className="min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={resettingOfficial}
                onClick={handleResetOfficialDraw}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-rose-400 to-rose-500 px-5 py-2.5 text-sm font-extrabold text-white hover:from-rose-300 hover:to-rose-400 disabled:opacity-50 cursor-pointer"
              >
                {resettingOfficial ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <RotateCcw size={16} />
                )}
                <span>Evet, Sıfırla ve Bildirimleri Sil</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRIVATE PARTNER REVEAL MODAL */}
      {revealResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nyd-reveal-heading"
          className="fixed inset-0 z-[9996] flex items-center justify-center bg-[#020612]/85 p-4 backdrop-blur-md"
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-amber-300/55 bg-gradient-to-b from-[#0d1f48] via-[#081533] to-[#050d20] p-6 sm:p-8 text-center text-white shadow-[0_28px_80px_-12px_rgba(245,198,92,0.45)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-amber-300/20 blur-3xl"
            />

            <div className="relative z-10 flex flex-col items-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/50 bg-amber-300/15 text-amber-200 shadow-inner">
                <Gift size={28} />
              </div>

              {revealResult.isDemo && (
                <div className="mt-3 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                  DEMO MODU ÖNİZLEMESİ
                </div>
              )}

              <h2
                id="nyd-reveal-heading"
                className="mt-3 text-xl sm:text-2xl font-extrabold tracking-tight text-amber-200"
              >
                {revealResult.messageTr || "Yılbaşı Çekilişindeki Eşin!"}
              </h2>

              <p className="mt-1 text-xs font-medium text-slate-300">
                {revealResult.myFullName} için gizli eşleşme
              </p>

              <div className="mt-5 w-full rounded-2xl border border-amber-300/45 bg-[#040a18]/80 px-5 py-6 shadow-inner">
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300/80">
                  HEDİYE EŞİN
                </div>
                <div className="mt-2 text-2xl sm:text-3xl font-black tracking-tight text-white break-words">
                  {revealResult.partnerFullName}
                </div>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-400">
                {revealResult.isDemo
                  ? "Bu sonuç yalnızca deneme oturumuna aittir ve kaydedilmez."
                  : "Bu eşleşme yalnızca kendi KapsApp hesabınla görüntülenebilir. Dilediğin zaman geri dönüp tekrar bakabilirsin."}
              </p>

              <button
                type="button"
                onClick={() => setRevealResult(null)}
                className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-400 px-5 py-3 text-sm font-extrabold text-[#040a18] hover:from-amber-200 hover:to-amber-300 cursor-pointer"
              >
                <Lock size={15} />
                <span>Gizle ve Kapat</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
