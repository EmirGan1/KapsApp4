import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CloudRain,
  CloudSnow,
  Droplets,
  GraduationCap,
  Info,
  Layers,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Wind,
  X,
} from "lucide-react";
import { getApiUrl, getAuthHeaders } from "../utils/api";
import {
  DEFAULT_ISTANBUL_LOCATION,
  getSavedWeatherLocation,
  reverseGeocode,
  saveWeatherLocation,
  searchLocations,
  type WeatherLocation,
} from "../utils/weatherService";
import type {
  PrecipitationKind,
  SnowDayForecast,
  SnowForecastReport,
  SourceStatus,
} from "../shared/snowForecast";
import HourlyTempChart, { type ChartHourDatum } from "./HourlyTempChart";

interface SnowForecastPanelProps {
  darkMode?: boolean;
  onBackToWeather: () => void;
}

const AUTO_REFRESH_MS = 15 * 60 * 1000;

function PrecipKindIcon({ kind, size = 18 }: { kind: PrecipitationKind; size?: number }) {
  switch (kind) {
    case "heavy_snow":
      return <Snowflake size={size} className="text-cyan-500 dark:text-cyan-300" />;
    case "snow":
      return <CloudSnow size={size} className="text-sky-500 dark:text-sky-300" />;
    case "sleet":
      return <CloudRain size={size} className="text-indigo-500 dark:text-indigo-300" />;
    case "freezing_rain":
      return <AlertTriangle size={size} className="text-amber-500 dark:text-amber-400" />;
    case "rain":
      return <Droplets size={size} className="text-blue-500 dark:text-blue-400" />;
    default:
      return <Clock size={size} className="text-slate-400 dark:text-slate-500" />;
  }
}

function getSourceStatusLabelTr(status: SourceStatus): string {
  switch (status) {
    case "online":
      return "Aktif";
    case "offline":
      return "Erişilemedi";
    case "out_of_coverage":
      return "Kapsama Dışı";
    case "unconfigured":
      return "İsteğe Bağlı (Kapalı)";
  }
}

function getSourceStatusColor(status: SourceStatus): string {
  switch (status) {
    case "online":
      return "text-emerald-700 dark:text-emerald-400";
    case "offline":
      return "text-rose-600 dark:text-rose-400";
    case "out_of_coverage":
      return "text-slate-500 dark:text-slate-400";
    case "unconfigured":
      return "text-slate-400 dark:text-slate-500";
  }
}

function getProbabilityTone(pct: number): {
  bar: string;
  text: string;
} {
  if (pct >= 70) {
    return { bar: "bg-cyan-600 dark:bg-cyan-400", text: "text-cyan-700 dark:text-cyan-300" };
  }
  if (pct >= 40) {
    return { bar: "bg-sky-500 dark:bg-sky-400", text: "text-sky-700 dark:text-sky-300" };
  }
  return { bar: "bg-slate-400 dark:bg-slate-500", text: "text-slate-700 dark:text-slate-300" };
}

export default function SnowForecastPanel({
  darkMode,
  onBackToWeather,
}: SnowForecastPanelProps) {
  const [currentLocation, setCurrentLocation] = useState<WeatherLocation>(
    () => getSavedWeatherLocation() || DEFAULT_ISTANBUL_LOCATION
  );
  const [report, setReport] = useState<SnowForecastReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [detectingGps, setDetectingGps] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [activeHourIdx, setActiveHourIdx] = useState<number>(0);
  const [sourcesExpanded, setSourcesExpanded] = useState<boolean>(false);
  const [methodologyExpanded, setMethodologyExpanded] = useState<boolean>(false);

  // Location search state
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<WeatherLocation[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState<boolean>(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hourlyScrollRef = useRef<HTMLDivElement>(null);

  const loadSnowForecast = useCallback(
    async (loc: WeatherLocation, force = false, silent = false) => {
      if (!silent) {
        if (force) setRefreshing(true);
        else setLoading(true);
      }
      setErrorMsg(null);

      try {
        const params = new URLSearchParams({
          lat: String(loc.latitude),
          lon: String(loc.longitude),
          name: loc.name,
        });
        if (loc.city) params.set("city", loc.city);
        if (loc.district) params.set("district", loc.district);
        if (loc.country) params.set("country", loc.country);
        if (force) params.set("force", "1");

        const res = await fetch(getApiUrl(`/api/weather/snow-forecast?${params.toString()}`), {
          headers: getAuthHeaders(),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.success || !payload?.report) {
          throw new Error(payload?.error || "Kar tahmini verileri alınamadı.");
        }

        const nextReport: SnowForecastReport = payload.report;
        setReport(nextReport);
        setSelectedDate((prev) => {
          if (prev && nextReport.snowDays.some((d) => d.date === prev)) return prev;
          return nextReport.snowDays[0]?.date ?? null;
        });
        setActiveHourIdx(0);
      } catch (err: any) {
        setErrorMsg(err?.message || "Kar tahmini verilerine şu anda ulaşılamıyor.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    loadSnowForecast(currentLocation, false, false);
  }, [currentLocation, loadSnowForecast]);

  // Auto-refresh every 15 minutes
  useEffect(() => {
    const id = setInterval(() => {
      loadSnowForecast(currentLocation, false, true);
    }, AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [currentLocation, loadSnowForecast]);

  // Keep location synced if modified elsewhere
  useEffect(() => {
    const onLocChange = (ev: Event) => {
      const loc = (ev as CustomEvent<WeatherLocation>).detail;
      if (!loc || typeof loc.latitude !== "number" || typeof loc.longitude !== "number") return;
      if (
        Math.abs(loc.latitude - currentLocation.latitude) > 0.01 ||
        Math.abs(loc.longitude - currentLocation.longitude) > 0.01 ||
        loc.name !== currentLocation.name
      ) {
        setCurrentLocation(loc);
      }
    };
    window.addEventListener("kaps:weather_location_changed", onLocChange);
    return () => window.removeEventListener("kaps:weather_location_changed", onLocChange);
  }, [currentLocation]);

  // Search debounce
  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    searchDebounceRef.current = setTimeout(async () => {
      const results = await searchLocations(searchQuery);
      setSearchResults(results);
      setShowSearchDropdown(true);
    }, 350);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [searchQuery]);

  const handleSelectLocation = (loc: WeatherLocation) => {
    setCurrentLocation(loc);
    saveWeatherLocation(loc);
    setSearchQuery("");
    setShowSearchDropdown(false);
    setSelectedDate(null);
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg("Cihazınızda konum servisi desteklenmiyor.");
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const geo = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          const loc: WeatherLocation = {
            name: geo.displayName,
            district: geo.district,
            city: geo.city,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            isDefault: false,
          };
          handleSelectLocation(loc);
        } catch {
          handleSelectLocation({
            name: `${pos.coords.latitude.toFixed(2)}°K, ${pos.coords.longitude.toFixed(2)}°D`,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            isDefault: false,
          });
        } finally {
          setDetectingGps(false);
        }
      },
      () => {
        setDetectingGps(false);
        setErrorMsg("Konum izni alınamadı.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const activeSnowDay: SnowDayForecast | null = useMemo(() => {
    if (!report || report.snowDays.length === 0) return null;
    return report.snowDays.find((d) => d.date === selectedDate) || report.snowDays[0];
  }, [report, selectedDate]);

  const chartData = useMemo<ChartHourDatum[]>(() => {
    if (!activeSnowDay) return [];
    return activeSnowDay.hourly.map((h) => ({
      key: h.time,
      hourLabel: h.hourLabel,
      tempC: h.tempC,
      apparentTempC: h.apparentTempC,
      precipProbPct: h.snowProbPct,
      precipMm: h.precipMm,
      snowfallCm: h.snowfallCm,
      precipLabelTr: h.precipKindLabelTr,
      windKmh: h.windKmh,
    }));
  }, [activeSnowDay]);

  const scrollTimeline = (dir: "left" | "right") => {
    if (!hourlyScrollRef.current) return;
    hourlyScrollRef.current.scrollBy({
      left: dir === "left" ? -340 : 340,
      behavior: "smooth",
    });
  };

  const formattedUpdatedTime = report
    ? new Date(report.updatedAt).toLocaleTimeString("tr-TR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div
      className={`w-full h-full flex flex-col ${
        darkMode ? "dark bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900"
      } dark:bg-slate-950 dark:text-slate-100 overflow-y-auto font-sans transition-colors`}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-3 shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToWeather}
              className="flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft size={15} />
              <span>Hava Durumu</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Snowflake size={18} className="text-cyan-600 dark:text-cyan-400 shrink-0" />
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  Kar Tahmini — {currentLocation.name}
                </h1>
              </div>
              {report && (
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                  Son güncelleme: {formattedUpdatedTime}
                  {" · "}
                  {report.activeSourceCount}/{report.totalConfiguredSources} aktif kaynak
                  {" · "}
                  {report.independentModelCount} bağımsız model
                  {typeof report.location.elevationM === "number"
                    ? ` · Rakım: ${report.location.elevationM} m`
                    : ""}
                </p>
              )}
            </div>
          </div>

          {/* Location Switcher & Refresh Controls */}
          <div className="flex items-center gap-2 w-full md:w-auto justify-end relative">
            <div className="relative flex-1 md:w-60">
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs focus-within:border-cyan-500 transition-colors">
                <Search size={14} className="text-slate-400 shrink-0 mr-2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => {
                    if (searchResults.length > 0) setShowSearchDropdown(true);
                  }}
                  placeholder="Konum değiştir..."
                  className="w-full bg-transparent text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchResults([]);
                    }}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-0.5 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {showSearchDropdown && searchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-50 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                  {searchResults.map((loc, idx) => (
                    <button
                      type="button"
                      key={`snow-loc-${idx}`}
                      onClick={() => handleSelectLocation(loc)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {loc.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {loc.latitude.toFixed(2)}°K, {loc.longitude.toFixed(2)}°D
                        </div>
                      </div>
                      <MapPin size={14} className="text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDetectGps}
              disabled={detectingGps}
              className="flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              title="Mevcut konumumu algıla"
            >
              <Navigation size={14} className={detectingGps ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Konumum</span>
            </button>

            <button
              type="button"
              onClick={() => loadSnowForecast(currentLocation, true, false)}
              disabled={refreshing || loading}
              className="flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              title="Tüm kaynakları şimdi yenile"
            >
              <RefreshCw size={14} className={refreshing || loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Yenile</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 pb-24 sm:pb-10 space-y-5">
        {/* Error Notice */}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={18} className="shrink-0 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => loadSnowForecast(currentLocation, true, false)}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Tekrar Dene
            </button>
          </div>
        )}

        {/* Stale Cache Notice */}
        {report?.stale && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
            <Info size={16} className="shrink-0" />
            <span>
              Bazı meteorolojik servislere geçici olarak ulaşılamadı; son başarılı önbellek verisi gösteriliyor.
            </span>
          </div>
        )}

        {/* Loading State */}
        {loading && !report && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 flex flex-col items-center justify-center text-center space-y-3">
            <RefreshCw size={28} className="text-cyan-600 dark:text-cyan-400 animate-spin" />
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Çoklu meteorolojik kaynaklar analiz ediliyor...
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              ECMWF, DWD ICON, NOAA GFS, Météo-France ARPEGE, CMC GEM, UK Met Office, Yr (MET Norway) ve MGM verileri karşılaştırılıyor.
            </p>
          </div>
        )}

        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">Kaynaklar başarıyla veri döndürdüklerinde hesaba katılır. Aynı model ailesi bağımsız kaynak gibi tekrar sayılmaz. Model uyumu, ölçülmüş doğruluk oranı değildir; mahalle ölçeğinde kar ve tutunma tahmini belirsizlik içerir.</p>
        {/* Official Meteorological Warnings (if any returned from real sources like MGM) */}
        {report && report.warnings.length > 0 && (
          <section className="space-y-2">
            {report.warnings.map((w, idx) => (
              <div
                key={`warn-${idx}`}
                className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3"
              >
                <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {w.titleTr} <span className="text-xs font-medium text-amber-700 dark:text-amber-300">({w.source})</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300">{w.detailTr}</p>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* ================================================================ */}
        {/* CASE A: NO MEANINGFUL SNOWFALL EXPECTED */}
        {/* ================================================================ */}
        {report && !report.hasMeaningfulSnowfall && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                <Snowflake size={24} className="text-slate-400 dark:text-slate-500" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Yaklaşan Günlerde Anlamlı Kar Yağışı Beklenmiyor
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  {report.noSnowMessageTr}
                </p>
                <div className="pt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Genel Tahmin Güveni: <strong className="text-slate-800 dark:text-slate-200">%{report.overallConfidencePct} ({report.overallConfidenceLabelTr})</strong>
                  {" · "}
                  Saat Dilimi: {report.location.timezone}
                </div>
              </div>
            </div>

            {/* 7-Day Temperature & Snow Probability Quick Overview */}
            {report.allDaysBrief.length > 0 && (
              <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Önümüzdeki {report.allDaysBrief.length} Günün Sıcaklık Özeti
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 tabular-nums">
                  {report.allDaysBrief.map((d) => (
                    <div
                      key={`brief-${d.date}`}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {d.shortDayTr} · {d.dateFormattedTr}
                      </div>
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        {d.tempMinC}° / {d.tempMaxC}°
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Kar olasılığı: %{d.dailySnowProbPct}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ================================================================ */}
        {/* CASE B: MEANINGFUL SNOWFALL DATES FOUND */}
        {/* ================================================================ */}
        {report && report.hasMeaningfulSnowfall && activeSnowDay && (
          <>
            {/* Snow-Only Upcoming Dates Selector */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Kar Yağışı Beklenen Tarihler ({report.snowDays.length} gün)
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Yalnızca anlamlı kar, karla karışık yağmur veya dondurucu yağmur olasılığı olan günler listelenir
                </span>
              </div>

              <div
                className="flex items-stretch gap-2.5 overflow-x-auto pb-1 no-scrollbar"
                role="tablist"
                aria-label="Kar beklenen günler"
              >
                {report.snowDays.map((day) => {
                  const isSelected = day.date === activeSnowDay.date;
                  return (
                    <button
                      type="button"
                      key={day.date}
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => {
                        setSelectedDate(day.date);
                        setActiveHourIdx(0);
                        if (hourlyScrollRef.current) {
                          hourlyScrollRef.current.scrollTo({ left: 0, behavior: "smooth" });
                        }
                      }}
                      className={`flex flex-col justify-between min-w-[168px] p-3.5 rounded-2xl border text-left transition-all shrink-0 cursor-pointer tabular-nums ${
                        isSelected
                          ? "bg-slate-900 dark:bg-cyan-950/90 text-white border-slate-900 dark:border-cyan-500"
                          : "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-cyan-400 dark:hover:border-cyan-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">
                          {day.isToday ? "Bugün" : day.isTomorrow ? "Yarın" : day.dayOfWeekTr}
                        </span>
                        <PrecipKindIcon kind={day.dominantPrecipKind} size={16} />
                      </div>
                      <div
                        className={`text-xs mt-0.5 ${
                          isSelected ? "text-slate-300 dark:text-cyan-200" : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {day.dateFormattedTr} · {day.tempMinC}° / {day.tempMaxC}°
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-white/15 dark:border-slate-700/70 flex items-baseline justify-between gap-2">
                        <span className="text-base font-extrabold">%{day.dailySnowProbPct}</span>
                        <span
                          className={`text-xs font-semibold ${
                            isSelected ? "text-cyan-300" : "text-cyan-700 dark:text-cyan-400"
                          }`}
                        >
                          {day.totalSnowfallCm} cm
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Selected Snow Day Header + 4 Key KPI Cards */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs font-semibold text-cyan-700 dark:text-cyan-400 uppercase tracking-wider">
                    {activeSnowDay.dominantPrecipLabelTr}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                    {activeSnowDay.fullDateLabelTr}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    En düşük {activeSnowDay.tempMinC}°C · En yüksek {activeSnowDay.tempMaxC}°C · En düşük ıslak hazne {activeSnowDay.minWetBulbC}°C · Zemin ort. {activeSnowDay.meanGroundTempC}°C · Maks rüzgâr {activeSnowDay.maxWindKmh} km/sa
                  </p>
                </div>

                {/* Confidence & Agreement Summary */}
                <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-xl px-4 py-2.5 tabular-nums shrink-0">
                  <ShieldCheck
                    size={20}
                    className={
                      activeSnowDay.confidenceLevel === "high"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : activeSnowDay.confidenceLevel === "medium"
                        ? "text-amber-500"
                        : "text-rose-500"
                    }
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {activeSnowDay.confidenceLevelLabelTr} (%{activeSnowDay.confidencePct})
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Model uyumu %{activeSnowDay.modelAgreementPct} · {activeSnowDay.independentModelFamiliesCount} bağımsız model
                    </div>
                  </div>
                </div>
              </div>

              {/* 4 Core KPI Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
                {/* 1. Daily Snowfall Probability */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Günlük Kar Olasılığı</span>
                    <CloudSnow size={16} className="text-sky-500" />
                  </div>
                  <div className={`text-3xl font-extrabold ${getProbabilityTone(activeSnowDay.dailySnowProbPct).text}`}>
                    %{activeSnowDay.dailySnowProbPct}
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${getProbabilityTone(activeSnowDay.dailySnowProbPct).bar}`}
                      style={{ width: `${activeSnowDay.dailySnowProbPct}%` }}
                    />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Baskın tür: <strong>{activeSnowDay.dominantPrecipLabelTr}</strong>
                  </div>
                </div>

                {/* 2. Expected Snowfall Accumulation */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Beklenen Kar Birikimi</span>
                    <Snowflake size={16} className="text-cyan-500" />
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-extrabold text-slate-900 dark:text-white">
                      {activeSnowDay.totalSnowfallCm}
                    </span>
                    <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">cm</span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Model aralığı:{" "}
                    <strong>
                      {activeSnowDay.accumulationRangeCm[0]}–{activeSnowDay.accumulationRangeCm[1]} cm
                    </strong>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {activeSnowDay.accumulationLevelLabelTr}
                    {activeSnowDay.overnightMorningSnowCm > 0
                      ? ` · Gece–sabah: ${activeSnowDay.overnightMorningSnowCm} cm`
                      : ""}
                  </div>
                </div>

                {/* 3. Snow Settling Probability */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Yerde Tutma Olasılığı</span>
                    <Thermometer size={16} className="text-indigo-500" />
                  </div>
                  <div className={`text-3xl font-extrabold ${getProbabilityTone(activeSnowDay.settlingProbabilityPct).text}`}>
                    %{activeSnowDay.settlingProbabilityPct}
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${getProbabilityTone(activeSnowDay.settlingProbabilityPct).bar}`}
                      style={{ width: `${activeSnowDay.settlingProbabilityPct}%` }}
                    />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                    {activeSnowDay.settlingSummaryTr}
                  </div>
                </div>

                {/* 4. Estimated School Closure Probability */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Okul Tatili Tahmini</span>
                    <GraduationCap size={16} className="text-amber-500" />
                  </div>
                  {activeSnowDay.schoolClosure.probabilityPct !== null ? (
                    <>
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-extrabold text-slate-900 dark:text-white">
                          %{activeSnowDay.schoolClosure.probabilityPct}
                        </span>
                        {activeSnowDay.schoolClosure.rangePct && (
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            (%{activeSnowDay.schoolClosure.rangePct[0]}–%{activeSnowDay.schoolClosure.rangePct[1]})
                          </span>
                        )}
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-500 dark:bg-amber-400"
                          style={{ width: `${activeSnowDay.schoolClosure.probabilityPct}%` }}
                        />
                      </div>
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {activeSnowDay.schoolClosure.levelTr}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-lg font-bold text-slate-700 dark:text-slate-200">
                        {activeSnowDay.schoolClosure.levelTr}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                        {activeSnowDay.schoolClosure.factorsTr[0]}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Physical Settling & School Closure Drivers + Official Announcement Separation */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Tutunma & Buzlanma Fiziksel Faktörleri
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {activeSnowDay.settlingFactorsTr.map((f, i) => (
                      <li key={`sf-${i}`} className="flex items-start gap-2">
                        <span className="text-cyan-600 dark:text-cyan-400 mt-0.5">•</span>
                        <span>{f}</span>
                      </li>
                    ))}
                    <li className="flex items-start gap-2">
                      <span className="text-cyan-600 dark:text-cyan-400 mt-0.5">•</span>
                      <span>
                        Buzlanma / don riski: <strong className="tabular-nums">%{activeSnowDay.icingRiskPct}</strong>
                        {activeSnowDay.hasFreezingRainRisk
                          ? " (Dondurucu yağmur riski mevcut)"
                          : ""}
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Okul Tatili Değerlendirmesi & Resmi Durum
                    </span>
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      Resmi Valilik Kararı Değildir
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {activeSnowDay.schoolClosure.factorsTr.map((f, i) => (
                      <li key={`cf-${i}`} className="flex items-start gap-2">
                        <span className="text-amber-500 mt-0.5">•</span>
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-100 dark:border-slate-800 leading-relaxed">
                    {activeSnowDay.schoolClosure.disclaimerTr} {activeSnowDay.schoolClosure.officialNoteTr}
                  </p>
                </div>
              </div>
            </section>

            {/* Interactive Hourly Temperature & Snowfall Graph + Hourly Timeline */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
              <HourlyTempChart
                data={chartData}
                mode="snow"
                activeIndex={activeHourIdx}
                onSelectIndex={(idx) => setActiveHourIdx(idx)}
                title={`${activeSnowDay.fullDateLabelTr} — Saatlik Sıcaklık & Kar Birikimi Grafiği`}
                subtitle="Mavi sütunlar saatlik beklenen kar birikimini (cm), çizgi ise 2m hava sıcaklığını (°C) gösterir"
              />

              {/* Hourly Timeline Controls */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Saatlik Yağış Türü & Birikim Çizelgesi ({activeSnowDay.hourly.length} saat)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => scrollTimeline("left")}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    aria-label="Saatlik kar çizelgesini sola kaydır"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollTimeline("right")}
                    className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    aria-label="Saatlik kar çizelgesini sağa kaydır"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div
                ref={hourlyScrollRef}
                className="flex items-stretch gap-2.5 overflow-x-auto pb-2 no-scrollbar touch-pan-x"
              >
                {activeSnowDay.hourly.map((h, idx) => {
                  const isFocused = idx === activeHourIdx;
                  const isSnowHour =
                    h.precipKind === "snow" ||
                    h.precipKind === "heavy_snow" ||
                    h.precipKind === "sleet" ||
                    h.precipKind === "freezing_rain";
                  return (
                    <button
                      type="button"
                      key={h.time}
                      onClick={() => setActiveHourIdx(idx)}
                      className={`flex flex-col items-center justify-between min-w-[96px] p-3 rounded-xl border text-center transition-all shrink-0 cursor-pointer tabular-nums ${
                        isFocused
                          ? "bg-cyan-50 dark:bg-cyan-950/60 border-cyan-500 ring-1 ring-cyan-500/40"
                          : isSnowHour
                          ? "bg-sky-50/60 dark:bg-slate-800/80 border-sky-200 dark:border-sky-800/70 hover:border-cyan-400"
                          : "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        {h.hourLabel}
                      </span>

                      <div className="my-2">
                        <PrecipKindIcon kind={h.precipKind} size={22} />
                      </div>

                      <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {h.tempC}°C
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Islak: {h.wetBulbC}°
                      </div>

                      <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 w-full space-y-0.5">
                        <div className="text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
                          %{h.snowProbPct} kar
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {h.snowfallCm > 0 ? `${h.snowfallCm} cm` : h.precipMm > 0 ? `${h.precipMm} mm` : "0 cm"}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[84px]">
                          {h.precipKindLabelTr}
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 flex items-center justify-center gap-0.5">
                          <Wind size={10} />
                          {Math.round(h.windKmh)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* ================================================================ */}
        {/* EXPANDABLE MULTI-SOURCE METEOROLOGICAL COMPARISON */}
        {/* ================================================================ */}
        {report && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <button
              type="button"
              onClick={() => setSourcesExpanded((v) => !v)}
              className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
              aria-expanded={sourcesExpanded}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Layers size={18} className="text-cyan-600 dark:text-cyan-400 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Meteorolojik Kaynak Karşılaştırması ({report.activeSourceCount} aktif / {report.sources.length} toplam)
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {activeSnowDay
                      ? `${activeSnowDay.fullDateLabelTr} için her kaynağın bireysel tahminleri ve model bağımsızlık ağırlıkları`
                      : "Sorgulanan tüm meteorolojik modellerin anlık durumu ve kapsama bilgisi"}
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-400 flex items-center gap-1 shrink-0">
                <span>{sourcesExpanded ? "Gizle" : "Kaynakları Gör"}</span>
                {sourcesExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </span>
            </button>

            {sourcesExpanded && (
              <div className="border-t border-slate-200 dark:border-slate-800 px-5 sm:px-6 py-4 space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs tabular-nums min-w-[680px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-3 font-semibold">Kaynak / Kurum</th>
                        <th className="py-2.5 px-3 font-semibold">Durum</th>
                        <th className="py-2.5 px-3 font-semibold">Temel Model Ailesi</th>
                        {activeSnowDay && (
                          <>
                            <th className="py-2.5 px-3 font-semibold text-right">Ağırlık</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Min / Maks</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Kar Olasılığı</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Beklenen Kar</th>
                            <th className="py-2.5 pl-3 font-semibold">Yağış Türü</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {(activeSnowDay
                        ? activeSnowDay.sourceBreakdown
                        : report.sources.map((s) => ({
                            sourceId: s.id,
                            sourceName: s.name,
                            shortName: s.shortName,
                            institution: s.institution,
                            underlyingModelFamily: s.underlyingModelFamily,
                            underlyingModelNoteTr: s.underlyingModelNoteTr,
                            isSharedModelDerived: Boolean(s.isSharedModelDerived),
                            status: s.status,
                            effectiveWeightPct: 0,
                            tempMinC: null,
                            tempMaxC: null,
                            snowProbPct: null,
                            totalSnowfallCm: null,
                            dominantPrecipKind: "none" as PrecipitationKind,
                            dominantPrecipLabelTr: s.errorReason || getSourceStatusLabelTr(s.status),
                            noteTr: s.errorReason,
                          }))
                      ).map((row) => (
                        <tr
                          key={row.sourceId}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {row.sourceName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.institution}
                            </div>
                          </td>
                          <td className={`py-3 px-3 font-semibold ${getSourceStatusColor(row.status)}`}>
                            {getSourceStatusLabelTr(row.status)}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-800 dark:text-slate-200 uppercase text-[11px]">
                              {row.underlyingModelFamily}
                              {row.isSharedModelDerived ? " (Ortak/Türetilmiş)" : " (Bağımsız)"}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs">
                              {row.underlyingModelNoteTr}
                            </div>
                          </td>
                          {activeSnowDay && (
                            <>
                              <td className="py-3 px-3 text-right font-semibold text-slate-700 dark:text-slate-300">
                                {row.effectiveWeightPct > 0 ? `%${row.effectiveWeightPct}` : "—"}
                              </td>
                              <td className="py-3 px-3 text-right text-slate-800 dark:text-slate-200">
                                {row.tempMinC !== null && row.tempMaxC !== null
                                  ? `${row.tempMinC}° / ${row.tempMaxC}°`
                                  : "—"}
                              </td>
                              <td className="py-3 px-3 text-right font-semibold text-cyan-700 dark:text-cyan-300">
                                {row.snowProbPct !== null ? `%${row.snowProbPct}` : "—"}
                              </td>
                              <td className="py-3 px-3 text-right font-bold text-slate-900 dark:text-white">
                                {row.totalSnowfallCm !== null ? `${row.totalSnowfallCm} cm` : "—"}
                              </td>
                              <td className="py-3 pl-3 text-slate-700 dark:text-slate-300">
                                <div>{row.dominantPrecipLabelTr}</div>
                                {row.noteTr && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {row.noteTr}
                                  </div>
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Expandable Methodology Note */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setMethodologyExpanded((v) => !v)}
                    className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Info size={14} />
                    <span>Birleştirme ve Güven Hesaplama Metodolojisi</span>
                    {methodologyExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  {methodologyExpanded && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {report.methodologySummaryTr}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
