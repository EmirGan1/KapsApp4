import type { ArmorSlot, ToolKind } from './types';

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  COBBLESTONE: 4,
  BEDROCK: 5,
  SAND: 6,
  SANDSTONE: 7,
  GRAVEL: 8,
  OAK_LOG: 9,
  BIRCH_LOG: 10,
  SPRUCE_LOG: 11,
  OAK_PLANKS: 12,
  BIRCH_PLANKS: 13,
  SPRUCE_PLANKS: 14,
  OAK_LEAVES: 15,
  BIRCH_LEAVES: 16,
  SPRUCE_LEAVES: 17,
  GLASS: 18,
  WATER: 19,
  LAVA: 20,
  COAL_ORE: 21,
  IRON_ORE: 22,
  GOLD_ORE: 23,
  DIAMOND_ORE: 24,
  EMERALD_ORE: 25,
  REDSTONE_ORE: 26,
  LAPIS_ORE: 27,
  COAL_BLOCK: 28,
  IRON_BLOCK: 29,
  GOLD_BLOCK: 30,
  DIAMOND_BLOCK: 31,
  CRAFTING_TABLE: 32,
  FURNACE: 33,
  FURNACE_LIT: 34,
  CHEST: 35,
  TORCH: 36,
  TNT: 37,
  BOOKSHELF: 38,
  BRICK: 39,
  STONE_BRICKS: 40,
  MOSSY_COBBLE: 41,
  OBSIDIAN: 42,
  NETHERRACK: 43,
  GLOWSTONE: 44,
  SNOW_BLOCK: 45,
  SNOW_GRASS: 46,
  ICE: 47,
  CLAY: 48,
  CACTUS: 49,
  PUMPKIN: 50,
  JACK_O_LANTERN: 51,
  WOOL_WHITE: 52,
  WOOL_RED: 53,
  WOOL_BLUE: 54,
  WOOL_YELLOW: 55,
  WOOL_GREEN: 56,
  WOOL_BLACK: 57,
  BED: 58,
  DOOR_CLOSED: 59,
  DOOR_OPEN: 60,
  LADDER: 61,
  FENCE: 62,
  POPPY: 63,
  DANDELION: 64,
  TALL_GRASS: 65,
  SUGAR_CANE: 66,
} as const;

export const ITEM = {
  STICK: 100,
  COAL: 101,
  CHARCOAL: 102,
  IRON_INGOT: 103,
  GOLD_INGOT: 104,
  DIAMOND: 105,
  EMERALD: 106,
  REDSTONE: 107,
  LAPIS: 108,
  FLINT: 109,
  GUNPOWDER: 110,
  STRING: 111,
  FEATHER: 112,
  LEATHER: 113,
  WHEAT: 114,
  // Food
  APPLE: 120,
  BREAD: 121,
  RAW_BEEF: 122,
  COOKED_BEEF: 123,
  RAW_PORK: 124,
  COOKED_PORK: 125,
  RAW_CHICKEN: 126,
  COOKED_CHICKEN: 127,
  GOLDEN_APPLE: 128,
  // Tools - Wood
  WOOD_PICKAXE: 140,
  WOOD_AXE: 141,
  WOOD_SHOVEL: 142,
  WOOD_SWORD: 143,
  // Tools - Stone
  STONE_PICKAXE: 144,
  STONE_AXE: 145,
  STONE_SHOVEL: 146,
  STONE_SWORD: 147,
  // Tools - Iron
  IRON_PICKAXE: 148,
  IRON_AXE: 149,
  IRON_SHOVEL: 150,
  IRON_SWORD: 151,
  // Tools - Gold
  GOLD_PICKAXE: 152,
  GOLD_AXE: 153,
  GOLD_SHOVEL: 154,
  GOLD_SWORD: 155,
  // Tools - Diamond
  DIAMOND_PICKAXE: 156,
  DIAMOND_AXE: 157,
  DIAMOND_SHOVEL: 158,
  DIAMOND_SWORD: 159,
  // Special tools
  FLINT_AND_STEEL: 165,
  WATER_BUCKET: 166,
  BUCKET: 167,
  // Armor
  LEATHER_HELMET: 170,
  LEATHER_CHEST: 171,
  LEATHER_LEGS: 172,
  LEATHER_BOOTS: 173,
  IRON_HELMET: 174,
  IRON_CHEST: 175,
  IRON_LEGS: 176,
  IRON_BOOTS: 177,
  DIAMOND_HELMET: 178,
  DIAMOND_CHEST: 179,
  DIAMOND_LEGS: 180,
  DIAMOND_BOOTS: 181,
} as const;

export type CreativeCategory = 'building' | 'nature' | 'tools' | 'food_armor' | 'special';

export interface BlockDef {
  id: number;
  key: string;
  name: string; // Turkish display name
  isBlock: boolean;
  solid: boolean;
  transparent: boolean;
  liquid?: boolean;
  climbable?: boolean;
  crossPlant?: boolean;
  hardness: number; // seconds with bare hand; -1 = unbreakable
  preferredTool: ToolKind;
  minToolTier?: number; // 0=hand, 1=wood, 2=stone, 3=iron, 4=diamond
  dropId?: number;
  dropCount?: number;
  lightLevel?: number; // 0..15
  soundGroup: 'grass' | 'stone' | 'wood' | 'sand' | 'glass' | 'wool' | 'water' | 'snow' | 'metal';
  category: CreativeCategory;
  // Texture tile indices (top, side, bottom) in atlas
  texTop?: number;
  texSide?: number;
  texBottom?: number;
  // Item properties
  maxStack: number;
  toolKind?: ToolKind;
  toolTier?: number;
  toolSpeed?: number;
  attackDamage?: number;
  durability?: number;
  foodHunger?: number;
  foodSaturation?: number;
  armorSlot?: ArmorSlot;
  armorDefense?: number;
  iconColor: string;
  iconAccent?: string;
}

// Tile index helpers in our 16x16 atlas (256 slots)
export const TEX = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  COBBLESTONE: 4,
  BEDROCK: 5,
  SAND: 6,
  SANDSTONE_TOP: 7,
  SANDSTONE_SIDE: 8,
  GRAVEL: 9,
  OAK_LOG_TOP: 10,
  OAK_LOG_SIDE: 11,
  BIRCH_LOG_TOP: 12,
  BIRCH_LOG_SIDE: 13,
  SPRUCE_LOG_TOP: 14,
  SPRUCE_LOG_SIDE: 15,
  OAK_PLANKS: 16,
  BIRCH_PLANKS: 17,
  SPRUCE_PLANKS: 18,
  OAK_LEAVES: 19,
  BIRCH_LEAVES: 20,
  SPRUCE_LEAVES: 21,
  GLASS: 22,
  WATER: 23,
  LAVA: 24,
  COAL_ORE: 25,
  IRON_ORE: 26,
  GOLD_ORE: 27,
  DIAMOND_ORE: 28,
  EMERALD_ORE: 29,
  REDSTONE_ORE: 30,
  LAPIS_ORE: 31,
  COAL_BLOCK: 32,
  IRON_BLOCK: 33,
  GOLD_BLOCK: 34,
  DIAMOND_BLOCK: 35,
  CRAFTING_TOP: 36,
  CRAFTING_SIDE: 37,
  FURNACE_TOP: 38,
  FURNACE_SIDE: 39,
  FURNACE_FRONT: 40,
  FURNACE_LIT: 41,
  CHEST_TOP: 42,
  CHEST_SIDE: 43,
  TORCH: 44,
  TNT_TOP: 45,
  TNT_SIDE: 46,
  BOOKSHELF: 47,
  BRICK: 48,
  STONE_BRICKS: 49,
  MOSSY_COBBLE: 50,
  OBSIDIAN: 51,
  NETHERRACK: 52,
  GLOWSTONE: 53,
  SNOW: 54,
  SNOW_GRASS_SIDE: 55,
  ICE: 56,
  CLAY: 57,
  CACTUS_TOP: 58,
  CACTUS_SIDE: 59,
  PUMPKIN_TOP: 60,
  PUMPKIN_SIDE: 61,
  JACK_SIDE: 62,
  WOOL_WHITE: 63,
  WOOL_RED: 64,
  WOOL_BLUE: 65,
  WOOL_YELLOW: 66,
  WOOL_GREEN: 67,
  WOOL_BLACK: 68,
  BED_TOP: 69,
  BED_SIDE: 70,
  DOOR: 71,
  LADDER: 72,
  FENCE: 73,
  POPPY: 74,
  DANDELION: 75,
  TALL_GRASS: 76,
  SUGAR_CANE: 77,
} as const;

const DEFS: BlockDef[] = [
  { id: BLOCK.AIR, key: 'air', name: 'Hava', isBlock: true, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'nature', maxStack: 64, iconColor: 'transparent' },
  { id: BLOCK.GRASS, key: 'grass', name: 'Çimen Bloğu', isBlock: true, solid: true, transparent: false, hardness: 0.75, preferredTool: 'shovel', dropId: BLOCK.DIRT, soundGroup: 'grass', category: 'nature', texTop: TEX.GRASS_TOP, texSide: TEX.GRASS_SIDE, texBottom: TEX.DIRT, maxStack: 64, iconColor: '#5da130', iconAccent: '#8b623f' },
  { id: BLOCK.DIRT, key: 'dirt', name: 'Toprak', isBlock: true, solid: true, transparent: false, hardness: 0.65, preferredTool: 'shovel', soundGroup: 'grass', category: 'nature', texTop: TEX.DIRT, texSide: TEX.DIRT, texBottom: TEX.DIRT, maxStack: 64, iconColor: '#8b623f' },
  { id: BLOCK.STONE, key: 'stone', name: 'Taş', isBlock: true, solid: true, transparent: false, hardness: 2.2, preferredTool: 'pickaxe', minToolTier: 1, dropId: BLOCK.COBBLESTONE, soundGroup: 'stone', category: 'building', texTop: TEX.STONE, texSide: TEX.STONE, texBottom: TEX.STONE, maxStack: 64, iconColor: '#7d7d7d' },
  { id: BLOCK.COBBLESTONE, key: 'cobblestone', name: 'Kırıktaş', isBlock: true, solid: true, transparent: false, hardness: 2.4, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'building', texTop: TEX.COBBLESTONE, texSide: TEX.COBBLESTONE, texBottom: TEX.COBBLESTONE, maxStack: 64, iconColor: '#6f6f6f', iconAccent: '#555555' },
  { id: BLOCK.BEDROCK, key: 'bedrock', name: 'Katman Kayası', isBlock: true, solid: true, transparent: false, hardness: -1, preferredTool: 'none', soundGroup: 'stone', category: 'building', texTop: TEX.BEDROCK, texSide: TEX.BEDROCK, texBottom: TEX.BEDROCK, maxStack: 64, iconColor: '#303030' },
  { id: BLOCK.SAND, key: 'sand', name: 'Kum', isBlock: true, solid: true, transparent: false, hardness: 0.6, preferredTool: 'shovel', soundGroup: 'sand', category: 'nature', texTop: TEX.SAND, texSide: TEX.SAND, texBottom: TEX.SAND, maxStack: 64, iconColor: '#e0d399' },
  { id: BLOCK.SANDSTONE, key: 'sandstone', name: 'Kumtaşı', isBlock: true, solid: true, transparent: false, hardness: 1.5, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'building', texTop: TEX.SANDSTONE_TOP, texSide: TEX.SANDSTONE_SIDE, texBottom: TEX.SANDSTONE_TOP, maxStack: 64, iconColor: '#d9c88a' },
  { id: BLOCK.GRAVEL, key: 'gravel', name: 'Çakıl', isBlock: true, solid: true, transparent: false, hardness: 0.7, preferredTool: 'shovel', soundGroup: 'sand', category: 'nature', texTop: TEX.GRAVEL, texSide: TEX.GRAVEL, texBottom: TEX.GRAVEL, maxStack: 64, iconColor: '#86817f' },
  { id: BLOCK.OAK_LOG, key: 'oak_log', name: 'Meşe Kütüğü', isBlock: true, solid: true, transparent: false, hardness: 1.8, preferredTool: 'axe', soundGroup: 'wood', category: 'nature', texTop: TEX.OAK_LOG_TOP, texSide: TEX.OAK_LOG_SIDE, texBottom: TEX.OAK_LOG_TOP, maxStack: 64, iconColor: '#6c5232', iconAccent: '#b5935f' },
  { id: BLOCK.BIRCH_LOG, key: 'birch_log', name: 'Huş Kütüğü', isBlock: true, solid: true, transparent: false, hardness: 1.8, preferredTool: 'axe', soundGroup: 'wood', category: 'nature', texTop: TEX.BIRCH_LOG_TOP, texSide: TEX.BIRCH_LOG_SIDE, texBottom: TEX.BIRCH_LOG_TOP, maxStack: 64, iconColor: '#e5e2d8', iconAccent: '#393836' },
  { id: BLOCK.SPRUCE_LOG, key: 'spruce_log', name: 'Ladin Kütüğü', isBlock: true, solid: true, transparent: false, hardness: 1.8, preferredTool: 'axe', soundGroup: 'wood', category: 'nature', texTop: TEX.SPRUCE_LOG_TOP, texSide: TEX.SPRUCE_LOG_SIDE, texBottom: TEX.SPRUCE_LOG_TOP, maxStack: 64, iconColor: '#432d18', iconAccent: '#7b5b3b' },
  { id: BLOCK.OAK_PLANKS, key: 'oak_planks', name: 'Meşe Tahtası', isBlock: true, solid: true, transparent: false, hardness: 1.5, preferredTool: 'axe', soundGroup: 'wood', category: 'building', texTop: TEX.OAK_PLANKS, texSide: TEX.OAK_PLANKS, texBottom: TEX.OAK_PLANKS, maxStack: 64, iconColor: '#b8945f' },
  { id: BLOCK.BIRCH_PLANKS, key: 'birch_planks', name: 'Huş Tahtası', isBlock: true, solid: true, transparent: false, hardness: 1.5, preferredTool: 'axe', soundGroup: 'wood', category: 'building', texTop: TEX.BIRCH_PLANKS, texSide: TEX.BIRCH_PLANKS, texBottom: TEX.BIRCH_PLANKS, maxStack: 64, iconColor: '#d7c894' },
  { id: BLOCK.SPRUCE_PLANKS, key: 'spruce_planks', name: 'Ladin Tahtası', isBlock: true, solid: true, transparent: false, hardness: 1.5, preferredTool: 'axe', soundGroup: 'wood', category: 'building', texTop: TEX.SPRUCE_PLANKS, texSide: TEX.SPRUCE_PLANKS, texBottom: TEX.SPRUCE_PLANKS, maxStack: 64, iconColor: '#765634' },
  { id: BLOCK.OAK_LEAVES, key: 'oak_leaves', name: 'Meşe Yaprakları', isBlock: true, solid: true, transparent: true, hardness: 0.35, preferredTool: 'shears', dropId: ITEM.APPLE, dropCount: 0, soundGroup: 'grass', category: 'nature', texTop: TEX.OAK_LEAVES, texSide: TEX.OAK_LEAVES, texBottom: TEX.OAK_LEAVES, maxStack: 64, iconColor: '#3f8a2b' },
  { id: BLOCK.BIRCH_LEAVES, key: 'birch_leaves', name: 'Huş Yaprakları', isBlock: true, solid: true, transparent: true, hardness: 0.35, preferredTool: 'shears', dropId: ITEM.APPLE, dropCount: 0, soundGroup: 'grass', category: 'nature', texTop: TEX.BIRCH_LEAVES, texSide: TEX.BIRCH_LEAVES, texBottom: TEX.BIRCH_LEAVES, maxStack: 64, iconColor: '#5c9d42' },
  { id: BLOCK.SPRUCE_LEAVES, key: 'spruce_leaves', name: 'Ladin Yaprakları', isBlock: true, solid: true, transparent: true, hardness: 0.35, preferredTool: 'shears', dropId: BLOCK.SPRUCE_LEAVES, dropCount: 0, soundGroup: 'grass', category: 'nature', texTop: TEX.SPRUCE_LEAVES, texSide: TEX.SPRUCE_LEAVES, texBottom: TEX.SPRUCE_LEAVES, maxStack: 64, iconColor: '#2f5e3b' },
  { id: BLOCK.GLASS, key: 'glass', name: 'Cam', isBlock: true, solid: true, transparent: true, hardness: 0.45, preferredTool: 'none', dropCount: 0, soundGroup: 'glass', category: 'building', texTop: TEX.GLASS, texSide: TEX.GLASS, texBottom: TEX.GLASS, maxStack: 64, iconColor: '#bce7f5' },
  { id: BLOCK.WATER, key: 'water', name: 'Su', isBlock: true, solid: false, transparent: true, liquid: true, hardness: -1, preferredTool: 'none', soundGroup: 'water', category: 'nature', texTop: TEX.WATER, texSide: TEX.WATER, texBottom: TEX.WATER, maxStack: 64, iconColor: '#2c76d8' },
  { id: BLOCK.LAVA, key: 'lava', name: 'Lav', isBlock: true, solid: false, transparent: false, liquid: true, hardness: -1, preferredTool: 'none', lightLevel: 15, soundGroup: 'water', category: 'nature', texTop: TEX.LAVA, texSide: TEX.LAVA, texBottom: TEX.LAVA, maxStack: 64, iconColor: '#ea5c14' },
  { id: BLOCK.COAL_ORE, key: 'coal_ore', name: 'Kömür Cevheri', isBlock: true, solid: true, transparent: false, hardness: 2.6, preferredTool: 'pickaxe', minToolTier: 1, dropId: ITEM.COAL, soundGroup: 'stone', category: 'nature', texTop: TEX.COAL_ORE, texSide: TEX.COAL_ORE, texBottom: TEX.COAL_ORE, maxStack: 64, iconColor: '#7d7d7d', iconAccent: '#222222' },
  { id: BLOCK.IRON_ORE, key: 'iron_ore', name: 'Demir Cevheri', isBlock: true, solid: true, transparent: false, hardness: 3.0, preferredTool: 'pickaxe', minToolTier: 2, soundGroup: 'stone', category: 'nature', texTop: TEX.IRON_ORE, texSide: TEX.IRON_ORE, texBottom: TEX.IRON_ORE, maxStack: 64, iconColor: '#7d7d7d', iconAccent: '#d4a682' },
  { id: BLOCK.GOLD_ORE, key: 'gold_ore', name: 'Altın Cevheri', isBlock: true, solid: true, transparent: false, hardness: 3.2, preferredTool: 'pickaxe', minToolTier: 3, soundGroup: 'stone', category: 'nature', texTop: TEX.GOLD_ORE, texSide: TEX.GOLD_ORE, texBottom: TEX.GOLD_ORE, maxStack: 64, iconColor: '#7d7d7d', iconAccent: '#f5cc2c' },
  { id: BLOCK.DIAMOND_ORE, key: 'diamond_ore', name: 'Elmas Cevheri', isBlock: true, solid: true, transparent: false, hardness: 3.8, preferredTool: 'pickaxe', minToolTier: 3, dropId: ITEM.DIAMOND, soundGroup: 'stone', category: 'nature', texTop: TEX.DIAMOND_ORE, texSide: TEX.DIAMOND_ORE, texBottom: TEX.DIAMOND_ORE, maxStack: 64, iconColor: '#7d7d7d', iconAccent: '#3ee8e5' },
  { id: BLOCK.EMERALD_ORE, key: 'emerald_ore', name: 'Zümrüt Cevheri', isBlock: true, solid: true, transparent: false, hardness: 3.8, preferredTool: 'pickaxe', minToolTier: 3, dropId: ITEM.EMERALD, soundGroup: 'stone', category: 'nature', texTop: TEX.EMERALD_ORE, texSide: TEX.EMERALD_ORE, texBottom: TEX.EMERALD_ORE, maxStack: 64, iconColor: '#7d7d7d', iconAccent: '#1fd655' },
  { id: BLOCK.REDSTONE_ORE, key: 'redstone_ore', name: 'Kızıltaş Cevheri', isBlock: true, solid: true, transparent: false, hardness: 3.0, preferredTool: 'pickaxe', minToolTier: 3, dropId: ITEM.REDSTONE, dropCount: 4, soundGroup: 'stone', category: 'nature', texTop: TEX.REDSTONE_ORE, texSide: TEX.REDSTONE_ORE, texBottom: TEX.REDSTONE_ORE, maxStack: 64, iconColor: '#7d7d7d', iconAccent: '#e22626' },
  { id: BLOCK.LAPIS_ORE, key: 'lapis_ore', name: 'Lapis Cevheri', isBlock: true, solid: true, transparent: false, hardness: 3.0, preferredTool: 'pickaxe', minToolTier: 2, dropId: ITEM.LAPIS, dropCount: 4, soundGroup: 'stone', category: 'nature', texTop: TEX.LAPIS_ORE, texSide: TEX.LAPIS_ORE, texBottom: TEX.LAPIS_ORE, maxStack: 64, iconColor: '#7d7d7d', iconAccent: '#254fd4' },
  { id: BLOCK.COAL_BLOCK, key: 'coal_block', name: 'Kömür Bloğu', isBlock: true, solid: true, transparent: false, hardness: 3.0, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'building', texTop: TEX.COAL_BLOCK, texSide: TEX.COAL_BLOCK, texBottom: TEX.COAL_BLOCK, maxStack: 64, iconColor: '#1f1f1f' },
  { id: BLOCK.IRON_BLOCK, key: 'iron_block', name: 'Demir Bloğu', isBlock: true, solid: true, transparent: false, hardness: 3.5, preferredTool: 'pickaxe', minToolTier: 2, soundGroup: 'metal', category: 'building', texTop: TEX.IRON_BLOCK, texSide: TEX.IRON_BLOCK, texBottom: TEX.IRON_BLOCK, maxStack: 64, iconColor: '#dcdcdc' },
  { id: BLOCK.GOLD_BLOCK, key: 'gold_block', name: 'Altın Bloğu', isBlock: true, solid: true, transparent: false, hardness: 3.2, preferredTool: 'pickaxe', minToolTier: 3, soundGroup: 'metal', category: 'building', texTop: TEX.GOLD_BLOCK, texSide: TEX.GOLD_BLOCK, texBottom: TEX.GOLD_BLOCK, maxStack: 64, iconColor: '#f7d236' },
  { id: BLOCK.DIAMOND_BLOCK, key: 'diamond_block', name: 'Elmas Bloğu', isBlock: true, solid: true, transparent: false, hardness: 4.2, preferredTool: 'pickaxe', minToolTier: 3, soundGroup: 'metal', category: 'building', texTop: TEX.DIAMOND_BLOCK, texSide: TEX.DIAMOND_BLOCK, texBottom: TEX.DIAMOND_BLOCK, maxStack: 64, iconColor: '#48e8e2' },
  { id: BLOCK.CRAFTING_TABLE, key: 'crafting_table', name: 'Çalışma Masası', isBlock: true, solid: true, transparent: false, hardness: 1.6, preferredTool: 'axe', soundGroup: 'wood', category: 'special', texTop: TEX.CRAFTING_TOP, texSide: TEX.CRAFTING_SIDE, texBottom: TEX.OAK_PLANKS, maxStack: 64, iconColor: '#9b6c3e', iconAccent: '#4b3421' },
  { id: BLOCK.FURNACE, key: 'furnace', name: 'Fırın', isBlock: true, solid: true, transparent: false, hardness: 2.6, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'special', texTop: TEX.FURNACE_TOP, texSide: TEX.FURNACE_FRONT, texBottom: TEX.FURNACE_TOP, maxStack: 64, iconColor: '#6d6d6d', iconAccent: '#252525' },
  { id: BLOCK.FURNACE_LIT, key: 'furnace_lit', name: 'Yanan Fırın', isBlock: true, solid: true, transparent: false, hardness: 2.6, preferredTool: 'pickaxe', minToolTier: 1, dropId: BLOCK.FURNACE, lightLevel: 13, soundGroup: 'stone', category: 'special', texTop: TEX.FURNACE_TOP, texSide: TEX.FURNACE_LIT, texBottom: TEX.FURNACE_TOP, maxStack: 64, iconColor: '#6d6d6d', iconAccent: '#ff8a1d' },
  { id: BLOCK.CHEST, key: 'chest', name: 'Sandık', isBlock: true, solid: true, transparent: false, hardness: 1.6, preferredTool: 'axe', soundGroup: 'wood', category: 'special', texTop: TEX.CHEST_TOP, texSide: TEX.CHEST_SIDE, texBottom: TEX.CHEST_TOP, maxStack: 64, iconColor: '#a67432', iconAccent: '#382510' },
  { id: BLOCK.TORCH, key: 'torch', name: 'Meşale', isBlock: true, solid: false, transparent: true, crossPlant: true, hardness: 0.1, preferredTool: 'none', lightLevel: 14, soundGroup: 'wood', category: 'special', texTop: TEX.TORCH, texSide: TEX.TORCH, texBottom: TEX.TORCH, maxStack: 64, iconColor: '#ffb536', iconAccent: '#6b4721' },
  { id: BLOCK.TNT, key: 'tnt', name: 'TNT', isBlock: true, solid: true, transparent: false, hardness: 0.3, preferredTool: 'none', soundGroup: 'grass', category: 'special', texTop: TEX.TNT_TOP, texSide: TEX.TNT_SIDE, texBottom: TEX.TNT_TOP, maxStack: 64, iconColor: '#d9352a', iconAccent: '#f2f2f2' },
  { id: BLOCK.BOOKSHELF, key: 'bookshelf', name: 'Kitaplık', isBlock: true, solid: true, transparent: false, hardness: 1.4, preferredTool: 'axe', soundGroup: 'wood', category: 'building', texTop: TEX.OAK_PLANKS, texSide: TEX.BOOKSHELF, texBottom: TEX.OAK_PLANKS, maxStack: 64, iconColor: '#8d6439', iconAccent: '#c43e3e' },
  { id: BLOCK.BRICK, key: 'brick', name: 'Tuğla', isBlock: true, solid: true, transparent: false, hardness: 2.2, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'building', texTop: TEX.BRICK, texSide: TEX.BRICK, texBottom: TEX.BRICK, maxStack: 64, iconColor: '#9c4b3c', iconAccent: '#c7bdb6' },
  { id: BLOCK.STONE_BRICKS, key: 'stone_bricks', name: 'Taş Tuğla', isBlock: true, solid: true, transparent: false, hardness: 2.2, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'building', texTop: TEX.STONE_BRICKS, texSide: TEX.STONE_BRICKS, texBottom: TEX.STONE_BRICKS, maxStack: 64, iconColor: '#7a7a7a', iconAccent: '#585858' },
  { id: BLOCK.MOSSY_COBBLE, key: 'mossy_cobble', name: 'Yosunlu Kırıktaş', isBlock: true, solid: true, transparent: false, hardness: 2.3, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'building', texTop: TEX.MOSSY_COBBLE, texSide: TEX.MOSSY_COBBLE, texBottom: TEX.MOSSY_COBBLE, maxStack: 64, iconColor: '#67785b' },
  { id: BLOCK.OBSIDIAN, key: 'obsidian', name: 'Obsidyen', isBlock: true, solid: true, transparent: false, hardness: 9.0, preferredTool: 'pickaxe', minToolTier: 4, soundGroup: 'stone', category: 'building', texTop: TEX.OBSIDIAN, texSide: TEX.OBSIDIAN, texBottom: TEX.OBSIDIAN, maxStack: 64, iconColor: '#1b1129', iconAccent: '#4c2c7a' },
  { id: BLOCK.NETHERRACK, key: 'netherrack', name: 'Nether Taşı', isBlock: true, solid: true, transparent: false, hardness: 0.9, preferredTool: 'pickaxe', minToolTier: 1, soundGroup: 'stone', category: 'building', texTop: TEX.NETHERRACK, texSide: TEX.NETHERRACK, texBottom: TEX.NETHERRACK, maxStack: 64, iconColor: '#783434' },
  { id: BLOCK.GLOWSTONE, key: 'glowstone', name: 'Işık Taşı', isBlock: true, solid: true, transparent: false, hardness: 0.6, preferredTool: 'none', lightLevel: 15, soundGroup: 'glass', category: 'special', texTop: TEX.GLOWSTONE, texSide: TEX.GLOWSTONE, texBottom: TEX.GLOWSTONE, maxStack: 64, iconColor: '#f5d477' },
  { id: BLOCK.SNOW_BLOCK, key: 'snow_block', name: 'Kar Bloğu', isBlock: true, solid: true, transparent: false, hardness: 0.45, preferredTool: 'shovel', soundGroup: 'snow', category: 'nature', texTop: TEX.SNOW, texSide: TEX.SNOW, texBottom: TEX.SNOW, maxStack: 64, iconColor: '#f0f7fa' },
  { id: BLOCK.SNOW_GRASS, key: 'snow_grass', name: 'Karlı Çimen', isBlock: true, solid: true, transparent: false, hardness: 0.75, preferredTool: 'shovel', dropId: BLOCK.DIRT, soundGroup: 'snow', category: 'nature', texTop: TEX.SNOW, texSide: TEX.SNOW_GRASS_SIDE, texBottom: TEX.DIRT, maxStack: 64, iconColor: '#edf6fa', iconAccent: '#8b623f' },
  { id: BLOCK.ICE, key: 'ice', name: 'Buz', isBlock: true, solid: true, transparent: true, hardness: 0.7, preferredTool: 'pickaxe', soundGroup: 'glass', category: 'nature', texTop: TEX.ICE, texSide: TEX.ICE, texBottom: TEX.ICE, maxStack: 64, iconColor: '#8bc4f7' },
  { id: BLOCK.CLAY, key: 'clay', name: 'Kil', isBlock: true, solid: true, transparent: false, hardness: 0.7, preferredTool: 'shovel', soundGroup: 'sand', category: 'nature', texTop: TEX.CLAY, texSide: TEX.CLAY, texBottom: TEX.CLAY, maxStack: 64, iconColor: '#9ea5b2' },
  { id: BLOCK.CACTUS, key: 'cactus', name: 'Kaktüs', isBlock: true, solid: true, transparent: false, hardness: 0.5, preferredTool: 'none', soundGroup: 'grass', category: 'nature', texTop: TEX.CACTUS_TOP, texSide: TEX.CACTUS_SIDE, texBottom: TEX.CACTUS_TOP, maxStack: 64, iconColor: '#3f7d2f' },
  { id: BLOCK.PUMPKIN, key: 'pumpkin', name: 'Balkabağı', isBlock: true, solid: true, transparent: false, hardness: 1.0, preferredTool: 'axe', soundGroup: 'wood', category: 'nature', texTop: TEX.PUMPKIN_TOP, texSide: TEX.PUMPKIN_SIDE, texBottom: TEX.PUMPKIN_TOP, maxStack: 64, iconColor: '#d97a1e' },
  { id: BLOCK.JACK_O_LANTERN, key: 'jack_o_lantern', name: 'Balkabağı Feneri', isBlock: true, solid: true, transparent: false, hardness: 1.0, preferredTool: 'axe', lightLevel: 15, soundGroup: 'wood', category: 'special', texTop: TEX.PUMPKIN_TOP, texSide: TEX.JACK_SIDE, texBottom: TEX.PUMPKIN_TOP, maxStack: 64, iconColor: '#ea8d1a', iconAccent: '#fff08a' },
  { id: BLOCK.WOOL_WHITE, key: 'wool_white', name: 'Beyaz Yün', isBlock: true, solid: true, transparent: false, hardness: 0.8, preferredTool: 'shears', soundGroup: 'wool', category: 'building', texTop: TEX.WOOL_WHITE, texSide: TEX.WOOL_WHITE, texBottom: TEX.WOOL_WHITE, maxStack: 64, iconColor: '#ececec' },
  { id: BLOCK.WOOL_RED, key: 'wool_red', name: 'Kırmızı Yün', isBlock: true, solid: true, transparent: false, hardness: 0.8, preferredTool: 'shears', soundGroup: 'wool', category: 'building', texTop: TEX.WOOL_RED, texSide: TEX.WOOL_RED, texBottom: TEX.WOOL_RED, maxStack: 64, iconColor: '#b52b27' },
  { id: BLOCK.WOOL_BLUE, key: 'wool_blue', name: 'Mavi Yün', isBlock: true, solid: true, transparent: false, hardness: 0.8, preferredTool: 'shears', soundGroup: 'wool', category: 'building', texTop: TEX.WOOL_BLUE, texSide: TEX.WOOL_BLUE, texBottom: TEX.WOOL_BLUE, maxStack: 64, iconColor: '#2c4ba8' },
  { id: BLOCK.WOOL_YELLOW, key: 'wool_yellow', name: 'Sarı Yün', isBlock: true, solid: true, transparent: false, hardness: 0.8, preferredTool: 'shears', soundGroup: 'wool', category: 'building', texTop: TEX.WOOL_YELLOW, texSide: TEX.WOOL_YELLOW, texBottom: TEX.WOOL_YELLOW, maxStack: 64, iconColor: '#e5c12c' },
  { id: BLOCK.WOOL_GREEN, key: 'wool_green', name: 'Yeşil Yün', isBlock: true, solid: true, transparent: false, hardness: 0.8, preferredTool: 'shears', soundGroup: 'wool', category: 'building', texTop: TEX.WOOL_GREEN, texSide: TEX.WOOL_GREEN, texBottom: TEX.WOOL_GREEN, maxStack: 64, iconColor: '#487d28' },
  { id: BLOCK.WOOL_BLACK, key: 'wool_black', name: 'Siyah Yün', isBlock: true, solid: true, transparent: false, hardness: 0.8, preferredTool: 'shears', soundGroup: 'wool', category: 'building', texTop: TEX.WOOL_BLACK, texSide: TEX.WOOL_BLACK, texBottom: TEX.WOOL_BLACK, maxStack: 64, iconColor: '#242529' },
  { id: BLOCK.BED, key: 'bed', name: 'Yatak', isBlock: true, solid: true, transparent: false, hardness: 0.5, preferredTool: 'none', soundGroup: 'wool', category: 'special', texTop: TEX.BED_TOP, texSide: TEX.BED_SIDE, texBottom: TEX.OAK_PLANKS, maxStack: 1, iconColor: '#c7342f', iconAccent: '#f2f2f2' },
  { id: BLOCK.DOOR_CLOSED, key: 'door_closed', name: 'Meşe Kapı', isBlock: true, solid: true, transparent: true, hardness: 1.6, preferredTool: 'axe', soundGroup: 'wood', category: 'special', texTop: TEX.OAK_PLANKS, texSide: TEX.DOOR, texBottom: TEX.OAK_PLANKS, maxStack: 64, iconColor: '#9b7444' },
  { id: BLOCK.DOOR_OPEN, key: 'door_open', name: 'Açık Kapı', isBlock: true, solid: false, transparent: true, hardness: 1.6, preferredTool: 'axe', dropId: BLOCK.DOOR_CLOSED, soundGroup: 'wood', category: 'special', texTop: TEX.OAK_PLANKS, texSide: TEX.DOOR, texBottom: TEX.OAK_PLANKS, maxStack: 64, iconColor: '#9b7444' },
  { id: BLOCK.LADDER, key: 'ladder', name: 'Merdiven', isBlock: true, solid: false, transparent: true, climbable: true, crossPlant: true, hardness: 0.4, preferredTool: 'axe', soundGroup: 'wood', category: 'special', texTop: TEX.LADDER, texSide: TEX.LADDER, texBottom: TEX.LADDER, maxStack: 64, iconColor: '#a6824e' },
  { id: BLOCK.FENCE, key: 'fence', name: 'Meşe Çit', isBlock: true, solid: true, transparent: true, hardness: 1.4, preferredTool: 'axe', soundGroup: 'wood', category: 'building', texTop: TEX.FENCE, texSide: TEX.FENCE, texBottom: TEX.FENCE, maxStack: 64, iconColor: '#b18b52' },
  { id: BLOCK.POPPY, key: 'poppy', name: 'Gelincik', isBlock: true, solid: false, transparent: true, crossPlant: true, hardness: 0.1, preferredTool: 'none', soundGroup: 'grass', category: 'nature', texTop: TEX.POPPY, texSide: TEX.POPPY, texBottom: TEX.POPPY, maxStack: 64, iconColor: '#e3302b' },
  { id: BLOCK.DANDELION, key: 'dandelion', name: 'Karahindiba', isBlock: true, solid: false, transparent: true, crossPlant: true, hardness: 0.1, preferredTool: 'none', soundGroup: 'grass', category: 'nature', texTop: TEX.DANDELION, texSide: TEX.DANDELION, texBottom: TEX.DANDELION, maxStack: 64, iconColor: '#f5dc2c' },
  { id: BLOCK.TALL_GRASS, key: 'tall_grass', name: 'Uzun Ot', isBlock: true, solid: false, transparent: true, crossPlant: true, hardness: 0.1, preferredTool: 'none', dropId: ITEM.WHEAT, dropCount: 1, soundGroup: 'grass', category: 'nature', texTop: TEX.TALL_GRASS, texSide: TEX.TALL_GRASS, texBottom: TEX.TALL_GRASS, maxStack: 64, iconColor: '#4c942c' },
  { id: BLOCK.SUGAR_CANE, key: 'sugar_cane', name: 'Şeker Kamışı', isBlock: true, solid: false, transparent: true, crossPlant: true, hardness: 0.1, preferredTool: 'none', soundGroup: 'grass', category: 'nature', texTop: TEX.SUGAR_CANE, texSide: TEX.SUGAR_CANE, texBottom: TEX.SUGAR_CANE, maxStack: 64, iconColor: '#7cc75a' },

  // --- NON-BLOCK ITEMS ---
  { id: ITEM.STICK, key: 'stick', name: 'Çubuk', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wood', category: 'special', maxStack: 64, iconColor: '#8d6636' },
  { id: ITEM.COAL, key: 'coal', name: 'Kömür', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'special', maxStack: 64, iconColor: '#2a2a2a' },
  { id: ITEM.CHARCOAL, key: 'charcoal', name: 'Odun Kömürü', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'special', maxStack: 64, iconColor: '#3a3530' },
  { id: ITEM.IRON_INGOT, key: 'iron_ingot', name: 'Demir Külçesi', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'special', maxStack: 64, iconColor: '#dedede' },
  { id: ITEM.GOLD_INGOT, key: 'gold_ingot', name: 'Altın Külçesi', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'special', maxStack: 64, iconColor: '#f7d236' },
  { id: ITEM.DIAMOND, key: 'diamond', name: 'Elmas', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'special', maxStack: 64, iconColor: '#3ee8e5' },
  { id: ITEM.EMERALD, key: 'emerald', name: 'Zümrüt', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'special', maxStack: 64, iconColor: '#22d95c' },
  { id: ITEM.REDSTONE, key: 'redstone', name: 'Kızıltaş Tozu', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'sand', category: 'special', maxStack: 64, iconColor: '#e22626' },
  { id: ITEM.LAPIS, key: 'lapis', name: 'Lapis Lazuli', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'special', maxStack: 64, iconColor: '#2b57db' },
  { id: ITEM.FLINT, key: 'flint', name: 'Çakmaktaşı', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'special', maxStack: 64, iconColor: '#3e3d42' },
  { id: ITEM.GUNPOWDER, key: 'gunpowder', name: 'Barut', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'sand', category: 'special', maxStack: 64, iconColor: '#666666' },
  { id: ITEM.STRING, key: 'string', name: 'İp', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wool', category: 'special', maxStack: 64, iconColor: '#ececec' },
  { id: ITEM.FEATHER, key: 'feather', name: 'Tüy', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wool', category: 'special', maxStack: 64, iconColor: '#f5f5f5' },
  { id: ITEM.LEATHER, key: 'leather', name: 'Deri', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wool', category: 'special', maxStack: 64, iconColor: '#9c5a2b' },
  { id: ITEM.WHEAT, key: 'wheat', name: 'Buğday', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, iconColor: '#d9b94a' },

  // Food
  { id: ITEM.APPLE, key: 'apple', name: 'Elma', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 4, foodSaturation: 2.4, iconColor: '#d92828' },
  { id: ITEM.BREAD, key: 'bread', name: 'Ekmek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 5, foodSaturation: 6, iconColor: '#c98e3a' },
  { id: ITEM.RAW_BEEF, key: 'raw_beef', name: 'Çiğ Biftek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 3, foodSaturation: 1.8, iconColor: '#c94b4b' },
  { id: ITEM.COOKED_BEEF, key: 'cooked_beef', name: 'Pişmiş Biftek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 8, foodSaturation: 12.8, iconColor: '#7a3f22' },
  { id: ITEM.RAW_PORK, key: 'raw_pork', name: 'Çiğ Et', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 3, foodSaturation: 1.8, iconColor: '#f09595' },
  { id: ITEM.COOKED_PORK, key: 'cooked_pork', name: 'Pişmiş Et', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 8, foodSaturation: 12.8, iconColor: '#c2834c' },
  { id: ITEM.RAW_CHICKEN, key: 'raw_chicken', name: 'Çiğ Tavuk', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 2, foodSaturation: 1.2, iconColor: '#f0b8a8' },
  { id: ITEM.COOKED_CHICKEN, key: 'cooked_chicken', name: 'Pişmiş Tavuk', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'grass', category: 'food_armor', maxStack: 64, foodHunger: 6, foodSaturation: 7.2, iconColor: '#b56d2c' },
  { id: ITEM.GOLDEN_APPLE, key: 'golden_apple', name: 'Altın Elma', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 64, foodHunger: 8, foodSaturation: 14, iconColor: '#f7d236' },

  // Tools: Wood
  { id: ITEM.WOOD_PICKAXE, key: 'wood_pickaxe', name: 'Tahta Kazma', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wood', category: 'tools', maxStack: 1, toolKind: 'pickaxe', toolTier: 1, toolSpeed: 2.2, attackDamage: 2, durability: 60, iconColor: '#b8945f' },
  { id: ITEM.WOOD_AXE, key: 'wood_axe', name: 'Tahta Balta', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wood', category: 'tools', maxStack: 1, toolKind: 'axe', toolTier: 1, toolSpeed: 2.2, attackDamage: 4, durability: 60, iconColor: '#b8945f' },
  { id: ITEM.WOOD_SHOVEL, key: 'wood_shovel', name: 'Tahta Kürek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wood', category: 'tools', maxStack: 1, toolKind: 'shovel', toolTier: 1, toolSpeed: 2.2, attackDamage: 2, durability: 60, iconColor: '#b8945f' },
  { id: ITEM.WOOD_SWORD, key: 'wood_sword', name: 'Tahta Kılıç', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wood', category: 'tools', maxStack: 1, toolKind: 'sword', toolTier: 1, toolSpeed: 1.5, attackDamage: 5, durability: 60, iconColor: '#b8945f' },

  // Tools: Stone
  { id: ITEM.STONE_PICKAXE, key: 'stone_pickaxe', name: 'Taş Kazma', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'tools', maxStack: 1, toolKind: 'pickaxe', toolTier: 2, toolSpeed: 4.0, attackDamage: 3, durability: 132, iconColor: '#8d8d8d' },
  { id: ITEM.STONE_AXE, key: 'stone_axe', name: 'Taş Balta', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'tools', maxStack: 1, toolKind: 'axe', toolTier: 2, toolSpeed: 4.0, attackDamage: 6, durability: 132, iconColor: '#8d8d8d' },
  { id: ITEM.STONE_SHOVEL, key: 'stone_shovel', name: 'Taş Kürek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'tools', maxStack: 1, toolKind: 'shovel', toolTier: 2, toolSpeed: 4.0, attackDamage: 3, durability: 132, iconColor: '#8d8d8d' },
  { id: ITEM.STONE_SWORD, key: 'stone_sword', name: 'Taş Kılıç', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'stone', category: 'tools', maxStack: 1, toolKind: 'sword', toolTier: 2, toolSpeed: 1.5, attackDamage: 6, durability: 132, iconColor: '#8d8d8d' },

  // Tools: Iron
  { id: ITEM.IRON_PICKAXE, key: 'iron_pickaxe', name: 'Demir Kazma', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'pickaxe', toolTier: 3, toolSpeed: 6.0, attackDamage: 4, durability: 251, iconColor: '#dcdcdc' },
  { id: ITEM.IRON_AXE, key: 'iron_axe', name: 'Demir Balta', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'axe', toolTier: 3, toolSpeed: 6.0, attackDamage: 7, durability: 251, iconColor: '#dcdcdc' },
  { id: ITEM.IRON_SHOVEL, key: 'iron_shovel', name: 'Demir Kürek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'shovel', toolTier: 3, toolSpeed: 6.0, attackDamage: 4, durability: 251, iconColor: '#dcdcdc' },
  { id: ITEM.IRON_SWORD, key: 'iron_sword', name: 'Demir Kılıç', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'sword', toolTier: 3, toolSpeed: 1.5, attackDamage: 7, durability: 251, iconColor: '#dcdcdc' },

  // Tools: Gold
  { id: ITEM.GOLD_PICKAXE, key: 'gold_pickaxe', name: 'Altın Kazma', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'pickaxe', toolTier: 2, toolSpeed: 10.0, attackDamage: 3, durability: 48, iconColor: '#f7d236' },
  { id: ITEM.GOLD_AXE, key: 'gold_axe', name: 'Altın Balta', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'axe', toolTier: 2, toolSpeed: 10.0, attackDamage: 6, durability: 48, iconColor: '#f7d236' },
  { id: ITEM.GOLD_SHOVEL, key: 'gold_shovel', name: 'Altın Kürek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'shovel', toolTier: 2, toolSpeed: 10.0, attackDamage: 3, durability: 48, iconColor: '#f7d236' },
  { id: ITEM.GOLD_SWORD, key: 'gold_sword', name: 'Altın Kılıç', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'sword', toolTier: 2, toolSpeed: 1.5, attackDamage: 6, durability: 48, iconColor: '#f7d236' },

  // Tools: Diamond
  { id: ITEM.DIAMOND_PICKAXE, key: 'diamond_pickaxe', name: 'Elmas Kazma', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'pickaxe', toolTier: 4, toolSpeed: 8.5, attackDamage: 5, durability: 1562, iconColor: '#3ee8e5' },
  { id: ITEM.DIAMOND_AXE, key: 'diamond_axe', name: 'Elmas Balta', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'axe', toolTier: 4, toolSpeed: 8.5, attackDamage: 9, durability: 1562, iconColor: '#3ee8e5' },
  { id: ITEM.DIAMOND_SHOVEL, key: 'diamond_shovel', name: 'Elmas Kürek', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'shovel', toolTier: 4, toolSpeed: 8.5, attackDamage: 5, durability: 1562, iconColor: '#3ee8e5' },
  { id: ITEM.DIAMOND_SWORD, key: 'diamond_sword', name: 'Elmas Kılıç', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'sword', toolTier: 4, toolSpeed: 1.5, attackDamage: 9, durability: 1562, iconColor: '#3ee8e5' },

  // Special tools
  { id: ITEM.FLINT_AND_STEEL, key: 'flint_and_steel', name: 'Çakmak', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 1, toolKind: 'flint', durability: 64, iconColor: '#cfd4d9', iconAccent: '#ff7a18' },
  { id: ITEM.BUCKET, key: 'bucket', name: 'Kova', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'tools', maxStack: 16, iconColor: '#c9cfd6' },
  { id: ITEM.WATER_BUCKET, key: 'water_bucket', name: 'Su Kovası', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'water', category: 'tools', maxStack: 1, iconColor: '#c9cfd6', iconAccent: '#2c76d8' },

  // Armor
  { id: ITEM.LEATHER_HELMET, key: 'leather_helmet', name: 'Deri Kask', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wool', category: 'food_armor', maxStack: 1, armorSlot: 'helmet', armorDefense: 1, durability: 55, iconColor: '#9c5a2b' },
  { id: ITEM.LEATHER_CHEST, key: 'leather_chest', name: 'Deri Göğüslük', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wool', category: 'food_armor', maxStack: 1, armorSlot: 'chestplate', armorDefense: 3, durability: 80, iconColor: '#9c5a2b' },
  { id: ITEM.LEATHER_LEGS, key: 'leather_legs', name: 'Deri Pantolon', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wool', category: 'food_armor', maxStack: 1, armorSlot: 'leggings', armorDefense: 2, durability: 75, iconColor: '#9c5a2b' },
  { id: ITEM.LEATHER_BOOTS, key: 'leather_boots', name: 'Deri Bot', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'wool', category: 'food_armor', maxStack: 1, armorSlot: 'boots', armorDefense: 1, durability: 65, iconColor: '#9c5a2b' },

  { id: ITEM.IRON_HELMET, key: 'iron_helmet', name: 'Demir Kask', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'helmet', armorDefense: 2, durability: 165, iconColor: '#dcdcdc' },
  { id: ITEM.IRON_CHEST, key: 'iron_chest', name: 'Demir Göğüslük', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'chestplate', armorDefense: 6, durability: 240, iconColor: '#dcdcdc' },
  { id: ITEM.IRON_LEGS, key: 'iron_legs', name: 'Demir Pantolon', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'leggings', armorDefense: 5, durability: 225, iconColor: '#dcdcdc' },
  { id: ITEM.IRON_BOOTS, key: 'iron_boots', name: 'Demir Bot', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'boots', armorDefense: 2, durability: 195, iconColor: '#dcdcdc' },

  { id: ITEM.DIAMOND_HELMET, key: 'diamond_helmet', name: 'Elmas Kask', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'helmet', armorDefense: 3, durability: 363, iconColor: '#3ee8e5' },
  { id: ITEM.DIAMOND_CHEST, key: 'diamond_chest', name: 'Elmas Göğüslük', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'chestplate', armorDefense: 8, durability: 528, iconColor: '#3ee8e5' },
  { id: ITEM.DIAMOND_LEGS, key: 'diamond_legs', name: 'Elmas Pantolon', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'leggings', armorDefense: 6, durability: 495, iconColor: '#3ee8e5' },
  { id: ITEM.DIAMOND_BOOTS, key: 'diamond_boots', name: 'Elmas Bot', isBlock: false, solid: false, transparent: true, hardness: 0, preferredTool: 'none', soundGroup: 'metal', category: 'food_armor', maxStack: 1, armorSlot: 'boots', armorDefense: 3, durability: 429, iconColor: '#3ee8e5' },
];

export const BLOCK_MAP = new Map<number, BlockDef>();
export const BLOCK_BY_KEY = new Map<string, BlockDef>();
export const ALL_ITEMS: BlockDef[] = DEFS.filter((d) => d.id !== BLOCK.AIR && d.id !== BLOCK.DOOR_OPEN && d.id !== BLOCK.FURNACE_LIT);

for (const d of DEFS) {
  BLOCK_MAP.set(d.id, d);
  BLOCK_BY_KEY.set(d.key, d);
}

export function getBlockDef(id: number): BlockDef {
  return BLOCK_MAP.get(id) ?? DEFS[0];
}

export function isBlockSolid(id: number): boolean {
  return getBlockDef(id).solid;
}

export function isBlockOpaque(id: number): boolean {
  const def = getBlockDef(id);
  return def.solid && !def.transparent;
}

export function isBlockLiquid(id: number): boolean {
  return Boolean(getBlockDef(id).liquid);
}

export function isBlockInteractable(id: number): boolean {
  return (
    id === BLOCK.CRAFTING_TABLE ||
    id === BLOCK.FURNACE ||
    id === BLOCK.FURNACE_LIT ||
    id === BLOCK.CHEST ||
    id === BLOCK.BED ||
    id === BLOCK.DOOR_CLOSED ||
    id === BLOCK.DOOR_OPEN ||
    id === BLOCK.TNT
  );
}

export function computeBreakDuration(blockId: number, heldItemId: number | null, creative: boolean): number {
  const block = getBlockDef(blockId);
  if (block.hardness < 0) return creative ? 0.05 : Infinity;
  if (creative) return 0.05;
  if (block.hardness <= 0.12) return 0.08;
  const tool = heldItemId ? getBlockDef(heldItemId) : null;
  let speed = 1.0;
  if (tool && tool.toolKind && tool.toolKind === block.preferredTool) {
    speed = tool.toolSpeed ?? 2.0;
  } else if (tool && tool.toolKind === 'sword' && (block.id === BLOCK.OAK_LEAVES || block.id === BLOCK.BIRCH_LEAVES || block.id === BLOCK.SPRUCE_LEAVES)) {
    speed = 3.0;
  }
  return Math.max(0.08, block.hardness / speed);
}

export function canHarvestBlock(blockId: number, heldItemId: number | null): boolean {
  const block = getBlockDef(blockId);
  if (!block.minToolTier || block.minToolTier <= 0) return true;
  const tool = heldItemId ? getBlockDef(heldItemId) : null;
  if (!tool || tool.toolKind !== block.preferredTool) return false;
  return (tool.toolTier ?? 0) >= block.minToolTier;
}

export function getBlockDrop(blockId: number, heldItemId: number | null): { id: number; count: number } | null {
  const def = getBlockDef(blockId);
  if (!canHarvestBlock(blockId, heldItemId)) return null;
  if (def.dropCount === 0) {
    // Leaves occasionally drop an apple
    if (blockId === BLOCK.OAK_LEAVES && Math.random() < 0.14) {
      return { id: ITEM.APPLE, count: 1 };
    }
    return null;
  }
  return {
    id: def.dropId ?? blockId,
    count: def.dropCount ?? 1,
  };
}

export function getItemAttackDamage(heldItemId: number | null): number {
  if (!heldItemId) return 1.5;
  return getBlockDef(heldItemId).attackDamage ?? 1.5;
}
