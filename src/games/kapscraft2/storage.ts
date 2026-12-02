import { BLOCK, ITEM } from './blocks';
import { findSafeSpawn, hashSeedString } from './worldGen';
import {
  DEFAULT_SETTINGS,
  type Difficulty,
  type GameMode,
  type ItemStack,
  type KapsCraft2Settings,
  type SavedWorldData,
  type WorldConfig,
  type WorldType,
} from './types';

const WORLDS_INDEX_KEY = 'kapscraft2_worlds_index_v1';
const WORLD_DATA_PREFIX = 'kapscraft2_world_v1_';
const SETTINGS_KEY = 'kapscraft2_settings_v1';

export interface CreateWorldOptions {
  name: string;
  seed?: string;
  worldType: WorldType;
  gameMode: GameMode;
  difficulty: Difficulty;
  structures: boolean;
  bonusChest: boolean;
  allowCheats: boolean;
}

export function createStarterInventory(gameMode: GameMode): (ItemStack | null)[] {
  const inv: (ItemStack | null)[] = new Array(36).fill(null);
  if (gameMode === 'creative') {
    inv[0] = { id: BLOCK.GRASS, count: 64 };
    inv[1] = { id: BLOCK.OAK_PLANKS, count: 64 };
    inv[2] = { id: BLOCK.STONE_BRICKS, count: 64 };
    inv[3] = { id: BLOCK.GLASS, count: 64 };
    inv[4] = { id: BLOCK.OAK_LOG, count: 64 };
    inv[5] = { id: BLOCK.TORCH, count: 64 };
    inv[6] = { id: BLOCK.TNT, count: 64 };
    inv[7] = { id: ITEM.DIAMOND_PICKAXE, count: 1, durability: 1562 };
    inv[8] = { id: ITEM.DIAMOND_SWORD, count: 1, durability: 1562 };
  } else {
    // Helpful survival starter kit so player can mine, chop, build & craft immediately
    inv[0] = { id: ITEM.WOOD_PICKAXE, count: 1, durability: 60 };
    inv[1] = { id: ITEM.WOOD_AXE, count: 1, durability: 60 };
    inv[2] = { id: ITEM.WOOD_SWORD, count: 1, durability: 60 };
    inv[3] = { id: BLOCK.TORCH, count: 8 };
    inv[4] = { id: ITEM.BREAD, count: 4 };
    inv[5] = { id: BLOCK.OAK_PLANKS, count: 16 };
    inv[6] = { id: BLOCK.CRAFTING_TABLE, count: 1 };
  }
  return inv;
}

export function createBonusChestContents(): (ItemStack | null)[] {
  const slots: (ItemStack | null)[] = new Array(27).fill(null);
  slots[0] = { id: ITEM.STONE_PICKAXE, count: 1, durability: 132 };
  slots[1] = { id: ITEM.STONE_AXE, count: 1, durability: 132 };
  slots[2] = { id: BLOCK.OAK_LOG, count: 12 };
  slots[3] = { id: ITEM.APPLE, count: 6 };
  slots[4] = { id: ITEM.COAL, count: 8 };
  slots[5] = { id: BLOCK.TORCH, count: 12 };
  slots[6] = { id: ITEM.IRON_INGOT, count: 3 };
  return slots;
}

export function buildNewSavedWorld(opts: CreateWorldOptions): SavedWorldData {
  const cleanName = opts.name.trim() || 'Yeni Dünya';
  const seedStr = (opts.seed || '').trim() || String(Math.floor(100000 + Math.random() * 899999));
  const seedNum = hashSeedString(seedStr);
  const spawn = findSafeSpawn(seedNum, opts.worldType);
  const now = Date.now();

  const config: WorldConfig = {
    id: `w_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    seed: seedStr,
    seedNum,
    worldType: opts.worldType,
    gameMode: opts.gameMode,
    difficulty: opts.difficulty,
    structures: opts.structures,
    bonusChest: opts.bonusChest,
    allowCheats: opts.allowCheats || opts.gameMode === 'creative',
    createdAt: now,
    lastPlayedAt: now,
  };

  const blockEdits: Record<string, number> = {};
  const chests: Record<string, (ItemStack | null)[]> = {};

  if (opts.bonusChest) {
    const cx = Math.floor(spawn.x) + 2;
    const cy = Math.floor(spawn.y);
    const cz = Math.floor(spawn.z) + 1;
    blockEdits[`${cx},${cy},${cz}`] = BLOCK.CHEST;
    blockEdits[`${cx - 1},${cy},${cz}`] = BLOCK.TORCH;
    chests[`${cx},${cy},${cz}`] = createBonusChestContents();
  }

  return {
    config,
    player: {
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      yaw: spawn.yaw,
      pitch: -0.05,
      health: 20,
      maxHealth: 20,
      hunger: 20,
      saturation: 5,
      oxygen: 20,
      xp: 0,
      level: 0,
      spawnX: spawn.x,
      spawnY: spawn.y,
      spawnZ: spawn.z,
      selectedSlot: 0,
      inventory: createStarterInventory(opts.gameMode),
      armor: [null, null, null, null],
      flying: opts.gameMode === 'creative',
    },
    worldTime: 1800, // Bright sunny morning
    dayCount: 1,
    weather: 'clear',
    blockEdits,
    chests,
    furnaces: {},
  };
}

export function listSavedWorlds(): WorldConfig[] {
  try {
    const raw = localStorage.getItem(WORLDS_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0));
  } catch {
    return [];
  }
}

export function saveWorldToLocal(world: SavedWorldData): void {
  try {
    world.config.lastPlayedAt = Date.now();
    localStorage.setItem(WORLD_DATA_PREFIX + world.config.id, JSON.stringify(world));
    const list = listSavedWorlds().filter((w) => w.id !== world.config.id);
    list.unshift(world.config);
    localStorage.setItem(WORLDS_INDEX_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

export function loadWorldFromLocal(worldId: string): SavedWorldData | null {
  try {
    const raw = localStorage.getItem(WORLD_DATA_PREFIX + worldId);
    if (!raw) return null;
    return JSON.parse(raw) as SavedWorldData;
  } catch {
    return null;
  }
}

export function deleteWorldFromLocal(worldId: string): void {
  try {
    localStorage.removeItem(WORLD_DATA_PREFIX + worldId);
    const list = listSavedWorlds().filter((w) => w.id !== worldId);
    localStorage.setItem(WORLDS_INDEX_KEY, JSON.stringify(list));
  } catch {}
}

export function loadSettings(): KapsCraft2Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: KapsCraft2Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}
