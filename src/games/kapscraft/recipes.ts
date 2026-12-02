import { BLOCK, ITEM, getBlockDef } from './blocks';
import type { ItemStack } from './types';

export interface CraftingRecipe {
  id: string;
  name: string;
  result: { id: number; count: number };
  shapeless?: boolean;
  /** For shaped recipes: 2D matrix (1x1 up to 3x3) where 0 = empty, -1 = any plank, -2 = any log, -3 = any wool */
  pattern?: number[][];
  /** For shapeless recipes: list of required item ids (-1 any plank, -2 any log, -3 any wool) */
  ingredients?: number[];
}

const ANY_PLANK = -1;
const ANY_LOG = -2;
const ANY_WOOL = -3;

const PLANKS = [BLOCK.OAK_PLANKS, BLOCK.BIRCH_PLANKS, BLOCK.SPRUCE_PLANKS];
const LOGS = [BLOCK.OAK_LOG, BLOCK.BIRCH_LOG, BLOCK.SPRUCE_LOG];
const WOOLS = [
  BLOCK.WOOL_WHITE,
  BLOCK.WOOL_RED,
  BLOCK.WOOL_BLUE,
  BLOCK.WOOL_YELLOW,
  BLOCK.WOOL_GREEN,
  BLOCK.WOOL_BLACK,
];

function ingredientMatches(required: number, actual: number): boolean {
  if (required === 0) return actual === 0;
  if (required === ANY_PLANK) return PLANKS.includes(actual as any);
  if (required === ANY_LOG) return LOGS.includes(actual as any);
  if (required === ANY_WOOL) return WOOLS.includes(actual as any);
  return required === actual;
}

export function resolveDisplayIngredient(req: number): number {
  if (req === ANY_PLANK) return BLOCK.OAK_PLANKS;
  if (req === ANY_LOG) return BLOCK.OAK_LOG;
  if (req === ANY_WOOL) return BLOCK.WOOL_WHITE;
  return req;
}

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  // Basic planks & sticks
  { id: 'oak_planks', name: 'Meşe Tahtası', shapeless: true, ingredients: [BLOCK.OAK_LOG], result: { id: BLOCK.OAK_PLANKS, count: 4 } },
  { id: 'birch_planks', name: 'Huş Tahtası', shapeless: true, ingredients: [BLOCK.BIRCH_LOG], result: { id: BLOCK.BIRCH_PLANKS, count: 4 } },
  { id: 'spruce_planks', name: 'Ladin Tahtası', shapeless: true, ingredients: [BLOCK.SPRUCE_LOG], result: { id: BLOCK.SPRUCE_PLANKS, count: 4 } },
  {
    id: 'sticks',
    name: 'Çubuk',
    pattern: [
      [ANY_PLANK],
      [ANY_PLANK],
    ],
    result: { id: ITEM.STICK, count: 4 },
  },
  // Core workstations
  {
    id: 'crafting_table',
    name: 'Çalışma Masası',
    pattern: [
      [ANY_PLANK, ANY_PLANK],
      [ANY_PLANK, ANY_PLANK],
    ],
    result: { id: BLOCK.CRAFTING_TABLE, count: 1 },
  },
  {
    id: 'furnace',
    name: 'Fırın',
    pattern: [
      [BLOCK.COBBLESTONE, BLOCK.COBBLESTONE, BLOCK.COBBLESTONE],
      [BLOCK.COBBLESTONE, 0, BLOCK.COBBLESTONE],
      [BLOCK.COBBLESTONE, BLOCK.COBBLESTONE, BLOCK.COBBLESTONE],
    ],
    result: { id: BLOCK.FURNACE, count: 1 },
  },
  {
    id: 'chest',
    name: 'Sandık',
    pattern: [
      [ANY_PLANK, ANY_PLANK, ANY_PLANK],
      [ANY_PLANK, 0, ANY_PLANK],
      [ANY_PLANK, ANY_PLANK, ANY_PLANK],
    ],
    result: { id: BLOCK.CHEST, count: 1 },
  },
  // Lighting & utility
  {
    id: 'torch_coal',
    name: 'Meşale (Kömür)',
    pattern: [
      [ITEM.COAL],
      [ITEM.STICK],
    ],
    result: { id: BLOCK.TORCH, count: 4 },
  },
  {
    id: 'torch_charcoal',
    name: 'Meşale (Odun Kömürü)',
    pattern: [
      [ITEM.CHARCOAL],
      [ITEM.STICK],
    ],
    result: { id: BLOCK.TORCH, count: 4 },
  },
  {
    id: 'ladder',
    name: 'Merdiven',
    pattern: [
      [ITEM.STICK, 0, ITEM.STICK],
      [ITEM.STICK, ITEM.STICK, ITEM.STICK],
      [ITEM.STICK, 0, ITEM.STICK],
    ],
    result: { id: BLOCK.LADDER, count: 3 },
  },
  {
    id: 'door',
    name: 'Meşe Kapı',
    pattern: [
      [ANY_PLANK, ANY_PLANK],
      [ANY_PLANK, ANY_PLANK],
      [ANY_PLANK, ANY_PLANK],
    ],
    result: { id: BLOCK.DOOR_CLOSED, count: 3 },
  },
  {
    id: 'fence',
    name: 'Meşe Çit',
    pattern: [
      [ANY_PLANK, ITEM.STICK, ANY_PLANK],
      [ANY_PLANK, ITEM.STICK, ANY_PLANK],
    ],
    result: { id: BLOCK.FENCE, count: 3 },
  },
  {
    id: 'bed',
    name: 'Yatak',
    pattern: [
      [ANY_WOOL, ANY_WOOL, ANY_WOOL],
      [ANY_PLANK, ANY_PLANK, ANY_PLANK],
    ],
    result: { id: BLOCK.BED, count: 1 },
  },
  {
    id: 'tnt',
    name: 'TNT',
    pattern: [
      [ITEM.GUNPOWDER, BLOCK.SAND, ITEM.GUNPOWDER],
      [BLOCK.SAND, ITEM.GUNPOWDER, BLOCK.SAND],
      [ITEM.GUNPOWDER, BLOCK.SAND, ITEM.GUNPOWDER],
    ],
    result: { id: BLOCK.TNT, count: 1 },
  },
  {
    id: 'jack_o_lantern',
    name: 'Balkabağı Feneri',
    pattern: [
      [BLOCK.PUMPKIN],
      [BLOCK.TORCH],
    ],
    result: { id: BLOCK.JACK_O_LANTERN, count: 1 },
  },
  {
    id: 'flint_and_steel',
    name: 'Çakmak',
    shapeless: true,
    ingredients: [ITEM.IRON_INGOT, ITEM.FLINT],
    result: { id: ITEM.FLINT_AND_STEEL, count: 1 },
  },
  {
    id: 'bucket',
    name: 'Kova',
    pattern: [
      [ITEM.IRON_INGOT, 0, ITEM.IRON_INGOT],
      [0, ITEM.IRON_INGOT, 0],
    ],
    result: { id: ITEM.BUCKET, count: 1 },
  },
  // Building blocks
  {
    id: 'stone_bricks',
    name: 'Taş Tuğla',
    pattern: [
      [BLOCK.STONE, BLOCK.STONE],
      [BLOCK.STONE, BLOCK.STONE],
    ],
    result: { id: BLOCK.STONE_BRICKS, count: 4 },
  },
  {
    id: 'sandstone',
    name: 'Kumtaşı',
    pattern: [
      [BLOCK.SAND, BLOCK.SAND],
      [BLOCK.SAND, BLOCK.SAND],
    ],
    result: { id: BLOCK.SANDSTONE, count: 1 },
  },
  {
    id: 'bookshelf',
    name: 'Kitaplık',
    pattern: [
      [ANY_PLANK, ANY_PLANK, ANY_PLANK],
      [BLOCK.SUGAR_CANE, BLOCK.SUGAR_CANE, BLOCK.SUGAR_CANE],
      [ANY_PLANK, ANY_PLANK, ANY_PLANK],
    ],
    result: { id: BLOCK.BOOKSHELF, count: 1 },
  },
  // Ore storage blocks + reverse
  {
    id: 'coal_block',
    name: 'Kömür Bloğu',
    pattern: [
      [ITEM.COAL, ITEM.COAL, ITEM.COAL],
      [ITEM.COAL, ITEM.COAL, ITEM.COAL],
      [ITEM.COAL, ITEM.COAL, ITEM.COAL],
    ],
    result: { id: BLOCK.COAL_BLOCK, count: 1 },
  },
  {
    id: 'iron_block',
    name: 'Demir Bloğu',
    pattern: [
      [ITEM.IRON_INGOT, ITEM.IRON_INGOT, ITEM.IRON_INGOT],
      [ITEM.IRON_INGOT, ITEM.IRON_INGOT, ITEM.IRON_INGOT],
      [ITEM.IRON_INGOT, ITEM.IRON_INGOT, ITEM.IRON_INGOT],
    ],
    result: { id: BLOCK.IRON_BLOCK, count: 1 },
  },
  {
    id: 'gold_block',
    name: 'Altın Bloğu',
    pattern: [
      [ITEM.GOLD_INGOT, ITEM.GOLD_INGOT, ITEM.GOLD_INGOT],
      [ITEM.GOLD_INGOT, ITEM.GOLD_INGOT, ITEM.GOLD_INGOT],
      [ITEM.GOLD_INGOT, ITEM.GOLD_INGOT, ITEM.GOLD_INGOT],
    ],
    result: { id: BLOCK.GOLD_BLOCK, count: 1 },
  },
  {
    id: 'diamond_block',
    name: 'Elmas Bloğu',
    pattern: [
      [ITEM.DIAMOND, ITEM.DIAMOND, ITEM.DIAMOND],
      [ITEM.DIAMOND, ITEM.DIAMOND, ITEM.DIAMOND],
      [ITEM.DIAMOND, ITEM.DIAMOND, ITEM.DIAMOND],
    ],
    result: { id: BLOCK.DIAMOND_BLOCK, count: 1 },
  },
  { id: 'un_coal_block', name: 'Kömür (Bloktan)', shapeless: true, ingredients: [BLOCK.COAL_BLOCK], result: { id: ITEM.COAL, count: 9 } },
  { id: 'un_iron_block', name: 'Demir Külçesi (Bloktan)', shapeless: true, ingredients: [BLOCK.IRON_BLOCK], result: { id: ITEM.IRON_INGOT, count: 9 } },
  { id: 'un_gold_block', name: 'Altın Külçesi (Bloktan)', shapeless: true, ingredients: [BLOCK.GOLD_BLOCK], result: { id: ITEM.GOLD_INGOT, count: 9 } },
  { id: 'un_diamond_block', name: 'Elmas (Bloktan)', shapeless: true, ingredients: [BLOCK.DIAMOND_BLOCK], result: { id: ITEM.DIAMOND, count: 9 } },

  // Food
  {
    id: 'bread',
    name: 'Ekmek',
    pattern: [[ITEM.WHEAT, ITEM.WHEAT, ITEM.WHEAT]],
    result: { id: ITEM.BREAD, count: 1 },
  },
  {
    id: 'golden_apple',
    name: 'Altın Elma',
    pattern: [
      [ITEM.GOLD_INGOT, ITEM.GOLD_INGOT, ITEM.GOLD_INGOT],
      [ITEM.GOLD_INGOT, ITEM.APPLE, ITEM.GOLD_INGOT],
      [ITEM.GOLD_INGOT, ITEM.GOLD_INGOT, ITEM.GOLD_INGOT],
    ],
    result: { id: ITEM.GOLDEN_APPLE, count: 1 },
  },

  // --- TOOLS (WOOD / STONE / IRON / GOLD / DIAMOND) ---
  ...buildToolSet('wood', ANY_PLANK, ITEM.WOOD_PICKAXE, ITEM.WOOD_AXE, ITEM.WOOD_SHOVEL, ITEM.WOOD_SWORD),
  ...buildToolSet('stone', BLOCK.COBBLESTONE, ITEM.STONE_PICKAXE, ITEM.STONE_AXE, ITEM.STONE_SHOVEL, ITEM.STONE_SWORD),
  ...buildToolSet('iron', ITEM.IRON_INGOT, ITEM.IRON_PICKAXE, ITEM.IRON_AXE, ITEM.IRON_SHOVEL, ITEM.IRON_SWORD),
  ...buildToolSet('gold', ITEM.GOLD_INGOT, ITEM.GOLD_PICKAXE, ITEM.GOLD_AXE, ITEM.GOLD_SHOVEL, ITEM.GOLD_SWORD),
  ...buildToolSet('diamond', ITEM.DIAMOND, ITEM.DIAMOND_PICKAXE, ITEM.DIAMOND_AXE, ITEM.DIAMOND_SHOVEL, ITEM.DIAMOND_SWORD),

  // --- ARMOR SETS ---
  ...buildArmorSet('leather', ITEM.LEATHER, ITEM.LEATHER_HELMET, ITEM.LEATHER_CHEST, ITEM.LEATHER_LEGS, ITEM.LEATHER_BOOTS),
  ...buildArmorSet('iron', ITEM.IRON_INGOT, ITEM.IRON_HELMET, ITEM.IRON_CHEST, ITEM.IRON_LEGS, ITEM.IRON_BOOTS),
  ...buildArmorSet('diamond', ITEM.DIAMOND, ITEM.DIAMOND_HELMET, ITEM.DIAMOND_CHEST, ITEM.DIAMOND_LEGS, ITEM.DIAMOND_BOOTS),
];

function buildToolSet(
  prefix: string,
  mat: number,
  pick: number,
  axe: number,
  shovel: number,
  sword: number
): CraftingRecipe[] {
  return [
    {
      id: `${prefix}_pickaxe`,
      name: getBlockDef(pick).name,
      pattern: [
        [mat, mat, mat],
        [0, ITEM.STICK, 0],
        [0, ITEM.STICK, 0],
      ],
      result: { id: pick, count: 1 },
    },
    {
      id: `${prefix}_axe`,
      name: getBlockDef(axe).name,
      pattern: [
        [mat, mat],
        [mat, ITEM.STICK],
        [0, ITEM.STICK],
      ],
      result: { id: axe, count: 1 },
    },
    {
      id: `${prefix}_shovel`,
      name: getBlockDef(shovel).name,
      pattern: [
        [mat],
        [ITEM.STICK],
        [ITEM.STICK],
      ],
      result: { id: shovel, count: 1 },
    },
    {
      id: `${prefix}_sword`,
      name: getBlockDef(sword).name,
      pattern: [
        [mat],
        [mat],
        [ITEM.STICK],
      ],
      result: { id: sword, count: 1 },
    },
  ];
}

function buildArmorSet(
  prefix: string,
  mat: number,
  helmet: number,
  chest: number,
  legs: number,
  boots: number
): CraftingRecipe[] {
  return [
    {
      id: `${prefix}_helmet`,
      name: getBlockDef(helmet).name,
      pattern: [
        [mat, mat, mat],
        [mat, 0, mat],
      ],
      result: { id: helmet, count: 1 },
    },
    {
      id: `${prefix}_chest`,
      name: getBlockDef(chest).name,
      pattern: [
        [mat, 0, mat],
        [mat, mat, mat],
        [mat, mat, mat],
      ],
      result: { id: chest, count: 1 },
    },
    {
      id: `${prefix}_legs`,
      name: getBlockDef(legs).name,
      pattern: [
        [mat, mat, mat],
        [mat, 0, mat],
        [mat, 0, mat],
      ],
      result: { id: legs, count: 1 },
    },
    {
      id: `${prefix}_boots`,
      name: getBlockDef(boots).name,
      pattern: [
        [mat, 0, mat],
        [mat, 0, mat],
      ],
      result: { id: boots, count: 1 },
    },
  ];
}

/**
 * Matches a 2x2 or 3x3 grid of ItemStacks against all crafting recipes.
 */
export function matchCraftingGrid(
  grid: (ItemStack | null)[],
  gridSize: 2 | 3
): CraftingRecipe | null {
  const present: number[] = [];
  let minR: number = gridSize;
  let maxR = -1;
  let minC: number = gridSize;
  let maxC = -1;

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const slot = grid[r * gridSize + c];
      if (slot && slot.count > 0) {
        present.push(slot.id);
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  if (present.length === 0) return null;

  const h = maxR - minR + 1;
  const w = maxC - minC + 1;

  for (const recipe of CRAFTING_RECIPES) {
    if (recipe.shapeless && recipe.ingredients) {
      if (present.length !== recipe.ingredients.length) continue;
      const used = new Array(present.length).fill(false);
      let ok = true;
      for (const req of recipe.ingredients) {
        const idx = present.findIndex((id, i) => !used[i] && ingredientMatches(req, id));
        if (idx === -1) {
          ok = false;
          break;
        }
        used[idx] = true;
      }
      if (ok) return recipe;
    } else if (recipe.pattern) {
      const ph = recipe.pattern.length;
      const pw = recipe.pattern[0].length;
      if (ph !== h || pw !== w) continue;

      let directMatch = true;
      let mirrorMatch = true;
      for (let r = 0; r < ph; r++) {
        for (let c = 0; c < pw; c++) {
          const actual = grid[(minR + r) * gridSize + (minC + c)]?.id ?? 0;
          if (!ingredientMatches(recipe.pattern[r][c], actual)) directMatch = false;
          if (!ingredientMatches(recipe.pattern[r][pw - 1 - c], actual)) mirrorMatch = false;
        }
      }
      if (directMatch || mirrorMatch) return recipe;
    }
  }
  return null;
}

// --- FURNACE SMELTING & FUEL ---
export const SMELT_MAP: Record<number, number> = {
  [BLOCK.IRON_ORE]: ITEM.IRON_INGOT,
  [BLOCK.GOLD_ORE]: ITEM.GOLD_INGOT,
  [BLOCK.SAND]: BLOCK.GLASS,
  [BLOCK.COBBLESTONE]: BLOCK.STONE,
  [BLOCK.CLAY]: BLOCK.BRICK,
  [BLOCK.OAK_LOG]: ITEM.CHARCOAL,
  [BLOCK.BIRCH_LOG]: ITEM.CHARCOAL,
  [BLOCK.SPRUCE_LOG]: ITEM.CHARCOAL,
  [ITEM.RAW_BEEF]: ITEM.COOKED_BEEF,
  [ITEM.RAW_PORK]: ITEM.COOKED_PORK,
  [ITEM.RAW_CHICKEN]: ITEM.COOKED_CHICKEN,
};

export const FUEL_BURN_SECONDS: Record<number, number> = {
  [ITEM.COAL]: 40,
  [ITEM.CHARCOAL]: 40,
  [BLOCK.COAL_BLOCK]: 360,
  [BLOCK.OAK_PLANKS]: 12,
  [BLOCK.BIRCH_PLANKS]: 12,
  [BLOCK.SPRUCE_PLANKS]: 12,
  [BLOCK.OAK_LOG]: 15,
  [BLOCK.BIRCH_LOG]: 15,
  [BLOCK.SPRUCE_LOG]: 15,
  [ITEM.STICK]: 5,
  [BLOCK.CRAFTING_TABLE]: 15,
  [BLOCK.CHEST]: 15,
};

export function getSmeltResult(inputId: number): number | null {
  return SMELT_MAP[inputId] ?? null;
}

export function getFuelBurnTime(fuelId: number): number {
  return FUEL_BURN_SECONDS[fuelId] ?? 0;
}

/**
 * Adds items into a 36-slot inventory (hotbar 0..8 first, then 9..35).
 * Returns remaining count that couldn't fit.
 */
export function addItemToInventory(
  inv: (ItemStack | null)[],
  itemId: number,
  count: number
): number {
  const def = getBlockDef(itemId);
  let remaining = count;

  // Stack onto existing matching slots first
  if (def.maxStack > 1) {
    for (let i = 0; i < inv.length && remaining > 0; i++) {
      const slot = inv[i];
      if (slot && slot.id === itemId && slot.count < def.maxStack) {
        const space = def.maxStack - slot.count;
        const add = Math.min(space, remaining);
        slot.count += add;
        remaining -= add;
      }
    }
  }

  // Fill empty slots
  for (let i = 0; i < inv.length && remaining > 0; i++) {
    if (!inv[i]) {
      const add = Math.min(def.maxStack, remaining);
      inv[i] = {
        id: itemId,
        count: add,
        durability: def.durability,
      };
      remaining -= add;
    }
  }
  return remaining;
}

export function countItemInInventory(inv: (ItemStack | null)[], itemId: number): number {
  let total = 0;
  for (const s of inv) {
    if (!s) continue;
    if (ingredientMatches(itemId, s.id)) total += s.count;
  }
  return total;
}

export function consumeRecipeFromInventory(
  inv: (ItemStack | null)[],
  recipe: CraftingRecipe
): boolean {
  // Build required counts
  const reqs: number[] = [];
  if (recipe.shapeless && recipe.ingredients) {
    reqs.push(...recipe.ingredients);
  } else if (recipe.pattern) {
    for (const row of recipe.pattern) {
      for (const cell of row) {
        if (cell !== 0) reqs.push(cell);
      }
    }
  }

  // Dry-run check on cloned counts
  const copy = inv.map((s) => (s ? { ...s } : null));
  for (const req of reqs) {
    let found = false;
    for (let i = 0; i < copy.length; i++) {
      const slot = copy[i];
      if (slot && slot.count > 0 && ingredientMatches(req, slot.id)) {
        slot.count -= 1;
        if (slot.count <= 0) copy[i] = null;
        found = true;
        break;
      }
    }
    if (!found) return false;
  }

  // Commit changes
  for (let i = 0; i < inv.length; i++) {
    inv[i] = copy[i];
  }
  addItemToInventory(inv, recipe.result.id, recipe.result.count);
  return true;
}

export function canQuickCraftRecipe(inv: (ItemStack | null)[], recipe: CraftingRecipe): boolean {
  const reqs: number[] = [];
  if (recipe.shapeless && recipe.ingredients) {
    reqs.push(...recipe.ingredients);
  } else if (recipe.pattern) {
    for (const row of recipe.pattern) {
      for (const cell of row) {
        if (cell !== 0) reqs.push(cell);
      }
    }
  }
  const copy = inv.map((s) => (s ? { ...s } : null));
  for (const req of reqs) {
    let found = false;
    for (let i = 0; i < copy.length; i++) {
      const slot = copy[i];
      if (slot && slot.count > 0 && ingredientMatches(req, slot.id)) {
        slot.count -= 1;
        if (slot.count <= 0) copy[i] = null;
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}
