import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BLOCK,
  ITEM,
  computeBreakDuration,
  getBlockDef,
  getBlockDrop,
  getItemAttackDamage,
  isBlockInteractable,
  isBlockSolid,
} from './blocks';
import { KapsCraftAudio } from './audio';
import { parseMinecraftCommand } from './commands';
import { buildChunkMeshData } from './mesher';
import { buildMobMesh, buildPlayerAvatar, createMobEntity, getMobDrops, stepMobs } from './mobs';
import {
  PLAYER_EYE_HEIGHT,
  PLAYER_SNEAK_EYE_HEIGHT,
  doesBlockOverlapPlayer,
  raycastVoxel,
  stepPlayerPhysics,
  type PlayerBodyState,
  type PlayerInputState,
  type VoxelRaycastHit,
} from './physics';
import { addItemToInventory, getFuelBurnTime, getSmeltResult } from './recipes';
import { createProceduralAtlas, type KapsCraftAtlasBundle } from './textures';
import {
  CHUNK_SIZE,
  SEA_LEVEL,
  WORLD_HEIGHT,
  type ChatMessage,
  type Difficulty,
  type FurnaceState,
  type GameMode,
  type HudSnapshot,
  type ItemStack,
  type KapsCraftSettings,
  type MobEntity,
  type MobKind,
  type RemotePlayerState,
  type SavedWorldData,
  type WeatherType,
} from './types';
import {
  blockKey,
  chunkKey,
  generateChunkData,
  getBiomeAt,
  getTerrainHeightAt,
  voxelIndex,
} from './worldGen';

interface ChunkEntry {
  cx: number;
  cz: number;
  blocks: Uint8Array;
  opaqueMesh: THREE.Mesh | null;
  cutoutMesh: THREE.Mesh | null;
  transparentMesh: THREE.Mesh | null;
  dirty: boolean;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface TntFuse {
  x: number;
  y: number;
  z: number;
  timer: number;
  mesh: THREE.Mesh;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onOpenBlockUi: (kind: 'crafting_table' | 'furnace' | 'chest', key: string) => void;
  onChatMessage: (msg: ChatMessage) => void;
  onPlayerDeath: (reason: string) => void;
  onPointerLockChange: (locked: boolean) => void;
  onLocalBlockEdit?: (x: number, y: number, z: number, blockId: number) => void;
  onLocalPlayerMove?: (state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    heldItemId: number;
    swinging: boolean;
    sneaking: boolean;
    health: number;
  }) => void;
  onRequestSave?: (snapshot: SavedWorldData) => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _skyDay = new THREE.Color(0x7fb4ff);
const _skySunset = new THREE.Color(0xe88754);
const _skyNight = new THREE.Color(0x0b1226);
const _skyRain = new THREE.Color(0x5b697c);
const _tmpColor = new THREE.Color();

export class KapsCraftEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private settings: KapsCraftSettings;
  public audio: KapsCraftAudio;
  public atlasBundle: KapsCraftAtlasBundle;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  private opaqueMat: THREE.MeshStandardMaterial;
  private cutoutMat: THREE.MeshStandardMaterial;
  private transparentMat: THREE.MeshStandardMaterial;

  // Sky objects
  private skyGroup: THREE.Group;
  private sunMesh: THREE.Mesh;
  private moonMesh: THREE.Mesh;
  private starsPoints: THREE.Points;
  private cloudGroup: THREE.Group;
  private rainPoints: THREE.Points;

  // Selection, crack overlay, first-person arm/tool/block viewmodel, third-person self avatar
  private highlightBox: THREE.LineSegments;
  private crackMesh: THREE.Mesh;
  private handGroup: THREE.Group;
  private handArmMesh: THREE.Mesh;
  private handItemMesh: THREE.Mesh;
  private handToolGroup: THREE.Group;
  private selfAvatar: THREE.Group;

  // Zero-GC pooled break/explosion particles
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // World & chunk state
  private mode: 'panorama' | 'playing' | 'paused' = 'panorama';
  private worldData: SavedWorldData | null = null;
  private chunks = new Map<string, ChunkEntry>();
  private blockEdits = new Map<string, number>();
  private chests = new Map<string, (ItemStack | null)[]>();
  private furnaces = new Map<string, FurnaceState>();
  private tntFuses: TntFuse[] = [];

  // Entities
  private mobs: MobEntity[] = [];
  private mobMeshes = new Map<string, THREE.Group>();
  private remotePlayers = new Map<number, { state: RemotePlayerState; mesh: THREE.Group }>();

  // Player runtime state
  private body: PlayerBodyState = {
    x: 0.5,
    y: 26,
    z: 0.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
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
    fallStartY: 26,
    wasInAir: false,
  };

  private health = 20;
  private maxHealth = 20;
  private hunger = 20;
  private saturation = 5;
  private oxygen = 20;
  private xp = 0;
  private level = 0;
  private spawnX = 0.5;
  private spawnY = 26;
  private spawnZ = 0.5;
  private selectedSlot = 0;
  public inventory: (ItemStack | null)[] = new Array(36).fill(null);
  public armor: (ItemStack | null)[] = [null, null, null, null];

  private worldTime = 1800;
  private dayCount = 1;
  private weather: WeatherType = 'clear';
  private cameraMode: 'first' | 'third_back' | 'third_front' = 'first';

  // Input state
  private keys = new Set<string>();
  private jumpJustPressed = false;
  private lastSpaceTap = 0;
  private lastWTap = 0;
  private autoSprint = false;
  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private rightClickCooldown = 0;
  private pointerLocked = false;
  private contextLost = false;

  // Mining & swing animation
  private currentTarget: VoxelRaycastHit | null = null;
  private miningBlockKey = '';
  private miningElapsed = 0;
  private miningDuration = 1;
  private swingProgress = 0;
  private bobPhase = 0;
  private stepAccum = 0;
  private hurtFlashTimer = 0;
  private cameraTrauma = 0;

  // Loop & throttling
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private panoramaAngle = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsDisplay = 60;
  private hudTimer = 0;
  private netMoveTimer = 0;
  private autoSaveTimer = 0;
  private mobSpawnTimer = 0;
  private hungerTimer = 0;
  private rainTick = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, settings: KapsCraftSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.audio = new KapsCraftAudio();
    this.audio.setVolume(settings.masterVolume);
    this.audio.setMusicEnabled(settings.musicEnabled);

    // Detect software WebGL (SwiftShader / llvmpipe / headless Chromium)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param) || '');
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = _skyDay.clone();
    this.scene.fog = new THREE.Fog(_skyDay.getHex(), 26, 78);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(settings.fov, w / Math.max(1, h), 0.08, 260);
    this.scene.add(this.camera);

    // Balanced warm sun + cool hemisphere lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xbbe0ff, 0x5c5346, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.35);
    this.sunLight.position.set(45, 72, 30);
    this.sunLight.castShadow = !this.isSoftwareGl && settings.shadows;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 180;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Procedural 16x16 pixel-art Minecraft texture atlas
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() ?? 4;
    this.atlasBundle = createProceduralAtlas(maxAniso);

    this.opaqueMat = new THREE.MeshStandardMaterial({
      map: this.atlasBundle.atlasTexture,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      color: 0xffffff,
    });
    this.cutoutMat = new THREE.MeshStandardMaterial({
      map: this.atlasBundle.atlasTexture,
      vertexColors: true,
      transparent: false,
      alphaTest: 0.45,
      depthWrite: true,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
      color: 0xffffff,
    });
    this.transparentMat = new THREE.MeshStandardMaterial({
      map: this.atlasBundle.atlasTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      roughness: 0.28,
      metalness: 0.08,
      side: THREE.DoubleSide,
      color: 0xffffff,
    });

    // Sky elements (Sun, Moon, Stars, Volumetric Voxel Clouds, Rain)
    this.skyGroup = new THREE.Group();
    this.sunMesh = new THREE.Mesh(
      new THREE.BoxGeometry(11, 11, 1.5),
      new THREE.MeshBasicMaterial({ color: 0xfff5b8, fog: false })
    );
    this.moonMesh = new THREE.Mesh(
      new THREE.BoxGeometry(9, 9, 1.5),
      new THREE.MeshBasicMaterial({ color: 0xdbeafe, fog: false })
    );
    this.skyGroup.add(this.sunMesh, this.moonMesh);

    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 0.85 + 0.1);
      const r = 140;
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph);
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starsPoints = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, transparent: true, opacity: 0, fog: false })
    );
    this.skyGroup.add(this.starsPoints);
    this.scene.add(this.skyGroup);

    // Volumetric Minecraft voxel clouds
    this.cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.84 });
    const cloudGeo = new THREE.BoxGeometry(1, 1.6, 1);
    for (let i = 0; i < 24; i++) {
      const cw = 8 + Math.floor(Math.random() * 14);
      const cd = 5 + Math.floor(Math.random() * 9);
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.scale.set(cw, 1, cd);
      m.position.set((Math.random() - 0.5) * 180, 56 + (i % 3) * 2.5, (Math.random() - 0.5) * 180);
      this.cloudGroup.add(m);
    }
    this.cloudGroup.visible = settings.clouds;
    this.scene.add(this.cloudGroup);

    // Rain particle system
    const rainCount = 420;
    const rainArr = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainArr[i * 3] = (Math.random() - 0.5) * 28;
      rainArr[i * 3 + 1] = Math.random() * 20;
      rainArr[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainArr, 3));
    this.rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({ color: 0x9ec5ff, size: 0.22, transparent: true, opacity: 0.72 })
    );
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);

    // Block highlight wireframe
    const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    this.highlightBox = new THREE.LineSegments(
      boxEdges,
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.85 })
    );
    this.highlightBox.visible = false;
    this.scene.add(this.highlightBox);

    // Block-breaking crack overlay cube
    this.crackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.012, 1.012, 1.012),
      new THREE.MeshBasicMaterial({
        map: this.atlasBundle.crackTextures[0],
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    this.crackMesh.visible = false;
    this.scene.add(this.crackMesh);

    // First-person held hand / block / 3D voxel tool viewmodel attached to camera
    this.handGroup = new THREE.Group();
    this.handArmMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.38, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xdba882, roughness: 0.8 })
    );
    this.handArmMesh.position.set(0.36, -0.34, -0.48);
    this.handArmMesh.rotation.set(0.38, -0.22, 0.22);

    this.handItemMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.22, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.72 })
    );
    this.handItemMesh.position.set(0.35, -0.26, -0.52);
    this.handItemMesh.rotation.set(0.22, 0.58, 0.08);
    this.handItemMesh.visible = false;

    this.handToolGroup = new THREE.Group();
    this.handToolGroup.position.set(0.36, -0.27, -0.52);
    this.handToolGroup.rotation.set(-0.22, -0.35, 0.18);
    this.handToolGroup.visible = false;

    this.handGroup.add(this.handArmMesh, this.handItemMesh, this.handToolGroup);
    this.handGroup.visible = false;
    this.camera.add(this.handGroup);

    // Third-person player avatar (visible in F5 mode)
    this.selfAvatar = buildPlayerAvatar('', '#22c55e');
    this.selfAvatar.visible = false;
    this.scene.add(this.selfAvatar);

    // Zero-GC particle pool (InstancedMesh)
    const maxParticles = 140;
    this.particleMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.14),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      maxParticles
    );
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({ active: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 1 });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    this.bindEvents();
    this.loadPanoramaWorld();
    this.lastTime = performance.now();
    this.startLoop();
  }

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored, false);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextMenu = (e: Event) => {
    e.preventDefault();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.keys.clear();
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.atlasBundle.atlasTexture.needsUpdate = true;
    for (const c of this.chunks.values()) {
      c.dirty = true;
    }
    this.rebuildDirtyChunks(64);
  };

  private onWindowBlur = () => {
    this.keys.clear();
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked) {
      this.mouseLeftHeld = false;
      this.mouseRightHeld = false;
      this.miningElapsed = 0;
      this.crackMesh.visible = false;
    }
    this.callbacks.onPointerLockChange(this.pointerLocked);
    this.emitHud();
  };

  public requestPointerLock() {
    if (this.mode !== 'playing') return;
    this.audio.unlock();
    try {
      const maybePromise = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {}
  }

  public exitPointerLock() {
    try {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } catch {}
  }

  public applySettings(next: KapsCraftSettings) {
    this.settings = { ...next };
    this.camera.fov = next.fov;
    this.camera.updateProjectionMatrix();
    this.audio.setVolume(next.masterVolume);
    this.audio.setMusicEnabled(next.musicEnabled);
    this.cloudGroup.visible = next.clouds;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadows;
    this.sunLight.castShadow = !this.isSoftwareGl && next.shadows;
    const fogFar = Math.max(46, next.renderDistance * CHUNK_SIZE * 0.95);
    (this.scene.fog as THREE.Fog).near = fogFar * 0.42;
    (this.scene.fog as THREE.Fog).far = fogFar;
    this.emitHud();
  }

  public setMode(mode: 'panorama' | 'playing' | 'paused') {
    this.mode = mode;
    if (mode !== 'playing') {
      this.keys.clear();
      this.mouseLeftHeld = false;
      this.mouseRightHeld = false;
      this.exitPointerLock();
    }
    if (mode === 'panorama') {
      this.handGroup.visible = false;
      this.highlightBox.visible = false;
      this.crackMesh.visible = false;
      this.selfAvatar.visible = false;
      this.audio.stopMusic();
      this.loadPanoramaWorld();
    } else if (mode === 'playing') {
      this.handGroup.visible = this.cameraMode === 'first';
      this.audio.startAmbientMusic();
      this.emitHud();
    }
  }

  private clearWorldMeshes() {
    for (const c of this.chunks.values()) {
      if (c.opaqueMesh) {
        this.scene.remove(c.opaqueMesh);
        c.opaqueMesh.geometry.dispose();
      }
      if (c.cutoutMesh) {
        this.scene.remove(c.cutoutMesh);
        c.cutoutMesh.geometry.dispose();
      }
      if (c.transparentMesh) {
        this.scene.remove(c.transparentMesh);
        c.transparentMesh.geometry.dispose();
      }
    }
    this.chunks.clear();
    for (const m of this.mobMeshes.values()) {
      this.scene.remove(m);
    }
    this.mobMeshes.clear();
    this.mobs = [];
    for (const r of this.remotePlayers.values()) {
      this.scene.remove(r.mesh);
    }
    this.remotePlayers.clear();
    for (const t of this.tntFuses) {
      this.scene.remove(t.mesh);
    }
    this.tntFuses = [];
  }

  private loadPanoramaWorld() {
    this.clearWorldMeshes();
    this.handGroup.visible = false;
    this.highlightBox.visible = false;
    this.crackMesh.visible = false;
    this.selfAvatar.visible = false;
    this.panoramaAngle = 0.95;
    this.worldData = {
      config: {
        id: 'panorama',
        name: 'Panorama',
        seed: 'kapscraft2026',
        seedNum: 20260405,
        worldType: 'default',
        gameMode: 'creative',
        difficulty: 'peaceful',
        structures: true,
        bonusChest: false,
        allowCheats: true,
        createdAt: Date.now(),
        lastPlayedAt: Date.now(),
      },
      player: {
        x: 0, y: 34, z: 0, yaw: 0, pitch: -0.25,
        health: 20, maxHealth: 20, hunger: 20, saturation: 5, oxygen: 20,
        xp: 0, level: 0, spawnX: 0, spawnY: 34, spawnZ: 0,
        selectedSlot: 0, inventory: new Array(36).fill(null), armor: [null, null, null, null], flying: true,
      },
      worldTime: 2400,
      dayCount: 1,
      weather: 'clear',
      blockEdits: {},
      chests: {},
      furnaces: {},
    };
    this.blockEdits.clear();
    this.worldTime = 2400;
    this.weather = 'clear';
    const rad = this.isSoftwareGl ? 2 : 3;
    for (let cz = -rad; cz <= rad; cz++) {
      for (let cx = -rad; cx <= rad; cx++) {
        this.ensureChunk(cx, cz);
      }
    }
    this.rebuildDirtyChunks(60);
  }

  public loadWorld(saved: SavedWorldData) {
    this.clearWorldMeshes();
    this.worldData = JSON.parse(JSON.stringify(saved));
    const wd = this.worldData!;

    this.blockEdits.clear();
    for (const [k, v] of Object.entries(wd.blockEdits || {})) {
      this.blockEdits.set(k, v);
    }
    this.chests.clear();
    for (const [k, v] of Object.entries(wd.chests || {})) {
      this.chests.set(k, v);
    }
    this.furnaces.clear();
    for (const [k, v] of Object.entries(wd.furnaces || {})) {
      this.furnaces.set(k, v);
    }

    const p = wd.player;
    this.body = {
      x: p.x,
      y: p.y,
      z: p.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: p.yaw,
      pitch: p.pitch,
      onGround: false,
      inWater: false,
      inLava: false,
      onLadder: false,
      flying: p.flying || wd.config.gameMode === 'creative',
      sneaking: false,
      sprinting: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      fallStartY: p.y,
      wasInAir: false,
    };
    this.health = p.health;
    this.maxHealth = p.maxHealth || 20;
    this.hunger = p.hunger;
    this.saturation = p.saturation ?? 5;
    this.oxygen = p.oxygen ?? 20;
    this.xp = p.xp || 0;
    this.level = p.level || 0;
    this.spawnX = p.spawnX;
    this.spawnY = p.spawnY;
    this.spawnZ = p.spawnZ;
    this.selectedSlot = p.selectedSlot || 0;
    this.inventory = p.inventory.length === 36 ? p.inventory : new Array(36).fill(null);
    this.armor = p.armor?.length === 4 ? p.armor : [null, null, null, null];
    this.worldTime = wd.worldTime ?? 1800;
    this.dayCount = wd.dayCount ?? 1;
    this.weather = wd.weather ?? 'clear';

    // Synchronously generate core chunks around player so frame 1 is fully populated
    const pcx = Math.floor(this.body.x / CHUNK_SIZE);
    const pcz = Math.floor(this.body.z / CHUNK_SIZE);
    const initRad = this.isSoftwareGl ? 2 : Math.min(3, this.settings.renderDistance);
    for (let dz = -initRad; dz <= initRad; dz++) {
      for (let dx = -initRad; dx <= initRad; dx++) {
        this.ensureChunk(pcx + dx, pcz + dz);
      }
    }
    this.rebuildDirtyChunks(64);

    // Ensure player is never inside solid ground
    while (isBlockSolid(this.getBlock(Math.floor(this.body.x), Math.floor(this.body.y), Math.floor(this.body.z))) && this.body.y < WORLD_HEIGHT - 2) {
      this.body.y += 1;
    }

    // Spawn a few nearby passive animals immediately so the world feels alive
    this.spawnInitialMobs();
    this.updateHeldItemVisual();
    this.setMode('playing');
    this.emitHud();
  }

  public getWorldSnapshot(): SavedWorldData | null {
    if (!this.worldData || this.worldData.config.id === 'panorama') return null;
    const editsObj: Record<string, number> = {};
    for (const [k, v] of this.blockEdits.entries()) editsObj[k] = v;
    const chestsObj: Record<string, (ItemStack | null)[]> = {};
    for (const [k, v] of this.chests.entries()) chestsObj[k] = v;
    const furnacesObj: Record<string, FurnaceState> = {};
    for (const [k, v] of this.furnaces.entries()) furnacesObj[k] = v;

    return {
      config: { ...this.worldData.config, lastPlayedAt: Date.now() },
      player: {
        x: this.body.x,
        y: this.body.y,
        z: this.body.z,
        yaw: this.body.yaw,
        pitch: this.body.pitch,
        health: this.health,
        maxHealth: this.maxHealth,
        hunger: this.hunger,
        saturation: this.saturation,
        oxygen: this.oxygen,
        xp: this.xp,
        level: this.level,
        spawnX: this.spawnX,
        spawnY: this.spawnY,
        spawnZ: this.spawnZ,
        selectedSlot: this.selectedSlot,
        inventory: this.inventory.map((s) => (s ? { ...s } : null)),
        armor: this.armor.map((s) => (s ? { ...s } : null)),
        flying: this.body.flying,
      },
      worldTime: Math.floor(this.worldTime),
      dayCount: this.dayCount,
      weather: this.weather,
      blockEdits: editsObj,
      chests: chestsObj,
      furnaces: furnacesObj,
    };
  }

  public getChest(key: string): (ItemStack | null)[] {
    let slots = this.chests.get(key);
    if (!slots) {
      slots = new Array(27).fill(null);
      this.chests.set(key, slots);
    }
    return slots;
  }

  public getFurnace(key: string): FurnaceState {
    let f = this.furnaces.get(key);
    if (!f) {
      f = { input: null, fuel: null, output: null, burnTime: 0, burnMax: 0, cookTime: 0 };
      this.furnaces.set(key, f);
    }
    return f;
  }

  public selectHotbarSlot(index: number) {
    this.selectedSlot = ((index % 9) + 9) % 9;
    this.miningElapsed = 0;
    this.miningBlockKey = '';
    this.crackMesh.visible = false;
    this.updateHeldItemVisual();
    this.emitHud();
  }

  public syncInventoryChanged() {
    this.updateHeldItemVisual();
    this.emitHud();
  }

  public respawnPlayer() {
    this.body.x = this.spawnX;
    this.body.y = this.spawnY + 0.2;
    this.body.z = this.spawnZ;
    this.body.vx = 0;
    this.body.vy = 0;
    this.body.vz = 0;
    this.health = this.maxHealth;
    this.hunger = 20;
    this.oxygen = 20;
    this.setMode('playing');
    this.emitHud();
  }

  public setGameMode(mode: GameMode) {
    if (!this.worldData) return;
    this.worldData.config.gameMode = mode;
    if (mode !== 'creative') this.body.flying = false;
    this.emitHud();
  }

  public setDifficulty(diff: Difficulty) {
    if (!this.worldData) return;
    this.worldData.config.difficulty = diff;
    this.emitHud();
  }

  public setWorldTimeAndWeather(time: number, weather?: WeatherType) {
    this.worldTime = ((time % 24000) + 24000) % 24000;
    if (weather) this.weather = weather;
    this.emitHud();
  }

  public executeCommand(raw: string): boolean {
    if (!this.worldData) return false;
    const res = parseMinecraftCommand(raw, this.worldData.config.allowCheats || this.worldData.config.gameMode === 'creative');
    if (!res.ok) {
      this.pushSystemChat(res.message, '#f87171');
      return false;
    }
    if (res.action) {
      switch (res.action.type) {
        case 'time':
          this.worldTime = res.action.value;
          break;
        case 'gamemode':
          this.setGameMode(res.action.mode);
          break;
        case 'tp':
          this.body.x = res.action.x;
          this.body.y = res.action.y;
          this.body.z = res.action.z;
          this.body.vx = this.body.vy = this.body.vz = 0;
          break;
        case 'give':
          addItemToInventory(this.inventory, res.action.itemId, res.action.count);
          this.updateHeldItemVisual();
          break;
        case 'weather':
          this.weather = res.action.weather;
          break;
        case 'heal':
          this.health = this.maxHealth;
          this.hunger = 20;
          this.oxygen = 20;
          break;
        case 'clear':
          this.inventory.fill(null);
          this.updateHeldItemVisual();
          break;
        case 'seed':
          this.pushSystemChat(`Dünya Tohumu (Seed): ${this.worldData.config.seed}`, '#4ade80');
          return true;
      }
    }
    if (res.message) this.pushSystemChat(res.message, '#a3e635');
    this.emitHud();
    return true;
  }

  private pushSystemChat(text: string, color = '#fde047') {
    this.callbacks.onChatMessage({
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: 'Sistem',
      text,
      color,
      system: true,
      timestamp: Date.now(),
    });
  }

  // --- MULTIPLAYER SYNC METHODS ---
  public applyRemoteBlockEdit(x: number, y: number, z: number, blockId: number) {
    this.setBlockInternal(x, y, z, blockId, false);
  }

  public updateRemotePlayer(state: RemotePlayerState) {
    let entry = this.remotePlayers.get(state.userId);
    if (!entry) {
      const mesh = buildPlayerAvatar(state.username, state.color || '#38bdf8');
      mesh.position.set(state.x, state.y, state.z);
      this.scene.add(mesh);
      entry = { state: { ...state }, mesh };
      this.remotePlayers.set(state.userId, entry);
    } else {
      entry.state = { ...state, lastUpdate: performance.now() };
    }
  }

  public removeRemotePlayer(userId: number) {
    const entry = this.remotePlayers.get(userId);
    if (entry) {
      this.scene.remove(entry.mesh);
      this.remotePlayers.delete(userId);
    }
    this.emitHud();
  }

  // --- CHUNK & BLOCK ACCESS ---
  private ensureChunk(cx: number, cz: number): ChunkEntry {
    const key = chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) return existing;

    const wd = this.worldData!;
    const gen = generateChunkData(cx, cz, wd.config.seedNum, wd.config.worldType, wd.config.structures);

    // Apply persisted edits inside this chunk
    const minX = cx * CHUNK_SIZE;
    const minZ = cz * CHUNK_SIZE;
    for (const [ek, bid] of this.blockEdits.entries()) {
      const [bx, by, bz] = ek.split(',').map(Number);
      if (bx >= minX && bx < minX + CHUNK_SIZE && bz >= minZ && bz < minZ + CHUNK_SIZE && by >= 0 && by < WORLD_HEIGHT) {
        gen.blocks[voxelIndex(bx - minX, by, bz - minZ)] = bid;
      }
    }

    const entry: ChunkEntry = {
      cx,
      cz,
      blocks: gen.blocks,
      opaqueMesh: null,
      cutoutMesh: null,
      transparentMesh: null,
      dirty: true,
    };
    this.chunks.set(key, entry);

    // Mark adjacent chunks dirty so boundary face culling stays watertight
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nb = this.chunks.get(chunkKey(cx + dx, cz + dz));
      if (nb) nb.dirty = true;
    }

    return entry;
  }

  private isChunkLoaded = (wx: number, wz: number): boolean => {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    return this.chunks.has(chunkKey(cx, cz));
  };

  public getBlock = (wx: number, y: number, wz: number): number => {
    if (y < 0 || y >= WORLD_HEIGHT) return BLOCK.AIR;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) return BLOCK.AIR;
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk.blocks[voxelIndex(lx, y, lz)];
  };

  public setBlock(wx: number, y: number, wz: number, blockId: number) {
    this.setBlockInternal(wx, y, wz, blockId, true);
  }

  private setBlockInternal(wx: number, y: number, wz: number, blockId: number, broadcast: boolean) {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.ensureChunk(cx, cz);
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;

    chunk.blocks[voxelIndex(lx, y, lz)] = blockId;
    chunk.dirty = true;
    this.blockEdits.set(blockKey(wx, y, wz), blockId);

    // Mark neighboring chunk dirty if on edge
    if (lx === 0) { const n = this.chunks.get(chunkKey(cx - 1, cz)); if (n) n.dirty = true; }
    if (lx === CHUNK_SIZE - 1) { const n = this.chunks.get(chunkKey(cx + 1, cz)); if (n) n.dirty = true; }
    if (lz === 0) { const n = this.chunks.get(chunkKey(cx, cz - 1)); if (n) n.dirty = true; }
    if (lz === CHUNK_SIZE - 1) { const n = this.chunks.get(chunkKey(cx, cz + 1)); if (n) n.dirty = true; }

    this.rebuildDirtyChunks(6);
    if (broadcast) {
      this.callbacks.onLocalBlockEdit?.(wx, y, wz, blockId);
    }
  }

  private rebuildDirtyChunks(budget = 4) {
    const pcx = Math.floor(this.body.x / CHUNK_SIZE);
    const pcz = Math.floor(this.body.z / CHUNK_SIZE);
    const dirtyList: ChunkEntry[] = [];
    for (const c of this.chunks.values()) {
      if (c.dirty) dirtyList.push(c);
    }
    if (dirtyList.length === 0) return;

    // Prioritize chunks closest to the player so edits and nearby terrain never lag behind
    dirtyList.sort((a, b) => {
      const da = (a.cx - pcx) * (a.cx - pcx) + (a.cz - pcz) * (a.cz - pcz);
      const db = (b.cx - pcx) * (b.cx - pcx) + (b.cz - pcz) * (b.cz - pcz);
      return da - db;
    });

    const count = Math.min(budget, dirtyList.length);
    for (let i = 0; i < count; i++) {
      const c = dirtyList[i];
      this.buildThreeChunkMesh(c);
      c.dirty = false;
    }
  }

  private buildThreeChunkMesh(c: ChunkEntry) {
    if (c.opaqueMesh) {
      this.scene.remove(c.opaqueMesh);
      c.opaqueMesh.geometry.dispose();
      c.opaqueMesh = null;
    }
    if (c.cutoutMesh) {
      this.scene.remove(c.cutoutMesh);
      c.cutoutMesh.geometry.dispose();
      c.cutoutMesh = null;
    }
    if (c.transparentMesh) {
      this.scene.remove(c.transparentMesh);
      c.transparentMesh.geometry.dispose();
      c.transparentMesh = null;
    }

    const buffers = buildChunkMeshData(c.cx, c.cz, this.getBlock, this.isChunkLoaded);
    const ox = c.cx * CHUNK_SIZE;
    const oz = c.cz * CHUNK_SIZE;

    const makeGeo = (b: typeof buffers.opaque) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(b.uvs, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(b.colors, 3));
      geo.setIndex(new THREE.BufferAttribute(b.indices, 1));
      geo.computeBoundingSphere();
      return geo;
    };

    if (buffers.opaque.indices.length > 0) {
      const mesh = new THREE.Mesh(makeGeo(buffers.opaque), this.opaqueMat);
      mesh.position.set(ox, 0, oz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      c.opaqueMesh = mesh;
    }

    if (buffers.cutout.indices.length > 0) {
      const mesh = new THREE.Mesh(makeGeo(buffers.cutout), this.cutoutMat);
      mesh.position.set(ox, 0, oz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      c.cutoutMesh = mesh;
    }

    if (buffers.transparent.indices.length > 0) {
      const mesh = new THREE.Mesh(makeGeo(buffers.transparent), this.transparentMat);
      mesh.position.set(ox, 0, oz);
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      c.transparentMesh = mesh;
    }
  }

  private streamChunksAroundPlayer() {
    if (!this.worldData) return;
    const pcx = Math.floor(this.body.x / CHUNK_SIZE);
    const pcz = Math.floor(this.body.z / CHUNK_SIZE);
    const rad = this.isSoftwareGl ? Math.min(3, this.settings.renderDistance) : this.settings.renderDistance;

    // Load up to 2 missing chunks per tick (closest first)
    let created = 0;
    for (let r = 0; r <= rad && created < 2; r++) {
      for (let dz = -r; dz <= r && created < 2; dz++) {
        for (let dx = -r; dx <= r && created < 2; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const k = chunkKey(pcx + dx, pcz + dz);
          if (!this.chunks.has(k)) {
            this.ensureChunk(pcx + dx, pcz + dz);
            created++;
          }
        }
      }
    }

    // Unload distant chunks
    const unloadRad = rad + 2;
    for (const [key, c] of this.chunks.entries()) {
      if (Math.abs(c.cx - pcx) > unloadRad || Math.abs(c.cz - pcz) > unloadRad) {
        if (c.opaqueMesh) {
          this.scene.remove(c.opaqueMesh);
          c.opaqueMesh.geometry.dispose();
        }
        if (c.cutoutMesh) {
          this.scene.remove(c.cutoutMesh);
          c.cutoutMesh.geometry.dispose();
        }
        if (c.transparentMesh) {
          this.scene.remove(c.transparentMesh);
          c.transparentMesh.geometry.dispose();
        }
        this.chunks.delete(key);
      }
    }

    this.rebuildDirtyChunks(4);
  }

  public cycleCameraMode() {
    if (this.mode !== 'playing') return;
    this.cameraMode =
      this.cameraMode === 'first'
        ? 'third_back'
        : this.cameraMode === 'third_back'
          ? 'third_front'
          : 'first';
    this.handGroup.visible = this.cameraMode === 'first';
    this.selfAvatar.visible = this.cameraMode !== 'first';
    this.emitHud();
  }

  // --- INPUT HANDLERS ---
  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;
    // Block browser-hazard keys in ALL modes so F5 never reloads, Tab/Alt/Backspace never steal focus
    if (
      code === 'F5' ||
      code === 'F3' ||
      code === 'F1' ||
      code === 'Tab' ||
      code === 'AltLeft' ||
      code === 'AltRight' ||
      code === 'Backspace' ||
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      ((e.ctrlKey || e.metaKey) && ['KeyW', 'KeyR', 'KeyS', 'KeyD', 'KeyA', 'KeyF', 'KeyG', 'KeyH', 'KeyK', 'KeyL', 'KeyP', 'KeyT', 'KeyE', 'KeyQ', 'KeyU'].includes(code))
    ) {
      e.preventDefault();
    }

    if (this.mode !== 'playing') return;

    if (!this.keys.has(code)) {
      this.keys.add(code);
      if (code === 'Space') {
        this.jumpJustPressed = true;
        const now = performance.now();
        if (this.worldData?.config.gameMode === 'creative' && now - this.lastSpaceTap < 280) {
          this.body.flying = !this.body.flying;
          this.body.vy = 0;
          this.emitHud();
        }
        this.lastSpaceTap = now;
      }
      if (code === 'KeyW') {
        const now = performance.now();
        if (now - this.lastWTap < 280) this.keys.add('__doubleW');
        this.lastWTap = now;
      }
      if (code === 'KeyV') {
        this.autoSprint = !this.autoSprint;
        this.pushSystemChat(
          this.autoSprint ? 'Otomatik koşu: AÇIK (V ile kapatabilirsin)' : 'Otomatik koşu: KAPALI',
          '#86efac'
        );
      }
      if (code.startsWith('Digit')) {
        const n = Number(code.slice(5));
        if (n >= 1 && n <= 9) this.selectHotbarSlot(n - 1);
      }
      if (code === 'F5') {
        this.cycleCameraMode();
      }
      if (code === 'KeyQ') {
        if (this.worldData?.config.gameMode === 'creative' && this.currentTarget) {
          this.inventory[this.selectedSlot] = { id: this.currentTarget.blockId, count: 64 };
          this.updateHeldItemVisual();
          this.emitHud();
        }
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyW') this.keys.delete('__doubleW');
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.mode !== 'playing' || !this.pointerLocked) return;
    const sens = 0.0022 * this.settings.sensitivity;
    this.body.yaw -= e.movementX * sens;
    const yMul = this.settings.invertY ? 1 : -1;
    this.body.pitch = Math.max(-Math.PI * 0.49, Math.min(Math.PI * 0.49, this.body.pitch + e.movementY * sens * yMul));
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.mode !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }
    if (e.button === 0) {
      this.mouseLeftHeld = true;
      this.swingProgress = 1;
      this.tryAttackMob();
    } else if (e.button === 2) {
      this.mouseRightHeld = true;
      this.performRightClickAction();
    } else if (e.button === 1 && this.worldData?.config.gameMode === 'creative' && this.currentTarget) {
      this.inventory[this.selectedSlot] = { id: this.currentTarget.blockId, count: 64 };
      this.updateHeldItemVisual();
      this.emitHud();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
      this.miningElapsed = 0;
      this.crackMesh.visible = false;
    } else if (e.button === 2) {
      this.mouseRightHeld = false;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode !== 'playing') return;
    if (e.target !== this.renderer.domElement && !this.pointerLocked) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    this.selectHotbarSlot(this.selectedSlot + dir);
  };

  private getLookDirection(): [number, number, number] {
    const cp = Math.cos(this.body.pitch);
    return [-Math.sin(this.body.yaw) * cp, Math.sin(this.body.pitch), -Math.cos(this.body.yaw) * cp];
  }

  private tryAttackMob(): boolean {
    const eyeY = this.body.y + (this.body.sneaking ? PLAYER_SNEAK_EYE_HEIGHT : PLAYER_EYE_HEIGHT);
    const [dx, dy, dz] = this.getLookDirection();
    let bestMob: MobEntity | null = null;
    let bestDist = 4.2;

    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      const mx = m.x - this.body.x;
      const my = m.y + 0.85 - eyeY;
      const mz = m.z - this.body.z;
      const dist = Math.hypot(mx, my, mz);
      if (dist > bestDist) continue;
      const dot = (mx * dx + my * dy + mz * dz) / (dist || 1);
      if (dot > 0.86) {
        bestDist = dist;
        bestMob = m;
      }
    }

    if (!bestMob) return false;
    const held = this.inventory[this.selectedSlot];
    const dmg = getItemAttackDamage(held?.id ?? null);
    bestMob.hp -= dmg;
    bestMob.hitFlash = 0.2;
    bestMob.vy = 4.4;
    bestMob.vx = dx * 5.2;
    bestMob.vz = dz * 5.2;
    this.audio.playHit();
    this.spawnParticles(bestMob.x, bestMob.y + 0.9, bestMob.z, 0xdc2626, 8);
    this.damageHeldTool();

    if (bestMob.hp <= 0) {
      const drop = getMobDrops(bestMob.kind);
      addItemToInventory(this.inventory, drop.id, drop.count);
      this.gainXp(drop.xp);
      this.emitHud();
    }
    return true;
  }

  private performRightClickAction() {
    if (this.rightClickCooldown > 0) return;
    this.rightClickCooldown = 0.2;
    const held = this.inventory[this.selectedSlot];
    const heldDef = held ? getBlockDef(held.id) : null;
    const gameMode = this.worldData?.config.gameMode ?? 'survival';

    // 1. Interact with targeted interactive block (unless sneaking to place on it)
    if (this.currentTarget && !this.body.sneaking && isBlockInteractable(this.currentTarget.blockId)) {
      const { x, y, z, blockId } = this.currentTarget;
      const key = blockKey(x, y, z);

      if (blockId === BLOCK.CRAFTING_TABLE) {
        this.audio.playClick();
        this.callbacks.onOpenBlockUi('crafting_table', key);
        return;
      }
      if (blockId === BLOCK.FURNACE || blockId === BLOCK.FURNACE_LIT) {
        this.audio.playClick();
        this.callbacks.onOpenBlockUi('furnace', key);
        return;
      }
      if (blockId === BLOCK.CHEST) {
        this.audio.playDoor();
        this.callbacks.onOpenBlockUi('chest', key);
        return;
      }
      if (blockId === BLOCK.DOOR_CLOSED || blockId === BLOCK.DOOR_OPEN) {
        this.audio.playDoor();
        this.setBlock(x, y, z, blockId === BLOCK.DOOR_CLOSED ? BLOCK.DOOR_OPEN : BLOCK.DOOR_CLOSED);
        return;
      }
      if (blockId === BLOCK.BED) {
        this.spawnX = x + 0.5;
        this.spawnY = y + 1.05;
        this.spawnZ = z + 0.5;
        if (this.worldTime >= 11500 || this.worldTime < 500) {
          this.worldTime = 1200;
          this.dayCount += 1;
          this.weather = 'clear';
          this.pushSystemChat('Uyudun ve yeni bir güne uyandın! Doğma noktan güncellendi.', '#93c5fd');
        } else {
          this.pushSystemChat('Doğma noktan bu yatak olarak ayarlandı. (Gece olunca uyuyabilirsin.)', '#93c5fd');
        }
        this.emitHud();
        return;
      }
      if (blockId === BLOCK.TNT) {
        this.igniteTnt(x, y, z);
        return;
      }
    }

    // 2. Eat food if hungry
    if (held && heldDef && heldDef.foodHunger && (this.hunger < 20 || held.id === ITEM.GOLDEN_APPLE)) {
      this.hunger = Math.min(20, this.hunger + heldDef.foodHunger);
      this.saturation = Math.min(20, this.saturation + (heldDef.foodSaturation ?? 2));
      if (held.id === ITEM.GOLDEN_APPLE) {
        this.health = Math.min(this.maxHealth, this.health + 8);
      }
      if (gameMode !== 'creative') {
        held.count -= 1;
        if (held.count <= 0) this.inventory[this.selectedSlot] = null;
      }
      this.audio.playEat();
      this.swingProgress = 1;
      this.updateHeldItemVisual();
      this.emitHud();
      return;
    }

    // 3. Equip armor on right-click
    if (held && heldDef?.armorSlot) {
      const slotIdx =
        heldDef.armorSlot === 'helmet' ? 0 :
        heldDef.armorSlot === 'chestplate' ? 1 :
        heldDef.armorSlot === 'leggings' ? 2 : 3;
      const prev = this.armor[slotIdx];
      this.armor[slotIdx] = held;
      this.inventory[this.selectedSlot] = prev;
      this.audio.playClick();
      this.updateHeldItemVisual();
      this.emitHud();
      return;
    }

    // 4. Water bucket placement / pickup
    if (held && held.id === ITEM.WATER_BUCKET && this.currentTarget) {
      const px = this.currentTarget.x + this.currentTarget.nx;
      const py = this.currentTarget.y + this.currentTarget.ny;
      const pz = this.currentTarget.z + this.currentTarget.nz;
      if (py >= 1 && py < WORLD_HEIGHT - 1) {
        this.setBlock(px, py, pz, BLOCK.WATER);
        if (gameMode !== 'creative') this.inventory[this.selectedSlot] = { id: ITEM.BUCKET, count: 1 };
        this.audio.playSplash();
        this.emitHud();
        return;
      }
    }

    // 5. Place block
    if (!held || !heldDef?.isBlock || !this.currentTarget || gameMode === 'adventure') return;
    const px = this.currentTarget.x + this.currentTarget.nx;
    const py = this.currentTarget.y + this.currentTarget.ny;
    const pz = this.currentTarget.z + this.currentTarget.nz;
    if (py < 1 || py >= WORLD_HEIGHT - 1) return;

    if (heldDef.solid && doesBlockOverlapPlayer(px, py, pz, this.body.x, this.body.y, this.body.z)) {
      return;
    }

    this.setBlock(px, py, pz, held.id);
    this.audio.playBlockPlace(heldDef.soundGroup);
    this.swingProgress = 1;

    if (gameMode !== 'creative') {
      held.count -= 1;
      if (held.count <= 0) this.inventory[this.selectedSlot] = null;
      this.updateHeldItemVisual();
    }
    this.emitHud();
  }

  private igniteTnt(x: number, y: number, z: number) {
    this.setBlock(x, y, z, BLOCK.AIR);
    this.audio.playCreeperHiss();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.98, 0.98),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xffffff, emissiveIntensity: 0.4 })
    );
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.scene.add(mesh);
    this.tntFuses.push({ x, y, z, timer: 2.2, mesh });
  }

  private detonateExplosion(cx: number, cy: number, cz: number, radius = 3) {
    this.audio.playExplosion();
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.85);
    this.spawnParticles(cx + 0.5, cy + 0.5, cz + 0.5, 0xf97316, 26);

    for (let dy = -radius; dy <= radius; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy + dz * dz > radius * radius + 1) continue;
          const bx = cx + dx;
          const by = cy + dy;
          const bz = cz + dz;
          if (by <= 1 || by >= WORLD_HEIGHT - 1) continue;
          const bid = this.getBlock(bx, by, bz);
          if (bid === BLOCK.AIR || bid === BLOCK.BEDROCK || bid === BLOCK.OBSIDIAN) continue;
          if (bid === BLOCK.TNT) {
            this.igniteTnt(bx, by, bz);
          } else {
            this.setBlock(bx, by, bz, BLOCK.AIR);
          }
        }
      }
    }

    const pDist = Math.hypot(this.body.x - (cx + 0.5), this.body.y - cy, this.body.z - (cz + 0.5));
    if (pDist < radius + 2) {
      this.applyPlayerDamage(Math.round((radius + 2 - pDist) * 2.5), 'Patlama');
    }
  }

  private damageHeldTool() {
    if (this.worldData?.config.gameMode === 'creative') return;
    const held = this.inventory[this.selectedSlot];
    if (!held || held.durability === undefined) return;
    held.durability -= 1;
    if (held.durability <= 0) {
      this.inventory[this.selectedSlot] = null;
      this.audio.playBlockBreak('wood');
      this.updateHeldItemVisual();
    }
  }

  private gainXp(amount: number) {
    this.xp += amount;
    this.audio.playXp();
    const needed = 12 + this.level * 5;
    if (this.xp >= needed) {
      this.xp -= needed;
      this.level += 1;
      this.audio.playLevelUp();
    }
  }

  private getArmorDefense(): number {
    let total = 0;
    for (const a of this.armor) {
      if (a) total += getBlockDef(a.id).armorDefense ?? 0;
    }
    return Math.min(20, total);
  }

  private applyPlayerDamage(rawAmount: number, reason: string) {
    if (!this.worldData || this.worldData.config.gameMode === 'creative' || this.health <= 0) return;
    if (rawAmount <= 0) return;
    const armorPts = this.getArmorDefense();
    const reduction = 1 - Math.min(0.76, armorPts * 0.038);
    const dmg = Math.max(0.5, rawAmount * reduction);
    this.health = Math.max(0, this.health - dmg);
    this.hurtFlashTimer = 0.25;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.45);
    this.audio.playPlayerHurt();

    if (this.health <= 0) {
      this.setMode('paused');
      this.callbacks.onPlayerDeath(reason);
    }
    this.emitHud();
  }

  private spawnParticles(x: number, y: number, z: number, colorHex: number, count: number) {
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.5;
      slot.y = y + (Math.random() - 0.5) * 0.5;
      slot.z = z + (Math.random() - 0.5) * 0.5;
      slot.vx = (Math.random() - 0.5) * 4.5;
      slot.vy = 2.0 + Math.random() * 3.8;
      slot.vz = (Math.random() - 0.5) * 4.5;
      slot.life = 0;
      slot.maxLife = 0.35 + Math.random() * 0.35;
      slot.scale = 0.65 + Math.random() * 0.7;
      this.particleMesh.setColorAt(this.particleCursor === 0 ? this.particles.length - 1 : this.particleCursor - 1, _color);
    }
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private updateHeldItemVisual() {
    const held = this.inventory[this.selectedSlot];
    // Clear previous tool children
    while (this.handToolGroup.children.length > 0) {
      const child = this.handToolGroup.children.pop() as THREE.Mesh;
      child.geometry?.dispose?.();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else (child.material as THREE.Material)?.dispose?.();
    }

    if (!held) {
      this.handArmMesh.visible = true;
      this.handItemMesh.visible = false;
      this.handToolGroup.visible = false;
      return;
    }

    const def = getBlockDef(held.id);
    const mainColor = def.iconColor.startsWith('#') ? def.iconColor : '#94a3b8';

    if (def.toolKind) {
      // Authentic multi-part 3D voxel tool (handle + head/blade)
      this.handArmMesh.visible = false;
      this.handItemMesh.visible = false;
      this.handToolGroup.visible = true;

      const handleMat = new THREE.MeshStandardMaterial({ color: 0x7a5229, roughness: 0.85 });
      const headMat = new THREE.MeshStandardMaterial({
        color: mainColor,
        roughness: def.toolKind === 'sword' ? 0.35 : 0.48,
        metalness: mainColor === '#38bdf8' || mainColor === '#cbd5e1' || mainColor === '#facc15' ? 0.35 : 0.08,
      });

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.34, 0.036), handleMat);
      handle.position.set(0, -0.02, 0);
      this.handToolGroup.add(handle);

      if (def.toolKind === 'pickaxe') {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.048, 0.24), headMat);
        bar.position.set(0, 0.14, 0);
        const tipF = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, 0.045), headMat);
        tipF.position.set(0, 0.10, -0.11);
        const tipB = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, 0.045), headMat);
        tipB.position.set(0, 0.10, 0.11);
        this.handToolGroup.add(bar, tipF, tipB);
      } else if (def.toolKind === 'axe') {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.13, 0.13), headMat);
        blade.position.set(0, 0.11, -0.05);
        this.handToolGroup.add(blade);
      } else if (def.toolKind === 'shovel') {
        const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.036), headMat);
        scoop.position.set(0, 0.17, 0);
        this.handToolGroup.add(scoop);
      } else if (def.toolKind === 'sword') {
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.032, 0.14), handleMat);
        guard.position.set(0, 0.02, 0);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.32, 0.068), headMat);
        blade.position.set(0, 0.19, 0);
        this.handToolGroup.add(guard, blade);
      }
      return;
    }

    // Block or item held in hand
    this.handArmMesh.visible = false;
    this.handToolGroup.visible = false;
    this.handItemMesh.visible = true;
    const mat = this.handItemMesh.material as THREE.MeshStandardMaterial;
    mat.color.set(mainColor);
    if (def.isBlock) {
      this.handItemMesh.scale.set(1, 1, 1);
    } else {
      this.handItemMesh.scale.set(0.65, 0.65, 0.24);
    }
  }

  private spawnInitialMobs() {
    if (!this.worldData || this.worldData.config.worldType === 'superflat') return;
    const passiveKinds: MobKind[] = ['sheep', 'cow', 'pig', 'chicken'];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.4;
      const dist = 10 + Math.random() * 14;
      const mx = this.body.x + Math.cos(ang) * dist;
      const mz = this.body.z + Math.sin(ang) * dist;
      const h = getTerrainHeightAt(Math.floor(mx), Math.floor(mz), this.worldData.config.seedNum, this.worldData.config.worldType);
      if (h > SEA_LEVEL) {
        const mob = createMobEntity(passiveKinds[i % passiveKinds.length], mx, h + 1.05, mz);
        this.addMob(mob);
      }
    }
  }

  private addMob(mob: MobEntity) {
    this.mobs.push(mob);
    const mesh = buildMobMesh(mob.kind);
    mesh.position.set(mob.x, mob.y, mob.z);
    this.scene.add(mesh);
    this.mobMeshes.set(mob.id, mesh);
  }

  private stepFurnaces(dt: number) {
    for (const [key, f] of this.furnaces.entries()) {
      const smeltOut = f.input ? getSmeltResult(f.input.id) : null;
      const canCook =
        Boolean(smeltOut) &&
        (!f.output || (f.output.id === smeltOut && f.output.count < 64));

      if (f.burnTime > 0) {
        f.burnTime = Math.max(0, f.burnTime - dt);
      }
      if (f.burnTime <= 0 && canCook && f.fuel && f.fuel.count > 0) {
        const burn = getFuelBurnTime(f.fuel.id);
        if (burn > 0) {
          f.burnTime = burn;
          f.burnMax = burn;
          f.fuel.count -= 1;
          if (f.fuel.count <= 0) f.fuel = null;
          const [bx, by, bz] = key.split(',').map(Number);
          if (this.getBlock(bx, by, bz) === BLOCK.FURNACE) {
            this.setBlockInternal(bx, by, bz, BLOCK.FURNACE_LIT, false);
          }
        }
      }
      if (f.burnTime > 0 && canCook && smeltOut) {
        f.cookTime += dt;
        if (f.cookTime >= 4.0) {
          f.cookTime = 0;
          f.input!.count -= 1;
          if (f.input!.count <= 0) f.input = null;
          if (!f.output) f.output = { id: smeltOut, count: 1 };
          else f.output.count += 1;
        }
      } else {
        f.cookTime = 0;
        if (f.burnTime <= 0) {
          const [bx, by, bz] = key.split(',').map(Number);
          if (this.getBlock(bx, by, bz) === BLOCK.FURNACE_LIT) {
            this.setBlockInternal(bx, by, bz, BLOCK.FURNACE, false);
          }
        }
      }
    }
  }

  private updateSkyAndLighting(dt: number) {
    if (this.mode === 'playing') {
      this.worldTime += dt * 20; // 20 ticks/sec => 20 min full day/night cycle
      if (this.worldTime >= 24000) {
        this.worldTime -= 24000;
        this.dayCount += 1;
      }
    }

    const angle = (this.worldTime / 24000) * Math.PI * 2;
    const sunY = Math.sin(angle);
    const sunX = Math.cos(angle);
    const orbitR = 125;

    this.skyGroup.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.sunMesh.position.set(sunX * orbitR, sunY * orbitR, -20);
    this.sunMesh.lookAt(this.camera.position);
    this.moonMesh.position.set(-sunX * orbitR, -sunY * orbitR, -20);
    this.moonMesh.lookAt(this.camera.position);

    const daylight = THREE.MathUtils.clamp((sunY + 0.18) / 0.5, 0, 1);
    const sunsetFactor = Math.max(0, 1 - Math.abs(sunY) * 5.2);

    _tmpColor.copy(_skyNight).lerp(_skyDay, daylight);
    if (sunsetFactor > 0) _tmpColor.lerp(_skySunset, sunsetFactor * 0.52);
    if (this.weather !== 'clear') _tmpColor.lerp(_skyRain, 0.58);

    // Underwater tint
    const eyeY = this.body.y + (this.body.sneaking ? PLAYER_SNEAK_EYE_HEIGHT : PLAYER_EYE_HEIGHT);
    const eyeBlock = this.mode === 'playing' ? this.getBlock(Math.floor(this.body.x), Math.floor(eyeY), Math.floor(this.body.z)) : BLOCK.AIR;
    if (eyeBlock === BLOCK.WATER) {
      _tmpColor.setHex(0x1b4d8a);
    } else if (eyeBlock === BLOCK.LAVA) {
      _tmpColor.setHex(0xb8380b);
    }

    (this.scene.background as THREE.Color).copy(_tmpColor);
    (this.scene.fog as THREE.Fog).color.copy(_tmpColor);

    this.sunLight.position.set(
      this.camera.position.x + sunX * 52,
      Math.max(12, Math.abs(sunY) * 70 + 14),
      this.camera.position.z + 28
    );
    this.sunLight.target.position.set(this.camera.position.x, this.camera.position.y, this.camera.position.z);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.intensity = (0.28 + daylight * 1.15) * (this.weather === 'clear' ? 1 : 0.65);
    this.hemiLight.intensity = 0.34 + daylight * 0.62;
    (this.starsPoints.material as THREE.PointsMaterial).opacity = THREE.MathUtils.clamp(1 - daylight * 1.4, 0, 0.85);

    // Drift clouds gently
    if (this.cloudGroup.visible) {
      for (const child of this.cloudGroup.children) {
        child.position.x += dt * 0.85;
        if (child.position.x > this.camera.position.x + 95) {
          child.position.x -= 190;
        }
      }
    }

    // Rain / thunder animation
    this.rainPoints.visible = this.weather !== 'clear' && this.mode === 'playing';
    if (this.rainPoints.visible) {
      this.rainPoints.position.set(this.body.x, this.body.y - 3, this.body.z);
      const pos = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let ry = pos.getY(i) - dt * 18;
        if (ry < 0) ry = 20;
        pos.setY(i, ry);
      }
      pos.needsUpdate = true;
      if (this.weather === 'thunder') {
        this.rainTick += dt;
        if (this.rainTick > 6 && Math.random() < 0.015) {
          this.rainTick = 0;
          this.sunLight.intensity = 3.2;
          this.audio.playExplosion();
        }
      }
    }
  }

  private tickPlaying(dt: number) {
    if (!this.worldData) return;
    const gameMode = this.worldData.config.gameMode;
    const difficulty = this.worldData.config.difficulty;

    if (this.rightClickCooldown > 0) this.rightClickCooldown -= dt;
    if (this.hurtFlashTimer > 0) this.hurtFlashTimer -= dt;
    if (this.cameraTrauma > 0) this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.2);

    const input: PlayerInputState = {
      forward: (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0),
      strafe: (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0),
      jumpHeld: this.keys.has('Space'),
      jumpJustPressed: this.jumpJustPressed,
      sneakHeld: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      sprintHeld: this.autoSprint || this.keys.has('KeyR') || this.keys.has('__doubleW'),
    };
    this.jumpJustPressed = false;

    const phys = stepPlayerPhysics(this.body, input, dt, this.getBlock);
    if (phys.fallDamage > 0 && gameMode !== 'creative') {
      this.applyPlayerDamage(phys.fallDamage, 'Yüksekten düştü');
    }

    // Footstep foley synced to distance traveled
    this.stepAccum += phys.stepDistance;
    if (this.stepAccum >= 1.65) {
      this.stepAccum = 0;
      const under = this.getBlock(Math.floor(this.body.x), Math.floor(this.body.y - 0.2), Math.floor(this.body.z));
      this.audio.playStep(getBlockDef(under).soundGroup);
    }

    // Survival hunger, regen, drowning, lava
    if (gameMode !== 'creative') {
      if (this.body.inLava) {
        this.applyPlayerDamage(dt * 8, 'Lavda yandı');
      }
      const eyeY = this.body.y + (this.body.sneaking ? PLAYER_SNEAK_EYE_HEIGHT : PLAYER_EYE_HEIGHT);
      const headInWater = this.getBlock(Math.floor(this.body.x), Math.floor(eyeY), Math.floor(this.body.z)) === BLOCK.WATER;
      if (headInWater) {
        this.oxygen = Math.max(0, this.oxygen - dt * 2.2);
        if (this.oxygen <= 0) this.applyPlayerDamage(dt * 3, 'Boğuldu');
      } else {
        this.oxygen = Math.min(20, this.oxygen + dt * 6);
      }

      this.hungerTimer += dt * (this.body.sprinting ? 2.4 : 1);
      if (this.hungerTimer >= 16) {
        this.hungerTimer = 0;
        if (difficulty !== 'peaceful') {
          if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
          else this.hunger = Math.max(0, this.hunger - 1);
        }
        if (this.hunger >= 18 && this.health < this.maxHealth) {
          this.health = Math.min(this.maxHealth, this.health + 1);
        } else if (difficulty === 'peaceful' && this.health < this.maxHealth) {
          this.health = Math.min(this.maxHealth, this.health + 2);
        } else if (this.hunger === 0 && this.health > 1) {
          this.applyPlayerDamage(1, 'Açlıktan öldü');
        }
      }
    }

    // Camera positioning (First-person or F5 Third-person + sprint FOV kick + bobbing)
    const targetFov = this.settings.fov + (this.body.sprinting ? 8 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
      this.camera.updateProjectionMatrix();
    }

    const eyeH = this.body.sneaking ? PLAYER_SNEAK_EYE_HEIGHT : PLAYER_EYE_HEIGHT;
    const horizSpeed = Math.hypot(this.body.vx, this.body.vz);
    if (this.body.onGround && horizSpeed > 0.25 && this.settings.viewBobbing) {
      this.bobPhase += horizSpeed * dt * 2.8;
    }
    const bobY = this.cameraMode === 'first' && this.settings.viewBobbing ? Math.sin(this.bobPhase * 2) * 0.04 : 0;
    const shakeX = this.cameraTrauma > 0 ? (Math.random() - 0.5) * this.cameraTrauma * this.cameraTrauma * 0.22 : 0;
    const shakeY = this.cameraTrauma > 0 ? (Math.random() - 0.5) * this.cameraTrauma * this.cameraTrauma * 0.22 : 0;

    if (this.cameraMode === 'first') {
      this.camera.position.set(this.body.x + shakeX, this.body.y + eyeH + bobY + shakeY, this.body.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.body.pitch, this.body.yaw, 0);
    } else {
      const [lx, ly, lz] = this.getLookDirection();
      const sign = this.cameraMode === 'third_back' ? -1 : 1;
      const dist = 3.8;
      this.camera.position.set(
        this.body.x + lx * sign * dist,
        this.body.y + eyeH + ly * sign * dist + 0.5,
        this.body.z + lz * sign * dist
      );
      this.camera.lookAt(this.body.x, this.body.y + 1.35, this.body.z);
      this.selfAvatar.position.set(this.body.x, this.body.y, this.body.z);
      this.selfAvatar.rotation.y = this.body.yaw;
    }

    // Held hand / item swing animation
    if (this.swingProgress > 0) {
      this.swingProgress = Math.max(0, this.swingProgress - dt * 5.2);
    }
    const swingAng = Math.sin(this.swingProgress * Math.PI) * 0.85;
    this.handGroup.rotation.set(-swingAng * 0.65, swingAng * 0.3, 0);
    this.handGroup.position.set(
      Math.cos(this.bobPhase) * 0.015,
      -Math.abs(Math.sin(this.bobPhase)) * 0.025,
      0
    );

    // 3D DDA Raycast for targeted block
    const [dx, dy, dz] = this.getLookDirection();
    const reach = gameMode === 'creative' ? 7 : 5;
    this.currentTarget = raycastVoxel(
      this.body.x,
      this.body.y + eyeH,
      this.body.z,
      dx,
      dy,
      dz,
      reach,
      this.getBlock
    );

    if (this.currentTarget) {
      this.highlightBox.visible = true;
      this.highlightBox.position.set(
        this.currentTarget.x + 0.5,
        this.currentTarget.y + 0.5,
        this.currentTarget.z + 0.5
      );
    } else {
      this.highlightBox.visible = false;
    }

    // Continuous mining progress
    if (this.mouseLeftHeld && this.currentTarget && gameMode !== 'adventure') {
      const k = blockKey(this.currentTarget.x, this.currentTarget.y, this.currentTarget.z);
      if (k !== this.miningBlockKey) {
        this.miningBlockKey = k;
        this.miningElapsed = 0;
        const held = this.inventory[this.selectedSlot];
        this.miningDuration = computeBreakDuration(this.currentTarget.blockId, held?.id ?? null, gameMode === 'creative');
      }
      if (Number.isFinite(this.miningDuration)) {
        this.miningElapsed += dt;
        this.swingProgress = Math.max(this.swingProgress, 0.45);
        const ratio = Math.min(1, this.miningElapsed / this.miningDuration);
        const stage = Math.min(9, Math.floor(ratio * 10));
        this.crackMesh.visible = ratio > 0.05 && gameMode !== 'creative';
        this.crackMesh.position.set(this.currentTarget.x + 0.5, this.currentTarget.y + 0.5, this.currentTarget.z + 0.5);
        const crackMat = this.crackMesh.material as THREE.MeshBasicMaterial;
        if (crackMat.map !== this.atlasBundle.crackTextures[stage]) {
          crackMat.map = this.atlasBundle.crackTextures[stage];
          crackMat.needsUpdate = true;
        }

        if (this.miningElapsed >= this.miningDuration) {
          const { x, y, z, blockId } = this.currentTarget;
          const def = getBlockDef(blockId);
          const held = this.inventory[this.selectedSlot];
          this.setBlock(x, y, z, BLOCK.AIR);
          this.audio.playBlockBreak(def.soundGroup);
          const colNum = parseInt((def.iconColor.startsWith('#') ? def.iconColor : '#888888').slice(1), 16);
          this.spawnParticles(x + 0.5, y + 0.5, z + 0.5, colNum, 10);
          if (gameMode !== 'creative') {
            const drop = getBlockDrop(blockId, held?.id ?? null);
            if (drop) addItemToInventory(this.inventory, drop.id, drop.count);
            if (blockId >= BLOCK.COAL_ORE && blockId <= BLOCK.LAPIS_ORE) this.gainXp(4);
            this.damageHeldTool();
          }
          this.miningElapsed = 0;
          this.miningBlockKey = '';
          this.crackMesh.visible = false;
          this.emitHud();
        }
      }
    } else {
      this.miningElapsed = 0;
      this.crackMesh.visible = false;
    }

    // Continuous right-click building
    if (this.mouseRightHeld && this.rightClickCooldown <= 0) {
      this.performRightClickAction();
    }

    // Step TNT fuses
    for (let i = this.tntFuses.length - 1; i >= 0; i--) {
      const f = this.tntFuses[i];
      f.timer -= dt;
      const pulse = Math.sin(f.timer * 24) > 0 ? 1 : 0.1;
      (f.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
      f.mesh.scale.setScalar(1 + (2.2 - f.timer) * 0.08);
      if (f.timer <= 0) {
        this.scene.remove(f.mesh);
        this.tntFuses.splice(i, 1);
        this.detonateExplosion(f.x, f.y, f.z, 3);
      }
    }

    // Step mobs & periodic spawning
    const isDay = this.worldTime < 12200 || this.worldTime > 23200;
    const mobEvents = stepMobs(this.mobs, dt, this.body.x, this.body.y, this.body.z, difficulty, isDay, this.getBlock);
    if (mobEvents.creeperHiss) this.audio.playCreeperHiss();
    if (mobEvents.playerDamage > 0) this.applyPlayerDamage(mobEvents.playerDamage, 'Canavar saldırısı');
    for (const ex of mobEvents.creeperExplosions) this.detonateExplosion(ex.x, ex.y, ex.z, 3);

    // Sync mob meshes
    const aliveIds = new Set<string>();
    for (const m of this.mobs) {
      aliveIds.add(m.id);
      let mesh = this.mobMeshes.get(m.id);
      if (!mesh) {
        mesh = buildMobMesh(m.kind);
        this.scene.add(mesh);
        this.mobMeshes.set(m.id, mesh);
      }
      mesh.position.set(m.x, m.y, m.z);
      mesh.rotation.y = m.yaw;
      mesh.rotation.z = m.hp <= 0 ? (m.deadTimer / 0.42) * (Math.PI * 0.5) : 0;
      const limbs = (mesh.userData.limbs as THREE.Object3D[]) || [];
      limbs.forEach((limb, idx) => {
        limb.rotation.x = Math.sin(m.walkPhase + idx * Math.PI) * 0.55;
      });
      const mats = (mesh.userData.mats as THREE.MeshStandardMaterial[]) || [];
      const flashWhite = m.fuseTimer > 0 && Math.floor(m.fuseTimer * 12) % 2 === 0;
      const flashRed = m.hitFlash > 0 || m.hp <= 0;
      for (const mat of mats) {
        mat.emissive.setHex(flashWhite ? 0xffffff : flashRed ? 0xb91c1c : 0x000000);
        mat.emissiveIntensity = flashWhite ? 0.8 : flashRed ? 0.55 : 0;
      }
    }
    for (const [id, mesh] of this.mobMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(mesh);
        this.mobMeshes.delete(id);
      }
    }

    this.mobSpawnTimer += dt;
    if (this.mobSpawnTimer >= 8 && this.mobs.length < 14 && this.worldData.config.worldType !== 'superflat') {
      this.mobSpawnTimer = 0;
      const ang = Math.random() * Math.PI * 2;
      const dist = 16 + Math.random() * 14;
      const sx = this.body.x + Math.cos(ang) * dist;
      const sz = this.body.z + Math.sin(ang) * dist;
      const h = getTerrainHeightAt(Math.floor(sx), Math.floor(sz), this.worldData.config.seedNum, this.worldData.config.worldType);
      if (h > SEA_LEVEL) {
        const pool: MobKind[] =
          !isDay && difficulty !== 'peaceful'
            ? ['zombie', 'skeleton', 'creeper', 'spider']
            : ['sheep', 'cow', 'pig', 'chicken'];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        this.addMob(createMobEntity(pick, sx, h + 1.05, sz));
      }
    }

    // Interpolate remote multiplayer players
    for (const r of this.remotePlayers.values()) {
      const blend = 1 - Math.exp(-12 * dt);
      r.mesh.position.x += (r.state.x - r.mesh.position.x) * blend;
      r.mesh.position.y += (r.state.y - r.mesh.position.y) * blend;
      r.mesh.position.z += (r.state.z - r.mesh.position.z) * blend;
      r.mesh.rotation.y = r.state.yaw;
      const ud = r.mesh.userData;
      if (ud.headPivot) ud.headPivot.rotation.x = r.state.pitch;
      if (ud.armR) ud.armR.rotation.x = r.state.swinging ? -1.1 : 0;
    }

    // Step furnaces & chunk streaming
    this.stepFurnaces(dt);
    this.streamChunksAroundPlayer();

    // Broadcast multiplayer position at ~12Hz
    this.netMoveTimer += dt;
    if (this.netMoveTimer >= 0.085 && this.callbacks.onLocalPlayerMove) {
      this.netMoveTimer = 0;
      this.callbacks.onLocalPlayerMove({
        x: this.body.x,
        y: this.body.y,
        z: this.body.z,
        yaw: this.body.yaw,
        pitch: this.body.pitch,
        heldItemId: this.inventory[this.selectedSlot]?.id ?? 0,
        swinging: this.swingProgress > 0.1,
        sneaking: this.body.sneaking,
        health: this.health,
      });
    }

    // Auto-save singleplayer world every 20s
    this.autoSaveTimer += dt;
    if (this.autoSaveTimer >= 20 && !this.worldData.config.isMultiplayer) {
      this.autoSaveTimer = 0;
      const snap = this.getWorldSnapshot();
      if (snap) this.callbacks.onRequestSave?.(snap);
    }
  }

  private tickParticles(dt: number) {
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.setScalar(p.scale * (1 - p.life / p.maxLife));
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirty) this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  private emitHud() {
    if (!this.worldData) return;
    const normYaw = (((this.body.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    const facing =
      normYaw < Math.PI * 0.25 || normYaw >= Math.PI * 1.75
        ? 'Kuzey (-Z)'
        : normYaw < Math.PI * 0.75
          ? 'Batı (-X)'
          : normYaw < Math.PI * 1.25
            ? 'Güney (+Z)'
            : 'Doğu (+X)';

    const held = this.inventory[this.selectedSlot];
    const eyeY = this.body.y + (this.body.sneaking ? PLAYER_SNEAK_EYE_HEIGHT : PLAYER_EYE_HEIGHT);
    const eyeBlock = this.getBlock(Math.floor(this.body.x), Math.floor(eyeY), Math.floor(this.body.z));

    this.callbacks.onHudUpdate({
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
      armorPoints: this.getArmorDefense(),
      hunger: Math.ceil(this.hunger),
      oxygen: Math.ceil(this.oxygen),
      xp: this.xp,
      level: this.level,
      selectedSlot: this.selectedSlot,
      hotbar: this.inventory.slice(0, 9).map((s) => (s ? { ...s } : null)),
      gameMode: this.worldData.config.gameMode,
      difficulty: this.worldData.config.difficulty,
      biome: getBiomeAt(Math.floor(this.body.x), Math.floor(this.body.z), this.worldData.config.seedNum, this.worldData.config.worldType),
      x: Math.floor(this.body.x),
      y: Math.floor(this.body.y),
      z: Math.floor(this.body.z),
      facing,
      worldTime: Math.floor(this.worldTime),
      dayCount: this.dayCount,
      weather: this.weather,
      fps: this.fpsDisplay,
      chunksLoaded: this.chunks.size,
      targetBlockName: this.currentTarget ? getBlockDef(this.currentTarget.blockId).name : null,
      miningProgress: this.miningDuration > 0 && Number.isFinite(this.miningDuration) ? Math.min(1, this.miningElapsed / this.miningDuration) : 0,
      underwater: eyeBlock === BLOCK.WATER,
      inLava: this.body.inLava || eyeBlock === BLOCK.LAVA,
      flying: this.body.flying,
      sneaking: this.body.sneaking,
      sprinting: this.body.sprinting,
      pointerLocked: this.pointerLocked,
      cameraMode: this.cameraMode,
      playerCount: this.remotePlayers.size + 1,
      heldItemName: held ? getBlockDef(held.id).name : '',
      seed: this.worldData.config.seed,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.fpsAccum += rawDt;
      this.fpsFrames += 1;
      if (this.fpsAccum >= 0.5) {
        this.fpsDisplay = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      try {
        if (this.mode === 'panorama') {
          this.handGroup.visible = false;
          this.panoramaAngle += dt * 0.11;
          const r = 24;
          const camX = Math.cos(this.panoramaAngle) * r + 14;
          const camZ = Math.sin(this.panoramaAngle) * r + 8;
          const seedNum = this.worldData?.config.seedNum ?? 20260405;
          const groundAtCam = getTerrainHeightAt(Math.floor(camX), Math.floor(camZ), seedNum, 'default');
          const camY = Math.max(40, groundAtCam + 14) + Math.sin(this.panoramaAngle * 0.5) * 1.5;
          this.camera.position.set(camX, camY, camZ);
          this.camera.lookAt(14, 22, 6);
          this.updateSkyAndLighting(dt);
        } else if (this.mode === 'playing') {
          this.tickPlaying(dt);
          this.tickParticles(dt);
          this.updateSkyAndLighting(dt);
          this.hudTimer += dt;
          if (this.hudTimer >= 0.12) {
            this.hudTimer = 0;
            this.emitHud();
          }
        }

        if (!this.contextLost) {
          this.renderer.render(this.scene, this.camera);
        }
      } catch (err) {
        console.warn('[KapsCraft] Frame recovered:', err);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.exitPointerLock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.resizeObserver?.disconnect();

    this.clearWorldMeshes();
    this.opaqueMat.dispose();
    this.cutoutMat.dispose();
    this.transparentMat.dispose();
    this.atlasBundle.atlasTexture.dispose();
    this.atlasBundle.crackTextures.forEach((t) => t.dispose());
    this.audio.dispose();
    this.renderer.dispose();
  }
}
