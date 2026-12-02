import * as THREE from 'three';
import { ATLAS_GRID } from './mesher';
import { TEX, getBlockDef, BLOCK } from './blocks';

const TILE_PX = 16;

function seeded(n: number): () => number {
  let s = (n * 1664525 + 1013904223) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function shadeHex(hex: string, delta: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + delta));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (num & 255) + delta));
  return `rgb(${r},${g},${b})`;
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  tileIdx: number,
  fn: (px: (x: number, y: number, color: string) => void, rand: () => number) => void
) {
  const ox = (tileIdx % ATLAS_GRID) * TILE_PX;
  const oy = Math.floor(tileIdx / ATLAS_GRID) * TILE_PX;
  ctx.clearRect(ox, oy, TILE_PX, TILE_PX);
  const px = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, 1, 1);
  };
  fn(px, seeded(tileIdx * 97 + 13));
}

function fillNoise(
  px: (x: number, y: number, c: string) => void,
  rand: () => number,
  base: string,
  spread = 18
) {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      // Low-frequency mineral patches plus restrained grain, instead of TV static.
      const patchSeed = (Math.floor(x / 3) * 73856093) ^ (Math.floor(y / 3) * 19349663);
      const patch = seeded(patchSeed)() - 0.5;
      const d = Math.floor(patch * spread + (rand() - 0.5) * spread * 0.65);
      px(x, y, shadeHex(base, d));
    }
  }
}

function drawOre(
  px: (x: number, y: number, c: string) => void,
  rand: () => number,
  oreColor: string,
  highlight: string
) {
  fillNoise(px, rand, '#7f7f7f', 16);
  const clusters = [
    [3, 3], [4, 3], [4, 4],
    [10, 4], [11, 4], [10, 5],
    [6, 9], [7, 9], [7, 10], [8, 10],
    [12, 11], [13, 11], [12, 12],
    [2, 11], [3, 12],
  ];
  for (const [cx, cy] of clusters) {
    px(cx, cy, rand() > 0.38 ? oreColor : highlight);
  }
}

function drawPlanks(px: (x: number, y: number, c: string) => void, rand: () => number, base: string) {
  fillNoise(px, rand, base, 12);
  for (let y = 0; y < 16; y++) {
    if (y % 4 === 0) {
      for (let x = 0; x < 16; x++) px(x, y, shadeHex(base, -34));
    }
    const seamX = ((Math.floor(y / 4) * 7 + 3) % 14) + 1;
    px(seamX, y, shadeHex(base, -26));
  }
}

function drawLogSide(
  px: (x: number, y: number, c: string) => void,
  rand: () => number,
  base: string,
  stripe: string,
  isBirch = false
) {
  fillNoise(px, rand, base, isBirch ? 9 : 14);
  if (isBirch) {
    const marks = [[2, 3, 4], [9, 5, 3], [4, 9, 5], [11, 12, 3], [1, 13, 4]];
    for (const [mx, my, len] of marks) {
      for (let i = 0; i < len; i++) px((mx + i) % 16, my, stripe);
    }
  } else {
    for (let x = 0; x < 16; x += 2) {
      for (let y = 0; y < 16; y++) {
        if (rand() > 0.35) px(x, y, shadeHex(stripe, Math.floor((rand() - 0.5) * 14)));
      }
    }
  }
}

function drawLogTop(px: (x: number, y: number, c: string) => void, rand: () => number, bark: string, core: string) {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      if (d > 6.2) px(x, y, shadeHex(bark, Math.floor((rand() - 0.5) * 14)));
      else if (Math.floor(d) % 2 === 0) px(x, y, shadeHex(core, -14 + Math.floor((rand() - 0.5) * 10)));
      else px(x, y, shadeHex(core, 10 + Math.floor((rand() - 0.5) * 10)));
    }
  }
}

function drawLeaves(px: (x: number, y: number, c: string) => void, rand: () => number, base: string) {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (rand() < 0.22) continue; // crisp alpha leaf pores
      px(x, y, shadeHex(base, Math.floor((rand() - 0.5) * 44)));
    }
  }
}

function drawMetalBlock(px: (x: number, y: number, c: string) => void, rand: () => number, base: string) {
  fillNoise(px, rand, base, 9);
  for (let i = 0; i < 16; i++) {
    px(i, 0, shadeHex(base, 28));
    px(0, i, shadeHex(base, 24));
    px(i, 15, shadeHex(base, -32));
    px(15, i, shadeHex(base, -28));
    if (i > 1 && i < 14) {
      px(i, 2, shadeHex(base, 14));
      px(i, 13, shadeHex(base, -18));
    }
  }
}

export interface KapsCraftAtlasBundle {
  atlasCanvas: HTMLCanvasElement;
  atlasTexture: THREE.CanvasTexture;
  crackTextures: THREE.CanvasTexture[];
}

export function createProceduralAtlas(maxAnisotropy = 4): KapsCraftAtlasBundle {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_GRID * TILE_PX;
  canvas.height = ATLAS_GRID * TILE_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  drawTile(ctx, TEX.GRASS_TOP, (px, r) => {
    fillNoise(px, r, '#69a344', 15);
    for (let i = 0; i < 24; i++) {
      const x = Math.floor(r() * 16), y = Math.floor(r() * 16);
      px(x, y, '#80b552'); px((x + 1) % 16, y, '#588b3b');
    }
  });
  drawTile(ctx, TEX.GRASS_SIDE, (px, r) => {
    fillNoise(px, r, '#8a613e', 16);
    for (let x = 0; x < 16; x++) {
      const grassDepth = 3 + Math.floor(r() * 3);
      for (let y = 0; y < grassDepth; y++) {
        px(x, y, shadeHex('#69a344', y == grassDepth - 1 ? -24 : Math.floor((r() - 0.5) * 16)));
      }
    }
  });
  drawTile(ctx, TEX.DIRT, (px, r) => fillNoise(px, r, '#8a613e', 18));
  drawTile(ctx, TEX.STONE, (px, r) => {
    fillNoise(px, r, '#878b8c', 13);
    for (const [x, y, length] of [[1, 4, 5], [9, 10, 4], [4, 14, 3]]) {
      for (let i = 0; i < length; i++) { px(x + i, y, '#747a7c'); px(x + i, y + 1, '#929798'); }
    }
  });
  drawTile(ctx, TEX.COBBLESTONE, (px, r) => {
    fillNoise(px, r, '#737373', 20);
    for (let y = 0; y < 16; y += 4) {
      for (let x = 0; x < 16; x++) px(x, y, '#4e4e4e');
    }
    for (let y = 0; y < 16; y++) {
      const offset = Math.floor(y / 4) % 2 === 0 ? 0 : 4;
      for (let x = offset; x < 16; x += 6) px(x, y, '#525252');
    }
  });
  drawTile(ctx, TEX.BEDROCK, (px, r) => fillNoise(px, r, '#2d2d2d', 26));
  drawTile(ctx, TEX.SAND, (px, r) => fillNoise(px, r, '#dfd296', 14));
  drawTile(ctx, TEX.SANDSTONE_TOP, (px, r) => fillNoise(px, r, '#d9c989', 10));
  drawTile(ctx, TEX.SANDSTONE_SIDE, (px, r) => {
    fillNoise(px, r, '#d4c17f', 12);
    for (let x = 0; x < 16; x++) {
      px(x, 3, '#bfa969');
      px(x, 10, '#bfa969');
    }
  });
  drawTile(ctx, TEX.GRAVEL, (px, r) => fillNoise(px, r, '#87817f', 28));

  drawTile(ctx, TEX.OAK_LOG_TOP, (px, r) => drawLogTop(px, r, '#674e2f', '#ba9660'));
  drawTile(ctx, TEX.OAK_LOG_SIDE, (px, r) => drawLogSide(px, r, '#6d5332', '#4f3a20'));
  drawTile(ctx, TEX.BIRCH_LOG_TOP, (px, r) => drawLogTop(px, r, '#dfdcd0', '#cbb88b'));
  drawTile(ctx, TEX.BIRCH_LOG_SIDE, (px, r) => drawLogSide(px, r, '#e6e3d8', '#33312e', true));
  drawTile(ctx, TEX.SPRUCE_LOG_TOP, (px, r) => drawLogTop(px, r, '#3f2a16', '#7d5c3b'));
  drawTile(ctx, TEX.SPRUCE_LOG_SIDE, (px, r) => drawLogSide(px, r, '#442e18', '#2c1c0d'));

  drawTile(ctx, TEX.OAK_PLANKS, (px, r) => drawPlanks(px, r, '#b9935a'));
  drawTile(ctx, TEX.BIRCH_PLANKS, (px, r) => drawPlanks(px, r, '#d8c992'));
  drawTile(ctx, TEX.SPRUCE_PLANKS, (px, r) => drawPlanks(px, r, '#755533'));

  drawTile(ctx, TEX.OAK_LEAVES, (px, r) => drawLeaves(px, r, '#3c8829'));
  drawTile(ctx, TEX.BIRCH_LEAVES, (px, r) => drawLeaves(px, r, '#5d9e41'));
  drawTile(ctx, TEX.SPRUCE_LEAVES, (px, r) => drawLeaves(px, r, '#2c5c39'));

  drawTile(ctx, TEX.GLASS, (px) => {
    for (let i = 0; i < 16; i++) {
      px(i, 0, '#c8ebf7');
      px(i, 15, '#9ed1e6');
      px(0, i, '#c8ebf7');
      px(15, i, '#9ed1e6');
    }
    px(3, 3, 'rgba(255,255,255,0.85)');
    px(4, 2, 'rgba(255,255,255,0.85)');
    px(11, 12, 'rgba(255,255,255,0.75)');
  });
  drawTile(ctx, TEX.WATER, (px, r) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const wave = Math.sin((x + y * 0.7) * 0.65) * 14 + (r() - 0.5) * 10;
        px(x, y, `rgba(${Math.round(36 + wave)},${Math.round(118 + wave)},${Math.round(218 + wave * 0.6)},0.78)`);
      }
    }
  });
  drawTile(ctx, TEX.LAVA, (px, r) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const t = r();
        px(x, y, t > 0.7 ? '#ffcb2b' : t > 0.3 ? '#f06414' : '#c92e0a');
      }
    }
  });

  drawTile(ctx, TEX.COAL_ORE, (px, r) => drawOre(px, r, '#212121', '#3d3d3d'));
  drawTile(ctx, TEX.IRON_ORE, (px, r) => drawOre(px, r, '#d6a985', '#f0cfb2'));
  drawTile(ctx, TEX.GOLD_ORE, (px, r) => drawOre(px, r, '#f5c724', '#fff078'));
  drawTile(ctx, TEX.DIAMOND_ORE, (px, r) => drawOre(px, r, '#33dfd9', '#a6fffc'));
  drawTile(ctx, TEX.EMERALD_ORE, (px, r) => drawOre(px, r, '#18d452', '#89ffa8'));
  drawTile(ctx, TEX.REDSTONE_ORE, (px, r) => drawOre(px, r, '#de2121', '#ff7070'));
  drawTile(ctx, TEX.LAPIS_ORE, (px, r) => drawOre(px, r, '#214ad1', '#6b95ff'));

  drawTile(ctx, TEX.COAL_BLOCK, (px, r) => drawMetalBlock(px, r, '#232323'));
  drawTile(ctx, TEX.IRON_BLOCK, (px, r) => drawMetalBlock(px, r, '#dbdbdb'));
  drawTile(ctx, TEX.GOLD_BLOCK, (px, r) => drawMetalBlock(px, r, '#f5cf33'));
  drawTile(ctx, TEX.DIAMOND_BLOCK, (px, r) => drawMetalBlock(px, r, '#43e6e0'));

  drawTile(ctx, TEX.CRAFTING_TOP, (px, r) => {
    fillNoise(px, r, '#a87640', 10);
    for (let i = 0; i < 16; i++) {
      px(i, 0, '#5a3a1d'); px(i, 15, '#5a3a1d');
      px(0, i, '#5a3a1d'); px(15, i, '#5a3a1d');
      if (i >= 2 && i <= 13) {
        px(i, 5, '#4b3019'); px(i, 10, '#4b3019');
        px(5, i, '#4b3019'); px(10, i, '#4b3019');
      }
    }
  });
  drawTile(ctx, TEX.CRAFTING_SIDE, (px, r) => {
    drawPlanks(px, r, '#9e6e3a');
    for (let x = 2; x <= 6; x++) px(x, 4, '#545454');
    for (let y = 5; y <= 11; y++) px(4, y, '#694624');
    for (let x = 10; x <= 13; x++) for (let y = 5; y <= 9; y++) px(x, y, '#7b7b7b');
  });

  drawTile(ctx, TEX.FURNACE_TOP, (px, r) => drawMetalBlock(px, r, '#757575'));
  drawTile(ctx, TEX.FURNACE_SIDE, (px, r) => fillNoise(px, r, '#727272', 16));
  drawTile(ctx, TEX.FURNACE_FRONT, (px, r) => {
    fillNoise(px, r, '#737373', 15);
    for (let y = 3; y <= 7; y++) for (let x = 3; x <= 12; x++) px(x, y, '#242424');
    for (let y = 10; y <= 13; y++) for (let x = 4; x <= 11; x++) px(x, y, '#202020');
  });
  drawTile(ctx, TEX.FURNACE_LIT, (px, r) => {
    fillNoise(px, r, '#737373', 15);
    for (let y = 3; y <= 7; y++) for (let x = 3; x <= 12; x++) px(x, y, '#242424');
    for (let y = 10; y <= 13; y++) for (let x = 4; x <= 11; x++) px(x, y, r() > 0.45 ? '#ff981a' : '#ff4d0a');
  });

  drawTile(ctx, TEX.CHEST_TOP, (px, r) => drawMetalBlock(px, r, '#ab7632'));
  drawTile(ctx, TEX.CHEST_SIDE, (px, r) => {
    drawMetalBlock(px, r, '#a67230');
    for (let x = 0; x < 16; x++) px(x, 5, '#3b250e');
    for (let y = 4; y <= 7; y++) for (let x = 7; x <= 8; x++) px(x, y, '#e6e0c8');
  });

  drawTile(ctx, TEX.TORCH, (px) => {
    for (let y = 6; y < 16; y++) {
      px(7, y, '#7a5229');
      px(8, y, '#5e3d1c');
    }
    for (let y = 3; y <= 5; y++) {
      px(7, y, '#ff9d1a');
      px(8, y, '#ffe548');
    }
    px(7, 2, '#fff5a3');
  });

  drawTile(ctx, TEX.TNT_TOP, (px, r) => {
    fillNoise(px, r, '#c93328', 12);
    for (let y = 4; y <= 11; y++) for (let x = 4; x <= 11; x++) px(x, y, '#2a2a2a');
  });
  drawTile(ctx, TEX.TNT_SIDE, (px, r) => {
    fillNoise(px, r, '#d9362b', 12);
    for (let y = 5; y <= 10; y++) for (let x = 0; x < 16; x++) px(x, y, '#f0f0f0');
    // "TNT" pixels
    const tntPixels = [
      [2, 6], [3, 6], [4, 6], [3, 7], [3, 8], [3, 9],
      [6, 6], [6, 7], [6, 8], [6, 9], [7, 7], [8, 8], [9, 6], [9, 7], [9, 8], [9, 9],
      [11, 6], [12, 6], [13, 6], [12, 7], [12, 8], [12, 9],
    ];
    for (const [tx, ty] of tntPixels) px(tx, ty, '#181818');
  });

  drawTile(ctx, TEX.BOOKSHELF, (px, r) => {
    drawPlanks(px, r, '#a87d47');
    const bookColors = ['#b82d2d', '#2b58b0', '#2d8a42', '#d6a429', '#7d38a6', '#c75a26'];
    for (const rowY of [2, 9]) {
      for (let x = 1; x < 15; x += 2) {
        const c = bookColors[Math.floor(r() * bookColors.length)];
        for (let dy = 0; dy < 5; dy++) {
          px(x, rowY + dy, c);
          px(x + 1, rowY + dy, shadeHex(c, -22));
        }
      }
    }
  });

  drawTile(ctx, TEX.BRICK, (px, r) => {
    fillNoise(px, r, '#9e4a3b', 14);
    for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x++) px(x, y, '#c9c0b8');
    for (let y = 0; y < 16; y++) {
      const off = Math.floor(y / 4) % 2 === 0 ? 0 : 4;
      for (let x = off; x < 16; x += 8) px(x, y, '#c9c0b8');
    }
  });

  drawTile(ctx, TEX.STONE_BRICKS, (px, r) => {
    fillNoise(px, r, '#7d7d7d', 12);
    for (let y = 0; y < 16; y += 8) for (let x = 0; x < 16; x++) px(x, y, '#4e4e4e');
    for (let y = 0; y < 8; y++) px(0, y, '#4e4e4e');
    for (let y = 8; y < 16; y++) px(8, y, '#4e4e4e');
  });

  drawTile(ctx, TEX.MOSSY_COBBLE, (px, r) => {
    fillNoise(px, r, '#707070', 18);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (r() < 0.34) px(x, y, shadeHex('#4f7a38', Math.floor((r() - 0.5) * 20)));
      }
    }
  });

  drawTile(ctx, TEX.OBSIDIAN, (px, r) => {
    fillNoise(px, r, '#1a1026', 14);
    for (let i = 0; i < 24; i++) {
      px(Math.floor(r() * 16), Math.floor(r() * 16), '#4c2c7a');
    }
  });

  drawTile(ctx, TEX.NETHERRACK, (px, r) => fillNoise(px, r, '#753333', 24));
  drawTile(ctx, TEX.GLOWSTONE, (px, r) => {
    fillNoise(px, r, '#e8be5a', 26);
    for (let i = 0; i < 36; i++) px(Math.floor(r() * 16), Math.floor(r() * 16), '#fff4b8');
  });

  drawTile(ctx, TEX.SNOW, (px, r) => fillNoise(px, r, '#edf6fa', 8));
  drawTile(ctx, TEX.SNOW_GRASS_SIDE, (px, r) => {
    fillNoise(px, r, '#8a613e', 16);
    for (let x = 0; x < 16; x++) {
      const depth = 3 + Math.floor(r() * 3);
      for (let y = 0; y < depth; y++) px(x, y, shadeHex('#eef7fb', Math.floor((r() - 0.5) * 10)));
    }
  });
  drawTile(ctx, TEX.ICE, (px, r) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        px(x, y, r() > 0.85 ? 'rgba(225,245,255,0.85)' : 'rgba(130,192,245,0.72)');
      }
    }
  });
  drawTile(ctx, TEX.CLAY, (px, r) => fillNoise(px, r, '#9ea5b2', 11));

  drawTile(ctx, TEX.CACTUS_TOP, (px, r) => fillNoise(px, r, '#3f7d2f', 14));
  drawTile(ctx, TEX.CACTUS_SIDE, (px, r) => {
    fillNoise(px, r, '#3d7a2d', 14);
    for (let y = 0; y < 16; y++) {
      px(3, y, '#28541d');
      px(12, y, '#28541d');
      if (y % 4 === 1) {
        px(2, y, '#182b12');
        px(13, y, '#182b12');
      }
    }
  });

  drawTile(ctx, TEX.PUMPKIN_TOP, (px, r) => fillNoise(px, r, '#d97a1e', 12));
  drawTile(ctx, TEX.PUMPKIN_SIDE, (px, r) => {
    fillNoise(px, r, '#d97a1e', 12);
    for (let y = 0; y < 16; y++) {
      px(4, y, '#b05c11');
      px(11, y, '#b05c11');
    }
  });
  drawTile(ctx, TEX.JACK_SIDE, (px, r) => {
    fillNoise(px, r, '#e0821c', 12);
    // Glowing carved eyes & smile
    for (let x = 3; x <= 5; x++) for (let y = 4; y <= 6; y++) px(x, y, '#fff38a');
    for (let x = 10; x <= 12; x++) for (let y = 4; y <= 6; y++) px(x, y, '#fff38a');
    for (let x = 3; x <= 12; x++) px(x, 11, '#fff38a');
    for (let x = 4; x <= 11; x += 2) px(x, 12, '#fff38a');
  });

  drawTile(ctx, TEX.WOOL_WHITE, (px, r) => fillNoise(px, r, '#ebebeb', 10));
  drawTile(ctx, TEX.WOOL_RED, (px, r) => fillNoise(px, r, '#b52b27', 12));
  drawTile(ctx, TEX.WOOL_BLUE, (px, r) => fillNoise(px, r, '#2c4ba8', 12));
  drawTile(ctx, TEX.WOOL_YELLOW, (px, r) => fillNoise(px, r, '#e5c12c', 12));
  drawTile(ctx, TEX.WOOL_GREEN, (px, r) => fillNoise(px, r, '#487d28', 12));
  drawTile(ctx, TEX.WOOL_BLACK, (px, r) => fillNoise(px, r, '#242529', 10));

  drawTile(ctx, TEX.BED_TOP, (px, r) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        px(x, y, y < 5 ? shadeHex('#efefef', Math.floor((r() - 0.5) * 10)) : shadeHex('#c4302b', Math.floor((r() - 0.5) * 14)));
      }
    }
  });
  drawTile(ctx, TEX.BED_SIDE, (px) => {
    for (let y = 0; y < 10; y++) for (let x = 0; x < 16; x++) px(x, y, y < 3 ? '#efefef' : '#c4302b');
    for (let y = 10; y < 16; y++) for (let x = 0; x < 16; x++) px(x, y, '#8d6439');
  });

  drawTile(ctx, TEX.DOOR, (px, r) => {
    drawPlanks(px, r, '#9e7442');
    for (let y = 2; y <= 6; y++) for (let x = 3; x <= 12; x++) {
      if (x === 7 || x === 8 || y === 4) continue;
      px(x, y, 'rgba(0,0,0,0)');
    }
    px(12, 9, '#d8c27a');
    px(12, 10, '#d8c27a');
  });

  drawTile(ctx, TEX.LADDER, (px) => {
    for (let y = 0; y < 16; y++) {
      px(3, y, '#9c733d'); px(4, y, '#7c582b');
      px(11, y, '#9c733d'); px(12, y, '#7c582b');
    }
    for (const ry of [2, 6, 10, 14]) {
      for (let x = 3; x <= 12; x++) px(x, ry, '#b88e54');
    }
  });

  drawTile(ctx, TEX.FENCE, (px) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 6; x <= 9; x++) px(x, y, '#b08950');
    }
    for (let x = 0; x < 16; x++) {
      px(x, 4, '#9a743f'); px(x, 5, '#9a743f');
      px(x, 11, '#9a743f'); px(x, 12, '#9a743f');
    }
  });

  drawTile(ctx, TEX.POPPY, (px) => {
    for (let y = 7; y < 16; y++) px(7, y, '#2e7d26');
    for (let y = 3; y <= 7; y++) for (let x = 5; x <= 10; x++) px(x, y, '#e32b24');
    px(7, 5, '#2b1818'); px(8, 5, '#2b1818');
  });

  drawTile(ctx, TEX.DANDELION, (px) => {
    for (let y = 8; y < 16; y++) px(7, y, '#358c2c');
    for (let y = 4; y <= 8; y++) for (let x = 5; x <= 10; x++) px(x, y, '#f5dc2c');
    px(7, 6, '#e0a214');
  });

  drawTile(ctx, TEX.TALL_GRASS, (px, r) => {
    for (const bx of [3, 6, 9, 12]) {
      const top = 3 + Math.floor(r() * 5);
      for (let y = top; y < 16; y++) {
        px(bx + (y < 7 ? (r() > 0.5 ? 1 : -1) : 0), y, shadeHex('#4c942c', Math.floor((r() - 0.5) * 30)));
      }
    }
  });

  drawTile(ctx, TEX.SUGAR_CANE, (px) => {
    for (const sx of [3, 8, 12]) {
      for (let y = 1; y < 16; y++) {
        px(sx, y, y % 4 === 0 ? '#5aa63c' : '#82cf5f');
        px(sx + 1, y, '#6cb84c');
      }
    }
  });

  const atlasTexture = new THREE.CanvasTexture(canvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.magFilter = THREE.NearestFilter;
  atlasTexture.minFilter = THREE.NearestFilter;
  atlasTexture.generateMipmaps = false;
  atlasTexture.anisotropy = Math.min(4, maxAnisotropy);
  atlasTexture.needsUpdate = true;

  // 10 block-breaking crack stage textures
  const crackTextures: THREE.CanvasTexture[] = [];
  for (let stage = 0; stage < 10; stage++) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 16, 16);
    g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.lineWidth = 1;
    const rand = seeded(stage * 31 + 7);
    const branches = 2 + Math.floor(stage * 1.4);
    for (let b = 0; b < branches; b++) {
      let cx = 8;
      let cy = 8;
      const angle = (b / branches) * Math.PI * 2 + rand() * 0.6;
      const steps = 2 + Math.floor((stage + 1) * 0.8);
      for (let s = 0; s < steps; s++) {
        const nx = Math.max(0, Math.min(15, Math.round(cx + Math.cos(angle + (rand() - 0.5)) * 1.6)));
        const ny = Math.max(0, Math.min(15, Math.round(cy + Math.sin(angle + (rand() - 0.5)) * 1.6)));
        g.fillStyle = 'rgba(15,15,15,0.82)';
        g.fillRect(nx, ny, 1, 1);
        cx = nx;
        cy = ny;
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    crackTextures.push(tex);
  }

  return { atlasCanvas: canvas, atlasTexture, crackTextures };
}

/**
 * Generates crisp 32x32 pixel-art icon DataURLs for every block & item (zero 404s, cached).
 */
const iconCaches = new WeakMap<HTMLCanvasElement, Map<number, string>>();
let fallbackAtlas: HTMLCanvasElement | undefined;

/** Raw sprite shared by the inventory and the extruded first-person mesh. */
export function getItemSpriteCanvas(id: number, atlasCanvas?: HTMLCanvasElement | null): HTMLCanvasElement {
  const def = getBlockDef(id);
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  if (def.isBlock) {
    const atlas = atlasCanvas ?? (fallbackAtlas ??= createProceduralAtlas().atlasCanvas);
    const tile = def.texSide ?? 0;
    ctx.drawImage(atlas, (tile % ATLAS_GRID) * TILE_PX, Math.floor(tile / ATLAS_GRID) * TILE_PX, 16, 16, 0, 0, 16, 16);
  } else {
    const large = document.createElement('canvas');
    large.width = large.height = 32;
    drawItemPixelSprite(large.getContext('2d')!, def);
    ctx.drawImage(large, 0, 0, 16, 16);
    // Outline outside the silhouette so the original shape and highlights survive.
    const image = ctx.getImageData(0, 0, 16, 16);
    const mask = image.data.slice();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 4;
      if (mask[i + 3]) continue;
      if ([[x-1,y],[x+1,y],[x,y-1],[x,y+1]].some(([nx,ny]) => nx >= 0 && nx < 16 && ny >= 0 && ny < 16 && mask[(ny*16+nx)*4+3])) {
        image.data.set([35, 30, 30, 255], i);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  return c;
}

export function getItemIconDataUrl(id: number, atlasCanvas?: HTMLCanvasElement | null): string {
  if (id === BLOCK.AIR) return '';
  const atlas = atlasCanvas ?? (fallbackAtlas ??= createProceduralAtlas().atlasCanvas);
  let cache = iconCaches.get(atlas);
  if (!cache) { cache = new Map(); iconCaches.set(atlas, cache); }
  const cached = cache.get(id);
  if (cached) return cached;
  const def = getBlockDef(id);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  if (def.isBlock && !def.crossPlant) {
    // Three faces share EXACT edges: top (32,4)-(60,18)-(32,32)-(4,18).
    const face = (tile: number, matrix: number[], shadow: number) => {
      ctx.save();
      ctx.setTransform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
      ctx.drawImage(atlas, (tile % ATLAS_GRID) * 16, Math.floor(tile / ATLAS_GRID) * 16, 16, 16, 0, 0, 16, 16);
      if (shadow) { ctx.fillStyle = `rgba(0,0,0,${shadow})`; ctx.fillRect(0, 0, 16, 16); }
      ctx.restore();
    };
    const side = def.texSide ?? 0;
    face(def.texTop ?? side, [1.75, .875, -1.75, .875, 32, 4], 0);
    face(side, [1.75, .875, 0, 1.75, 4, 18], .14);
    face(side, [1.75, -.875, 0, 1.75, 32, 32], .28);
  } else {
    ctx.drawImage(getItemSpriteCanvas(id, atlas), 0, 0, 64, 64);
  }
  const url = c.toDataURL();
  cache.set(id, url);
  return url;
}

function drawItemPixelSprite(ctx: CanvasRenderingContext2D, def: ReturnType<typeof getBlockDef>) {
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x * 2, y * 2, 2, 2);
  };
  const col = def.iconColor;
  const dark = shadeHex(col.startsWith('#') ? col : '#888888', -38);
  const hi = shadeHex(col.startsWith('#') ? col : '#888888', 36);

  if (def.toolKind === 'pickaxe') {
    for (let i = 3; i <= 12; i++) px(i, 15 - i, '#7a5229');
    for (let i = 5; i <= 12; i++) px(i, 3, col);
    px(12, 4, col); px(12, 5, col); px(12, 6, col); px(12, 7, col); px(12, 8, col);
    px(11, 4, hi); px(6, 3, hi);
  } else if (def.toolKind === 'axe') {
    for (let i = 3; i <= 12; i++) px(i, 15 - i, '#7a5229');
    for (let x = 7; x <= 12; x++) for (let y = 3; y <= 7; y++) px(x, y, col);
    px(12, 8, dark); px(8, 3, hi);
  } else if (def.toolKind === 'shovel') {
    for (let i = 3; i <= 10; i++) px(i, 15 - i, '#7a5229');
    for (let x = 10; x <= 13; x++) for (let y = 2; y <= 5; y++) px(x, y, col);
    px(11, 3, hi);
  } else if (def.toolKind === 'sword') {
    px(3, 12, '#7a5229'); px(4, 11, '#7a5229');
    px(4, 9, dark); px(5, 10, dark); px(6, 11, dark);
    for (let i = 6; i <= 13; i++) {
      px(i, 15 - i, col);
      if (i < 13) px(i - 1, 15 - i, hi);
    }
  } else if (def.armorSlot === 'helmet') {
    for (let x = 4; x <= 11; x++) for (let y = 4; y <= 11; y++) {
      if (y >= 8 && x >= 6 && x <= 9) continue;
      px(x, y, y === 4 ? hi : col);
    }
  } else if (def.armorSlot === 'chestplate') {
    for (let x = 3; x <= 12; x++) for (let y = 3; y <= 13; y++) {
      if (y <= 5 && x >= 6 && x <= 9) continue;
      if (y >= 9 && (x <= 4 || x >= 11)) continue;
      px(x, y, x === 4 ? hi : col);
    }
  } else if (def.armorSlot === 'leggings') {
    for (let x = 4; x <= 11; x++) for (let y = 3; y <= 13; y++) {
      if (y >= 8 && x >= 7 && x <= 8) continue;
      px(x, y, x < 6 ? hi : x > 10 ? dark : col);
    }
  } else if (def.armorSlot === 'boots') {
    for (let y = 6; y <= 12; y++) {
      px(4, y, col); px(5, y, col); px(6, y, dark);
      px(9, y, col); px(10, y, col); px(11, y, dark);
    }
    px(3, 12, col); px(12, 12, col);
  } else if (def.key === 'stick') {
    for (let i = 3; i <= 12; i++) {
      px(i, 15 - i, '#8a6032');
      px(i, 14 - i, '#694722');
    }
  } else if (def.key.includes('bucket')) {
    for (let y = 5; y <= 12; y++) for (let x = 4; x <= 11; x++) {
      if (y > 10 && (x === 4 || x === 11)) continue;
      px(x, y, x === 4 ? hi : x === 11 || y === 12 ? dark : col);
    }
    for (let x = 4; x <= 11; x++) px(x, 5, '#e5e7eb');
    for (let x = 5; x <= 10; x++) px(x, 6, def.key === 'water_bucket' ? '#38a8ef' : '#424952');
    for (let x = 5; x <= 10; x++) px(x, 7, def.key === 'water_bucket' ? '#2176cc' : '#303740');
  } else if (def.key === 'feather') {
    for (let i = 3; i <= 12; i++) {
      px(i, 15-i, '#c8bda2');
      if (i > 4 && i < 12) { px(i-1, 15-i, '#faf8e7'); px(i, 14-i, '#fffdf0'); px(i+1, 14-i, '#dedbc6'); }
    }
  } else if (def.key === 'wheat') {
    for (let y = 3; y <= 13; y++) { px(8, y, '#b48d37'); if (y < 10 && y % 2) { px(6, y, '#efd170'); px(7, y+1, '#e4b54d'); px(9, y, '#d6a53c'); } }
  } else if (def.key === 'string') {
    for (const [x,y] of [[5,5],[6,4],[7,4],[8,5],[9,6],[9,7],[8,8],[7,8],[6,7],[5,8],[5,9],[6,10],[7,11],[8,11],[9,10],[10,9]]) px(x,y,'#e5e1d5');
  } else if (def.key === 'leather') {
    for (let y = 3; y <= 12; y++) for (let x = 4; x <= 11; x++) {
      if ((y < 5 || y > 10) && x > 5 && x < 10) continue;
      px(x,y, x < 6 ? hi : x > 10 ? dark : col);
    }
  } else if (def.key === 'flint_and_steel') {
    for (let y = 4; y <= 11; y++) { px(5,y,'#b1b8c0'); px(10,y,'#5b626a'); }
    for (let x = 5; x <= 10; x++) { px(x,4,'#e6e9ec'); px(x,11,'#767e88'); }
    px(8,8,'#404149'); px(9,7,'#5c5961'); px(7,9,'#292a30');
  } else if (def.key === 'bread') {
    for (let y = 6; y <= 11; y++) for (let x = 3; x <= 12; x++) {
      if ((x === 3 || x === 12) && (y === 6 || y === 11)) continue;
      px(x,y,y === 6 ? '#efc87d' : y === 11 ? '#95602e' : '#cc924c');
    }
    for (const x of [5,8,11]) { px(x,7,'#f9d991'); px(x-1,8,'#a36b33'); }
  } else if (def.key.includes('beef') || def.key.includes('pork') || def.key.includes('chicken')) {
    for (let y = 4; y <= 10; y++) for (let x = 4; x <= 11; x++) {
      if ((x === 4 || x === 11) && (y === 4 || y === 10)) continue;
      px(x,y, y === 4 || x === 5 ? hi : y === 10 ? dark : col);
    }
    px(10,11,'#e2d9be'); px(11,12,'#f4eedc'); px(12,12,'#f4eedc');
  } else if (def.key === 'redstone' || def.key === 'gunpowder') {
    for (let y = 7; y <= 12; y++) for (let x = 3; x <= 12; x++) {
      if (Math.abs(x-7.5) > (y-6)) continue;
      px(x,y,(x+y)%3 === 0 ? hi : col);
    }
    px(4,5,col); px(11,6,dark); px(6,4,hi);
  } else if (def.foodHunger) {
    // Food oval with highlight
    for (let x = 4; x <= 11; x++) for (let y = 5; y <= 12; y++) {
      const d = Math.hypot(x - 7.5, y - 8.5);
      if (d <= 4.2) px(x, y, d < 2 ? hi : col);
    }
    if (def.key.includes('apple')) {
      px(7, 3, '#5c3c1b'); px(8, 4, '#3da12b');
    }
  } else if (def.key.includes('ingot')) {
    for (let x = 3; x <= 12; x++) for (let y = 6; y <= 11; y++) {
      px(x, y, y === 6 ? hi : y === 11 ? dark : col);
    }
  } else {
    // Gem / dust / bucket / misc diamond shape
    for (let x = 4; x <= 11; x++) for (let y = 4; y <= 11; y++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      if (d <= 4.5) px(x, y, d <= 1.8 ? hi : col);
    }
    if (def.iconAccent) {
      px(7, 7, def.iconAccent); px(8, 7, def.iconAccent);
      px(7, 8, def.iconAccent); px(8, 8, def.iconAccent);
    }
  }
}
