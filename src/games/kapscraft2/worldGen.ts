import { BLOCK, isBlockSolid } from './blocks';
import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT, type BiomeType, type WorldType } from './types';

export function hashSeedString(seed: string): number {
  const trimmed = String(seed || '').trim();
  if (/^-?\d+$/.test(trimmed)) {
    return (parseInt(trimmed, 10) >>> 0) || 1337;
  }
  let h = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    h ^= trimmed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1337;
}

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function hash3D(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) ^
    Math.imul(iy, 1274126177) ^
    Math.imul(iz, 668265263) ^
    Math.imul(seed, 2246822519);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 3266489917) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);

  const v00 = hash2D(ix, iz, seed);
  const v10 = hash2D(ix + 1, iz, seed);
  const v01 = hash2D(ix, iz + 1, seed);
  const v11 = hash2D(ix + 1, iz + 1, seed);

  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fz;
}

function valueNoise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const fz = smoothstep(z - iz);

  const c000 = hash3D(ix, iy, iz, seed);
  const c100 = hash3D(ix + 1, iy, iz, seed);
  const c010 = hash3D(ix, iy + 1, iz, seed);
  const c110 = hash3D(ix + 1, iy + 1, iz, seed);
  const c001 = hash3D(ix, iy, iz + 1, seed);
  const c101 = hash3D(ix + 1, iy, iz + 1, seed);
  const c011 = hash3D(ix, iy + 1, iz + 1, seed);
  const c111 = hash3D(ix + 1, iy + 1, iz + 1, seed);

  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;

  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

export function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += valueNoise2D(x * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return val / norm;
}

export function getBiomeAt(wx: number, wz: number, seed: number, worldType: WorldType): BiomeType {
  if (worldType === 'superflat') return 'plains';
  const scale = worldType === 'large_biomes' ? 0.0045 : 0.011;
  const temp = fbm2D(wx * scale + 100, wz * scale - 50, seed + 17, 3);
  const moist = fbm2D(wx * scale - 200, wz * scale + 150, seed + 53, 3);
  const elev = fbm2D(wx * (scale * 1.4), wz * (scale * 1.4), seed + 91, 3);

  // Keep spawn area welcoming (plains / forest)
  const distFromOrigin = Math.hypot(wx, wz);
  if (distFromOrigin < 22 && worldType !== 'sky_islands') {
    return elev > 0.65 ? 'forest' : 'plains';
  }

  if (worldType !== 'sky_islands' && elev < 0.30) return 'ocean';
  if (elev > 0.68) return 'mountains';
  if (temp > 0.63 && moist < 0.48) return 'desert';
  if (temp < 0.36) return 'taiga';
  if (moist > 0.58) return temp > 0.52 ? 'birch_forest' : 'forest';
  return 'plains';
}

export function getTerrainHeightAt(wx: number, wz: number, seed: number, worldType: WorldType): number {
  if (worldType === 'superflat') return 16;

  const biome = getBiomeAt(wx, wz, seed, worldType);
  const scale = worldType === 'large_biomes' ? 0.012 : 0.022;
  const n1 = fbm2D(wx * scale, wz * scale, seed, 4);
  const detail = fbm2D(wx * 0.065, wz * 0.065, seed + 307, 2);

  if (worldType === 'sky_islands') {
    const islandNoise = fbm2D(wx * 0.028, wz * 0.028, seed + 701, 3);
    const spawnBonus = Math.max(0, 1 - Math.hypot(wx, wz) / 22) * 0.45;
    if (islandNoise + spawnBonus < 0.48) return 0; // void gap between floating islands
    return Math.floor(24 + (islandNoise + spawnBonus - 0.48) * 28 + detail * 4);
  }

  let base = 20 + (n1 - 0.48) * 18 + (detail - 0.5) * 3;
  if (biome === 'ocean') {
    base = 10 + n1 * 9;
  } else if (biome === 'desert') {
    base = 20 + (n1 - 0.45) * 10 + detail * 2;
  } else if (biome === 'mountains') {
    base = 24 + Math.pow(Math.max(0, n1 - 0.3), 1.45) * 44 + detail * 5;
  } else if (biome === 'taiga') {
    base = 21 + (n1 - 0.45) * 15 + detail * 3;
  }

  if (worldType === 'amplified') {
    base = 18 + (base - 18) * 1.65;
  }

  return Math.max(4, Math.min(WORLD_HEIGHT - 10, Math.floor(base)));
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function blockKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

export function voxelIndex(lx: number, y: number, lz: number): number {
  return (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
}

export interface GeneratedChunk {
  cx: number;
  cz: number;
  blocks: Uint8Array;
}

export function generateChunkData(
  cx: number,
  cz: number,
  seed: number,
  worldType: WorldType,
  structures: boolean
): GeneratedChunk {
  const blocks = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;

  // 1. Base terrain, ores, caves, water
  const heightMap = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
  const biomeMap: BiomeType[] = new Array(CHUNK_SIZE * CHUNK_SIZE);

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = startX + lx;
      const wz = startZ + lz;
      const biome = getBiomeAt(wx, wz, seed, worldType);
      const h = getTerrainHeightAt(wx, wz, seed, worldType);
      heightMap[lz * CHUNK_SIZE + lx] = h;
      biomeMap[lz * CHUNK_SIZE + lx] = biome;

      if (worldType === 'sky_islands' && h === 0) {
        continue;
      }

      if (worldType === 'superflat') {
        blocks[voxelIndex(lx, 0, lz)] = BLOCK.BEDROCK;
        for (let y = 1; y <= 12; y++) blocks[voxelIndex(lx, y, lz)] = BLOCK.STONE;
        for (let y = 13; y <= 15; y++) blocks[voxelIndex(lx, y, lz)] = BLOCK.DIRT;
        blocks[voxelIndex(lx, 16, lz)] = BLOCK.GRASS;
        continue;
      }

      const minY = worldType === 'sky_islands' ? Math.max(12, h - 8 - Math.floor(hash2D(wx, wz, seed + 19) * 4)) : 0;

      for (let y = minY; y <= h; y++) {
        if (y === 0 && worldType !== 'sky_islands') {
          blocks[voxelIndex(lx, y, lz)] = BLOCK.BEDROCK;
          continue;
        }
        // Carve 3D caves below surface (except directly under water or spawn floor)
        if (y >= 3 && y < h - 3 && worldType !== 'sky_islands') {
          const cave = valueNoise3D(wx * 0.085, y * 0.11, wz * 0.085, seed + 511);
          if (cave > 0.72) {
            if (y <= 4) blocks[voxelIndex(lx, y, lz)] = BLOCK.LAVA;
            continue;
          }
        }

        if (y === h) {
          if (biome === 'desert' || h <= SEA_LEVEL) {
            blocks[voxelIndex(lx, y, lz)] = BLOCK.SAND;
          } else if (biome === 'taiga' || h >= 39) {
            blocks[voxelIndex(lx, y, lz)] = BLOCK.SNOW_GRASS;
          } else if (biome === 'mountains' && h >= 34) {
            blocks[voxelIndex(lx, y, lz)] = BLOCK.STONE;
          } else {
            blocks[voxelIndex(lx, y, lz)] = BLOCK.GRASS;
          }
        } else if (y >= h - 3) {
          if (biome === 'desert') {
            blocks[voxelIndex(lx, y, lz)] = y >= h - 1 ? BLOCK.SAND : BLOCK.SANDSTONE;
          } else if (biome === 'mountains' && h >= 34) {
            blocks[voxelIndex(lx, y, lz)] = BLOCK.STONE;
          } else if (h <= SEA_LEVEL) {
            blocks[voxelIndex(lx, y, lz)] = y === h - 1 ? BLOCK.SAND : BLOCK.CLAY;
          } else {
            blocks[voxelIndex(lx, y, lz)] = BLOCK.DIRT;
          }
        } else {
          // Stone + altitude-tiered ores
          let blockId: number = BLOCK.STONE;
          const r = hash3D(wx, y, wz, seed + 887);
          if (y <= 10 && r < 0.008) blockId = BLOCK.DIAMOND_ORE;
          else if (y <= 14 && biome === 'mountains' && r < 0.012) blockId = BLOCK.EMERALD_ORE;
          else if (y <= 12 && r < 0.018) blockId = BLOCK.REDSTONE_ORE;
          else if (y <= 16 && r < 0.024) blockId = BLOCK.GOLD_ORE;
          else if (y <= 18 && r < 0.032) blockId = BLOCK.LAPIS_ORE;
          else if (y <= 26 && r < 0.055) blockId = BLOCK.IRON_ORE;
          else if (y <= 34 && r < 0.088) blockId = BLOCK.COAL_ORE;
          else if (r > 0.965) blockId = BLOCK.GRAVEL;
          blocks[voxelIndex(lx, y, lz)] = blockId;
        }
      }

      // Fill water up to SEA_LEVEL
      if (worldType !== 'sky_islands' && h < SEA_LEVEL) {
        for (let y = h + 1; y <= SEA_LEVEL; y++) {
          blocks[voxelIndex(lx, y, lz)] = biome === 'taiga' && y === SEA_LEVEL ? BLOCK.ICE : BLOCK.WATER;
        }
      }
    }
  }

  // 2. Trees, flora, cacti, sugar cane (kept inside chunk margins so crowns never clip awkwardly)
  if (worldType !== 'superflat') {
    for (let lz = 2; lz < CHUNK_SIZE - 2; lz++) {
      for (let lx = 2; lx < CHUNK_SIZE - 2; lx++) {
        const wx = startX + lx;
        const wz = startZ + lz;
        const h = heightMap[lz * CHUNK_SIZE + lx];
        const biome = biomeMap[lz * CHUNK_SIZE + lx];
        if (h <= SEA_LEVEL || h >= WORLD_HEIGHT - 9) continue;
        // Leave an open clearing right at world origin (0,0) so spawn never collides with a tree
        if (Math.hypot(wx, wz) < 5) continue;

        const r = hash2D(wx, wz, seed + 1234);
        const topBlock = blocks[voxelIndex(lx, h, lz)];

        if (biome === 'desert' && topBlock === BLOCK.SAND) {
          if (r < 0.014) {
            const ch = 2 + Math.floor(hash2D(wx, wz, seed + 44) * 2);
            for (let dy = 1; dy <= ch; dy++) {
              blocks[voxelIndex(lx, h + dy, lz)] = BLOCK.CACTUS;
            }
          }
          continue;
        }

        if (topBlock !== BLOCK.GRASS && topBlock !== BLOCK.SNOW_GRASS) continue;

        const treeChance =
          biome === 'forest' || biome === 'birch_forest'
            ? 0.036
            : biome === 'taiga'
              ? 0.028
              : biome === 'plains'
                ? 0.008
                : 0.006;

        if (r < treeChance) {
          const isBirch = biome === 'birch_forest' || (biome === 'forest' && hash2D(wx, wz, seed + 77) < 0.32);
          const isSpruce = biome === 'taiga';
          const logId = isSpruce ? BLOCK.SPRUCE_LOG : isBirch ? BLOCK.BIRCH_LOG : BLOCK.OAK_LOG;
          const leafId = isSpruce ? BLOCK.SPRUCE_LEAVES : isBirch ? BLOCK.BIRCH_LEAVES : BLOCK.OAK_LEAVES;
          const trunkH = isSpruce ? 5 + Math.floor(hash2D(wx, wz, seed + 55) * 2) : 4 + Math.floor(hash2D(wx, wz, seed + 55) * 2);

          for (let dy = 1; dy <= trunkH; dy++) {
            blocks[voxelIndex(lx, h + dy, lz)] = logId;
          }

          if (isSpruce) {
            // Conical pine canopy
            for (let dy = 2; dy <= trunkH + 1; dy++) {
              const rad = dy >= trunkH ? 1 : dy >= trunkH - 1 ? 1 : 2;
              for (let dz = -rad; dz <= rad; dz++) {
                for (let dx = -rad; dx <= rad; dx++) {
                  if (Math.abs(dx) === rad && Math.abs(dz) === rad && rad === 2) continue;
                  const nx = lx + dx;
                  const nz = lz + dz;
                  if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE) {
                    const idx = voxelIndex(nx, h + dy, nz);
                    if (blocks[idx] === BLOCK.AIR) blocks[idx] = leafId;
                  }
                }
              }
            }
            blocks[voxelIndex(lx, h + trunkH + 2, lz)] = leafId;
          } else {
            // Classic Oak / Birch canopy
            for (let dy = trunkH - 1; dy <= trunkH + 1; dy++) {
              const rad = dy === trunkH + 1 ? 1 : 2;
              for (let dz = -rad; dz <= rad; dz++) {
                for (let dx = -rad; dx <= rad; dx++) {
                  if (Math.abs(dx) === rad && Math.abs(dz) === rad && (dy === trunkH + 1 || hash2D(wx + dx, wz + dz, seed + dy) > 0.55)) {
                    continue;
                  }
                  const nx = lx + dx;
                  const nz = lz + dz;
                  if (nx >= 0 && nx < CHUNK_SIZE && nz >= 0 && nz < CHUNK_SIZE) {
                    const idx = voxelIndex(nx, h + dy, nz);
                    if (blocks[idx] === BLOCK.AIR) blocks[idx] = leafId;
                  }
                }
              }
            }
          }
        } else if (r > 0.90 && topBlock === BLOCK.GRASS) {
          // Flowers & tall grass
          const fr = hash2D(wx, wz, seed + 999);
          if (fr < 0.14) blocks[voxelIndex(lx, h + 1, lz)] = BLOCK.POPPY;
          else if (fr < 0.28) blocks[voxelIndex(lx, h + 1, lz)] = BLOCK.DANDELION;
          else if (fr < 0.31) blocks[voxelIndex(lx, h + 1, lz)] = BLOCK.PUMPKIN;
          else blocks[voxelIndex(lx, h + 1, lz)] = BLOCK.TALL_GRASS;
        }
      }
    }
  }

  // 3. Structures: Watchtower / Village Cottage landmark near spawn (chunk 1, 0) & scattered huts
  if (structures && worldType !== 'superflat') {
    const isSpawnLandmarkChunk = cx === 1 && cz === 0;
    const isVillageHutChunk = !isSpawnLandmarkChunk && hash2D(cx, cz, seed + 4444) < 0.08;
    if (isSpawnLandmarkChunk || isVillageHutChunk) {
      const lx0 = 5;
      const lz0 = 5;
      const baseH = heightMap[lz0 * CHUNK_SIZE + lx0];
      if (baseH > SEA_LEVEL + 1 && baseH < WORLD_HEIGHT - 12) {
        buildVillageCabin(blocks, lx0, baseH, lz0, isSpawnLandmarkChunk);
      }
    }
  }

  return { cx, cz, blocks };
}

function buildVillageCabin(
  blocks: Uint8Array,
  x0: number,
  groundY: number,
  z0: number,
  isWatchtower: boolean
) {
  const w = 5;
  const d = 5;
  const h = isWatchtower ? 7 : 4;

  // Cobblestone foundation
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      for (let y = groundY - 2; y <= groundY; y++) {
        if (y >= 1) blocks[voxelIndex(x0 + dx, y, z0 + dz)] = BLOCK.COBBLESTONE;
      }
    }
  }

  // Walls
  for (let dy = 1; dy <= h; dy++) {
    const y = groundY + dy;
    for (let dz = 0; dz < d; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const isCorner = (dx === 0 || dx === w - 1) && (dz === 0 || dz === d - 1);
        const isEdge = dx === 0 || dx === w - 1 || dz === 0 || dz === d - 1;
        if (!isEdge) {
          blocks[voxelIndex(x0 + dx, y, z0 + dz)] = BLOCK.AIR;
          continue;
        }
        // Doorway on front wall
        if (dz === 0 && dx === 2 && (dy === 1 || dy === 2)) {
          blocks[voxelIndex(x0 + dx, y, z0 + dz)] = dy === 1 ? BLOCK.DOOR_CLOSED : BLOCK.AIR;
        } else if (isCorner) {
          blocks[voxelIndex(x0 + dx, y, z0 + dz)] = isWatchtower ? BLOCK.STONE_BRICKS : BLOCK.OAK_LOG;
        } else if (dy === 2 && (dx === 2 || dz === 2)) {
          blocks[voxelIndex(x0 + dx, y, z0 + dz)] = BLOCK.GLASS;
        } else {
          blocks[voxelIndex(x0 + dx, y, z0 + dz)] = isWatchtower ? BLOCK.COBBLESTONE : BLOCK.OAK_PLANKS;
        }
      }
    }
  }

  // Roof / Battlements
  const roofY = groundY + h + 1;
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      blocks[voxelIndex(x0 + dx, roofY, z0 + dz)] = isWatchtower ? BLOCK.STONE_BRICKS : BLOCK.OAK_PLANKS;
      if (isWatchtower && ((dx === 0 || dx === w - 1 || dz === 0 || dz === d - 1) && (dx + dz) % 2 === 0)) {
        blocks[voxelIndex(x0 + dx, roofY + 1, z0 + dz)] = BLOCK.STONE_BRICKS;
      }
    }
  }

  // Interior furniture: Crafting table, Furnace, Chest, Torch
  blocks[voxelIndex(x0 + 1, groundY + 1, z0 + 3)] = BLOCK.CRAFTING_TABLE;
  blocks[voxelIndex(x0 + 3, groundY + 1, z0 + 3)] = BLOCK.FURNACE;
  blocks[voxelIndex(x0 + 2, groundY + 1, z0 + 3)] = BLOCK.CHEST;
  blocks[voxelIndex(x0 + 2, groundY + 2, z0 + 2)] = BLOCK.TORCH;
  // Exterior welcome torch
  if (z0 - 1 >= 0) {
    blocks[voxelIndex(x0 + 1, groundY + 2, z0 - 1)] = BLOCK.TORCH;
    blocks[voxelIndex(x0 + 3, groundY + 2, z0 - 1)] = BLOCK.TORCH;
  }
}

/**
 * Finds a safe, open, dry spawn position near (0, 0) looking toward the watchtower landmark.
 */
export function findSafeSpawn(
  seed: number,
  worldType: WorldType,
  getBlockAt?: (x: number, y: number, z: number) => number
): { x: number; y: number; z: number; yaw: number } {
  if (worldType === 'superflat') {
    return { x: 0.5, y: 17.05, z: 0.5, yaw: -Math.PI * 0.45 };
  }

  for (let radius = 0; radius <= 18; radius += 2) {
    for (let angle = 0; angle < 8; angle++) {
      const a = (angle * Math.PI) / 4;
      const wx = Math.round(Math.cos(a) * radius);
      const wz = Math.round(Math.sin(a) * radius);
      const h = getTerrainHeightAt(wx, wz, seed, worldType);
      if (worldType !== 'sky_islands' && h <= SEA_LEVEL) continue;
      if (worldType === 'sky_islands' && h <= 0) continue;

      if (getBlockAt) {
        const feet = getBlockAt(wx, h + 1, wz);
        const head = getBlockAt(wx, h + 2, wz);
        if (isBlockSolid(feet) || isBlockSolid(head)) continue;
      }

      // Aim camera gently toward (+X, +Z) where the watchtower landmark stands
      const yaw = Math.atan2(-(21 - wx), -(5 - wz));
      return { x: wx + 0.5, y: h + 1.05, z: wz + 0.5, yaw };
    }
  }

  const h = Math.max(SEA_LEVEL + 1, getTerrainHeightAt(0, 0, seed, worldType));
  return { x: 0.5, y: h + 1.05, z: 0.5, yaw: -Math.PI * 0.45 };
}
