import { BLOCK, getBlockDef, isBlockLiquid, isBlockSolid } from './blocks';
import { WORLD_HEIGHT } from './types';

export const PLAYER_HALF_WIDTH = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_EYE_HEIGHT = 1.62;
export const PLAYER_SNEAK_EYE_HEIGHT = 1.35;

export interface PlayerBodyState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  onGround: boolean;
  inWater: boolean;
  inLava: boolean;
  onLadder: boolean;
  flying: boolean;
  sneaking: boolean;
  sprinting: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  fallStartY: number;
  wasInAir: boolean;
}

export interface PlayerInputState {
  forward: number; // -1..1
  strafe: number; // -1..1
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  sneakHeld: boolean;
  sprintHeld: boolean;
}

export interface PhysicsStepResult {
  fallDamage: number;
  landed: boolean;
  stepDistance: number;
}

export type BlockGetter = (x: number, y: number, z: number) => number;

export function collidesAt(
  x: number,
  y: number,
  z: number,
  getBlock: BlockGetter,
  halfW = PLAYER_HALF_WIDTH,
  height = PLAYER_HEIGHT
): boolean {
  const minX = Math.floor(x - halfW);
  const maxX = Math.floor(x + halfW);
  const minY = Math.floor(y);
  const maxY = Math.floor(y + height - 0.001);
  const minZ = Math.floor(z - halfW);
  const maxZ = Math.floor(z + halfW);

  for (let by = minY; by <= maxY; by++) {
    if (by < 0 || by >= WORLD_HEIGHT) continue;
    for (let bz = minZ; bz <= maxZ; bz++) {
      for (let bx = minX; bx <= maxX; bx++) {
        if (isBlockSolid(getBlock(bx, by, bz))) {
          return true;
        }
      }
    }
  }
  return false;
}

export function stepPlayerPhysics(
  body: PlayerBodyState,
  input: PlayerInputState,
  dt: number,
  getBlock: BlockGetter
): PhysicsStepResult {
  const clampedDt = Math.min(dt, 0.05);
  const prevX = body.x;
  const prevZ = body.z;

  const feetBlock = getBlock(Math.floor(body.x), Math.floor(body.y + 0.1), Math.floor(body.z));
  const waistBlock = getBlock(Math.floor(body.x), Math.floor(body.y + 0.8), Math.floor(body.z));
  const headBlock = getBlock(Math.floor(body.x), Math.floor(body.y + PLAYER_EYE_HEIGHT), Math.floor(body.z));

  body.inWater = feetBlock === BLOCK.WATER || waistBlock === BLOCK.WATER || headBlock === BLOCK.WATER;
  body.inLava = feetBlock === BLOCK.LAVA || waistBlock === BLOCK.LAVA;
  body.onLadder = Boolean(getBlockDef(feetBlock).climbable || getBlockDef(waistBlock).climbable);
  body.sneaking = input.sneakHeld && !body.flying;
  body.sprinting = input.sprintHeld && input.forward > 0.1 && !body.sneaking;

  // Direction vectors from yaw (yaw=0 looks along -Z)
  const sinY = Math.sin(body.yaw);
  const cosY = Math.cos(body.yaw);
  const fwdX = -sinY;
  const fwdZ = -cosY;
  const rightX = cosY;
  const rightZ = -sinY;

  let wishX = fwdX * input.forward + rightX * input.strafe;
  let wishZ = fwdZ * input.forward + rightZ * input.strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  const baseSpeed = body.flying
    ? body.sprinting
      ? 14.5
      : 10.5
    : body.sneaking
      ? 2.2
      : body.sprinting
        ? 6.4
        : 4.5;

  const targetVx = wishX * baseSpeed;
  const targetVz = wishZ * baseSpeed;

  const accel = body.flying ? 12 : body.onGround ? 18 : 6.5;
  const blend = 1 - Math.exp(-accel * clampedDt);
  body.vx += (targetVx - body.vx) * blend;
  body.vz += (targetVz - body.vz) * blend;

  // Coyote time & jump buffering
  if (body.onGround) {
    body.coyoteTimer = 0.1;
  } else {
    body.coyoteTimer = Math.max(0, body.coyoteTimer - clampedDt);
  }
  if (input.jumpJustPressed) {
    body.jumpBufferTimer = 0.12;
  } else {
    body.jumpBufferTimer = Math.max(0, body.jumpBufferTimer - clampedDt);
  }

  // Vertical motion
  if (body.flying) {
    let targetVy = 0;
    if (input.jumpHeld) targetVy += 8.0;
    if (input.sneakHeld) targetVy -= 8.0;
    body.vy += (targetVy - body.vy) * (1 - Math.exp(-12 * clampedDt));
    body.wasInAir = false;
  } else if (body.onLadder) {
    body.vy = input.jumpHeld || input.forward > 0.2 ? 3.8 : input.sneakHeld ? 0 : -2.4;
    body.wasInAir = false;
  } else if (body.inWater || body.inLava) {
    const gravity = -7.0;
    body.vy += gravity * clampedDt;
    if (input.jumpHeld) {
      body.vy = Math.min(4.6, body.vy + 22 * clampedDt);
    }
    body.vy *= Math.exp(-3.5 * clampedDt);
    body.wasInAir = false;
  } else {
    const gravity = -26.5;
    body.vy = Math.max(-42, body.vy + gravity * clampedDt);

    if (body.jumpBufferTimer > 0 && body.coyoteTimer > 0) {
      body.vy = 8.9;
      body.onGround = false;
      body.coyoteTimer = 0;
      body.jumpBufferTimer = 0;
    } else if (input.jumpHeld && body.onGround) {
      body.vy = 8.9;
      body.onGround = false;
    }
  }

  // Move X with sneak ledge protection
  const nextX = body.x + body.vx * clampedDt;
  if (!collidesAt(nextX, body.y, body.z, getBlock)) {
    if (body.sneaking && body.onGround && !collidesAt(nextX, body.y - 0.15, body.z, getBlock)) {
      body.vx = 0;
    } else {
      body.x = nextX;
    }
  } else {
    body.vx = 0;
  }

  // Move Z with sneak ledge protection
  const nextZ = body.z + body.vz * clampedDt;
  if (!collidesAt(body.x, body.y, nextZ, getBlock)) {
    if (body.sneaking && body.onGround && !collidesAt(body.x, body.y - 0.15, nextZ, getBlock)) {
      body.vz = 0;
    } else {
      body.z = nextZ;
    }
  } else {
    body.vz = 0;
  }

  // Move Y
  const nextY = body.y + body.vy * clampedDt;
  let fallDamage = 0;
  let landed = false;

  if (!collidesAt(body.x, nextY, body.z, getBlock)) {
    if (!body.wasInAir && body.vy < 0) {
      body.wasInAir = true;
      body.fallStartY = body.y;
    }
    body.y = nextY;
    body.onGround = false;
  } else {
    if (body.vy < 0) {
      // Snap cleanly to top of supporting voxel
      body.y = Math.floor(nextY) + 1.0005;
      if (collidesAt(body.x, body.y, body.z, getBlock)) {
        body.y = Math.ceil(body.y);
      }
      if (!body.onGround) {
        landed = true;
        if (body.wasInAir && !body.inWater && !body.flying) {
          const drop = body.fallStartY - body.y;
          if (drop > 3.5) {
            fallDamage = Math.floor(drop - 3);
          }
        }
      }
      body.onGround = true;
      body.wasInAir = false;
    } else {
      // Head bonk
      body.y = Math.floor(nextY + PLAYER_HEIGHT) - PLAYER_HEIGHT - 0.001;
    }
    body.vy = 0;
  }

  // Void clamp
  if (body.y < -8) {
    fallDamage = 100;
  }

  const stepDistance = body.onGround ? Math.hypot(body.x - prevX, body.z - prevZ) : 0;
  return { fallDamage, landed, stepDistance };
}

export interface VoxelRaycastHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  blockId: number;
  distance: number;
}

/**
 * Exact 3D DDA voxel raycast from eye position along unit direction vector.
 */
export function raycastVoxel(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  getBlock: BlockGetter
): VoxelRaycastHit | null {
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;

  let tMaxX = dx > 0 ? (x + 1 - ox) * tDeltaX : dx < 0 ? (ox - x) * tDeltaX : Infinity;
  let tMaxY = dy > 0 ? (y + 1 - oy) * tDeltaY : dy < 0 ? (oy - y) * tDeltaY : Infinity;
  let tMaxZ = dz > 0 ? (z + 1 - oz) * tDeltaZ : dz < 0 ? (oz - z) * tDeltaZ : Infinity;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let dist = 0;

  for (let i = 0; i < 64 && dist <= maxDist; i++) {
    if (y >= 0 && y < WORLD_HEIGHT) {
      const id = getBlock(x, y, z);
      if (id !== BLOCK.AIR && !isBlockLiquid(id)) {
        return { x, y, z, nx, ny, nz, blockId: id, distance: dist };
      }
    }

    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      dist = tMaxX;
      tMaxX += tDeltaX;
      x += stepX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY < tMaxZ) {
      dist = tMaxY;
      tMaxY += tDeltaY;
      y += stepY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      dist = tMaxZ;
      tMaxZ += tDeltaZ;
      z += stepZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
  }
  return null;
}

export function doesBlockOverlapPlayer(
  bx: number,
  by: number,
  bz: number,
  px: number,
  py: number,
  pz: number
): boolean {
  return (
    bx + 1 > px - PLAYER_HALF_WIDTH &&
    bx < px + PLAYER_HALF_WIDTH &&
    by + 1 > py &&
    by < py + PLAYER_HEIGHT &&
    bz + 1 > pz - PLAYER_HALF_WIDTH &&
    bz < pz + PLAYER_HALF_WIDTH
  );
}
