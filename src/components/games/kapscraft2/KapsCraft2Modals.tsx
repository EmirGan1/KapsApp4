import React, { useMemo, useState } from 'react';
import { ALL_ITEMS, getBlockDef, type CreativeCategory } from '../../../games/kapscraft2/blocks';
import {
  CRAFTING_RECIPES,
  addItemToInventory,
  canQuickCraftRecipe,
  consumeRecipeFromInventory,
  matchCraftingGrid,
  resolveDisplayIngredient,
} from '../../../games/kapscraft2/recipes';
import type { ActiveModal, FurnaceState, GameMode, ItemStack } from '../../../games/kapscraft2/types';
import { ItemSlot } from './ItemSlot';

interface KapsCraft2ModalsProps {
  modal: ActiveModal;
  gameMode: GameMode;
  inventory: (ItemStack | null)[];
  armor: (ItemStack | null)[];
  chestSlots: (ItemStack | null)[] | null;
  furnace: FurnaceState | null;
  atlasCanvas: HTMLCanvasElement | null;
  deathReason: string;
  roomCode?: string;
  onSyncInventory: () => void;
  onCloseModal: () => void;
  onOpenSettings: () => void;
  onSaveAndQuit: () => void;
  onRespawn: () => void;
}

const CREATIVE_TABS: { id: CreativeCategory; label: string }[] = [
  { id: 'building', label: 'Yapı Blokları' },
  { id: 'nature', label: 'Doğa' },
  { id: 'tools', label: 'Alet & Silah' },
  { id: 'food_armor', label: 'Yiyecek & Zırh' },
  { id: 'special', label: 'Özel & Kızıltaş' },
];

export const KapsCraft2Modals: React.FC<KapsCraft2ModalsProps> = ({
  modal,
  gameMode,
  inventory,
  armor,
  chestSlots,
  furnace,
  atlasCanvas,
  deathReason,
  roomCode,
  onSyncInventory,
  onCloseModal,
  onOpenSettings,
  onSaveAndQuit,
  onRespawn,
}) => {
  const [cursor, setCursor] = useState<ItemStack | null>(null);
  const [craftGrid2, setCraftGrid2] = useState<(ItemStack | null)[]>([null, null, null, null]);
  const [craftGrid3, setCraftGrid3] = useState<(ItemStack | null)[]>(new Array(9).fill(null));
  const [creativeTab, setCreativeTab] = useState<CreativeCategory>('building');
  const [creativeSearch, setCreativeSearch] = useState('');
  const [version, setVersion] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  const bump = () => {
    setVersion((v) => v + 1);
    onSyncInventory();
  };

  const is3x3 = modal === 'crafting_table';
  const activeGrid = is3x3 ? craftGrid3 : craftGrid2;
  const matchedRecipe = useMemo(
    () => matchCraftingGrid(activeGrid, is3x3 ? 3 : 2),
    [activeGrid, is3x3, version]
  );

  const availableRecipes = useMemo(() => {
    return CRAFTING_RECIPES.filter((r) => {
      if (!is3x3 && r.pattern) {
        if (r.pattern.length > 2 || r.pattern[0].length > 2) return false;
      }
      return true;
    });
  }, [is3x3]);

  const creativeFiltered = useMemo(() => {
    const q = creativeSearch.trim().toLowerCase();
    return ALL_ITEMS.filter((item) => {
      if (q) return item.name.toLowerCase().includes(q) || item.key.toLowerCase().includes(q);
      return item.category === creativeTab;
    });
  }, [creativeTab, creativeSearch]);

  if (!modal || modal === 'chat' || modal === 'settings') return null;

  // Generic Minecraft slot click handler (left = pick/place/merge/swap, right = split/place 1)
  const handleSlotInteract = (
    list: (ItemStack | null)[],
    idx: number,
    rightClick: boolean,
    filter?: (stack: ItemStack) => boolean
  ) => {
    const slot = list[idx];
    if (!cursor) {
      if (!slot) return;
      if (rightClick && slot.count > 1) {
        const half = Math.ceil(slot.count / 2);
        setCursor({ ...slot, count: half });
        list[idx] = { ...slot, count: slot.count - half };
      } else {
        setCursor(slot);
        list[idx] = null;
      }
      bump();
      return;
    }

    if (filter && !filter(cursor)) return;
    const def = getBlockDef(cursor.id);

    if (!slot) {
      if (rightClick && cursor.count > 1) {
        list[idx] = { ...cursor, count: 1 };
        setCursor({ ...cursor, count: cursor.count - 1 });
      } else {
        list[idx] = cursor;
        setCursor(null);
      }
      bump();
      return;
    }

    if (slot.id === cursor.id && def.maxStack > 1 && slot.count < def.maxStack) {
      const move = rightClick ? 1 : Math.min(cursor.count, def.maxStack - slot.count);
      slot.count += move;
      const left = cursor.count - move;
      setCursor(left > 0 ? { ...cursor, count: left } : null);
      bump();
      return;
    }

    // Swap
    list[idx] = cursor;
    setCursor(slot);
    bump();
  };

  const handleGridSlot = (idx: number, rightClick: boolean) => {
    const next = [...activeGrid];
    handleSlotInteract(next, idx, rightClick);
    if (is3x3) setCraftGrid3(next);
    else setCraftGrid2(next);
  };

  const handleTakeCraftOutput = () => {
    if (!matchedRecipe) return;
    const res = matchedRecipe.result;
    const def = getBlockDef(res.id);
    if (cursor && (cursor.id !== res.id || cursor.count + res.count > def.maxStack)) return;

    const next = activeGrid.map((s) => {
      if (!s) return null;
      const rem = s.count - 1;
      return rem > 0 ? { ...s, count: rem } : null;
    });
    if (is3x3) setCraftGrid3(next);
    else setCraftGrid2(next);

    if (!cursor) {
      setCursor({ id: res.id, count: res.count, durability: def.durability });
    } else {
      setCursor({ ...cursor, count: cursor.count + res.count });
    }
    bump();
  };

  const handleCloseSafely = () => {
    // Return held cursor & crafting grid items to inventory so nothing is ever lost
    if (cursor) {
      addItemToInventory(inventory, cursor.id, cursor.count);
      setCursor(null);
    }
    const returnGrid = (g: (ItemStack | null)[], setter: (v: (ItemStack | null)[]) => void) => {
      let changed = false;
      for (const s of g) {
        if (s) {
          addItemToInventory(inventory, s.id, s.count);
          changed = true;
        }
      }
      if (changed) setter(new Array(g.length).fill(null));
    };
    returnGrid(craftGrid2, setCraftGrid2);
    returnGrid(craftGrid3, setCraftGrid3);
    bump();
    onCloseModal();
  };

  // --- PAUSE MENU ---
  if (modal === 'pause') {
    return (
      <div className="fixed inset-0 z-30 bg-black/65 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#2b2b2b] border-4 border-t-[#5c5c5c] border-l-[#5c5c5c] border-b-[#121212] border-r-[#121212] p-6 text-center space-y-4 font-mono">
          <h2 className="text-2xl font-black text-white tracking-wider">Oyun Duraklatıldı</h2>
          {roomCode && (
            <div className="bg-[#1b1b1b] border-2 border-[#444] p-3 flex items-center justify-between text-xs text-white">
              <span>Çok Oyunculu Oda Kodu: <strong className="text-emerald-400">{roomCode}</strong></span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(roomCode).catch(() => {});
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1800);
                }}
                className="px-2.5 py-1 bg-[#4b4b4b] hover:bg-[#5e5e5e] border border-white/30 text-white cursor-pointer"
              >
                {copiedCode ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onCloseModal}
              className="w-full py-3 bg-[#5a8f34] hover:bg-[#6ca642] text-white font-bold border-2 border-t-[#85c257] border-l-[#85c257] border-b-[#34591b] border-r-[#34591b] cursor-pointer"
            >
              Oyuna Dön
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full py-2.5 bg-[#666] hover:bg-[#777] text-white font-bold border-2 border-t-[#969696] border-l-[#969696] border-b-[#333] border-r-[#333] cursor-pointer"
            >
              Seçenekler
            </button>
            <button
              type="button"
              onClick={onSaveAndQuit}
              className="w-full py-2.5 bg-[#7a3333] hover:bg-[#943e3e] text-white font-bold border-2 border-t-[#a85151] border-l-[#a85151] border-b-[#471a1a] border-r-[#471a1a] cursor-pointer"
            >
              Kaydet ve Ana Menüye Dön
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- DEATH SCREEN ---
  if (modal === 'death') {
    return (
      <div className="fixed inset-0 z-30 bg-[#450a0a]/85 flex items-center justify-center p-4 font-mono">
        <div className="w-full max-w-md text-center space-y-5 p-6 bg-[#1f0a0a]/90 border-4 border-[#991b1b]">
          <h2 className="text-4xl font-black text-red-400" style={{ textShadow: '2px 2px 0 #000' }}>
            Öldün!
          </h2>
          <p className="text-sm text-red-100">{deathReason || 'Maceran burada sona erdi.'}</p>
          <div className="flex flex-col gap-3 pt-2">
            {gameMode !== 'hardcore' && (
              <button
                type="button"
                data-start="true"
                onClick={onRespawn}
                className="w-full py-3 bg-[#666] hover:bg-[#787878] text-white font-bold border-2 border-t-[#9e9e9e] border-l-[#9e9e9e] border-b-[#2c2c2c] border-r-[#2c2c2c] cursor-pointer"
              >
                Yeniden Doğ
              </button>
            )}
            <button
              type="button"
              onClick={onSaveAndQuit}
              className="w-full py-2.5 bg-[#4a4a4a] hover:bg-[#5c5c5c] text-white font-bold border-2 border-t-[#7d7d7d] border-l-[#7d7d7d] border-b-[#222] border-r-[#222] cursor-pointer"
            >
              Ana Menüye Dön
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- SHARED INVENTORY PANEL WRAPPER (INVENTORY / CRAFTING / FURNACE / CHEST / CREATIVE) ---
  return (
    <div className="fixed inset-0 z-30 bg-black/65 flex items-center justify-center p-3 font-mono">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-[#c6c6c6] border-4 border-t-[#ffffff] border-l-[#ffffff] border-b-[#555555] border-r-[#555555] p-4 text-[#2b2b2b] shadow-2xl space-y-3">
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b-2 border-[#8b8b8b] pb-2">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-black text-[#222]">
              {modal === 'crafting_table'
                ? 'Çalışma Masası (3×3)'
                : modal === 'furnace'
                  ? 'Fırın'
                  : modal === 'chest'
                    ? 'Sandık'
                    : modal === 'creative'
                      ? 'Yaratıcı Envanter'
                      : 'Envanter & Üretim'}
            </h2>
            {cursor && (
              <span className="text-xs px-2 py-0.5 bg-[#333] text-white font-bold">
                Elde: {getBlockDef(cursor.id).name} ×{cursor.count}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleCloseSafely}
            className="px-3 py-1 bg-[#7a7a7a] hover:bg-[#666] text-white text-xs font-bold border-2 border-t-[#aaa] border-l-[#aaa] border-b-[#333] border-r-[#333] cursor-pointer"
          >
            Kapat [E / Esc]
          </button>
        </div>

        {/* CREATIVE CATALOG */}
        {modal === 'creative' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 justify-between">
              <div className="flex flex-wrap gap-1">
                {CREATIVE_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setCreativeTab(t.id);
                      setCreativeSearch('');
                    }}
                    className={`px-2.5 py-1 text-xs font-bold border-2 cursor-pointer ${
                      creativeTab === t.id && !creativeSearch
                        ? 'bg-[#4f8a2d] text-white border-[#2f5718]'
                        : 'bg-[#999] text-[#1a1a1a] border-[#666] hover:bg-[#ababab]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={creativeSearch}
                onChange={(e) => setCreativeSearch(e.target.value)}
                placeholder="Blok veya eşya ara..."
                className="px-2.5 py-1 text-xs bg-[#262626] text-white border-2 border-[#555] w-44 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-9 gap-1 max-h-48 overflow-y-auto p-1.5 bg-[#9e9e9e] border-2 border-[#555]">
              {creativeFiltered.map((def) => (
                <ItemSlot
                  key={def.id}
                  stack={{ id: def.id, count: 1 }}
                  atlasCanvas={atlasCanvas}
                  title={`${def.name} (Tıkla: Al)`}
                  onClick={() => {
                    addItemToInventory(inventory, def.id, def.maxStack);
                    bump();
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* CHEST 27 SLOTS */}
        {modal === 'chest' && chestSlots && (
          <div className="space-y-1">
            <div className="text-xs font-bold text-[#3a3a3a]">Sandık İçeriği</div>
            <div className="grid grid-cols-9 gap-1 bg-[#a8a8a8] p-1.5 border-2 border-[#555]">
              {chestSlots.map((slot, i) => (
                <ItemSlot
                  key={i}
                  stack={slot}
                  atlasCanvas={atlasCanvas}
                  onClick={() => handleSlotInteract(chestSlots, i, false)}
                  onContextMenu={() => handleSlotInteract(chestSlots, i, true)}
                />
              ))}
            </div>
          </div>
        )}

        {/* FURNACE UI */}
        {modal === 'furnace' && furnace && (
          <div className="flex flex-wrap items-center justify-center gap-6 py-3 bg-[#b3b3b3] border-2 border-[#6e6e6e]">
            <div className="flex flex-col items-center gap-2">
              <div className="text-[11px] font-bold">Eritilecek</div>
              <ItemSlot
                stack={furnace.input}
                atlasCanvas={atlasCanvas}
                placeholder="Girdi"
                onClick={() => {
                  const arr = [furnace.input];
                  handleSlotInteract(arr, 0, false);
                  furnace.input = arr[0];
                  bump();
                }}
              />
              <div className="text-xs font-bold text-orange-700">
                {furnace.burnTime > 0 ? `🔥 ${Math.ceil(furnace.burnTime)}sn` : 'Yakıt'}
              </div>
              <ItemSlot
                stack={furnace.fuel}
                atlasCanvas={atlasCanvas}
                placeholder="Kömür"
                onClick={() => {
                  const arr = [furnace.fuel];
                  handleSlotInteract(arr, 0, false);
                  furnace.fuel = arr[0];
                  bump();
                }}
              />
            </div>

            <div className="flex flex-col items-center gap-1 w-24">
              <div className="w-full h-3 bg-[#444] border border-black">
                <div
                  className="h-full bg-amber-400"
                  style={{ width: `${Math.min(100, Math.round((furnace.cookTime / 4) * 100))}%` }}
                />
              </div>
              <span className="text-[10px] font-bold text-[#333]">Pişirme</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <div className="text-[11px] font-bold">Çıktı</div>
              <ItemSlot
                stack={furnace.output}
                atlasCanvas={atlasCanvas}
                size="lg"
                placeholder="Sonuç"
                onClick={() => {
                  if (!furnace.output) return;
                  addItemToInventory(inventory, furnace.output.id, furnace.output.count);
                  furnace.output = null;
                  bump();
                }}
              />
            </div>
          </div>
        )}

        {/* INVENTORY ARMOR + CRAFTING GRID + QUICK RECIPE BOOK */}
        {(modal === 'inventory' || modal === 'crafting_table') && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Left: Armor + Crafting Grid */}
            <div className="bg-[#b5b5b5] border-2 border-[#6e6e6e] p-3 flex items-center justify-between gap-3">
              {modal === 'inventory' && (
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold text-[#333]">Zırh</span>
                  {(['Kask', 'Göğüs', 'Pant.', 'Bot'] as const).map((lbl, idx) => {
                    const expectedSlot = ['helmet', 'chestplate', 'leggings', 'boots'][idx];
                    return (
                      <ItemSlot
                        key={lbl}
                        stack={armor[idx]}
                        atlasCanvas={atlasCanvas}
                        placeholder={lbl}
                        onClick={() =>
                          handleSlotInteract(
                            armor,
                            idx,
                            false,
                            (st) => getBlockDef(st.id).armorSlot === expectedSlot
                          )
                        }
                      />
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-3 mx-auto">
                <div>
                  <div className="text-[11px] font-bold mb-1">
                    {is3x3 ? 'Üretim (3×3)' : 'Üretim (2×2)'}
                  </div>
                  <div className={`grid gap-1 ${is3x3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    {activeGrid.map((slot, i) => (
                      <ItemSlot
                        key={i}
                        stack={slot}
                        atlasCanvas={atlasCanvas}
                        onClick={() => handleGridSlot(i, false)}
                        onContextMenu={() => handleGridSlot(i, true)}
                      />
                    ))}
                  </div>
                </div>

                <span className="text-xl font-black text-[#444]">→</span>

                <div>
                  <div className="text-[11px] font-bold mb-1">Çıktı</div>
                  <ItemSlot
                    stack={
                      matchedRecipe
                        ? { id: matchedRecipe.result.id, count: matchedRecipe.result.count }
                        : null
                    }
                    atlasCanvas={atlasCanvas}
                    size="lg"
                    onClick={handleTakeCraftOutput}
                  />
                </div>
              </div>
            </div>

            {/* Right: 1-Click Recipe Book */}
            <div className="bg-[#b5b5b5] border-2 border-[#6e6e6e] p-2.5 flex flex-col">
              <div className="text-xs font-bold mb-1.5 text-[#222]">
                Tarif Kitabı (Tek Tıkla Üret)
              </div>
              <div className="grid grid-cols-2 gap-1 max-h-44 overflow-y-auto pr-1">
                {availableRecipes.map((r) => {
                  const craftable = canQuickCraftRecipe(inventory, r);
                  const sampleIng = r.shapeless
                    ? r.ingredients?.[0] ?? 0
                    : r.pattern?.flat().find((x) => x !== 0) ?? 0;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      disabled={!craftable}
                      onClick={() => {
                        if (consumeRecipeFromInventory(inventory, r)) bump();
                      }}
                      className={`flex items-center gap-1.5 px-2 py-1 text-left text-[11px] border cursor-pointer ${
                        craftable
                          ? 'bg-[#e3f5d6] hover:bg-[#cef0b9] border-[#4b8528] text-[#1a330c] font-bold'
                          : 'bg-[#9c9c9c] border-[#777] text-[#555] opacity-65 cursor-not-allowed'
                      }`}
                    >
                      <span
                        className="w-3 h-3 shrink-0 border border-black/40"
                        style={{ backgroundColor: getBlockDef(r.result.id).iconColor }}
                      />
                      <span className="truncate flex-1">{r.name}</span>
                      {sampleIng !== 0 && (
                        <span className="text-[9px] opacity-75">
                          ×{r.result.count}
                        </span>
                      )}
                      <span className="sr-only">
                        {getBlockDef(resolveDisplayIngredient(sampleIng)).name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MAIN 27-SLOT INVENTORY + 9-SLOT HOTBAR */}
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[#333]">Çanta (Sol Tık: Taşı · Sağ Tık: Böl)</div>
          <div className="grid grid-cols-9 gap-1 bg-[#a8a8a8] p-1.5 border-2 border-[#555]">
            {inventory.slice(9, 36).map((slot, i) => (
              <ItemSlot
                key={i + 9}
                stack={slot}
                atlasCanvas={atlasCanvas}
                onClick={() => handleSlotInteract(inventory, i + 9, false)}
                onContextMenu={() => handleSlotInteract(inventory, i + 9, true)}
              />
            ))}
          </div>

          <div className="text-xs font-bold text-[#333]">Hızlı Erişim (1–9)</div>
          <div className="grid grid-cols-9 gap-1 bg-[#919191] p-1.5 border-2 border-[#444]">
            {inventory.slice(0, 9).map((slot, i) => (
              <ItemSlot
                key={i}
                stack={slot}
                atlasCanvas={atlasCanvas}
                hotkey={String(i + 1)}
                onClick={() => handleSlotInteract(inventory, i, false)}
                onContextMenu={() => handleSlotInteract(inventory, i, true)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
