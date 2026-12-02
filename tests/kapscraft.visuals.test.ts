import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, getBlockDef } from '../src/games/kapscraft/blocks';
import { createHeldBlockGeometry, createItemSpriteGeometry } from '../src/games/kapscraft/itemVisuals';
import { ATLAS_GRID } from '../src/games/kapscraft/mesher';

test('held blocks map each face to its correct atlas tile without sampling neighbours', () => {
  for (const id of [BLOCK.GRASS, BLOCK.OAK_LOG, BLOCK.CRAFTING_TABLE, BLOCK.CHEST]) {
    const def = getBlockDef(id), side = def.texSide!;
    const expected = [side, side, def.texTop ?? side, def.texBottom ?? side, side, side];
    const geometry = createHeldBlockGeometry(id), uv = geometry.getAttribute('uv');
    for (let face = 0; face < 6; face++) for (let v = 0; v < 4; v++) {
      const x = uv.getX(face * 4 + v), y = uv.getY(face * 4 + v);
      assert.equal(Math.floor(x * ATLAS_GRID), expected[face] % ATLAS_GRID);
      assert.equal(Math.floor((1 - y) * ATLAS_GRID), Math.floor(expected[face] / ATLAS_GRID));
      assert.ok(x * ATLAS_GRID % 1 > 0 && y * ATLAS_GRID % 1 > 0);
    }
    geometry.dispose();
  }
});

test('item extrusion preserves transparent holes, thickness, outward winding and culls shared pixel edges', () => {
  const pixels = new Uint8Array([255,0,0,255, 0,255,0,255]);
  const mesh = createItemSpriteGeometry(pixels, 2, 1);
  const p = mesh.getAttribute('position'), n = mesh.getAttribute('normal');
  assert.equal(p.count, 10 * 6, 'two joined voxels expose ten quads');
  mesh.computeBoundingBox();
  assert.ok(mesh.boundingBox!.max.z > 0 && mesh.boundingBox!.min.z < 0);
  for (let i = 0; i < p.count; i += 3) {
    const a = [p.getX(i+1)-p.getX(i), p.getY(i+1)-p.getY(i), p.getZ(i+1)-p.getZ(i)];
    const b = [p.getX(i+2)-p.getX(i), p.getY(i+2)-p.getY(i), p.getZ(i+2)-p.getZ(i)];
    const dot = (a[1]*b[2]-a[2]*b[1])*n.getX(i) + (a[2]*b[0]-a[0]*b[2])*n.getY(i) + (a[0]*b[1]-a[1]*b[0])*n.getZ(i);
    assert.ok(dot > 0, 'faces point outward and remain visible with backface culling');
  }
  assert.equal(createItemSpriteGeometry(new Uint8Array(16), 2, 2).getAttribute('position').count, 0);
  const ring = new Uint8Array(3*3*4).fill(255); ring[4*4+3]=0;
  const hollow = createItemSpriteGeometry(ring,3,3);
  assert.equal(hollow.getAttribute('position').count, 32*6, 'hole has walls, not an opaque rectangle');
  mesh.dispose(); hollow.dispose();
});
