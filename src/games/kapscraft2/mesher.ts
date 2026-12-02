import { BLOCK, getBlockDef, isBlockOpaque, isBlockLiquid } from './blocks';
import { CHUNK_SIZE, WORLD_HEIGHT } from './types';
import type { BlockGetter } from './physics';

export interface ChunkMeshBuffers {
  opaque: {
    positions: Float32Array;
    normals: Float32Array;
    uvs: Float32Array;
    colors: Float32Array;
    indices: Uint32Array;
  };
  transparent: {
    positions: Float32Array;
    normals: Float32Array;
    uvs: Float32Array;
    colors: Float32Array;
    indices: Uint32Array;
  };
}

export const ATLAS_GRID = 16; // 16x16 tiles = 256 tile slots

interface FaceDef {
  dir: [number, number, number];
  corners: [number, number, number, number, number][]; // [dx, dy, dz, u, v]
  shade: number;
  sideType: 'top' | 'bottom' | 'side';
}

const FACES: FaceDef[] = [
  {
    // +Y Top
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1, 0, 0],
      [1, 1, 1, 1, 0],
      [1, 1, 0, 1, 1],
      [0, 1, 0, 0, 1],
    ],
    shade: 1.0,
    sideType: 'top',
  },
  {
    // -Y Bottom
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0, 0, 0],
      [1, 0, 0, 1, 0],
      [1, 0, 1, 1, 1],
      [0, 0, 1, 0, 1],
    ],
    shade: 0.56,
    sideType: 'bottom',
  },
  {
    // +X East
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1, 0, 0],
      [1, 0, 0, 1, 0],
      [1, 1, 0, 1, 1],
      [1, 1, 1, 0, 1],
    ],
    shade: 0.80,
    sideType: 'side',
  },
  {
    // -X West
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0, 0, 0],
      [0, 0, 1, 1, 0],
      [0, 1, 1, 1, 1],
      [0, 1, 0, 0, 1],
    ],
    shade: 0.80,
    sideType: 'side',
  },
  {
    // +Z South
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1, 0, 0],
      [1, 0, 1, 1, 0],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 0, 1],
    ],
    shade: 0.88,
    sideType: 'side',
  },
  {
    // -Z North
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0, 0, 0],
      [0, 0, 0, 1, 0],
      [0, 1, 0, 1, 1],
      [1, 1, 0, 0, 1],
    ],
    shade: 0.74,
    sideType: 'side',
  },
];

// Simple baked voxel ambient occlusion for top/side vertices
function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return 0.62;
  const occ = (side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0);
  if (occ === 0) return 1.0;
  if (occ === 1) return 0.86;
  return 0.72;
}

function getTileUvBounds(tileIdx: number): [number, number, number, number] {
  const pad = 0.002;
  const col = tileIdx % ATLAS_GRID;
  const row = Math.floor(tileIdx / ATLAS_GRID);
  const u0 = col / ATLAS_GRID + pad;
  const u1 = (col + 1) / ATLAS_GRID - pad;
  const v1 = 1 - row / ATLAS_GRID - pad;
  const v0 = 1 - (row + 1) / ATLAS_GRID + pad;
  return [u0, v0, u1, v1];
}

/**
 * Pure geometry builder for a 16x64x16 chunk (works in Node tests and browser Three.js).
 */
export function buildChunkMeshData(
  cx: number,
  cz: number,
  getBlock: BlockGetter
): ChunkMeshBuffers {
  const opPos: number[] = [];
  const opNorm: number[] = [];
  const opUv: number[] = [];
  const opCol: number[] = [];
  const opIdx: number[] = [];

  const trPos: number[] = [];
  const trNorm: number[] = [];
  const trUv: number[] = [];
  const trCol: number[] = [];
  const trIdx: number[] = [];

  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  const pushQuad = (
    transparent: boolean,
    verts: [number, number, number, number, number, number][], // x,y,z,u,v,shade
    nx: number,
    ny: number,
    nz: number
  ) => {
    const pos = transparent ? trPos : opPos;
    const norm = transparent ? trNorm : opNorm;
    const uv = transparent ? trUv : opUv;
    const col = transparent ? trCol : opCol;
    const idx = transparent ? trIdx : opIdx;
    const start = pos.length / 3;
    for (const [x, y, z, u, v, sh] of verts) {
      pos.push(x, y, z);
      norm.push(nx, ny, nz);
      uv.push(u, v);
      col.push(sh, sh, sh);
    }
    idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const id = getBlock(wx, y, wz);
        if (id === BLOCK.AIR) continue;

        const def = getBlockDef(id);

        // Cross-shaped plants, flowers, torches, ladders
        if (def.crossPlant) {
          const tile = def.texSide ?? def.texTop ?? 0;
          const [u0, v0, u1, v1] = getTileUvBounds(tile);
          const sh = def.lightLevel ? 1.15 : 0.94;
          const inset = id === BLOCK.TORCH ? 0.34 : 0.14;
          const topY = id === BLOCK.TORCH ? y + 0.72 : y + 0.96;

          const planes: [number, number, number, number][] = [
            [lx + inset, lz + inset, lx + 1 - inset, lz + 1 - inset],
            [lx + 1 - inset, lz + inset, lx + inset, lz + 1 - inset],
          ];
          for (const [x0, z0, x1, z1] of planes) {
            pushQuad(
              true,
              [
                [x0, y, z0, u0, v0, sh],
                [x1, y, z1, u1, v0, sh],
                [x1, topY, z1, u1, v1, sh],
                [x0, topY, z0, u0, v1, sh],
              ],
              0,
              1,
              0
            );
            pushQuad(
              true,
              [
                [x1, y, z1, u0, v0, sh],
                [x0, y, z0, u1, v0, sh],
                [x0, topY, z0, u1, v1, sh],
                [x1, topY, z1, u0, v1, sh],
              ],
              0,
              1,
              0
            );
          }
          continue;
        }

        const isTrans = def.transparent;
        const isWater = isBlockLiquid(id);
        const topHeight = isWater && getBlock(wx, y + 1, wz) !== id ? 0.88 : 1.0;

        for (const face of FACES) {
          const [dx, dy, dz] = face.dir;
          const nId = getBlock(wx + dx, y + dy, wz + dz);

          // Face culling rules
          if (nId === id && (isWater || id === BLOCK.GLASS || id === BLOCK.ICE)) {
            continue;
          }
          if (!isTrans && isBlockOpaque(nId)) {
            continue;
          }
          if (isTrans && !isWater && isBlockOpaque(nId)) {
            continue;
          }

          const tile =
            face.sideType === 'top'
              ? (def.texTop ?? 0)
              : face.sideType === 'bottom'
                ? (def.texBottom ?? def.texTop ?? 0)
                : (def.texSide ?? def.texTop ?? 0);

          const [u0, v0, u1, v1] = getTileUvBounds(tile);
          const emissiveBoost = def.lightLevel ? 1.15 : 1.0;

          const verts: [number, number, number, number, number, number][] = [];
          for (const [cxOff, cyOff, czOff, cu, cv] of face.corners) {
            let ao = 1.0;
            if (!isTrans && face.sideType === 'top') {
              const sx = cxOff === 0 ? -1 : 1;
              const sz = czOff === 0 ? -1 : 1;
              const s1 = isBlockOpaque(getBlock(wx + sx, y + 1, wz));
              const s2 = isBlockOpaque(getBlock(wx, y + 1, wz + sz));
              const cr = isBlockOpaque(getBlock(wx + sx, y + 1, wz + sz));
              ao = vertexAO(s1, s2, cr);
            }
            const vy = cyOff === 1 ? y + topHeight : y;
            verts.push([
              lx + cxOff,
              vy,
              lz + czOff,
              cu === 0 ? u0 : u1,
              cv === 0 ? v0 : v1,
              Math.min(1.2, face.shade * ao * emissiveBoost),
            ]);
          }

          pushQuad(isTrans, verts, dx, dy, dz);
        }
      }
    }
  }

  return {
    opaque: {
      positions: new Float32Array(opPos),
      normals: new Float32Array(opNorm),
      uvs: new Float32Array(opUv),
      colors: new Float32Array(opCol),
      indices: new Uint32Array(opIdx),
    },
    transparent: {
      positions: new Float32Array(trPos),
      normals: new Float32Array(trNorm),
      uvs: new Float32Array(trUv),
      colors: new Float32Array(trCol),
      indices: new Uint32Array(trIdx),
    },
  };
}
