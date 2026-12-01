import React, { useMemo, useState } from "react";

export interface ChartHourDatum {
  key: string;
  hourLabel: string;
  tempC: number;
  apparentTempC?: number;
  precipProbPct?: number;
  precipMm?: number;
  snowfallCm?: number;
  precipLabelTr?: string;
  windKmh?: number;
}

interface HourlyTempChartProps {
  data: ChartHourDatum[];
  mode?: "weather" | "snow";
  activeIndex?: number | null;
  onSelectIndex?: (index: number) => void;
  title?: string;
  subtitle?: string;
}

export default function HourlyTempChart({
  data,
  mode = "weather",
  activeIndex: controlledIndex,
  onSelectIndex,
  title,
  subtitle,
}: HourlyTempChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const selectedIndex =
    typeof hoverIndex === "number"
      ? hoverIndex
      : typeof controlledIndex === "number" && controlledIndex >= 0 && controlledIndex < data.length
      ? controlledIndex
      : 0;

  const geometry = useMemo(() => {
    if (!data.length) return null;

    const width = 760;
    const height = 220;
    const padLeft = 40;
    const padRight = 20;
    const padTop = 26;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const temps = data.map((d) => d.tempC);
    const rawMin = Math.min(...temps);
    const rawMax = Math.max(...temps);
    // Include 0°C in snow mode if temps are near freezing so the freezing line is legible
    const minT = Math.floor(Math.min(rawMin, mode === "snow" && rawMin <= 4 ? -1 : rawMin) - 1.5);
    const maxT = Math.ceil(Math.max(rawMax, mode === "snow" && rawMax >= -2 ? 2 : rawMax) + 1.5);
    const spanT = Math.max(4, maxT - minT);

    const maxSnowCm = Math.max(
      1.5,
      ...data.map((d) => (typeof d.snowfallCm === "number" ? d.snowfallCm : 0))
    );

    const xFor = (idx: number) =>
      data.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (data.length - 1)) * plotW;
    const yForTemp = (t: number) => padTop + (1 - (t - minT) / spanT) * plotH;

    const points = data.map((d, idx) => {
      const x = xFor(idx);
      const y = yForTemp(d.tempC);
      const barRatio =
        mode === "snow"
          ? Math.min(1, (d.snowfallCm || 0) / maxSnowCm)
          : Math.min(1, (d.precipProbPct || 0) / 100);
      const barH = barRatio * (plotH * 0.42);
      return {
        idx,
        x,
        y,
        barH,
        barY: padTop + plotH - barH,
        datum: d,
      };
    });

    // Build smooth cubic bezier path for temperature curve
    let linePath = "";
    if (points.length === 1) {
      linePath = `M ${points[0].x} ${points[0].y}`;
    } else {
      linePath = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i];
        const p1 = points[i + 1];
        const midX = ((p0.x + p1.x) / 2).toFixed(1);
        linePath += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      }
    }

    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : "";

    const zeroY = minT <= 0 && maxT >= 0 ? yForTemp(0) : null;

    // 4 clean horizontal grid ticks
    const tickCount = 4;
    const yTicks = Array.from({ length: tickCount }, (_, i) => {
      const val = Math.round(minT + (spanT * i) / (tickCount - 1));
      return { val, y: yForTemp(val) };
    });

    const barWidth = Math.max(6, Math.min(20, plotW / Math.max(data.length, 6) - 6));

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      points,
      linePath,
      areaPath,
      zeroY,
      yTicks,
      barWidth,
    };
  }, [data, mode]);

  if (!geometry || data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        Seçili gün için saatlik grafik verisi bulunamadı.
      </div>
    );
  }

  const activePt = geometry.points[Math.min(selectedIndex, geometry.points.length - 1)];
  const activeDatum = activePt.datum;
  const xStep = data.length > 16 ? 3 : data.length > 10 ? 2 : 1;

  const handleInteract = (idx: number) => {
    setHoverIndex(idx);
    onSelectIndex?.(idx);
  };

  return (
    <div className="w-full">
      {/* Header + live selected-hour readout bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          {title && (
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </div>
          )}
          {subtitle && (
            <div className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</div>
          )}
        </div>

        {/* Dynamic numeric readout for hovered/selected hour */}
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-lg px-3 py-1.5 tabular-nums"
          aria-live="polite"
        >
          <span className="font-bold text-slate-900 dark:text-white">
            {activeDatum.hourLabel}
          </span>
          <span className="text-sky-600 dark:text-sky-400 font-bold">
            {activeDatum.tempC}°C
          </span>
          {typeof activeDatum.apparentTempC === "number" && (
            <span className="text-slate-500 dark:text-slate-400">
              Hissedilen {activeDatum.apparentTempC}°C
            </span>
          )}
          {mode === "snow" && typeof activeDatum.snowfallCm === "number" ? (
            <span className="text-cyan-700 dark:text-cyan-300 font-semibold">
              Kar: {activeDatum.snowfallCm} cm
              {typeof activeDatum.precipProbPct === "number"
                ? ` (%${activeDatum.precipProbPct})`
                : ""}
            </span>
          ) : (
            typeof activeDatum.precipProbPct === "number" && (
              <span className="text-blue-600 dark:text-blue-400 font-semibold">
                Yağış %{activeDatum.precipProbPct}
                {activeDatum.precipMm && activeDatum.precipMm > 0
                  ? ` · ${activeDatum.precipMm.toFixed(1)} mm`
                  : ""}
              </span>
            )
          )}
          {activeDatum.precipLabelTr && (
            <span className="text-slate-600 dark:text-slate-300">
              {activeDatum.precipLabelTr}
            </span>
          )}
        </div>
      </div>

      {/* Responsive interactive SVG chart */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          className="w-full min-w-[520px] h-[200px] sm:h-[220px] select-none"
          role="img"
          aria-label="Saatlik sıcaklık ve yağış grafiği"
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id={`tempAreaGrad-${mode}`} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={mode === "snow" ? "#06b6d4" : "#0ea5e9"}
                stopOpacity="0.28"
              />
              <stop
                offset="100%"
                stopColor={mode === "snow" ? "#06b6d4" : "#0ea5e9"}
                stopOpacity="0.02"
              />
            </linearGradient>
          </defs>

          {/* Horizontal temperature grid lines */}
          {geometry.yTicks.map((tick) => (
            <g key={`yt-${tick.val}`}>
              <line
                x1={geometry.padLeft}
                y1={tick.y}
                x2={geometry.width - geometry.padRight}
                y2={tick.y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="1"
              />
              <text
                x={geometry.padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-medium"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {tick.val}°
              </text>
            </g>
          ))}

          {/* 0°C Freezing reference line */}
          {geometry.zeroY !== null && (
            <g>
              <line
                x1={geometry.padLeft}
                y1={geometry.zeroY}
                x2={geometry.width - geometry.padRight}
                y2={geometry.zeroY}
                stroke="#38bdf8"
                strokeWidth="1.25"
                strokeDasharray="4 4"
                opacity="0.85"
              />
              <text
                x={geometry.width - geometry.padRight - 2}
                y={geometry.zeroY - 5}
                textAnchor="end"
                className="fill-sky-600 dark:fill-sky-400 text-[10px] font-semibold"
              >
                0°C Donma Sınırı
              </text>
            </g>
          )}

          {/* Precipitation probability / snowfall accumulation bars */}
          {geometry.points.map((pt) =>
            pt.barH > 1 ? (
              <rect
                key={`bar-${pt.datum.key}`}
                x={pt.x - geometry.barWidth / 2}
                y={pt.barY}
                width={geometry.barWidth}
                height={pt.barH}
                rx="3"
                className={
                  mode === "snow"
                    ? pt.idx === activePt.idx
                      ? "fill-cyan-500/75 dark:fill-cyan-400/80"
                      : "fill-cyan-400/35 dark:fill-cyan-500/35"
                    : pt.idx === activePt.idx
                    ? "fill-blue-500/60 dark:fill-blue-400/65"
                    : "fill-blue-400/25 dark:fill-blue-500/25"
                }
              />
            ) : null
          )}

          {/* Temperature gradient area */}
          {geometry.areaPath && (
            <path d={geometry.areaPath} fill={`url(#tempAreaGrad-${mode})`} />
          )}

          {/* Temperature curve */}
          <path
            d={geometry.linePath}
            fill="none"
            stroke={mode === "snow" ? "#0891b2" : "#0284c7"}
            className="dark:stroke-sky-400"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Active vertical guide */}
          <line
            x1={activePt.x}
            y1={geometry.padTop}
            x2={activePt.x}
            y2={geometry.padTop + geometry.plotH}
            className="stroke-sky-500/40 dark:stroke-sky-400/40"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />

          {/* Data point dots & labels */}
          {geometry.points.map((pt) => {
            const isActive = pt.idx === activePt.idx;
            const showXLabel = pt.idx % xStep === 0 || pt.idx === geometry.points.length - 1;
            return (
              <g key={`pt-${pt.datum.key}`}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5 : 2.5}
                  className={
                    isActive
                      ? "fill-sky-600 dark:fill-sky-300 stroke-white dark:stroke-slate-900"
                      : "fill-sky-500/80 dark:fill-sky-400/80"
                  }
                  strokeWidth={isActive ? 2 : 0}
                />
                {(isActive || pt.idx % (xStep * 2) === 0) && (
                  <text
                    x={pt.x}
                    y={Math.max(14, pt.y - 9)}
                    textAnchor="middle"
                    className={
                      isActive
                        ? "fill-slate-900 dark:fill-white text-[11px] font-bold"
                        : "fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
                    }
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {pt.datum.tempC}°
                  </text>
                )}
                {showXLabel && (
                  <text
                    x={pt.x}
                    y={geometry.height - 10}
                    textAnchor="middle"
                    className={
                      isActive
                        ? "fill-sky-700 dark:fill-sky-300 text-[10px] font-bold"
                        : "fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
                    }
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {pt.datum.hourLabel}
                  </text>
                )}

                {/* Invisible wide hit target per hour for effortless desktop hover & mobile tap */}
                <rect
                  x={pt.x - geometry.plotW / Math.max(data.length * 2, 12)}
                  y={geometry.padTop - 10}
                  width={Math.max(20, geometry.plotW / Math.max(data.length, 6))}
                  height={geometry.plotH + 28}
                  fill="transparent"
                  className="cursor-pointer"
                  tabIndex={0}
                  role="button"
                  aria-label={`${pt.datum.hourLabel}: ${pt.datum.tempC} derece`}
                  onMouseEnter={() => handleInteract(pt.idx)}
                  onFocus={() => handleInteract(pt.idx)}
                  onClick={() => handleInteract(pt.idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
