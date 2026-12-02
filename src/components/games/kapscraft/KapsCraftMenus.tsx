import React, { useState } from 'react';
import type {
  Difficulty,
  GameMode,
  KapsCraftSettings,
  MultiplayerRoomSummary,
  WorldConfig,
  WorldType,
} from '../../../games/kapscraft/types';
import type { CreateWorldOptions } from '../../../games/kapscraft/storage';

export type MenuScreen =
  | 'title'
  | 'singleplayer'
  | 'create_world'
  | 'multiplayer'
  | 'create_server'
  | 'options';

interface KapsCraftMenusProps {
  screen: MenuScreen;
  savedWorlds: WorldConfig[];
  mpRooms: MultiplayerRoomSummary[];
  mpLoading: boolean;
  mpError: string | null;
  settings: KapsCraftSettings;
  currentUserId: number;
  username: string;
  inGameOptions?: boolean;
  onNavigate: (screen: MenuScreen) => void;
  onQuickStart: () => void;
  onPlaySavedWorld: (worldId: string) => void;
  onDeleteSavedWorld: (worldId: string) => void;
  onCreateSingleplayerWorld: (opts: CreateWorldOptions) => void;
  onRefreshMpRooms: () => void;
  onCreateMpRoom: (opts: CreateWorldOptions & { maxPlayers: number; isPublic: boolean }) => void;
  onJoinMpRoom: (roomCode: string) => void;
  onDeleteMpRoom: (roomCode: string) => void;
  onUpdateSettings: (next: KapsCraftSettings) => void;
  onBackToGamesHub: () => void;
  onCloseInGameOptions?: () => void;
}

const MC_BTN =
  'px-4 py-2.5 bg-[#6b6b6b] hover:bg-[#7d8d6e] text-white font-mono font-bold text-sm border-2 border-t-[#a6a6a6] border-l-[#a6a6a6] border-b-[#2c2c2c] border-r-[#2c2c2c] shadow-[0_2px_0_#111] transition-colors cursor-pointer disabled:opacity-50';
const MC_BTN_PRIMARY =
  'px-5 py-3 bg-[#4f8a2d] hover:bg-[#5ea137] text-white font-mono font-black text-sm border-2 border-t-[#81c456] border-l-[#81c456] border-b-[#264712] border-r-[#264712] shadow-[0_2px_0_#111] transition-colors cursor-pointer';

const GAME_MODE_LABELS: Record<GameMode, string> = {
  survival: 'Hayatta Kalma',
  creative: 'Yaratıcı',
  adventure: 'Macera',
  hardcore: 'Zorlu (Hardcore)',
};

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  peaceful: 'Barışçıl',
  easy: 'Kolay',
  normal: 'Normal',
  hard: 'Zor',
};

const WORLD_TYPE_LABELS: Record<WorldType, string> = {
  default: 'Varsayılan',
  superflat: 'Süper Düz',
  large_biomes: 'Dev Biyomlar',
  amplified: 'Yükseltilmiş',
  sky_islands: 'Gökyüzü Adaları',
};

export const KapsCraftMenus: React.FC<KapsCraftMenusProps> = ({
  screen,
  savedWorlds,
  mpRooms,
  mpLoading,
  mpError,
  settings,
  currentUserId,
  username,
  inGameOptions = false,
  onNavigate,
  onQuickStart,
  onPlaySavedWorld,
  onDeleteSavedWorld,
  onCreateSingleplayerWorld,
  onRefreshMpRooms,
  onCreateMpRoom,
  onJoinMpRoom,
  onDeleteMpRoom,
  onUpdateSettings,
  onBackToGamesHub,
  onCloseInGameOptions,
}) => {
  // World / Server Creation Form State
  const [worldName, setWorldName] = useState('Yeni KapsCraft Dünyası');
  const [seed, setSeed] = useState('');
  const [worldType, setWorldType] = useState<WorldType>('default');
  const [gameMode, setGameMode] = useState<GameMode>('survival');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [structures, setStructures] = useState(true);
  const [bonusChest, setBonusChest] = useState(false);
  const [allowCheats, setAllowCheats] = useState(true);
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [isPublic, setIsPublic] = useState(true);
  const [directCode, setDirectCode] = useState('');

  // --- TITLE SCREEN OVER LIVE 3D VOXEL PANORAMA ---
  if (screen === 'title') {
    return (
      <div className="fixed inset-0 z-20 flex flex-col items-center justify-between py-10 px-4 pointer-events-none select-none">
        {/* Top Emblem + Bouncing Yellow Splash */}
        <div className="relative flex flex-col items-center mt-2">
          <svg
            viewBox="0 0 560 112"
            className="w-[min(520px,90vw)] h-auto drop-shadow-[0_6px_0_rgba(0,0,0,0.7)]"
            role="img"
            aria-label="KapsCraft"
          >
            {/* Chunky stone-beveled block lettering */}
            <g fontFamily="monospace" fontWeight="900" fontSize="72" textAnchor="middle">
              <text x="280" y="84" fill="#1c1c1c" stroke="#1c1c1c" strokeWidth="14" letterSpacing="4">
                KAPSCRAFT
              </text>
              <text x="280" y="76" fill="#9ea3a8" stroke="#2d2d2d" strokeWidth="6" letterSpacing="4">
                KAPSCRAFT
              </text>
              <text x="280" y="72" fill="#e5e7eb" letterSpacing="4">
                KAPSCRAFT
              </text>
            </g>
            {/* Grass accent pixel blocks under logo */}
            <rect x="132" y="92" width="296" height="8" fill="#4f8a2d" stroke="#1c1c1c" strokeWidth="2" />
            <rect x="132" y="100" width="296" height="6" fill="#7c5230" stroke="#1c1c1c" strokeWidth="2" />
          </svg>
          <span
            className="mt-1 sm:absolute sm:-right-6 sm:bottom-0 sm:-rotate-12 font-mono font-black text-sm sm:text-base text-[#facc15] tracking-tight"
            style={{ textShadow: '2px 2px 0 #1f1b05' }}
          >
            KapsApp 3D Voxel!
          </span>
        </div>

        {/* Center-Lower Menu Stack */}
        <div className="w-full max-w-sm flex flex-col gap-2.5 pointer-events-auto my-auto">
          <button
            type="button"
            data-start="true"
            onClick={() => onNavigate('singleplayer')}
            className={MC_BTN_PRIMARY}
          >
            Tek Oyunculu
          </button>
          <button
            type="button"
            onClick={() => {
              onRefreshMpRooms();
              onNavigate('multiplayer');
            }}
            className={MC_BTN}
          >
            Çok Oyunculu (Sunucular)
          </button>
          <button type="button" onClick={onQuickStart} className={MC_BTN}>
            Hızlı Başla (Anında Dünya)
          </button>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button type="button" onClick={() => onNavigate('options')} className={MC_BTN}>
              Seçenekler
            </button>
            <button type="button" onClick={onBackToGamesHub} className={MC_BTN}>
              Oyunlara Dön
            </button>
          </div>
        </div>

        {/* Clean Single-Line Control Hint in Bottom Safe Margin */}
        <div
          className="text-xs font-mono text-white/95 text-center bg-[#141210]/72 px-4 py-1.5 border border-white/15"
          style={{ textShadow: '1px 1px 0 #000' }}
        >
          WASD Hareket · Çift W / R Koş · Space Zıpla · Shift Eğil · Sol Kaz · Sağ Koy · E Envanter · Esc Menü
        </div>
      </div>
    );
  }

  // --- SINGLEPLAYER WORLD LIST ---
  if (screen === 'singleplayer') {
    return (
      <div className="fixed inset-0 z-20 bg-[#171412]/88 flex items-center justify-center p-4 font-mono">
        <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#24201d] border-4 border-t-[#5c534c] border-l-[#5c534c] border-b-[#0e0c0b] border-r-[#0e0c0b] p-5 text-white gap-4">
          <div className="flex items-center justify-between border-b-2 border-[#3f3833] pb-3">
            <div>
              <h2 className="text-xl font-black">Tek Oyunculu Dünyalar</h2>
              <p className="text-xs text-stone-400">Kayıtlı dünyalarından birini seç veya sıfırdan özelleştir.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('create_world')}
              className={MC_BTN_PRIMARY}
            >
              + Yeni Dünya Oluştur
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 min-h-[200px]">
            {savedWorlds.length === 0 ? (
              <div className="h-48 flex flex-col items-center justify-center text-center bg-[#1b1815] border-2 border-[#38312c] p-6 gap-3">
                <p className="text-sm text-stone-300">Henüz kayıtlı bir tek oyunculu dünyan yok.</p>
                <button
                  type="button"
                  data-start="true"
                  onClick={() => onNavigate('create_world')}
                  className={MC_BTN_PRIMARY}
                >
                  İlk Dünyanı Oluştur
                </button>
              </div>
            ) : (
              savedWorlds.map((w) => (
                <div
                  key={w.id}
                  className="bg-[#1b1815] border-2 border-[#3f3833] hover:border-[#78a653] p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{w.name}</div>
                    <div className="text-xs text-stone-400">
                      {GAME_MODE_LABELS[w.gameMode]} · {WORLD_TYPE_LABELS[w.worldType]} · {DIFFICULTY_LABELS[w.difficulty]} · Tohum: {w.seed}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPlaySavedWorld(w.id)}
                      className="px-4 py-1.5 bg-[#4f8a2d] hover:bg-[#5fa338] text-white text-xs font-bold border-2 border-[#7cc252] cursor-pointer"
                    >
                      Oyna
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedWorld(w.id)}
                      aria-label={`Sil '${w.name}'`}
                      className="px-3 py-1.5 bg-[#7a2c2c] hover:bg-[#993636] text-white text-xs font-bold border-2 border-[#b54c4c] cursor-pointer"
                    >
                      Sil
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t-2 border-[#3f3833]">
            <button type="button" onClick={() => onNavigate('title')} className={MC_BTN}>
              Geri Dön
            </button>
            <button type="button" onClick={onQuickStart} className={MC_BTN}>
              Anında Rastgele Dünya Başlat
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- CREATE SINGLEPLAYER WORLD / CREATE MULTIPLAYER SERVER ---
  if (screen === 'create_world' || screen === 'create_server') {
    const isServer = screen === 'create_server';
    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const opts: CreateWorldOptions = {
        name: worldName.trim() || (isServer ? `${username} Sunucusu` : 'Yeni Dünya'),
        seed: seed.trim(),
        worldType,
        gameMode,
        difficulty,
        structures,
        bonusChest,
        allowCheats,
      };
      if (isServer) {
        onCreateMpRoom({ ...opts, maxPlayers, isPublic });
      } else {
        onCreateSingleplayerWorld(opts);
      }
    };

    return (
      <div className="fixed inset-0 z-20 bg-[#171412]/90 flex items-center justify-center p-4 font-mono">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[#24201d] border-4 border-t-[#5c534c] border-l-[#5c534c] border-b-[#0e0c0b] border-r-[#0e0c0b] p-5 text-white space-y-4"
        >
          <div className="border-b-2 border-[#3f3833] pb-3">
            <h2 className="text-xl font-black">
              {isServer ? 'Yeni Çok Oyunculu Dünya Kur' : 'Yeni Dünya Oluştur ve Özelleştir'}
            </h2>
            <p className="text-xs text-stone-400">
              Dünya tipi, oyun modu, tohum (seed), zorluk ve yapıları istediğin gibi ayarla.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-stone-300">Dünya Adı</span>
              <input
                type="text"
                value={worldName}
                onChange={(e) => setWorldName(e.target.value)}
                maxLength={40}
                required
                className="bg-[#12100e] border-2 border-[#5c534c] px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-stone-300">Dünya Tohumu (Seed - Boş = Rastgele)</span>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={seed}
                  onChange={(e) => setSeed(e.target.value)}
                  placeholder="Örn: istanbul2026"
                  maxLength={32}
                  className="flex-1 bg-[#12100e] border-2 border-[#5c534c] px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  onClick={() => setSeed(String(Math.floor(100000 + Math.random() * 899999)))}
                  className="px-2.5 bg-[#4a443f] hover:bg-[#5e5650] border-2 border-[#756b63] text-xs cursor-pointer"
                >
                  Rastgele
                </button>
              </div>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-stone-300">Oyun Modu</span>
              <select
                value={gameMode}
                onChange={(e) => setGameMode(e.target.value as GameMode)}
                className="bg-[#12100e] border-2 border-[#5c534c] px-3 py-2 text-sm text-white"
              >
                <option value="survival">Hayatta Kalma (Survival)</option>
                <option value="creative">Yaratıcı (Creative - Uçuş & Sınırsız Blok)</option>
                <option value="adventure">Macera (Adventure)</option>
                <option value="hardcore">Zorlu (Hardcore - Tek Can)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="font-bold text-stone-300">Zorluk Seviyesi</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="bg-[#12100e] border-2 border-[#5c534c] px-3 py-2 text-sm text-white"
              >
                <option value="peaceful">Barışçıl (Canavar Yok)</option>
                <option value="easy">Kolay</option>
                <option value="normal">Normal</option>
                <option value="hard">Zor</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs sm:col-span-2">
              <span className="font-bold text-stone-300">Dünya Tipi</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-0.5">
                {(['default', 'superflat', 'large_biomes', 'amplified', 'sky_islands'] as WorldType[]).map((wt) => (
                  <button
                    key={wt}
                    type="button"
                    onClick={() => setWorldType(wt)}
                    className={`px-2 py-2 text-xs font-bold border-2 cursor-pointer ${
                      worldType === wt
                        ? 'bg-[#4f8a2d] border-[#81c456] text-white'
                        : 'bg-[#1a1714] border-[#4a423c] text-stone-300 hover:bg-[#2c2723]'
                    }`}
                  >
                    {WORLD_TYPE_LABELS[wt]}
                  </button>
                ))}
              </div>
            </label>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setStructures(!structures)}
              className={`p-2.5 text-xs font-bold border-2 cursor-pointer ${
                structures ? 'bg-[#365425] border-[#6ea84c]' : 'bg-[#1a1714] border-[#4a423c] text-stone-400'
              }`}
            >
              Yapılar (Kule & Ev): {structures ? 'AÇIK' : 'KAPALI'}
            </button>
            {!isServer && (
              <button
                type="button"
                onClick={() => setBonusChest(!bonusChest)}
                className={`p-2.5 text-xs font-bold border-2 cursor-pointer ${
                  bonusChest ? 'bg-[#365425] border-[#6ea84c]' : 'bg-[#1a1714] border-[#4a423c] text-stone-400'
                }`}
              >
                Bonus Sandık: {bonusChest ? 'AÇIK' : 'KAPALI'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAllowCheats(!allowCheats)}
              className={`p-2.5 text-xs font-bold border-2 cursor-pointer ${
                allowCheats ? 'bg-[#365425] border-[#6ea84c]' : 'bg-[#1a1714] border-[#4a423c] text-stone-400'
              }`}
            >
              Komutlar (/time, /tp): {allowCheats ? 'AÇIK' : 'KAPALI'}
            </button>
          </div>

          {isServer && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-bold text-stone-300">Maksimum Oyuncu ({maxPlayers})</span>
                <input
                  type="range"
                  min={2}
                  max={16}
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                />
              </label>
              <button
                type="button"
                onClick={() => setIsPublic(!isPublic)}
                className={`p-2 text-xs font-bold border-2 cursor-pointer ${
                  isPublic ? 'bg-[#365425] border-[#6ea84c]' : 'bg-[#4f3b1f] border-[#a87c3e]'
                }`}
              >
                Görünürlük: {isPublic ? 'Herkese Açık' : 'Sadece Oda Kodu'}
              </button>
            </div>
          )}

          {mpError && <div className="text-xs text-red-400 font-bold">{mpError}</div>}

          <div className="flex items-center justify-between pt-3 border-t-2 border-[#3f3833]">
            <button
              type="button"
              onClick={() => onNavigate(isServer ? 'multiplayer' : 'singleplayer')}
              className={MC_BTN}
            >
              İptal
            </button>
            <button type="submit" data-start="true" className={MC_BTN_PRIMARY}>
              {isServer ? 'Çok Oyunculu Dünyayı Başlat' : 'Yeni Dünya Oluştur'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // --- MULTIPLAYER SERVER BROWSER ---
  if (screen === 'multiplayer') {
    return (
      <div className="fixed inset-0 z-20 bg-[#171412]/90 flex items-center justify-center p-4 font-mono">
        <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#24201d] border-4 border-t-[#5c534c] border-l-[#5c534c] border-b-[#0e0c0b] border-r-[#0e0c0b] p-5 text-white gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#3f3833] pb-3">
            <div>
              <h2 className="text-xl font-black">Çok Oyunculu Sunucular</h2>
              <p className="text-xs text-stone-400">
                KapsApp arkadaşlarınla aynı 3D voxel dünyada gerçek zamanlı inşa et ve hayatta kal.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onRefreshMpRooms} className={MC_BTN}>
                Yenile
              </button>
              <button
                type="button"
                onClick={() => onNavigate('create_server')}
                className={MC_BTN_PRIMARY}
              >
                + Dünya Kur
              </button>
            </div>
          </div>

          {/* Direct Room Code Join */}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (directCode.trim()) onJoinMpRoom(directCode.trim());
            }}
          >
            <input
              type="text"
              value={directCode}
              onChange={(e) => setDirectCode(e.target.value.toUpperCase())}
              placeholder="Oda Kodu ile Katıl (Örn: KC-A4B9)"
              className="flex-1 bg-[#12100e] border-2 border-[#5c534c] px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            <button type="submit" className={MC_BTN}>
              Koda Katıl
            </button>
          </form>

          {mpError && <div className="text-xs text-red-400 font-bold">{mpError}</div>}

          <div className="flex-1 overflow-y-auto space-y-2 min-h-[200px]">
            {mpLoading ? (
              <div className="p-8 text-center text-xs text-stone-400">Sunucular yükleniyor...</div>
            ) : mpRooms.length === 0 ? (
              <div className="h-44 flex flex-col items-center justify-center text-center bg-[#1b1815] border-2 border-[#38312c] p-6 gap-3">
                <p className="text-sm text-stone-300">Henüz aktif çok oyunculu KapsCraft dünyası yok.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('create_server')}
                  className={MC_BTN_PRIMARY}
                >
                  İlk Çok Oyunculu Dünyayı Kur
                </button>
              </div>
            ) : (
              mpRooms.map((r) => (
                <div
                  key={r.roomCode}
                  className="bg-[#1b1815] border-2 border-[#3f3833] hover:border-[#78a653] p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white truncate">{r.name}</span>
                      <span className="text-xs text-emerald-400 font-bold">{r.roomCode}</span>
                    </div>
                    <div className="text-xs text-stone-400">
                      Kurucu: {r.hostName} · {GAME_MODE_LABELS[r.gameMode]} · {WORLD_TYPE_LABELS[r.worldType]} · {r.playerCount}/{r.maxPlayers} Oyuncu
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onJoinMpRoom(r.roomCode)}
                      className="px-4 py-1.5 bg-[#4f8a2d] hover:bg-[#5fa338] text-white text-xs font-bold border-2 border-[#7cc252] cursor-pointer"
                    >
                      Katıl
                    </button>
                    {(r.hostId === currentUserId || username.toLowerCase() === 'emirgan') && (
                      <button
                        type="button"
                        onClick={() => onDeleteMpRoom(r.roomCode)}
                        aria-label={`Sunucuyu sil '${r.name}'`}
                        className="px-3 py-1.5 bg-[#7a2c2c] hover:bg-[#993636] text-white text-xs font-bold border-2 border-[#b54c4c] cursor-pointer"
                      >
                        Sil
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-2 border-t-2 border-[#3f3833]">
            <button type="button" onClick={() => onNavigate('title')} className={MC_BTN}>
              Geri Dön
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- OPTIONS SCREEN ---
  return (
    <div className="fixed inset-0 z-30 bg-[#171412]/90 flex items-center justify-center p-4 font-mono">
      <div className="w-full max-w-xl bg-[#24201d] border-4 border-t-[#5c534c] border-l-[#5c534c] border-b-[#0e0c0b] border-r-[#0e0c0b] p-5 text-white space-y-4">
        <h2 className="text-xl font-black border-b-2 border-[#3f3833] pb-2">Seçenekler</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="flex flex-col gap-1">
            <span>Görüş Mesafesi: <strong>{settings.renderDistance} Chunk</strong></span>
            <input
              type="range"
              min={3}
              max={7}
              value={settings.renderDistance}
              onChange={(e) => onUpdateSettings({ ...settings, renderDistance: Number(e.target.value) })}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span>Görüş Açısı (FOV): <strong>{settings.fov}°</strong></span>
            <input
              type="range"
              min={60}
              max={100}
              value={settings.fov}
              onChange={(e) => onUpdateSettings({ ...settings, fov: Number(e.target.value) })}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span>Fare Hassasiyeti: <strong>{Math.round(settings.sensitivity * 100)}%</strong></span>
            <input
              type="range"
              min={30}
              max={200}
              value={Math.round(settings.sensitivity * 100)}
              onChange={(e) => onUpdateSettings({ ...settings, sensitivity: Number(e.target.value) / 100 })}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span>Ana Ses Seviyesi: <strong>{Math.round(settings.masterVolume * 100)}%</strong></span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.masterVolume * 100)}
              onChange={(e) => onUpdateSettings({ ...settings, masterVolume: Number(e.target.value) / 100 })}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, shadows: !settings.shadows })}
            className={MC_BTN}
          >
            Gölgeler: {settings.shadows ? 'AÇIK' : 'KAPALI'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, clouds: !settings.clouds })}
            className={MC_BTN}
          >
            Bulutlar: {settings.clouds ? 'AÇIK' : 'KAPALI'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, musicEnabled: !settings.musicEnabled })}
            className={MC_BTN}
          >
            Ortam Müziği: {settings.musicEnabled ? 'AÇIK' : 'KAPALI'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, viewBobbing: !settings.viewBobbing })}
            className={MC_BTN}
          >
            Yürüme Sallantısı: {settings.viewBobbing ? 'AÇIK' : 'KAPALI'}
          </button>
        </div>

        <div className="bg-[#181512] border border-[#3f3833] p-3 text-[11px] text-stone-300 leading-relaxed">
          <strong>Kontroller:</strong> WASD Hareket · Çift W veya R Koş (V Otomatik Koşu) · Space Zıpla (Yaratıcıda Çift Space = Uçuş) · Shift Eğil · Sol Tık Kaz / Saldır · Sağ Tık Koy / Kullan · 1-9 veya Tekerlek Slot · E Envanter · F3 Bilgi · F5 Kamera · T veya / Sohbet · Esc Duraklat · Tam Ekran tüm tarayıcı kısayollarını kilitler
        </div>

        <div className="flex justify-end pt-2 border-t-2 border-[#3f3833]">
          <button
            type="button"
            onClick={() => {
              if (inGameOptions && onCloseInGameOptions) onCloseInGameOptions();
              else onNavigate('title');
            }}
            className={MC_BTN_PRIMARY}
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
};
