import React, { useEffect, useState, useCallback } from "react";
import { Socket } from "socket.io-client";
import { ArrowRight, Gift, Lock, Sparkles, Square, Timer, Trophy } from "lucide-react";
import { getApiUrl, getAuthHeaders } from "../utils/api";
import {
  NEW_YEAR_DRAW_PARTICIPANTS,
  NewYearDrawCountdownTest,
  NewYearDrawPublicState,
} from "../shared/newYearDraw";
import DrawCountdownBanner from "./newYearDraw/DrawCountdownBanner";

export interface NewYearDrawHomeCardProps {
  socket: Socket | null;
  currentUsername: string;
  onOpenDraw: () => void;
}

export default function NewYearDrawHomeCard({
  socket,
  onOpenDraw,
}: NewYearDrawHomeCardProps) {
  const [drawState, setDrawState] = useState<NewYearDrawPublicState | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [countdownTest, setCountdownTest] = useState<NewYearDrawCountdownTest | null>(null);
  const [testBusy, setTestBusy] = useState<boolean>(false);

  const fetchDrawSummary = useCallback(async () => {
    try {
      const headers = getAuthHeaders();
      if (!headers.has("Authorization")) return;
      const res = await fetch(getApiUrl("/api/new-year-draw/state"), {
        headers,
      });
      if (!res.ok) return;
      const data = (await res.json()) as NewYearDrawPublicState;
      setDrawState(data);
      if (typeof data.serverNowMs === "number") {
        setClockOffsetMs(data.serverNowMs - Date.now());
      }
      setCountdownTest(data.countdownTest ?? null);
    } catch {
      // Silent fallback to static summary until user opens full draw stage
    }
  }, []);

  useEffect(() => {
    fetchDrawSummary();
  }, [fetchDrawSummary]);

  useEffect(() => {
    if (!socket) return;
    const handleSync = () => {
      fetchDrawSummary();
    };
    const handleCountdownTestStarted = (payload: NewYearDrawCountdownTest) => {
      if (payload && typeof payload.targetMs === "number") {
        setCountdownTest(payload);
        if (typeof payload.serverNowMs === "number") {
          setClockOffsetMs(payload.serverNowMs - Date.now());
        }
      }
    };
    const handleCountdownTestEnded = () => {
      setCountdownTest(null);
    };
    socket.on("new_year_draw:started", handleSync);
    socket.on("new_year_draw:completed", handleSync);
    socket.on("new_year_draw:reset", handleSync);
    socket.on("new_year_draw:assignments_updated", handleSync);
    socket.on("new_year_draw:countdown_test_started", handleCountdownTestStarted);
    socket.on("new_year_draw:countdown_test_ended", handleCountdownTestEnded);
    return () => {
      socket.off("new_year_draw:started", handleSync);
      socket.off("new_year_draw:completed", handleSync);
      socket.off("new_year_draw:reset", handleSync);
      socket.off("new_year_draw:assignments_updated", handleSync);
      socket.off("new_year_draw:countdown_test_started", handleCountdownTestStarted);
      socket.off("new_year_draw:countdown_test_ended", handleCountdownTestEnded);
    };
  }, [socket, fetchDrawSummary]);

  // Auto-revert countdown back to 3 Aralık 10:46 as soon as the test animation finishes
  useEffect(() => {
    if (!countdownTest) return;
    const remaining = countdownTest.endsAtMs - (Date.now() + clockOffsetMs);
    if (remaining <= 0) {
      setCountdownTest(null);
      return;
    }
    const timer = window.setTimeout(() => setCountdownTest(null), remaining + 120);
    return () => window.clearTimeout(timer);
  }, [countdownTest, clockOffsetMs]);

  const handleToggleCountdownTest = async () => {
    setTestBusy(true);
    try {
      const endpoint = countdownTest
        ? "/api/new-year-draw/countdown-test/stop"
        : "/api/new-year-draw/countdown-test/start";
      const res = await fetch(getApiUrl(endpoint), {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: countdownTest ? undefined : JSON.stringify({ leadSeconds: 10 }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (countdownTest) {
          setCountdownTest(null);
        } else if (data?.countdownTest) {
          setCountdownTest(data.countdownTest as NewYearDrawCountdownTest);
          if (typeof data.countdownTest.serverNowMs === "number") {
            setClockOffsetMs(data.countdownTest.serverNowMs - Date.now());
          }
        }
      }
    } finally {
      setTestBusy(false);
    }
  };

  const status = drawState?.status ?? "waiting";
  const isEmirgan = Boolean(drawState?.viewer?.isEmirgan);
  const participantCount = drawState?.participantCount ?? NEW_YEAR_DRAW_PARTICIPANTS.length;
  const assignedCount = drawState?.assignedCount ?? 0;
  const hasMyParticipant = Boolean(drawState?.viewer?.myParticipantId);

  const statusLabel =
    status === "drawing"
      ? "Canlı Çekiliş Yayında"
      : status === "completed"
      ? "Çekiliş Tamamlandı"
      : "Kura Sahnesi Hazır";

  const ctaLabel =
    status === "drawing"
      ? "Canlı Sahneye Katıl"
      : status === "completed" && hasMyParticipant
      ? "Eşini Gör"
      : "Çekiliş Sahnesine Git";

  return (
    <section
      aria-label="Yılbaşı Çekilişi 2026"
      className="relative overflow-hidden rounded-3xl border border-amber-400/30 bg-[#071024] text-white shadow-[0_20px_50px_-24px_rgba(7,16,36,0.85)] transition-all duration-300 hover:border-amber-300/50"
    >
      {/* Champions League midnight navy & subtle gold arena ambience */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(62% 110% at 88% 12%, rgba(245, 198, 92, 0.20) 0%, rgba(245, 198, 92, 0.04) 44%, transparent 72%), radial-gradient(50% 90% at 8% 100%, rgba(56, 108, 224, 0.24) 0%, transparent 65%), linear-gradient(135deg, #060d1f 0%, #0b1938 52%, #07122a 100%)",
        }}
      />

      {/* Subtle ceremonial geometric starfield lines */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 h-full w-72 opacity-20"
        viewBox="0 0 320 220"
        fill="none"
      >
        <circle cx="248" cy="44" r="118" stroke="#f5d078" strokeWidth="0.7" strokeOpacity="0.45" />
        <circle cx="248" cy="44" r="76" stroke="#f5d078" strokeWidth="0.6" strokeOpacity="0.35" strokeDasharray="3 5" />
        <path d="M248 16L252.5 34.5L271 39L252.5 43.5L248 62L243.5 43.5L225 39L243.5 34.5L248 16Z" fill="#f5d078" fillOpacity="0.5" />
        <circle cx="176" cy="146" r="2" fill="#fde68a" fillOpacity="0.75" />
        <circle cx="294" cy="134" r="1.5" fill="#fde68a" fillOpacity="0.65" />
        <circle cx="210" cy="86" r="1.5" fill="#bfdbfe" fillOpacity="0.6" />
      </svg>

      <div className="relative z-10 flex flex-col gap-5 p-6 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 max-w-2xl space-y-2.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300/90">
            <span className="inline-flex items-center gap-1.5">
              <Trophy size={13} className="text-amber-300" />
              YILBAŞI ÖZEL · 2026
            </span>
            <span aria-hidden="true" className="text-amber-300/40">·</span>
            <span className={status === "drawing" ? "text-amber-200" : "text-sky-200/85"}>
              {statusLabel}
            </span>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-white leading-tight">
              Yılbaşı Çekilişi 2026
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-300 leading-relaxed max-w-xl">
              {status === "completed"
                ? "Resmi kura tamamlandı. Kendi adının altındaki gizli kutuya dokunarak yılbaşı eşini yalnızca sen görüntüle."
                : status === "drawing"
                ? "Canlı kura töreni şu anda gerçekleşiyor. Sahneye geçerek sıralı eşleşme törenini anlık izle."
                : "Canlı kura gecesinde Katılımcılara kendileri dışında rastgele bir hediye alıcısı atanıyor. Sonucunu kura bitiminde yalnızca kendi hesabınla aç."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs font-medium text-slate-300/90 tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-amber-200/90">
              <Gift size={13} className="text-amber-300" />
              {participantCount} Katılımcı
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>{participantCount} Gizli Hediye Ataması</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Lock size={12} className="text-sky-300/90" />
              {status === "completed"
                ? "Kişiye Özel Şifreli Sonuç"
                : drawState
                ? `${assignedCount}/${participantCount} Hesap Eşleştirildi`
                : "Kişiye Özel Gizli Açılış"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap shrink-0 items-center gap-2.5">
          {isEmirgan && status === "waiting" && (
            <button
              type="button"
              disabled={testBusy}
              onClick={handleToggleCountdownTest}
              className={`inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-extrabold transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                countdownTest
                  ? "border-rose-400/55 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                  : "border-amber-300/45 bg-amber-300/12 text-amber-200 hover:bg-amber-300/20"
              }`}
              title="Herkesin ekranında sayacı 10 saniyede bitirip animasyonu oynatır, bitince sayaç 3 Aralık 10:46'ya geri döner"
            >
              {countdownTest ? <Square size={14} className="shrink-0" /> : <Timer size={15} className="shrink-0" />}
              <span>{countdownTest ? "Denemeyi Durdur" : "Sayacı Deneme Bitir"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenDraw}
            className="group inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-400 px-5 py-3 text-sm font-extrabold text-[#071024] shadow-[0_10px_28px_-10px_rgba(251,191,36,0.65)] transition-all duration-200 hover:from-amber-200 hover:to-amber-300 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <Sparkles size={16} className="shrink-0" />
            <span>{ctaLabel}</span>
            <ArrowRight
              size={16}
              className="shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </button>
        </div>
      </div>

      {/* Live Countdown to 3 Aralık 2026 · 10:46 (TR) + Final-60s Uğur Creep-Out (or Emirgan Global Test) */}
      {status === "waiting" && (
        <div className="relative z-10 px-6 pb-6 sm:px-7 sm:pb-7">
          <DrawCountdownBanner
            clockOffsetMs={clockOffsetMs}
            variant="home"
            targetMs={countdownTest ? countdownTest.targetMs : undefined}
            creepWindowMs={countdownTest ? countdownTest.leadMs : undefined}
            isTestMode={Boolean(countdownTest)}
          />
        </div>
      )}
    </section>
  );
}
