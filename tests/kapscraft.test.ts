import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, ITEM } from '../src/games/kapscraft/blocks';
import {
  CRAFTING_RECIPES,
  addItemToInventory,
  canQuickCraftRecipe,
  consumeRecipeFromInventory,
  getFuelBurnTime,
  getSmeltResult,
  matchCraftingGrid,
} from '../src/games/kapscraft/recipes';
import {
  findSafeSpawn,
  generateChunkData,
  hashSeedString,
  voxelIndex,
} from '../src/games/kapscraft/worldGen';
import {
  collidesAt,
  raycastVoxel,
  stepPlayerPhysics,
  type PlayerBodyState,
} from '../src/games/kapscraft/physics';
import { buildChunkMeshData } from '../src/games/kapscraft/mesher';
import { parseMinecraftCommand } from '../src/games/kapscraft/commands';
import { KapsCraftServerManager } from '../src/server/kapscraftServer';
import { CHUNK_SIZE, WORLD_HEIGHT, type ItemStack, type WorldType } from '../src/games/kapscraft/types';

test('world generation is deterministic across seeds and all 5 world types', () => {
  const seedA = hashSeedString('KapsCraft2026');
  const seedB = hashSeedString('KapsCraft2026');
  const seedC = hashSeedString('DifferentSeed99');
  assert.equal(seedA, seedB);
  assert.notEqual(seedA, seedC);

  const worldTypes: WorldType[] = ['default', 'superflat', 'large_biomes', 'amplified', 'sky_islands'];
  for (const wt of worldTypes) {
    const c1 = generateChunkData(0, 0, seedA, wt, true).blocks;
    const c2 = generateChunkData(0, 0, seedB, wt, true).blocks;
    assert.equal(c1.length, CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
    assert.deepEqual(c1, c2, `Chunk generation must be deterministic for ${wt}`);

    if (wt !== 'sky_islands') {
      assert.equal(c1[voxelIndex(0, 0, 0)], BLOCK.BEDROCK, `${wt} must have bedrock at y=0`);
    }

    const spawn = findSafeSpawn(seedA, wt);
    assert.ok(Number.isFinite(spawn.x) && Number.isFinite(spawn.y) && Number.isFinite(spawn.z));
    assert.ok(spawn.y >= 1 && spawn.y < WORLD_HEIGHT, `Spawn Y valid for ${wt}`);
  }

  // Superflat layer validation
  const flat = generateChunkData(0, 0, seedA, 'superflat', false).blocks;
  assert.equal(flat[voxelIndex(4, 16, 4)], BLOCK.GRASS);
  assert.equal(flat[voxelIndex(4, 17, 4)], BLOCK.AIR);
});

test('chunk face-culling mesher separates opaque/cutout/transparent passes and skips unloaded chunk borders', () => {
  // Build a simple 3x3x3 solid stone cube inside chunk (0,0) plus 1 water block and 1 leaf/flower block on top
  const getBlock = (x: number, y: number, z: number): number => {
    if (x >= 4 && x <= 6 && y >= 10 && y <= 12 && z >= 4 && z <= 6) return BLOCK.STONE;
    if (x === 5 && y === 13 && z === 5) return BLOCK.WATER;
    if (x === 4 && y === 13 && z === 4) return BLOCK.OAK_LEAVES;
    if (x === 6 && y === 13 && z === 6) return BLOCK.POPPY;
    return BLOCK.AIR;
  };

  const buffers = buildChunkMeshData(0, 0, getBlock);
  // A 3x3x3 solid cube has 6 faces * 9 quads = 54 visible quads -> 54 * 4 = 216 vertices, 54 * 6 = 324 indices
  // Water, leaves, and poppy are all non-opaque, so stone underneath STILL emits its top face!
  assert.equal(buffers.opaque.positions.length / 3, 54 * 4);
  assert.equal(buffers.opaque.indices.length, 54 * 6);
  assert.ok(buffers.cutout.positions.length > 0, 'Leaves and cross-plants should go to cutout pass');
  assert.ok(buffers.transparent.positions.length > 0, 'Water block should generate transparent vertices');
  assert.equal(buffers.opaque.colors.length, buffers.opaque.positions.length);

  // Border block at x=0 should NOT emit its -X face when neighbor chunk (-1, 0) is unloaded
  const borderBlock = (x: number, y: number, z: number): number =>
    x === 0 && y === 10 && z === 4 ? BLOCK.STONE : BLOCK.AIR;
  const loadedAll = buildChunkMeshData(0, 0, borderBlock, () => true);
  const unloadedLeft = buildChunkMeshData(0, 0, borderBlock, (wx) => wx >= 0);
  assert.equal(loadedAll.opaque.indices.length, 6 * 6, 'Isolated block has 6 faces when neighbors loaded');
  assert.equal(unloadedLeft.opaque.indices.length, 5 * 6, 'Unloaded neighbor chunk face must be culled');
});

test('crafting 2x2 and 3x3 recipes, inventory quick-craft, and furnace smelting work accurately', () => {
  // 2x2 shapeless Oak Log -> 4 Oak Planks
  const grid2x2Planks: (ItemStack | null)[] = [{ id: BLOCK.OAK_LOG, count: 1 }, null, null, null];
  const planksRecipe = matchCraftingGrid(grid2x2Planks, 2);
  assert.ok(planksRecipe);
  assert.equal(planksRecipe.result.id, BLOCK.OAK_PLANKS);
  assert.equal(planksRecipe.result.count, 4);

  // 2x2 shaped Crafting Table (4 planks)
  const grid2x2Table: (ItemStack | null)[] = [
    { id: BLOCK.OAK_PLANKS, count: 1 },
    { id: BLOCK.BIRCH_PLANKS, count: 1 },
    { id: BLOCK.SPRUCE_PLANKS, count: 1 },
    { id: BLOCK.OAK_PLANKS, count: 1 },
  ];
  const tableRecipe = matchCraftingGrid(grid2x2Table, 2);
  assert.ok(tableRecipe);
  assert.equal(tableRecipe.result.id, BLOCK.CRAFTING_TABLE);

  // 3x3 shaped Diamond Pickaxe
  const grid3x3Pick: (ItemStack | null)[] = [
    { id: ITEM.DIAMOND, count: 1 }, { id: ITEM.DIAMOND, count: 1 }, { id: ITEM.DIAMOND, count: 1 },
    null, { id: ITEM.STICK, count: 1 }, null,
    null, { id: ITEM.STICK, count: 1 }, null,
  ];
  const pickRecipe = matchCraftingGrid(grid3x3Pick, 3);
  assert.ok(pickRecipe);
  assert.equal(pickRecipe.result.id, ITEM.DIAMOND_PICKAXE);

  // Quick craft & inventory stacking
  const inv: (ItemStack | null)[] = new Array(36).fill(null);
  addItemToInventory(inv, BLOCK.OAK_LOG, 2);
  const logToPlanks = CRAFTING_RECIPES.find((r) => r.id === 'oak_planks')!;
  assert.equal(canQuickCraftRecipe(inv, logToPlanks), true);
  assert.equal(consumeRecipeFromInventory(inv, logToPlanks), true);
  assert.equal(inv[0]?.count, 1); // 1 oak log remaining
  assert.equal(inv[1]?.id, BLOCK.OAK_PLANKS);
  assert.equal(inv[1]?.count, 4);

  // Furnace smelting & fuel
  assert.equal(getSmeltResult(BLOCK.IRON_ORE), ITEM.IRON_INGOT);
  assert.equal(getSmeltResult(BLOCK.SAND), BLOCK.GLASS);
  assert.equal(getSmeltResult(ITEM.RAW_BEEF), ITEM.COOKED_BEEF);
  assert.equal(getSmeltResult(BLOCK.BEDROCK), null);
  assert.ok(getFuelBurnTime(ITEM.COAL) > getFuelBurnTime(BLOCK.OAK_PLANKS));
});

test('AABB voxel physics handles gravity, floor collision, walls, jumping, sneak ledge guard, and DDA raycast', () => {
  // Floor at y=10 for x in [-5..5], z in [-5..5], plus a wall at z=-3
  const getBlock = (x: number, y: number, z: number): number => {
    if (y === 10 && x >= -5 && x <= 5 && z >= -5 && z <= 5) return BLOCK.STONE;
    if (z === -3 && y >= 11 && y <= 14 && x >= -5 && x <= 5) return BLOCK.COBBLESTONE;
    return BLOCK.AIR;
  };

  const body: PlayerBodyState = {
    x: 0.5,
    y: 12.0,
    z: 0.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0, // facing -Z
    pitch: 0,
    onGround: false,
    inWater: false,
    inLava: false,
    onLadder: false,
    flying: false,
    sneaking: false,
    sprinting: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    fallStartY: 12.0,
    wasInAir: false,
  };

  const idle = { forward: 0, strafe: 0, jumpHeld: false, jumpJustPressed: false, sneakHeld: false, sprintHeld: false };
  for (let i = 0; i < 40; i++) {
    stepPlayerPhysics(body, idle, 1 / 60, getBlock);
  }
  assert.equal(body.onGround, true, 'Player should land firmly on floor at y=11');
  assert.ok(Math.abs(body.y - 11) < 0.02);
  assert.equal(collidesAt(body.x, body.y, body.z, getBlock), false);

  // Walk forward into the wall at z=-3 -> cannot penetrate past z=-2 + PLAYER_HALF_WIDTH
  for (let i = 0; i < 120; i++) {
    stepPlayerPhysics(body, { ...idle, forward: 1 }, 1 / 60, getBlock);
  }
  assert.ok(body.z >= -2.01, `Wall collision must stop player before z=-2 (got ${body.z})`);

  // Jump test
  stepPlayerPhysics(body, { ...idle, jumpHeld: true, jumpJustPressed: true }, 1 / 60, getBlock);
  assert.ok(body.vy > 0, 'Jumping from ground must impart positive upward velocity');

  // Sneak ledge protection: place player near +X edge of platform (x=5.6) and try sneaking +X
  body.x = 5.5;
  body.y = 11.0;
  body.z = 0.5;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  body.onGround = true;
  for (let i = 0; i < 60; i++) {
    stepPlayerPhysics(body, { ...idle, strafe: 1, sneakHeld: true }, 1 / 60, getBlock);
  }
  assert.ok(body.x <= 6.35 && body.onGround, `Sneak edge guard should prevent walking off ledge (x=${body.x})`);

  // Exact DDA voxel raycast hitting wall at z=-3 from (0.5, 12.6, 0.5) looking along -Z
  const hit = raycastVoxel(0.5, 12.6, 0.5, 0, 0, -1, 6, getBlock);
  assert.ok(hit, 'Raycast must hit cobblestone wall');
  assert.equal(hit.z, -3);
  assert.equal(hit.nz, 1, 'Face normal should point back toward player (+Z)');
  assert.equal(hit.blockId, BLOCK.COBBLESTONE);
});

test('slash command parser enforces cheats flag and parses core Minecraft commands', () => {
  assert.equal(parseMinecraftCommand('/time set night', false).ok, false);
  assert.equal(parseMinecraftCommand('/seed', false).ok, true);

  const timeRes = parseMinecraftCommand('/time set night', true);
  assert.equal(timeRes.ok, true);
  assert.deepEqual(timeRes.action, { type: 'time', value: 14000 });

  const gmRes = parseMinecraftCommand('/gamemode c', true);
  assert.equal(gmRes.ok, true);
  assert.deepEqual(gmRes.action, { type: 'gamemode', mode: 'creative' });

  const tpRes = parseMinecraftCommand('/tp 12 30 -8', true);
  assert.equal(tpRes.ok, true);
  assert.deepEqual(tpRes.action, { type: 'tp', x: 12, y: 30, z: -8 });

  const giveRes = parseMinecraftCommand('/give diamond 16', true);
  assert.equal(giveRes.ok, true);
  assert.deepEqual(giveRes.action, { type: 'give', itemId: ITEM.DIAMOND, count: 16 });
});

test('multiplayer KapsCraftServerManager handles room lifecycle and persistent block edits', () => {
  const emitted: { event: string; payload: any }[] = [];
  const fakeIo: any = {
    emit: (event: string, payload: any) => emitted.push({ event, payload }),
    to: () => ({ emit: (event: string, payload: any) => emitted.push({ event, payload }) }),
  };

  const manager = new KapsCraftServerManager(fakeIo, null);
  const host = { id: 1, username: 'emirgan', color: '#22c55e' };
  const room = manager.createRoom(host, {
    name: 'Kaps Survival SMP',
    seed: 'smp2026',
    worldType: 'default',
    gameMode: 'survival',
    difficulty: 'normal',
    maxPlayers: 8,
    isPublic: true,
  });

  assert.equal(room.name, 'Kaps Survival SMP');
  assert.equal(manager.getRoomSummaries().length, 1);

  const fakeSocket: any = {
    id: 'sock_1',
    join: () => {},
    leave: () => {},
    to: () => ({ emit: () => {} }),
  };

  const joinRes = manager.joinRoom(fakeSocket, host, room.roomCode);
  assert.equal(joinRes.ok, true);
  assert.equal(room.players.size, 1);
  assert.equal(manager.getUnifiedTables().length, 1);
  assert.equal(manager.getUnifiedTables()[0].gameType, 'kapscraft');

  const edited = manager.applyBlockEdit(room.roomCode, 10, 20, -4, BLOCK.DIAMOND_BLOCK, host.id);
  assert.equal(edited, true);
  assert.equal(room.blockEdits.get('10,20,-4'), BLOCK.DIAMOND_BLOCK);

  manager.handleDisconnect(fakeSocket);
  assert.equal(room.players.size, 0);
});
