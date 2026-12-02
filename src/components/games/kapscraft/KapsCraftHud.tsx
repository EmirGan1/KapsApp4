import React, { useRef, useEffect } from 'react';
import type { ChatMessage, HudSnapshot } from '../../../games/kapscraft/types';
import { ItemSlot } from './ItemSlot';

interface KapsCraftHudProps {
  hud: HudSnapshot;
  atlasCanvas: HTMLCanvasElement | null;
  showF3: boolean;
  chatMessages: ChatMessage[];
  chatOpen: boolean;
  chatDraft: string;
  onChatDraftChange: (v: string) => void;
  onSubmitChat: () => void;
  onCloseChat: () => void;
  onSelectSlot: (idx: number) => void;
  onOpenInventory: () => void;
  onOpenPause: () => void;
  onOpenChat: () => void;
  onRequestLock: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  keyGuardNotice?: string | null;
  roomCode?: string;
}

const HeartIcon: React.FC<{ state: 'full' | 'half' | 'empty' }> = ({ state }) => (
  <svg viewBox="0 0 9 9" className="w-4 h-4 shrink-0" style={{ imageRendering: 'pixelated' }}>
    <path d="M1 2h2v-1h1v1h1v-1h1v1h2v3h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1z" fill="#181818" />
    {state === 'full' && (
      <>
        <path d="M2 2h1v1h1v1h1v-1h1v-1h1v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1z" fill="#e11d48" />
        <rect x="2" y="2" width="1" height="1" fill="#fda4af" />
      </>
    )}
    {state === 'half' && (
      <>
        <path d="M2 2h1v1h1v4h-1v-1h-1v-1h-1v-2h1z" fill="#e11d48" />
        <rect x="2" y="2" width="1" height="1" fill="#fda4af" />
      </>
    )}
    {state === 'empty' && (
      <path d="M2 2h1v1h1v1h1v-1h1v-1h1v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1z" fill="#3b262a" />
    )}
  </svg>
);

const HungerIcon: React.FC<{ state: 'full' | 'half' | 'empty' }> = ({ state }) => (
  <svg viewBox="0 0 9 9" className="w-4 h-4 shrink-0" style={{ imageRendering: 'pixelated' }}>
    <path d="M3 1h4v2h1v2h-2v1h-2v2h-2v-2h1v-2h-1v-2h1z" fill="#1c140e" />
    {state !== 'empty' && (
      <path
        d={state === 'full' ? 'M3 2h3v2h1v1h-2v1h-1v-2h-1z' : 'M3 2h2v2h-1v1h-1z'}
        fill="#b45309"
      />
    )}
    <rect x="2" y="6" width="1" height="1" fill="#e5e7eb" />
  </svg>
);

const ArmorIcon: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg viewBox="0 0 9 9" className="w-3.5 h-3.5 shrink-0">
    <path d="M1 1h7v4l-3.5 3-3.5-3z" fill="#181818" />
    <path d="M2 2h5v2.6l-2.5 2.1-2.5-2.1z" fill={filled ? '#cbd5e1' : '#334155'} />
  </svg>
);

function formatMinecraftClock(ticks: number): string {
  const shifted = (ticks + 6000) % 24000;
  const totalMinutes = Math.floor((shifted / 24000) * 24 * 60);
  const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const KapsCraftHud: React.FC<KapsCraftHudProps> = ({
  hud,
  atlasCanvas,
  showF3,
  chatMessages,
  chatOpen,
  chatDraft,
  onChatDraftChange,
  onSubmitChat,
  onCloseChat,
  onSelectSlot,
  onOpenInventory,
  onOpenPause,
  onOpenChat,
  onRequestLock,
  isFullscreen,
  onToggleFullscreen,
  keyGuardNotice,
  roomCode,
}) => {
  const chatInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (chatOpen) {
      setTimeout(() => chatInputRef.current?.focus(), 20);
    }
  }, [chatOpen]);

  const xpNeeded = 12 + hud.level * 5;
  const xpPct = Math.min(100, Math.round((hud.xp / Math.max(1, xpNeeded)) * 100));
  const recentChat = chatOpen ? chatMessages.slice(-12) : chatMessages.slice(-5);

  return (
    <div className="fixed inset-0 pointer-events-none z-20 select-none">
      {/* Underwater / Lava screen tint */}
      {hud.underwater && (
        <div className="absolute inset-0 bg-[#1d4ed8]/35 pointer-events-none" />
      )}
      {hud.inLava && (
        <div className="absolute inset-0 bg-[#ea580c]/45 pointer-events-none" />
      )}
      {hud.health <= 5 && hud.gameMode !== 'creative' && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 90px rgba(220,38,38,0.55)' }}
        />
      )}

      {/* Exact Center Crosshair */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
        <svg viewBox="0 0 24 24" className="w-6 h-6">
          <rect x="11" y="4" width="2" height="16" fill="#ffffff" stroke="#000000" strokeWidth="0.6" />
          <rect x="4" y="11" width="16" height="2" fill="#ffffff" stroke="#000000" strokeWidth="0.6" />
        </svg>
        {hud.miningProgress > 0.02 && (
          <div className="w-10 h-1.5 -ml-2 mt-1 bg-black/80 border border-white/30">
            <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.miningProgress * 100)}%` }} />
          </div>
        )}
      </div>

      {/* Click-to-Lock Hint Banner (subtle, top center, disappears as soon as locked) */}
      {!hud.pointerLocked && !chatOpen && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={onRequestLock}
            className="px-3.5 py-1.5 bg-[#1e1e1e]/92 border-2 border-[#7a7a7a] text-white text-xs font-mono tracking-wide hover:bg-[#2c2c2c] cursor-pointer shadow-md whitespace-nowrap"
          >
            Tıkla: Fareyi Kilitle · WASD · Çift W / R Koş · V Oto-Koşu
          </button>
        </div>
      )}

      {/* Keyboard Safety Toast (e.g. accidental Ctrl+W sprint habit) */}
      {keyGuardNotice && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 pointer-events-none z-30">
          <div className="px-4 py-1.5 bg-[#291a0b]/95 border-2 border-amber-400 text-amber-100 text-xs font-mono shadow-lg">
            {keyGuardNotice}
          </div>
        </div>
      )}

      {/* Top-Left Compact World Info / F3 Debug Overlay */}
      <div className="absolute top-3 left-3 flex flex-col gap-1 font-mono text-xs text-white">
        {showF3 ? (
          <div className="bg-black/75 border border-white/20 px-3 py-2 space-y-0.5 leading-snug tabular-nums">
            <div className="font-bold text-emerald-400">KapsCraft 1.21 · {hud.fps} FPS</div>
            <div>XYZ: {hud.x} / {hud.y} / {hud.z}</div>
            <div>Chunk: {Math.floor(hud.x / 16)}, {Math.floor(hud.z / 16)} ({hud.chunksLoaded} yüklü)</div>
            <div>Yön: {hud.facing} · Biyom: {hud.biome}</div>
            <div>Gün {hud.dayCount} · Saat {formatMinecraftClock(hud.worldTime)} · Hava: {hud.weather}</div>
            <div>Mod: {hud.gameMode} · Zorluk: {hud.difficulty} · Tohum: {hud.seed}</div>
            {hud.targetBlockName && <div>Hedef Blok: {hud.targetBlockName}</div>}
          </div>
        ) : (
          <div className="bg-black/60 border border-white/15 px-2.5 py-1 flex items-center gap-2.5 tabular-nums">
            <span>Gün {hud.dayCount} · {formatMinecraftClock(hud.worldTime)}</span>
            <span className="text-white/40">|</span>
            <span>{hud.x}, {hud.y}, {hud.z}</span>
            {roomCode && (
              <>
                <span className="text-white/40">|</span>
                <span className="text-emerald-300 font-bold">{roomCode} ({hud.playerCount} oyuncu)</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Compact Utility Buttons */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleFullscreen();
          }}
          aria-label={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran (Kısayol Korumalı)'}
          title="Tam Ekran modu Ctrl+W ve F5 gibi tarayıcı kısayollarını tamamen kilitler"
          className={`px-2.5 py-1.5 border-2 text-white text-xs font-mono font-bold cursor-pointer ${
            isFullscreen
              ? 'bg-[#366b27] hover:bg-[#448432] border-t-[#7bd65e] border-l-[#7bd65e] border-b-[#1a3812] border-r-[#1a3812]'
              : 'bg-[#2a2a2a]/90 hover:bg-[#3f3f3f] border-t-[#5c5c5c] border-l-[#5c5c5c] border-b-[#111] border-r-[#111]'
          }`}
        >
          {isFullscreen ? 'Tam Ekran: AÇIK' : 'Tam Ekran'}
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenInventory();
          }}
          aria-label="Envanter (E)"
          title="Envanter (E)"
          className="px-2.5 py-1.5 bg-[#2a2a2a]/90 hover:bg-[#3f3f3f] border-2 border-t-[#5c5c5c] border-l-[#5c5c5c] border-b-[#111] border-r-[#111] text-white text-xs font-mono font-bold cursor-pointer"
        >
          [E] Çanta
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenChat();
          }}
          aria-label="Sohbet ve Komutlar (T)"
          title="Sohbet ve Komutlar (T)"
          className="px-2.5 py-1.5 bg-[#2a2a2a]/90 hover:bg-[#3f3f3f] border-2 border-t-[#5c5c5c] border-l-[#5c5c5c] border-b-[#111] border-r-[#111] text-white text-xs font-mono font-bold cursor-pointer"
        >
          [T] Sohbet
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenPause();
          }}
          aria-label="Duraklat (Esc)"
          title="Duraklat (Esc)"
          className="px-2.5 py-1.5 bg-[#2a2a2a]/90 hover:bg-[#3f3f3f] border-2 border-t-[#5c5c5c] border-l-[#5c5c5c] border-b-[#111] border-r-[#111] text-white text-xs font-mono font-bold cursor-pointer"
        >
          [Esc] Menü
        </button>
      </div>

      {/* Bottom-Left Minecraft Chat Feed & Command Box */}
      <div className="absolute bottom-28 left-3 w-80 max-w-[85vw] flex flex-col gap-1">
        {recentChat.length > 0 && (
          <div className="bg-black/65 px-2.5 py-1.5 space-y-0.5 font-mono text-xs">
            {recentChat.map((m) => (
              <div key={m.id} className="leading-snug break-words" style={{ color: m.color || '#ffffff' }}>
                {!m.system && <span className="font-bold text-white">&lt;{m.sender}&gt; </span>}
                <span>{m.text}</span>
              </div>
            ))}
          </div>
        )}
        {chatOpen && (
          <form
            className="pointer-events-auto flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitChat();
            }}
          >
            <input
              ref={chatInputRef}
              type="text"
              value={chatDraft}
              onChange={(e) => onChatDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onCloseChat();
                }
              }}
              placeholder="Mesaj veya /komut yaz (/help)..."
              className="flex-1 bg-black/85 border-2 border-white/40 px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-mono font-bold border-2 border-emerald-400 cursor-pointer"
            >
              Gönder
            </button>
          </form>
        )}
      </div>

      {/* Bottom-Center Authentic Minecraft Vital Bars + XP + 9-Slot Hotbar */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
        {/* Held Item Name */}
        {hud.heldItemName && (
          <div
            className="text-xs font-mono font-bold text-white px-2 py-0.5"
            style={{ textShadow: '1.5px 1.5px 0 #000' }}
          >
            {hud.heldItemName}
            {hud.flying ? ' · Uçuş Aktif' : ''}
          </div>
        )}

        {/* Survival Vitals Row (Armor, Hearts, Oxygen, Hunger) */}
        {hud.gameMode !== 'creative' && (
          <div className="w-[414px] max-w-[95vw] flex flex-col gap-0.5 px-0.5">
            {/* Armor & Oxygen row */}
            {(hud.armorPoints > 0 || hud.oxygen < 20) && (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-0.5">
                  {hud.armorPoints > 0 &&
                    Array.from({ length: 10 }).map((_, i) => (
                      <ArmorIcon key={i} filled={hud.armorPoints >= (i + 1) * 2 - 1} />
                    ))}
                </div>
                <div className="flex items-center gap-0.5">
                  {hud.oxygen < 20 &&
                    Array.from({ length: 10 }).map((_, i) => (
                      <span
                        key={i}
                        className={`w-3 h-3 rounded-full border border-sky-200 ${
                          hud.oxygen >= (i + 1) * 2 ? 'bg-sky-400' : 'bg-sky-950/60'
                        }`}
                      />
                    ))}
                </div>
              </div>
            )}

            {/* Hearts & Hunger row */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-0.5" aria-label={`Can ${hud.health} / ${hud.maxHealth}`}>
                {Array.from({ length: 10 }).map((_, i) => {
                  const fullVal = (i + 1) * 2;
                  const state =
                    hud.health >= fullVal ? 'full' : hud.health === fullVal - 1 ? 'half' : 'empty';
                  return <HeartIcon key={i} state={state} />;
                })}
              </div>
              <div className="flex items-center gap-0.5" aria-label={`Açlık ${hud.hunger} / 20`}>
                {Array.from({ length: 10 }).map((_, i) => {
                  const fullVal = (10 - i) * 2;
                  const state =
                    hud.hunger >= fullVal ? 'full' : hud.hunger === fullVal - 1 ? 'half' : 'empty';
                  return <HungerIcon key={i} state={state} />;
                })}
              </div>
            </div>

            {/* XP Progress Bar */}
            <div className="relative h-2 bg-[#161616] border border-[#3a3a3a] mt-0.5">
              <div className="h-full bg-[#4ade80]" style={{ width: `${xpPct}%` }} />
              {hud.level > 0 && (
                <span
                  className="absolute -top-3 left-1/2 -translate-x-1/2 text-xs font-mono font-black text-[#84ff54] tabular-nums"
                  style={{ textShadow: '1.5px 1.5px 0 #000' }}
                >
                  {hud.level}
                </span>
              )}
            </div>
          </div>
        )}

        {/* 9-Slot Hotbar */}
        <div className="flex items-center gap-0.5 p-1 bg-[#262626]/95 border-2 border-t-[#5c5c5c] border-l-[#5c5c5c] border-b-[#121212] border-r-[#121212] pointer-events-auto">
          {hud.hotbar.map((stack, i) => (
            <ItemSlot
              key={i}
              stack={stack}
              atlasCanvas={atlasCanvas}
              selected={hud.selectedSlot === i}
              hotkey={String(i + 1)}
              onClick={() => onSelectSlot(i)}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
