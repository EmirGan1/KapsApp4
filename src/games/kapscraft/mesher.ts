import { BLOCK, getBlockDef, isBlockOpaque, isBlockLiquid } from './blocks';
import { CHUNK_SIZE, WORLD_HEIGHT } from './types';
import type { BlockGetter } from './physics';

export interface MeshBufferGroup {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
}

export interface ChunkMeshBuffers {
  opaque: MeshBufferGroup;
  cutout: MeshBufferGroup;
  transparent: MeshBufferGroup;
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

// Baked voxel ambient occlusion for top/side vertices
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

type RenderLayer = 'opaque' | 'cutout' | 'transparent';

interface BuilderArrays {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

function createArrays(): BuilderArrays {
  return { pos: [], norm: [], uv: [], col: [], idx: [] };
}

function toBuffers(a: BuilderArrays): MeshBufferGroup {
  return {
    positions: new Float32Array(a.pos),
    normals: new Float32Array(a.norm),
    uvs: new Float32Array(a.uv),
    colors: new Float32Array(a.col),
    indices: new Uint32Array(a.idx),
  };
}

/**
 * Pure 3-pass geometry builder for a 16x64x16 chunk:
 * - opaque: solid blocks (depthWrite true, front-face culled)
 * - cutout: alpha-tested leaves, plants, torches, glass (depthWrite true, zero sorting bugs)
 * - transparent: translucent water & ice (depthWrite false, smooth blending)
 */
export function buildChunkMeshData(
  cx: number,
  cz: number,
  getBlock: BlockGetter,
  isChunkLoaded?: (wx: number, wz: number) => boolean
): ChunkMeshBuffers {
  const layers: Record<RenderLayer, BuilderArrays> = {
    opaque: createArrays(),
    cutout: createArrays(),
    transparent: createArrays(),
  };

  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  const pushQuad = (
    layer: RenderLayer,
    verts: [number, number, number, number, number, number][], // x,y,z,u,v,shade
    nx: number,
    ny: number,
    nz: number
  ) => {
    const arr = layers[layer];
    const start = arr.pos.length / 3;
    for (const [x, y, z, u, v, sh] of verts) {
      arr.pos.push(x, y, z);
      arr.norm.push(nx, ny, nz);
      arr.uv.push(u, v);
      arr.col.push(sh, sh, sh);
    }
    arr.idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const id = getBlock(wx, y, wz);
        if (id === BLOCK.AIR) continue;

        const def = getBlockDef(id);

        // Cross-shaped plants, flowers, torches, ladders -> cutout pass (alphaTest, depthWrite true)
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
              'cutout',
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
          }
          continue;
        }

        const isWater = isBlockLiquid(id);
        const isTranslucent = isWater || id === BLOCK.ICE;
        const isCutout = !isTranslucent && def.transparent;
        const layer: RenderLayer = isTranslucent ? 'transparent' : isCutout ? 'cutout' : 'opaque';
        const topHeight = isWater && getBlock(wx, y + 1, wz) !== id ? 0.88 : 1.0;

        for (const face of FACES) {
          const [dx, dy, dz] = face.dir;
          const nwx = wx + dx;
          const nwy = y + dy;
          const nwz = wz + dz;

          // Skip emitting giant fake chunk-border walls facing unloaded outer chunks
          if (dy === 0 && isChunkLoaded && !isChunkLoaded(nwx, nwz)) {
            continue;
          }

          const nId = getBlock(nwx, nwy, nwz);

          // Face culling rules
          if (nId === id && (isTranslucent || id === BLOCK.GLASS)) {
            continue;
          }
          if (layer === 'opaque' && isBlockOpaque(nId)) {
            continue;
          }
          if (layer === 'cutout' && isBlockOpaque(nId)) {
            continue;
          }
          if (layer === 'transparent' && isBlockOpaque(nId)) {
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
            if (layer === 'opaque' && face.sideType === 'top') {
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

          pushQuad(layer, verts, dx, dy, dz);
        }
      }
    }
  }

  return {
    opaque: toBuffers(layers.opaque),
    cutout: toBuffers(layers.cutout),
    transparent: toBuffers(layers.transparent),
  };
}
