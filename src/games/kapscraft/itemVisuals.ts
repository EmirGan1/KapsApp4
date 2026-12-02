import * as THREE from 'three';
import { getBlockDef } from './blocks';
import { ATLAS_GRID } from './mesher';

/** BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z. Never stretch the whole atlas over a cube. */
export function createHeldBlockGeometry(id: number): THREE.BoxGeometry {
  const def = getBlockDef(id);
  const side = def.texSide ?? 0;
  const tiles = [side, side, def.texTop ?? side, def.texBottom ?? side, side, side];
  const geometry = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  const uv = geometry.getAttribute('uv');
  for (let face = 0; face < 6; face++) {
    const col = tiles[face] % ATLAS_GRID;
    const row = Math.floor(tiles[face] / ATLAS_GRID);
    // Quarter texel inset keeps neighbouring tiles out without cropping the artwork.
    const inset = 0.25 / 16;
    for (let vertex = 0; vertex < 4; vertex++) {
      const i = face * 4 + vertex;
      uv.setXY(i, (col + inset + uv.getX(i) * (1 - 2 * inset)) / ATLAS_GRID,
        1 - (row + 1 - inset - uv.getY(i) * (1 - 2 * inset)) / ATLAS_GRID);
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

/** A single mesh with real thickness and a pixel-shaped silhouette, including holes. */
export function createItemSpriteGeometry(pixels: ArrayLike<number>, width: number, height: number): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], normals: number[] = [];
  const pixelSize = 0.4 / Math.max(width, height), depth = 0.012;
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && pixels[(y * width + x) * 4 + 3] >= 128;
  const faces = [
    { n: [0, 0, 1], delta: [0, 0], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { n: [0, 0, -1], delta: [0, 0], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
    { n: [-1, 0, 0], delta: [-1, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { n: [1, 0, 0], delta: [1, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { n: [0, 1, 0], delta: [0, -1], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
    { n: [0, -1, 0], delta: [0, 1], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  ];
  const color = new THREE.Color();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!opaque(x, y)) continue;
    const offset = (y * width + x) * 4;
    color.setRGB(pixels[offset] / 255, pixels[offset + 1] / 255, pixels[offset + 2] / 255, THREE.SRGBColorSpace);
    for (const { n, delta, corners } of faces) {
      if ((delta[0] || delta[1]) && opaque(x + delta[0], y + delta[1])) continue;
      for (const index of [0, 1, 2, 0, 2, 3]) {
        const c = corners[index];
        positions.push((x + c[0] - width / 2) * pixelSize, (height / 2 - y - 1 + c[1]) * pixelSize, (c[2] - 0.5) * depth);
        normals.push(...n);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
