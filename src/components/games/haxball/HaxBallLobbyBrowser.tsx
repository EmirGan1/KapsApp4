import React, { useState } from "react";
import { ArrowLeft, Lock, Play, Plus, RefreshCw, Search, Users } from "lucide-react";
import { PITCH_THEMES, STADIUMS } from "../../../games/haxball/stadiums";
import { HaxClientPrefs, HaxMatchSettings, HaxRoomSummary } from "../../../games/haxball/types";
import HaxBallCustomizePanel, { BOT_DIFFICULTY_LABELS, KitDiscPreview } from "./HaxBallCustomizePanel";

interface HaxBallLobbyBrowserProps {
  username: string;
  isConnected: boolean;
  rooms: HaxRoomSummary[];
  prefs: HaxClientPrefs;
  draftSettings: HaxMatchSettings;
  errorMessage: string | null;
  onUpdatePrefs: (patch: Partial<HaxClientPrefs>) => void;
  onUpdateDraftSettings: (patch: Partial<HaxMatchSettings>) => void;
  onRefreshRooms: () => void;
  onStartSolo: () => void;
  onCreateRoom: (payload: {
    name: string;
    password: string;
    maxPlayers: number;
  }) => void;
  onJoinRoom: (roomCode: string, password?: string) => void;
  onBack: () => void;
}

export default function HaxBallLobbyBrowser({
  username,
  isConnected,
  rooms,
  prefs,
  draftSettings,
  errorMessage,
  onUpdatePrefs,
  onUpdateDraftSettings,
  onRefreshRooms,
  onStartSolo,
  onCreateRoom,
  onJoinRoom,
  onBack,
}: HaxBallLobbyBrowserProps) {
  const [search, setSearch] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [roomName, setRoomName] = useState(`${username || "Oyuncu"} Stadyumu`);
  const [roomPassword, setRoomPassword] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [passwordPromptRoom, setPasswordPromptRoom] = useState<HaxRoomSummary | null>(null);
  const [passwordAttempt, setPasswordAttempt] = useState("");

  const filteredRooms = rooms.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const diffLabel = r.botDifficulty ? (BOT_DIFFICULTY_LABELS[r.botDifficulty] || r.botDifficulty).toLowerCase() : "";
    return (
      r.name.toLowerCase().includes(q) ||
      r.roomCode.toLowerCase().includes(q) ||
      r.hostUsername.toLowerCase().includes(q) ||
      (STADIUMS[r.stadium]?.name || "").toLowerCase().includes(q) ||
      (r.botCount > 0 && diffLabel.includes(q))
    );
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom({
      name: roomName.trim() || `${username} Stadyumu`,
      password: roomPassword,
      maxPlayers,
    });
    setShowCreateModal(false);
    setRoomPassword("");
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#0d141c] text-slate-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#15202c] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft size={15} /> Oyunlara Dön
            </button>

            {/* Custom SVG KapsBall Emblem */}
            <div className="flex items-center gap-3">
              <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" aria-hidden="true">
                <rect x="2" y="6" width="40" height="32" rx="6" fill="#2d5a3c" stroke="#c7e6bd" strokeWidth="2" />
                <line x1="22" y1="6" x2="22" y2="38" stroke="#c7e6bd" strokeWidth="1.6" />
                <circle cx="22" cy="22" r="7" fill="none" stroke="#c7e6bd" strokeWidth="1.6" />
                <circle cx="13" cy="22" r="5" fill="#e56e56" stroke="#0f172a" strokeWidth="1.8" />
                <circle cx="31" cy="22" r="5" fill="#5689e5" stroke="#0f172a" strokeWidth="1.8" />
                <circle cx="22" cy="22" r="3.4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
              </svg>
              <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-none text-white">
                  KAPS<span className="text-emerald-400">BALL</span>
                </h1>
                <p className="text-xs text-slate-400 mt-1">
                  HaxBall Çok Oyunculu 2D Futbol · 7 Stadyum · Özel Formalar & Fizik
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              disabled={!isConnected}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#172534] hover:bg-[#1e3145] border border-slate-700 text-xs font-bold text-slate-100 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus size={16} /> Oda / Masa Kur
            </button>
            <button
              type="button"
              data-start="true"
              onClick={onStartSolo}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
            >
              <Play size={15} /> Hızlı Maç Başlat
            </button>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg bg-rose-950/70 border border-rose-700/80 text-rose-200 text-xs font-medium"
          >
            {errorMessage}
          </div>
        )}

        {/* Main 2-column layout: Live Room List + Quick Customization & Avatar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Active Multiplayer Rooms */}
          <section className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Açık Masalar ve Odalar</h2>
                <p className="text-xs text-slate-400">
                  {isConnected
                    ? `${rooms.length} aktif oda listeleniyor`
                    : "Sunucu bağlantısı bekleniyor — Hızlı Maç ile hemen tek başına botlarla oynayabilirsin"}
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshRooms}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#15202c] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                <RefreshCw size={13} /> Yenile
              </button>
            </div>

            {/* Search + Direct Code Join */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-7 relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  aria-label="Oda ara"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Oda adı, stadyum veya kurucu ara..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#131d28] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim()) onJoinRoom(joinCode.trim().toUpperCase());
                }}
                className="sm:col-span-5 flex gap-1.5"
              >
                <input
                  type="text"
                  aria-label="Oda kodu"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Oda Kodu (örn. HB4K2M)"
                  maxLength={10}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#131d28] border border-slate-800 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={!isConnected || !joinCode.trim()}
                  className="px-3.5 py-2 rounded-lg bg-[#1c2b3b] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Katıl
                </button>
              </form>
            </div>

            {/* Rooms Table */}
            <div className="rounded-xl bg-[#111a24] border border-slate-800 overflow-hidden">
              {filteredRooms.length === 0 ? (
                <div className="p-8 min-h-[280px] flex flex-col justify-center text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-200">Şu an açık çok oyunculu masa yok</p>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Yeni bir oda kurup arkadaşlarını oda koduyla davet edebilir veya sağdaki ayarlardan kendi stadyumunu seçip anında botlara karşı Hızlı Maç başlatabilirsin.
                  </p>
                  <div className="flex justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!isConnected}
                      onClick={() => setShowCreateModal(true)}
                      className="px-4 py-2 rounded-lg bg-[#192838] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                    >
                      İlk Masayı Sen Kur
                    </button>
                    <button
                      type="button"
                      onClick={onStartSolo}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                    >
                      Tek Oyunculu Oyna
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80">
                  {filteredRooms.map((room) => {
                    const stadium = STADIUMS[room.stadium] || STADIUMS.classic;
                    const theme = PITCH_THEMES[room.pitchTheme] || PITCH_THEMES.classic_grass;
                    return (
                      <div
                        key={room.roomCode}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#162230] transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ background: theme.turfA }}
                              aria-hidden="true"
                            />
                            <span className="text-sm font-bold text-white truncate">{room.name}</span>
                            {room.hasPassword && <Lock size={12} className="text-amber-400 shrink-0" aria-label="Şifreli oda" />}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                            <span className="font-mono text-slate-300">{room.roomCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{stadium.name}</span>
                            <span aria-hidden="true">·</span>
                            <span>Kurucu: {room.hostUsername}</span>
                            {room.botCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    room.botDifficulty === "kapstreme"
                                      ? "font-semibold text-amber-300"
                                      : "text-slate-300"
                                  }
                                >
                                  {room.botCount} Bot ({BOT_DIFFICULTY_LABELS[room.botDifficulty || "normal"]})
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>
                              {room.phase === "lobby"
                                ? "Lobide"
                                : `Maçta ${room.scoreRed}-${room.scoreBlue}`}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-300">
                            <Users size={13} className="text-slate-400" />
                            {room.playerCount}/{room.maxPlayers}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (room.hasPassword) {
                                setPasswordPromptRoom(room);
                                setPasswordAttempt("");
                              } else {
                                onJoinRoom(room.roomCode);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Odaya Gir
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Flat inline keyboard control hint */}
            <p className="text-xs text-slate-400 pt-1">
              Kontroller: WASD veya Ok Tuşları Hareket · Space / X / Shift Şut · P Duraklat · T Sohbet · M Ses
            </p>
          </section>

          {/* Right 5 cols: Personal Jersey + Quick Match Customization */}
          <aside className="lg:col-span-5 space-y-4">
            {/* Personal Jersey Card */}
            <div className="p-4 rounded-xl bg-[#111a24] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-white">Oyuncu Kartı & Forma Numarası</h2>
                  <p className="text-xs text-slate-400">Diskinin üstünde görünecek 1–2 karakterlik numara veya simge</p>
                </div>
                <KitDiscPreview kit={draftSettings.redKit} avatar={prefs.avatar || "10"} size={42} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-slate-300 font-medium">Avatar / Numara</span>
                  <input
                    type="text"
                    maxLength={2}
                    value={prefs.avatar}
                    onChange={(e) => onUpdatePrefs({ avatar: e.target.value })}
                    placeholder="10"
                    className="w-full px-3 py-1.5 rounded-md bg-[#0d141c] border border-slate-700 text-sm font-bold text-center text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300 font-medium">Kamera Yakınlaştırma</span>
                  <select
                    value={prefs.zoomMode}
                    onChange={(e) =>
                      onUpdatePrefs({ zoomMode: e.target.value as HaxClientPrefs["zoomMode"] })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md bg-[#0d141c] border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="auto">Otomatik</option>
                    <option value="1.0">Tam Saha (1.0x)</option>
                    <option value="1.25">Yakın (1.25x)</option>
                    <option value="1.5">Çok Yakın (1.5x)</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Match Setup & Customization Preview */}
            <div className="p-4 rounded-xl bg-[#111a24] border border-slate-800 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-white">Maç & Saha Özelleştirme</h2>
                <p className="text-xs text-slate-400">Hem Hızlı Maç hem de yeni kuracağın odalar bu ayarlarla açılır</p>
              </div>
              <HaxBallCustomizePanel settings={draftSettings} onChange={onUpdateDraftSettings} />
            </div>
          </aside>
        </div>
      </div>

      {/* Create Room Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hax-create-title"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#111a24] border border-slate-700 p-5 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 id="hax-create-title" className="text-lg font-bold text-white">
                Yeni HaxBall Masası Kur
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-2.5 py-1 rounded text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                Kapat
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 space-y-1 text-xs">
                <span className="font-semibold text-slate-300">Masa / Oda Adı</span>
                <input
                  type="text"
                  required
                  maxLength={36}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-300">Maks. Oyuncu</span>
                <select
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                >
                  {[2, 4, 6, 8, 10, 12, 16].map((n) => (
                    <option key={n} value={n}>
                      {n} Oyuncu
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-3 space-y-1 text-xs">
                <span className="font-semibold text-slate-300">Oda Şifresi (İsteğe Bağlı)</span>
                <input
                  type="password"
                  maxLength={40}
                  value={roomPassword}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  placeholder="Herkese açık oda için boş bırak"
                  className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            <HaxBallCustomizePanel settings={draftSettings} onChange={onUpdateDraftSettings} />

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
              >
                Masayı Oluştur
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Password Join Modal */}
      {passwordPromptRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onJoinRoom(passwordPromptRoom.roomCode, passwordAttempt);
              setPasswordPromptRoom(null);
            }}
            className="w-full max-w-sm rounded-xl bg-[#111a24] border border-slate-700 p-5 space-y-4 shadow-2xl"
          >
            <div>
              <h2 className="text-base font-bold text-white">Şifreli Oda: {passwordPromptRoom.name}</h2>
              <p className="text-xs text-slate-400 mt-1">Girmek için oda şifresini yaz.</p>
            </div>
            <input
              type="password"
              autoFocus
              required
              value={passwordAttempt}
              onChange={(e) => setPasswordAttempt(e.target.value)}
              placeholder="Oda şifresi"
              className="w-full px-3 py-2 rounded-lg bg-[#0d141c] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasswordPromptRoom(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
              >
                Giriş Yap
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
