import * as THREE from 'three';
import { BLOCK, ITEM } from './blocks';
import { collidesAt, type BlockGetter } from './physics';
import type { Difficulty, MobEntity, MobKind } from './types';

export interface MobDrop {
  id: number;
  count: number;
  xp: number;
}

export function getMobDrops(kind: MobKind): MobDrop {
  switch (kind) {
    case 'sheep': return { id: BLOCK.WOOL_WHITE, count: 1, xp: 3 };
    case 'cow': return { id: ITEM.RAW_BEEF, count: 2, xp: 3 };
    case 'pig': return { id: ITEM.RAW_PORK, count: 2, xp: 3 };
    case 'chicken': return { id: ITEM.RAW_CHICKEN, count: 1, xp: 2 };
    case 'zombie': return { id: ITEM.IRON_INGOT, count: 1, xp: 6 };
    case 'skeleton': return { id: ITEM.FEATHER, count: 2, xp: 7 };
    case 'creeper': return { id: ITEM.GUNPOWDER, count: 2, xp: 8 };
    case 'spider': return { id: ITEM.STRING, count: 2, xp: 6 };
  }
}

export function createMobEntity(kind: MobKind, x: number, y: number, z: number): MobEntity {
  const hostile = kind === 'zombie' || kind === 'skeleton' || kind === 'creeper' || kind === 'spider';
  const maxHp =
    kind === 'chicken' ? 6 :
    kind === 'sheep' || kind === 'pig' ? 10 :
    kind === 'cow' ? 12 :
    kind === 'spider' ? 16 : 20;

  return {
    id: `mob_${kind}_${Math.random().toString(36).slice(2, 8)}`,
    kind,
    hostile,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: Math.random() * Math.PI * 2,
    hp: maxHp,
    maxHp,
    stateTimer: 1 + Math.random() * 3,
    moveDirX: 0,
    moveDirZ: 0,
    hitFlash: 0,
    attackCooldown: 0,
    fuseTimer: 0,
    deadTimer: 0,
    walkPhase: 0,
    onGround: false,
  };
}

export interface MobStepEvents {
  playerDamage: number;
  creeperExplosions: { x: number; y: number; z: number }[];
  creeperHiss: boolean;
}

/**
 * Steps all living mobs with distinct AI archetypes (Passive, Chaser, Ranged Kiter, Creeper Stalker, Spider Leaper).
 */
export function stepMobs(
  mobs: MobEntity[],
  dt: number,
  playerX: number,
  playerY: number,
  playerZ: number,
  difficulty: Difficulty,
  isDaylight: boolean,
  getBlock: BlockGetter
): MobStepEvents {
  const events: MobStepEvents = {
    playerDamage: 0,
    creeperExplosions: [],
    creeperHiss: false,
  };
  const clampedDt = Math.min(dt, 0.05);

  for (let i = mobs.length - 1; i >= 0; i--) {
    const m = mobs[i];

    // KO topple dissolve animation
    if (m.hp <= 0) {
      m.deadTimer += clampedDt;
      if (m.deadTimer >= 0.42) {
        mobs.splice(i, 1);
      }
      continue;
    }

    if (m.hostile && difficulty === 'peaceful') {
      mobs.splice(i, 1);
      continue;
    }

    if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - clampedDt);
    if (m.attackCooldown > 0) m.attackCooldown = Math.max(0, m.attackCooldown - clampedDt);

    // Undead burn in daylight
    if (isDaylight && (m.kind === 'zombie' || m.kind === 'skeleton')) {
      m.hp -= clampedDt * 2.2;
      m.hitFlash = 0.08;
      if (m.hp <= 0) continue;
    }

    const dx = playerX - m.x;
    const dz = playerZ - m.z;
    const dist = Math.hypot(dx, dz);

    // Despawn very far mobs
    if (dist > 64) {
      mobs.splice(i, 1);
      continue;
    }

    let speed = m.hostile ? 2.6 : 1.35;
    if (m.kind === 'spider') speed = 3.5;

    if (m.hostile && dist < 18) {
      const nx = dx / (dist || 1);
      const nz = dz / (dist || 1);
      m.yaw = Math.atan2(nx, nz);

      if (m.kind === 'creeper') {
        // Creeper stealth stalk + fuse telegraph
        if (dist < 3.0) {
          if (m.fuseTimer === 0) events.creeperHiss = true;
          m.fuseTimer += clampedDt;
          m.moveDirX = 0;
          m.moveDirZ = 0;
          if (m.fuseTimer >= 1.35) {
            events.creeperExplosions.push({ x: Math.floor(m.x), y: Math.floor(m.y), z: Math.floor(m.z) });
            if (dist < 4.5) events.playerDamage += difficulty === 'hard' ? 10 : 6;
            m.hp = 0;
            m.deadTimer = 0.42;
            continue;
          }
        } else {
          m.fuseTimer = Math.max(0, m.fuseTimer - clampedDt * 1.5);
          m.moveDirX = nx;
          m.moveDirZ = nz;
        }
      } else if (m.kind === 'skeleton') {
        // Ranged Kiter archetype: keeps 7-11m spacing and shoots
        if (dist < 6.5) {
          m.moveDirX = -nx;
          m.moveDirZ = -nz;
        } else if (dist > 11) {
          m.moveDirX = nx;
          m.moveDirZ = nz;
        } else {
          // Strafe
          m.moveDirX = -nz * 0.6;
          m.moveDirZ = nx * 0.6;
        }
        if (dist < 13 && m.attackCooldown <= 0) {
          events.playerDamage += difficulty === 'easy' ? 1.5 : difficulty === 'hard' ? 4 : 2.5;
          m.attackCooldown = 2.1;
        }
      } else {
        // Zombie chaser & Spider leaper
        m.moveDirX = nx;
        m.moveDirZ = nz;
        if (m.kind === 'spider' && dist < 4.8 && m.onGround && Math.random() < 0.05) {
          m.vy = 6.8;
          m.onGround = false;
        }
        if (dist < 1.65 && Math.abs(playerY - m.y) < 1.8 && m.attackCooldown <= 0) {
          events.playerDamage += difficulty === 'easy' ? 2 : difficulty === 'hard' ? 5 : 3;
          m.attackCooldown = 1.25;
        }
      }
    } else {
      // Passive / idle wander
      m.fuseTimer = 0;
      m.stateTimer -= clampedDt;
      if (m.stateTimer <= 0) {
        m.stateTimer = 1.8 + Math.random() * 3.5;
        if (Math.random() < 0.55) {
          const a = Math.random() * Math.PI * 2;
          m.moveDirX = Math.sin(a);
          m.moveDirZ = Math.cos(a);
          m.yaw = a;
        } else {
          m.moveDirX = 0;
          m.moveDirZ = 0;
        }
      }
    }

    // Apply horizontal velocity + auto-jump over 1-block ledges
    m.vx = m.moveDirX * speed;
    m.vz = m.moveDirZ * speed;
    m.vy = Math.max(-28, m.vy - 24 * clampedDt);

    const mobH = m.kind === 'chicken' || m.kind === 'spider' ? 0.9 : 1.7;
    const mobW = m.kind === 'chicken' ? 0.25 : 0.35;

    const nxPos = m.x + m.vx * clampedDt;
    if (!collidesAt(nxPos, m.y, m.z, getBlock, mobW, mobH)) {
      m.x = nxPos;
    } else if (m.onGround) {
      m.vy = 7.4;
      m.onGround = false;
    }

    const nzPos = m.z + m.vz * clampedDt;
    if (!collidesAt(m.x, m.y, nzPos, getBlock, mobW, mobH)) {
      m.z = nzPos;
    } else if (m.onGround) {
      m.vy = 7.4;
      m.onGround = false;
    }

    const nyPos = m.y + m.vy * clampedDt;
    if (!collidesAt(m.x, nyPos, m.z, getBlock, mobW, mobH)) {
      m.y = nyPos;
      m.onGround = false;
    } else {
      if (m.vy < 0) {
        m.y = Math.floor(nyPos) + 1.001;
        m.onGround = true;
      }
      m.vy = 0;
    }

    const horizSpeed = Math.hypot(m.vx, m.vz);
    if (horizSpeed > 0.1) m.walkPhase += horizSpeed * clampedDt * 3.2;
  }

  return events;
}

/**
 * Builds composite multi-part 3D voxel mob models (5-10 distinct parts, bottom-center pivot).
 */
export function buildMobMesh(kind: MobKind): THREE.Group {
  const group = new THREE.Group();
  const limbs: THREE.Object3D[] = [];
  const mats: THREE.MeshStandardMaterial[] = [];

  const makeBox = (w: number, h: number, d: number, color: number, roughness = 0.82) => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
    mats.push(mat);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  if (kind === 'zombie' || kind === 'skeleton') {
    const isSkel = kind === 'skeleton';
    const skin = isSkel ? 0xdcdcdc : 0x5c8c4c;
    const shirt = isSkel ? 0xc2c2c2 : 0x2d8a8a;
    const pants = isSkel ? 0xb5b5b5 : 0x3b3d85;
    const legW = isSkel ? 0.14 : 0.22;

    const legL = makeBox(legW, 0.7, legW, pants);
    legL.position.set(-0.13, 0.35, 0);
    const legR = makeBox(legW, 0.7, legW, pants);
    legR.position.set(0.13, 0.35, 0);

    const torso = makeBox(0.5, 0.68, 0.26, shirt, 0.85);
    torso.position.set(0, 1.04, 0);

    const armL = makeBox(legW, 0.65, legW, skin);
    armL.position.set(-0.36, 1.15, 0.24);
    armL.rotation.x = -Math.PI * 0.42;
    const armR = makeBox(legW, 0.65, legW, skin);
    armR.position.set(0.36, 1.15, 0.24);
    armR.rotation.x = -Math.PI * 0.42;

    const head = makeBox(0.46, 0.46, 0.46, skin, 0.78);
    head.position.set(0, 1.62, 0);

    const eyeL = makeBox(0.09, 0.06, 0.04, 0x161616, 0.3);
    eyeL.position.set(-0.11, 1.64, 0.23);
    const eyeR = makeBox(0.09, 0.06, 0.04, 0x161616, 0.3);
    eyeR.position.set(0.11, 1.64, 0.23);

    group.add(legL, legR, torso, armL, armR, head, eyeL, eyeR);
    limbs.push(legL, legR);
  } else if (kind === 'creeper') {
    const body = makeBox(0.46, 0.78, 0.32, 0x3fa336, 0.85);
    body.position.set(0, 0.78, 0);
    const head = makeBox(0.48, 0.48, 0.48, 0x4db541, 0.82);
    head.position.set(0, 1.42, 0);
    // Iconic Creeper face
    const eyeL = makeBox(0.11, 0.11, 0.04, 0x111111, 0.25);
    eyeL.position.set(-0.11, 1.48, 0.24);
    const eyeR = makeBox(0.11, 0.11, 0.04, 0x111111, 0.25);
    eyeR.position.set(0.11, 1.48, 0.24);
    const mouth = makeBox(0.16, 0.16, 0.04, 0x111111, 0.25);
    mouth.position.set(0, 1.33, 0.24);

    const fl = makeBox(0.2, 0.4, 0.2, 0x37912f); fl.position.set(-0.14, 0.2, 0.16);
    const fr = makeBox(0.2, 0.4, 0.2, 0x37912f); fr.position.set(0.14, 0.2, 0.16);
    const bl = makeBox(0.2, 0.4, 0.2, 0x37912f); bl.position.set(-0.14, 0.2, -0.16);
    const br = makeBox(0.2, 0.4, 0.2, 0x37912f); br.position.set(0.14, 0.2, -0.16);

    group.add(body, head, eyeL, eyeR, mouth, fl, fr, bl, br);
    limbs.push(fl, fr, bl, br);
  } else if (kind === 'spider') {
    const abdomen = makeBox(0.62, 0.42, 0.72, 0x262129, 0.8);
    abdomen.position.set(0, 0.45, -0.35);
    const head = makeBox(0.44, 0.36, 0.42, 0x302933, 0.75);
    head.position.set(0, 0.42, 0.24);
    const eyeL = makeBox(0.09, 0.07, 0.04, 0xe02626, 0.2); eyeL.position.set(-0.1, 0.45, 0.45);
    const eyeR = makeBox(0.09, 0.07, 0.04, 0xe02626, 0.2); eyeR.position.set(0.1, 0.45, 0.45);
    group.add(abdomen, head, eyeL, eyeR);
    for (let s = -1; s <= 1; s += 2) {
      for (let k = -1; k <= 1; k++) {
        const leg = makeBox(0.65, 0.1, 0.1, 0x201c22, 0.85);
        leg.position.set(s * 0.48, 0.26, k * 0.24);
        leg.rotation.z = s * -0.45;
        group.add(leg);
        limbs.push(leg);
      }
    }
  } else if (kind === 'chicken') {
    const body = makeBox(0.38, 0.34, 0.46, 0xf2f2f2, 0.85);
    body.position.set(0, 0.42, 0);
    const head = makeBox(0.24, 0.3, 0.24, 0xf7f7f7, 0.82);
    head.position.set(0, 0.68, 0.22);
    const beak = makeBox(0.14, 0.09, 0.14, 0xe6a622, 0.5);
    beak.position.set(0, 0.66, 0.38);
    const wattle = makeBox(0.08, 0.1, 0.08, 0xd62828, 0.6);
    wattle.position.set(0, 0.58, 0.34);
    const legL = makeBox(0.07, 0.26, 0.07, 0xd99e26); legL.position.set(-0.1, 0.13, 0);
    const legR = makeBox(0.07, 0.26, 0.07, 0xd99e26); legR.position.set(0.1, 0.13, 0);
    group.add(body, head, beak, wattle, legL, legR);
    limbs.push(legL, legR);
  } else {
    // Quadruped: sheep, cow, pig
    const bodyCol = kind === 'sheep' ? 0xf2f2f0 : kind === 'cow' ? 0x5c4230 : 0xf09ca8;
    const headCol = kind === 'sheep' ? 0xd9c2a8 : kind === 'cow' ? 0x4d3728 : 0xf2a5b0;
    const legCol = kind === 'sheep' ? 0xc7ad91 : kind === 'cow' ? 0x3c2b1f : 0xe08996;
    const bodyH = kind === 'pig' ? 0.5 : 0.62;
    const legH = kind === 'pig' ? 0.34 : 0.5;

    const body = makeBox(0.64, bodyH, 1.05, bodyCol, 0.88);
    body.position.set(0, legH + bodyH / 2, 0);
    const head = makeBox(0.46, 0.44, 0.48, headCol, 0.82);
    head.position.set(0, legH + bodyH * 0.72, 0.66);

    const eyeL = makeBox(0.08, 0.08, 0.04, 0x141414, 0.3); eyeL.position.set(-0.13, head.position.y + 0.06, 0.9);
    const eyeR = makeBox(0.08, 0.08, 0.04, 0x141414, 0.3); eyeR.position.set(0.13, head.position.y + 0.06, 0.9);

    const fl = makeBox(0.18, legH, 0.18, legCol); fl.position.set(-0.2, legH / 2, 0.34);
    const fr = makeBox(0.18, legH, 0.18, legCol); fr.position.set(0.2, legH / 2, 0.34);
    const bl = makeBox(0.18, legH, 0.18, legCol); bl.position.set(-0.2, legH / 2, -0.34);
    const br = makeBox(0.18, legH, 0.18, legCol); br.position.set(0.2, legH / 2, -0.34);

    if (kind === 'cow') {
      const spot = makeBox(0.66, 0.28, 0.42, 0xe8e8e8, 0.88);
      spot.position.set(0, legH + bodyH * 0.58, -0.1);
      group.add(spot);
    }
    if (kind === 'pig') {
      const snout = makeBox(0.22, 0.15, 0.12, 0xe88d9c, 0.7);
      snout.position.set(0, head.position.y - 0.06, 0.92);
      group.add(snout);
    }

    group.add(body, head, eyeL, eyeR, fl, fr, bl, br);
    limbs.push(fl, fr, bl, br);
  }

  // Soft contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.48, 14),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  group.userData = { limbs, mats };
  return group;
}

/**
 * Builds a composite voxel Steve/Alex player avatar with floating username badge for multiplayer & F5 third-person.
 */
export function buildPlayerAvatar(username: string, accentHex = '#22c55e'): THREE.Group {
  const group = new THREE.Group();
  const shirtColor = new THREE.Color(accentHex || '#22c55e');

  const box = (w: number, h: number, d: number, col: number | THREE.Color, rough = 0.8) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: 0.05 })
    );
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  const legL = box(0.22, 0.72, 0.22, 0x2e3b80); legL.position.set(-0.12, 0.36, 0);
  const legR = box(0.22, 0.72, 0.22, 0x2e3b80); legR.position.set(0.12, 0.36, 0);
  const torso = box(0.48, 0.68, 0.26, shirtColor, 0.78); torso.position.set(0, 1.06, 0);
  const armL = box(0.2, 0.66, 0.2, 0xe0ae86); armL.position.set(-0.35, 1.05, 0);
  const armR = box(0.2, 0.66, 0.2, 0xe0ae86); armR.position.set(0.35, 1.05, 0);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.42, 0);
  const head = box(0.46, 0.46, 0.46, 0xe6b48c, 0.75); head.position.set(0, 0.23, 0);
  const hair = box(0.48, 0.14, 0.48, 0x3b2618, 0.9); hair.position.set(0, 0.41, 0);
  const eyeL = box(0.08, 0.06, 0.03, 0x1d3557, 0.3); eyeL.position.set(-0.1, 0.25, -0.23);
  const eyeR = box(0.08, 0.06, 0.03, 0x1d3557, 0.3); eyeR.position.set(0.1, 0.25, -0.23);
  headPivot.add(head, hair, eyeL, eyeR);

  group.add(legL, legR, torso, armL, armR, headPivot);

  if (username) {
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 256;
    labelCanvas.height = 56;
    const ctx = labelCanvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(8, 8, 240, 40);
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(username.slice(0, 16), 128, 29);

    const spriteTex = new THREE.CanvasTexture(labelCanvas);
    spriteTex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTex, depthTest: false }));
    sprite.position.set(0, 2.2, 0);
    sprite.scale.set(1.4, 0.32, 1);
    group.add(sprite);
  }

  group.userData = { legL, legR, armL, armR, headPivot };
  return group;
}
