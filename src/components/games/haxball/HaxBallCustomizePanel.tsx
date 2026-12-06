import React, { useState } from "react";
import {
  KIT_PRESETS,
  PHYSICS_PRESETS,
  PITCH_THEMES,
  STADIUM_LIST,
} from "../../../games/haxball/stadiums";
import {
  BallStyleId,
  BotDifficulty,
  HaxMatchSettings,
  PhysicsPresetId,
  PitchThemeId,
  StadiumId,
  TeamKit,
} from "../../../games/haxball/types";

interface HaxBallCustomizePanelProps {
  settings: HaxMatchSettings;
  disabled?: boolean;
  onChange: (patch: Partial<HaxMatchSettings>) => void;
}

const SCORE_OPTIONS = [0, 1, 3, 5, 7, 10];
const TIME_OPTIONS = [
  { sec: 0, label: "Sınırsız" },
  { sec: 60, label: "1 dk" },
  { sec: 180, label: "3 dk" },
  { sec: 300, label: "5 dk" },
  { sec: 420, label: "7 dk" },
  { sec: 600, label: "10 dk" },
];
const BALL_STYLES: Array<{ id: BallStyleId; label: string; swatch: string }> = [
  { id: "classic", label: "Klasik Beyaz", swatch: "#FFFFFF" },
  { id: "futsal", label: "Futsal", swatch: "#E2E8F0" },
  { id: "golden", label: "Altın Top", swatch: "#FACC15" },
  { id: "fire", label: "Alev Topu", swatch: "#F97316" },
  { id: "ice_puck", label: "Hokey Paki", swatch: "#0F172A" },
];

export const BOT_DIFFICULTY_LABELS: Record<BotDifficulty, string> = {
  easy: "Kolay",
  normal: "Normal",
  pro: "Pro",
  kapstreme: "Kapstreme",
};

export const BOT_DIFFICULTY_DESCRIPTIONS: Record<BotDifficulty, string> = {
  easy: "Yeni başlayanlar için rahat tempo ve temel pozisyon alma.",
  normal: "Dengeli saha görüşü, düzenli paslar ve standart şut zamanlaması.",
  pro: "Hızlı refleksler, rol tabanlı savunma ve yüksek şut baskısı.",
  kapstreme:
    "The ultimate KapsBall AI. Advanced prediction, adaptive tactics, exceptional precision, and coordinated team intelligence.",
};

export function KitDiscPreview({
  kit,
  avatar = "10",
  size = 36,
}: {
  kit: TeamKit;
  avatar?: string;
  size?: number;
}) {
  const colors = kit.colors.length > 0 ? kit.colors : ["#E56E56"];
  const stripeStops = colors
    .map((c, idx) => {
      const start = (idx / colors.length) * 100;
      const end = ((idx + 1) / colors.length) * 100;
      return `${c} ${start}%, ${c} ${end}%`;
    })
    .join(", ");

  return (
    <span
      className="inline-flex items-center justify-center rounded-full border-2 border-slate-950 font-bold select-none shrink-0 shadow-sm"
      style={{
        width: size,
        height: size,
        background: colors.length === 1 ? colors[0] : `linear-gradient(${kit.angle}deg, ${stripeStops})`,
        color: kit.textColor || "#FFFFFF",
        fontSize: Math.max(10, Math.round(size * 0.36)),
        textShadow: "0 1px 2px rgba(0,0,0,0.65)",
      }}
      aria-hidden="true"
    >
      {avatar}
    </span>
  );
}

export default function HaxBallCustomizePanel({
  settings,
  disabled = false,
  onChange,
}: HaxBallCustomizePanelProps) {
  const [tab, setTab] = useState<"rules" | "stadium" | "kits" | "physics">("rules");

  const updateKit = (side: "redKit" | "blueKit", patch: Partial<TeamKit>) => {
    const current = settings[side];
    onChange({ [side]: { ...current, ...patch } });
  };

  const applyPhysicsPreset = (presetId: PhysicsPresetId) => {
    const p = PHYSICS_PRESETS[presetId];
    onChange({
      physicsPreset: presetId,
      kickPowerMultiplier: p.kickPowerMultiplier,
      playerSpeedMultiplier: p.playerSpeedMultiplier,
      ballBounciness: p.ballBounciness,
    });
  };

  return (
    <div className="space-y-4 text-slate-100">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#0d141c] border border-slate-800" role="tablist">
        {(
          [
            { id: "rules", label: "Kurallar & Bot" },
            { id: "stadium", label: "Stadyum & Saha" },
            { id: "kits", label: "Formalar" },
            { id: "physics", label: "Fizik" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id
                ? "bg-emerald-600 text-white"
                : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: RULES & BOTS */}
      {tab === "rules" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-300">Skor Limiti</span>
            <div className="flex flex-wrap gap-1.5">
              {SCORE_OPTIONS.map((v) => (
                <button
                  key={v}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ scoreLimit: v })}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold tabular-nums border transition-colors cursor-pointer disabled:opacity-50 ${
                    settings.scoreLimit === v
                      ? "bg-emerald-600 border-emerald-500 text-white"
                      : "bg-[#131d28] border-slate-700 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  {v === 0 ? "Sınırsız" : `${v} Gol`}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-300">Süre Limiti</span>
            <div className="flex flex-wrap gap-1.5">
              {TIME_OPTIONS.map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ timeLimit: opt.sec })}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold tabular-nums border transition-colors cursor-pointer disabled:opacity-50 ${
                    settings.timeLimit === opt.sec
                      ? "bg-emerald-600 border-emerald-500 text-white"
                      : "bg-[#131d28] border-slate-700 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">Yapay Zeka Bot Sayısı</span>
              <span className="font-mono tabular-nums text-emerald-400 font-bold">
                {settings.botCount === 0 ? "Kapalı (0)" : `${settings.botCount} Bot`}
              </span>
            </div>
            <input
              type="range"
              aria-label="Bot Sayısı"
              min={0}
              max={6}
              step={1}
              disabled={disabled}
              value={settings.botCount}
              onChange={(e) => onChange({ botCount: Number(e.target.value) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <p className="text-[11px] text-slate-400">
              Botlar takımları otomatik dengeler. Her botun pozisyonunu seç; Genel rolü kalecilik yapmaz.
            </p>
          </div>

          {settings.botCount > 0 && <div className="space-y-2" aria-label="Bot pozisyonları">
            {Array.from({ length: settings.botCount }, (_, i) => {
              const id = `bot_${i + 1}`;
              return <label key={id} className="flex items-center justify-between gap-3 text-xs text-slate-300">Bot {i + 1}
                <select aria-label={`Bot ${i + 1} pozisyonu`} disabled={disabled} value={settings.botRoles?.[id] || 'general'} onChange={e => onChange({ botRoles: { ...settings.botRoles, [id]: e.target.value as 'general' | 'keeper' | 'defender' | 'attacker' } })} className="min-h-10 rounded-lg border border-slate-600 bg-slate-900 px-3 text-white disabled:opacity-50">
                  <option value="general">Genel</option><option value="keeper">Kaleci</option><option value="defender">Defans</option><option value="attacker">Atak</option>
                </select>
              </label>;
            })}
          </div>}

          <div className="space-y-2 sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-semibold text-slate-300">Bot Zorluğu</span>
              {settings.botDifficulty === "kapstreme" && (
                <span className="text-[11px] font-bold tracking-wide text-amber-300">
                  En Üst Seviye Yapay Zeka
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="group" aria-label="Bot Zorluğu">
              {(
                [
                  { id: "easy", label: "Kolay" },
                  { id: "normal", label: "Normal" },
                  { id: "pro", label: "Pro" },
                  { id: "kapstreme", label: "Kapstreme" },
                ] as Array<{ id: BotDifficulty; label: string }>
              ).map((d) => {
                const isSelected = settings.botDifficulty === d.id;
                const isKapstreme = d.id === "kapstreme";
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={isSelected}
                    data-difficulty={d.id}
                    onClick={() => onChange({ botDifficulty: d.id })}
                    className={`px-2.5 py-2 rounded-md text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                      isSelected
                        ? isKapstreme
                          ? "bg-amber-500/20 border-amber-400 text-amber-200 font-bold"
                          : "bg-emerald-600 border-emerald-500 text-white"
                        : isKapstreme
                          ? "bg-[#1a1812] border-amber-500/40 text-amber-300/90 hover:border-amber-400 hover:text-amber-200"
                          : "bg-[#131d28] border-slate-700 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
            <p
              className={`text-[11px] leading-relaxed ${
                settings.botDifficulty === "kapstreme" ? "text-amber-200/90" : "text-slate-400"
              }`}
            >
              {BOT_DIFFICULTY_DESCRIPTIONS[settings.botDifficulty]}
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: STADIUM, THEME & BALL */}
      {tab === "stadium" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-300">Stadyum Seçimi</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {STADIUM_LIST.map((st) => {
                const active = settings.stadium === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        stadium: st.id as StadiumId,
                        pitchTheme: st.defaultTheme,
                      })
                    }
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? "bg-emerald-600/20 border-emerald-500 text-white"
                        : "bg-[#131d28] border-slate-800 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{st.name}</span>
                      <span className="text-[11px] font-mono text-slate-400">{st.recommendedPlayers}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{st.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-300">Zemin Teması</span>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.values(PITCH_THEMES).map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange({ pitchTheme: th.id as PitchThemeId })}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-md border text-xs font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                      settings.pitchTheme === th.id
                        ? "bg-emerald-600/20 border-emerald-500 text-white"
                        : "bg-[#131d28] border-slate-800 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-black/40 shrink-0"
                      style={{ background: th.turfA }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{th.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-300">Top Görünümü</span>
              <div className="grid grid-cols-2 gap-1.5">
                {BALL_STYLES.map((bs) => (
                  <button
                    key={bs.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange({ ballStyle: bs.id })}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-md border text-xs font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                      settings.ballStyle === bs.id
                        ? "bg-emerald-600/20 border-emerald-500 text-white"
                        : "bg-[#131d28] border-slate-800 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-900 shrink-0"
                      style={{ background: bs.swatch }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{bs.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TEAM KITS */}
      {tab === "kits" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            [
              { side: "redKit" as const, title: "Kırmızı Takım Forması", num: "9" },
              { side: "blueKit" as const, title: "Mavi Takım Forması", num: "10" },
            ] as const
          ).map(({ side, title, num }) => {
            const kit = settings[side];
            return (
              <div key={side} className="p-3 rounded-lg bg-[#111a24] border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">{title}</span>
                  <KitDiscPreview kit={kit} avatar={num} size={34} />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {KIT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => updateKit(side, { ...preset.kit, colors: [...preset.kit.colors] })}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#182433] hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 cursor-pointer disabled:opacity-50"
                      title={preset.name}
                    >
                      <KitDiscPreview kit={preset.kit} avatar="" size={14} />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-xs">
                  <label className="flex items-center justify-between gap-2 text-slate-300">
                    <span>Ana Renk</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={kit.colors[0] || "#E56E56"}
                      onChange={(e) => {
                        const next = [...kit.colors];
                        next[0] = e.target.value;
                        updateKit(side, { colors: next });
                      }}
                      className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-slate-300">
                    <span>Yazı Rengi</span>
                    <input
                      type="color"
                      disabled={disabled}
                      value={kit.textColor || "#FFFFFF"}
                      onChange={(e) => updateKit(side, { textColor: e.target.value })}
                      className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-slate-300">
                    <span>2. Şerit</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="color"
                        disabled={disabled}
                        value={kit.colors[1] || "#FFFFFF"}
                        onChange={(e) => {
                          const next = [kit.colors[0] || "#E56E56", e.target.value];
                          if (kit.colors[2]) next.push(kit.colors[2]);
                          updateKit(side, { colors: next });
                        }}
                        className="w-7 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                      />
                      {kit.colors.length > 1 && (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => updateKit(side, { colors: [kit.colors[0]] })}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                        >
                          Tek
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="flex flex-col gap-1 text-slate-300">
                    <span>Açı: {kit.angle}°</span>
                    <input
                      type="range"
                      min={0}
                      max={180}
                      step={15}
                      disabled={disabled}
                      value={kit.angle}
                      onChange={(e) => updateKit(side, { angle: Number(e.target.value) })}
                      className="w-full accent-emerald-500"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 4: PHYSICS */}
      {tab === "physics" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(PHYSICS_PRESETS) as PhysicsPresetId[]).map((pid) => {
              const p = PHYSICS_PRESETS[pid];
              const active = settings.physicsPreset === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  disabled={disabled}
                  onClick={() => applyPhysicsPreset(pid)}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? "bg-emerald-600/20 border-emerald-500 text-white"
                      : "bg-[#131d28] border-slate-800 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <div className="text-xs font-bold">{p.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{p.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3 rounded-lg bg-[#111a24] border border-slate-800">
            <label className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-300 font-medium">Şut Gücü</span>
                <span className="font-mono tabular-nums text-emerald-400">{Math.round(settings.kickPowerMultiplier * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                disabled={disabled}
                value={settings.kickPowerMultiplier}
                onChange={(e) => onChange({ kickPowerMultiplier: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-300 font-medium">Oyuncu Hızı</span>
                <span className="font-mono tabular-nums text-emerald-400">{Math.round(settings.playerSpeedMultiplier * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                disabled={disabled}
                value={settings.playerSpeedMultiplier}
                onChange={(e) => onChange({ playerSpeedMultiplier: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </label>

            <label className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-300 font-medium">Top Sekmesi</span>
                <span className="font-mono tabular-nums text-emerald-400">{Math.round(settings.ballBounciness * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={0.95}
                step={0.05}
                disabled={disabled}
                value={settings.ballBounciness}
                onChange={(e) => onChange({ ballBounciness: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
