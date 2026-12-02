import React, { useMemo } from 'react';
import { getBlockDef } from '../../../games/kapscraft2/blocks';
import { getItemIconDataUrl } from '../../../games/kapscraft2/textures';
import type { ItemStack } from '../../../games/kapscraft2/types';

interface ItemSlotProps {
  stack: ItemStack | null;
  atlasCanvas?: HTMLCanvasElement | null;
  selected?: boolean;
  size?: 'sm' | 'md' | 'lg';
  placeholder?: string;
  hotkey?: string;
  onClick?: (e: React.MouseEvent) => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  title?: string;
}

export const ItemSlot: React.FC<ItemSlotProps> = ({
  stack,
  atlasCanvas,
  selected = false,
  size = 'md',
  placeholder,
  hotkey,
  onClick,
  onContextMenu,
  title,
}) => {
  const def = stack ? getBlockDef(stack.id) : null;
  const iconUrl = useMemo(
    () => (stack ? getItemIconDataUrl(stack.id, atlasCanvas) : ''),
    [stack?.id, atlasCanvas]
  );

  const dims =
    size === 'lg' ? 'w-12 h-12' : size === 'sm' ? 'w-9 h-9' : 'w-11 h-11';

  const durabilityPct =
    stack && def?.durability && stack.durability !== undefined
      ? Math.max(0, Math.min(1, stack.durability / def.durability))
      : null;

  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={(e) => {
        if (onContextMenu) {
          e.preventDefault();
          onContextMenu(e);
        }
      }}
      title={title ?? (def ? def.name : placeholder)}
      aria-label={title ?? (def ? `${def.name} (${stack?.count ?? 1})` : placeholder || 'Boş slot')}
      className={`relative ${dims} select-none flex items-center justify-center transition-transform active:scale-95 ${
        selected
          ? 'bg-[#8f8f8f] border-2 border-white shadow-[inset_0_0_0_2px_#3a3a3a,0_0_0_2px_#141414] z-10 scale-[1.06]'
          : 'bg-[#8b8b8b] border-2 border-t-[#373737] border-l-[#373737] border-b-[#ffffff] border-r-[#ffffff] hover:bg-[#a0a0a0]'
      }`}
    >
      {hotkey && (
        <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-white/75 leading-none pointer-events-none">
          {hotkey}
        </span>
      )}

      {stack && iconUrl ? (
        <img
          src={iconUrl}
          alt={def?.name || ''}
          draggable={false}
          className="w-8 h-8 object-contain pointer-events-none"
          style={{ imageRendering: 'pixelated' }}
        />
      ) : placeholder ? (
        <span className="text-[10px] font-mono text-[#4a4a4a] pointer-events-none">{placeholder}</span>
      ) : null}

      {stack && stack.count > 1 && (
        <span
          className="absolute bottom-0.5 right-1 text-[11px] font-mono font-black text-white leading-none pointer-events-none tabular-nums"
          style={{ textShadow: '1.5px 1.5px 0 #1a1a1a' }}
        >
          {stack.count}
        </span>
      )}

      {durabilityPct !== null && durabilityPct < 0.999 && (
        <div className="absolute bottom-1 left-1 right-1 h-1 bg-black/85 pointer-events-none">
          <div
            className="h-full"
            style={{
              width: `${Math.round(durabilityPct * 100)}%`,
              backgroundColor:
                durabilityPct > 0.5 ? '#4ade80' : durabilityPct > 0.25 ? '#facc15' : '#ef4444',
            }}
          />
        </div>
      )}
    </button>
  );
};
