export type GameMode = 'survival' | 'creative' | 'adventure' | 'hardcore';
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard';
export type WorldType = 'default' | 'superflat' | 'large_biomes' | 'amplified' | 'sky_islands';
export type WeatherType = 'clear' | 'rain' | 'thunder';
export type BiomeType = 'plains' | 'forest' | 'birch_forest' | 'desert' | 'taiga' | 'mountains' | 'ocean';

export type ToolKind = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'shears' | 'bow' | 'flint';
export type ArmorSlot = 'helmet' | 'chestplate' | 'leggings' | 'boots';

export interface ItemStack {
  id: number;
  count: number;
  durability?: number;
}

export interface WorldConfig {
  id: string;
  name: string;
  seed: string;
  seedNum: number;
  worldType: WorldType;
  gameMode: GameMode;
  difficulty: Difficulty;
  structures: boolean;
  bonusChest: boolean;
  allowCheats: boolean;
  createdAt: number;
  lastPlayedAt: number;
  isMultiplayer?: boolean;
  roomCode?: string;
}

export interface FurnaceState {
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  burnTime: number;
  burnMax: number;
  cookTime: number;
}

export interface SavedWorldData {
  config: WorldConfig;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    health: number;
    maxHealth: number;
    hunger: number;
    saturation: number;
    oxygen: number;
    xp: number;
    level: number;
    spawnX: number;
    spawnY: number;
    spawnZ: number;
    selectedSlot: number;
    inventory: (ItemStack | null)[]; // 36 slots: 0-8 hotbar, 9-35 main
    armor: (ItemStack | null)[]; // 4 slots: helmet, chest, legs, boots
    flying: boolean;
  };
  worldTime: number; // 0..24000 ticks (0=06:00 sunrise, 6000=noon, 12000=sunset, 18000=midnight)
  dayCount: number;
  weather: WeatherType;
  blockEdits: Record<string, number>; // "x,y,z" -> blockId
  chests: Record<string, (ItemStack | null)[]>; // "x,y,z" -> 27 slots
  furnaces: Record<string, FurnaceState>; // "x,y,z" -> furnace state
}

export interface KapsCraft2Settings {
  renderDistance: number; // 3..8 chunks
  fov: number; // 60..100
  sensitivity: number; // 0.3..2.0
  masterVolume: number; // 0..1
  musicEnabled: boolean;
  shadows: boolean;
  clouds: boolean;
  showF3: boolean;
  invertY: boolean;
  viewBobbing: boolean;
}

export const DEFAULT_SETTINGS: KapsCraft2Settings = {
  renderDistance: 4,
  fov: 75,
  sensitivity: 1.0,
  masterVolume: 0.65,
  musicEnabled: true,
  shadows: true,
  clouds: true,
  showF3: false,
  invertY: false,
  viewBobbing: true,
};

export type MobKind = 'sheep' | 'cow' | 'pig' | 'chicken' | 'zombie' | 'skeleton' | 'creeper' | 'spider';

export interface MobEntity {
  id: string;
  kind: MobKind;
  hostile: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  stateTimer: number;
  moveDirX: number;
  moveDirZ: number;
  hitFlash: number;
  attackCooldown: number;
  fuseTimer: number; // for creeper telegraph
  deadTimer: number; // KO topple animation
  walkPhase: number;
  onGround: boolean;
}

export interface RemotePlayerState {
  userId: number;
  username: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  heldItemId: number;
  swinging: boolean;
  sneaking: boolean;
  gameMode: GameMode;
  health: number;
  lastUpdate: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  color?: string;
  system?: boolean;
  timestamp: number;
}

export interface MultiplayerRoomSummary {
  roomCode: string;
  name: string;
  hostName: string;
  hostId: number;
  seed: string;
  worldType: WorldType;
  gameMode: GameMode;
  difficulty: Difficulty;
  playerCount: number;
  maxPlayers: number;
  isPublic: boolean;
  createdAt: number;
  blockEditCount: number;
}

export type ActiveModal =
  | null
  | 'inventory'
  | 'crafting_table'
  | 'furnace'
  | 'chest'
  | 'creative'
  | 'pause'
  | 'settings'
  | 'death'
  | 'chat';

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  armorPoints: number;
  hunger: number;
  oxygen: number;
  xp: number;
  level: number;
  selectedSlot: number;
  hotbar: (ItemStack | null)[];
  gameMode: GameMode;
  difficulty: Difficulty;
  biome: BiomeType;
  x: number;
  y: number;
  z: number;
  facing: string;
  worldTime: number;
  dayCount: number;
  weather: WeatherType;
  fps: number;
  chunksLoaded: number;
  targetBlockName: string | null;
  miningProgress: number;
  underwater: boolean;
  inLava: boolean;
  flying: boolean;
  sneaking: boolean;
  sprinting: boolean;
  pointerLocked: boolean;
  cameraMode: 'first' | 'third_back' | 'third_front';
  playerCount: number;
  heldItemName: string;
  seed: string;
}

export const CHUNK_SIZE = 16;
export const WORLD_HEIGHT = 64;
export const SEA_LEVEL = 18;
