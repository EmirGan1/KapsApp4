import { BLOCK_BY_KEY, getBlockDef } from './blocks';
import type { GameMode, WeatherType } from './types';

export interface CommandResult {
  ok: boolean;
  message: string;
  action?:
    | { type: 'time'; value: number }
    | { type: 'gamemode'; mode: GameMode }
    | { type: 'tp'; x: number; y: number; z: number }
    | { type: 'give'; itemId: number; count: number }
    | { type: 'weather'; weather: WeatherType }
    | { type: 'heal' }
    | { type: 'clear' }
    | { type: 'seed' };
}

export function parseMinecraftCommand(raw: string, allowCheats: boolean): CommandResult {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) {
    return { ok: false, message: 'Komut / ile başlamalıdır.' };
  }

  const parts = trimmed.slice(1).split(/\s+/).filter(Boolean);
  const cmd = (parts[0] || '').toLowerCase();

  if (cmd === 'help' || cmd === 'yardim') {
    return {
      ok: true,
      message: 'Komutlar: /time set <day|night|noon|0-24000>, /gamemode <survival|creative|adventure>, /tp <x> <y> <z>, /give <esya> [adet], /weather <clear|rain|thunder>, /heal, /clear, /seed',
    };
  }

  if (cmd === 'seed') {
    return { ok: true, message: '', action: { type: 'seed' } };
  }

  if (!allowCheats) {
    return { ok: false, message: 'Bu dünyada hile komutları kapalı. (Dünya ayarlarından açabilirsin.)' };
  }

  if (cmd === 'time') {
    const sub = (parts[1] || '').toLowerCase();
    const arg = (parts[2] || sub).toLowerCase();
    const presets: Record<string, number> = {
      day: 1200,
      gunduz: 1200,
      noon: 6000,
      ogle: 6000,
      sunset: 12000,
      aksam: 12000,
      night: 14000,
      gece: 14000,
      midnight: 18000,
    };
    const val = arg in presets ? presets[arg] : Number(arg);
    if (!Number.isFinite(val)) {
      return { ok: false, message: 'Kullanım: /time set <day|noon|sunset|night|midnight|0-24000>' };
    }
    const normalized = ((Math.floor(val) % 24000) + 24000) % 24000;
    return { ok: true, message: `Saat ${normalized} olarak ayarlandı.`, action: { type: 'time', value: normalized } };
  }

  if (cmd === 'gamemode' || cmd === 'gm') {
    const rawMode = (parts[1] || '').toLowerCase();
    const map: Record<string, GameMode> = {
      '0': 'survival', s: 'survival', survival: 'survival', hayatta: 'survival',
      '1': 'creative', c: 'creative', creative: 'creative', yaratici: 'creative',
      '2': 'adventure', a: 'adventure', adventure: 'adventure', macera: 'adventure',
      '3': 'hardcore', h: 'hardcore', hardcore: 'hardcore', zorlu: 'hardcore',
    };
    const mode = map[rawMode];
    if (!mode) {
      return { ok: false, message: 'Kullanım: /gamemode <survival|creative|adventure|hardcore>' };
    }
    return { ok: true, message: `Oyun modu ${mode} olarak değiştirildi.`, action: { type: 'gamemode', mode } };
  }

  if (cmd === 'tp') {
    const x = Number(parts[1]);
    const y = Number(parts[2]);
    const z = Number(parts[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return { ok: false, message: 'Kullanım: /tp <x> <y> <z>' };
    }
    return {
      ok: true,
      message: `(${Math.round(x)}, ${Math.round(y)}, ${Math.round(z)}) konumuna ışınlanıldı.`,
      action: { type: 'tp', x, y, z },
    };
  }

  if (cmd === 'give') {
    const key = (parts[1] || '').toLowerCase();
    const count = Math.max(1, Math.min(64, Number(parts[2]) || 1));
    const def = BLOCK_BY_KEY.get(key);
    if (!def) {
      return { ok: false, message: `Bilinmeyen eşya: "${key}". Örnek: diamond_pickaxe, oak_planks, tnt, torch, diamond, bread` };
    }
    return {
      ok: true,
      message: `${count}x ${getBlockDef(def.id).name} verildi.`,
      action: { type: 'give', itemId: def.id, count },
    };
  }

  if (cmd === 'weather') {
    const arg = (parts[1] || '').toLowerCase();
    const map: Record<string, WeatherType> = {
      clear: 'clear', acik: 'clear', sun: 'clear',
      rain: 'rain', yagmur: 'rain',
      thunder: 'thunder', firtina: 'thunder',
    };
    const weather = map[arg];
    if (!weather) {
      return { ok: false, message: 'Kullanım: /weather <clear|rain|thunder>' };
    }
    return { ok: true, message: `Hava durumu "${weather}" olarak ayarlandı.`, action: { type: 'weather', weather } };
  }

  if (cmd === 'heal') {
    return { ok: true, message: 'Can ve açlık tamamen yenilendi.', action: { type: 'heal' } };
  }

  if (cmd === 'clear') {
    return { ok: true, message: 'Envanter temizlendi.', action: { type: 'clear' } };
  }

  return { ok: false, message: `Bilinmeyen komut: /${cmd}. /help yazarak listeyi görebilirsin.` };
}
