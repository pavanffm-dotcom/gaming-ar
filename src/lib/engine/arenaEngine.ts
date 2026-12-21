'use client';

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from '../audio';
import { roomNetcode } from '../netcode';
import {
  BEAM_COLORS,
  computeEffectiveWeapon,
  type LoadoutConfig,
  WEAPON_CATALOG,
  type WeaponId,
  WEAPON_ORDER,
} from '../weapons';
import {
  buildBlasterModel,
  buildHeavyShieldDrone,
  buildHydraBoss,
  buildScoutDrone,
  createArenaFloorTexture,
  createBrushedMetalTexture,
  type BlasterModelResult,
  type EnemyVisualRefs,
} from './models';
import {
  applyCalibrationAndDrag,
  computeDeviceQuaternion,
  extractWorldYaw,
  readScreenOrientationDeg,
} from './orientationMath';
import {
  addWeaponHeat,
  applyPlayerDamage,
  buildDefaultCoverWalls,
  buildWavePlan,
  calculateCombatDamage,
  computeScreenDamageAngle,
  type CoverWall,
  type EnemyKind,
  findFirstWallHit,
  hasLineOfSight,
  pickForwardArcSpawn,
  resolveEnemyWallCollision,
  stepShieldRecharge,
  stepWeaponHeat,
  THERMAL_PROFILES,
  type ThermalProfileId,
} from './rules';

export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export interface FloatingDamageEvent {
  id: number;
  x: number; // % viewport
  y: number; // % viewport
  value: number;
  isCrit: boolean;
  isShielded: boolean;
  label?: string;
}

export interface EnemyBarProjection {
  id: number;
  kind: EnemyKind;
  x: number; // px
  y: number; // px
  hpRatio: number;
  shieldRatio: number;
  isBoss: boolean;
  weakPointsLeft?: number;
  name: string;
  occluded: boolean;
  isLocked: boolean;
  telegraphing: boolean;
}

export interface OffscreenArrow {
  id: number;
  side: 'left' | 'right';
  yPct: number;
}

export interface HudSnapshot {
  state: GameState;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  wave: number;
  isBossWave: boolean;
  score: number;
  bestScore: number;
  enemiesLeft: number;
  combo: number;
  kills: number;
  matchTimeRemaining: number;
  weaponId: WeaponId;
  ammo: number;
  maxAmmo: number;
  reserveMags: number;
  reloading: boolean;
  reloadProgress: number;
  heat: number;
  overheated: boolean;
  grenades: number;
  maxGrenades: number;
  isAiming: boolean;
  inCover: boolean;
  coverReason: 'none' | 'wall' | 'camera' | 'manual';
  empCooldown: number;
  empMaxCooldown: number;
  lockedTargetName: string | null;
  recoilBloom: number;
  hitMarkerKind: 'none' | 'normal' | 'crit' | 'shield';
  hitMarkerSeq: number;
  damageFlash: number;
  damageDirAngle: number | null;
  damageDirSeq: number;
  thermalProfile: ThermalProfileId;
  cameraActive: boolean;
  gyroActive: boolean;
  bannerText: string | null;
  bossName: string | null;
  bossHpRatio: number;
  bossWeakPoints: number;
  enemyBars: EnemyBarProjection[];
  offscreenArrows: OffscreenArrow[];
}

export interface ArenaCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onDamageNumber: (evt: FloatingDamageEvent) => void;
}

interface PooledLaser {
  active: boolean;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
  splashRadius: number;
  weaponId: WeaponId;
}

interface PooledOrb {
  active: boolean;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
}

interface PooledParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

interface PooledGrenade {
  active: boolean;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
}

interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  name: string;
  visual: EnemyVisualRefs;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  patrolAnchorAngle: number;
  patrolSpan: number;
  patrolPhase: number;
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  baseHeight: number;
  bobPhase: number;
  attackTimer: number;
  telegraphTimer: number;
  isTelegraphing: boolean;
  flashTimer: number;
  spawnIntroTimer: number;
  occludedByWall: boolean;
  dying: boolean;
  deathTimer: number;
  hitRadius: number;
  weakPointsAlive: number;
  speedScale: number;
}

// Module-scope reusable scratch math (zero GC in loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _colorTmp = new THREE.Color();

const BEST_SCORE_KEY = 'pulsegrid_best_score_v1';

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ArenaEngine {
  private container: HTMLDivElement;
  private callbacks: ArenaCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private sharedMetalTex: THREE.CanvasTexture;
  private floorTex: THREE.CanvasTexture;
  private envTex: THREE.Texture | null = null;
  private arenaEnvironmentGroup: THREE.Group;

  private blaster: BlasterModelResult | null = null;
  private blasterMount: THREE.Group;
  private loadout: LoadoutConfig;
  private activeWeaponId: WeaponId;

  // Cover Walls & Tactical Obstacles
  private pvpMode = false;
  private coverWalls: CoverWall[] = [];
  private coverWallGroup: THREE.Group;
  private coverWallMeshes: THREE.Mesh[] = [];
  private coverWallSolidMats: THREE.MeshStandardMaterial[] = [];

  // Pools
  private laserPool: PooledLaser[] = [];
  private orbPool: PooledOrb[] = [];
  private grenadePool: PooledGrenade[] = [];
  private particlePool: PooledParticle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private laserGeo: THREE.CylinderGeometry;
  private laserMat: THREE.MeshBasicMaterial;
  private orbGeo: THREE.SphereGeometry;
  private orbMat: THREE.MeshBasicMaterial;
  private grenadeGeo: THREE.CylinderGeometry;
  private grenadeMat: THREE.MeshStandardMaterial;
  private empRingMesh: THREE.Mesh;
  private empRingTimer = 0;

  // Entities
  private enemies: EnemyEntity[] = [];
  private nextEnemyId = 1;
  private nextDamageId = 1;
  private raycaster = new THREE.Raycaster();
  private screenCenter = new THREE.Vector2(0, 0);

  // Camera & Controls
  private yaw = 0;
  private pitch = 0;
  private calibratedYaw = 0;
  private gyroYawOffset = 0;
  private gyroCalibrated = false;
  private gyroEnabled = false;
  private gyroAutoDisabledByUser = false;
  private latestGyro: { alpha: number; beta: number; gamma: number } | null = null;
  private screenAngleDeg = 0;
  private gyroRawQuat = new THREE.Quaternion();
  private gyroTargetQuat = new THREE.Quaternion();
  private gyroShakeQuat = new THREE.Quaternion();
  private pendingResizeTimers: number[] = [];
  private dragActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private keys = new Set<string>();
  private fireHeld = false;
  private pointerDown = false;
  private isAiming = false;
  private adsBlend = 0;
  private cameraCoverActive = false;
  private manualCoverActive = false;
  private enemyBlockedNoticeTimer = 0;

  // Simulation state
  private gameState: GameState = 'title';
  private thermalProfile: ThermalProfileId;
  private cameraActive = false;
  private vitals = {
    hp: 100,
    maxHp: 100,
    shield: 50,
    maxShield: 50,
    timeSinceLastHit: 10,
  };
  private wave = 1;
  private matchTimeRemaining = 180;
  private score = 0;
  private bestScore = 0;
  private combo = 1;
  private comboTimer = 0;
  private kills = 0;
  private waveClearDelay = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;

  // Weapon state
  private ammoMap: Record<WeaponId, number> = { smg: 40, pistol: 16, rifle: 28, sniper: 8, plasma: 6 };
  private heatMap: Record<WeaponId, number> = { smg: 0, pistol: 0, rifle: 0, sniper: 0, plasma: 0 };
  private overheatMap: Record<WeaponId, boolean> = {
    smg: false,
    pistol: false,
    rifle: false,
    sniper: false,
    plasma: false,
  };
  private reserveMags = 3;
  private grenades = 2;
  private readonly maxGrenades = 3;
  private reloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.1;
  private fireCooldown = 0;
  private empCooldown = 0;
  private readonly empMaxCooldown = 8.0;
  private recoilAmount = 0;
  private muzzleFlashTimer = 0;
  private swayTime = 0;
  private blasterBaseX = 0.32;
  private blasterBaseY = -0.28;
  private blasterBaseZ = -0.58;

  // Feel / Juice
  private trauma = 0;
  private hitstopTimer = 0;
  private hitMarkerKind: 'none' | 'normal' | 'crit' | 'shield' = 'none';
  private hitMarkerSeq = 0;
  private damageFlash = 0;
  private damageDirAngle: number | null = null;
  private damageDirSeq = 0;
  private lockedTargetName: string | null = null;
  private lastAimLockEmit = 0;

  // Loop
  private rafId = 0;
  private timeoutId = 0;
  private lastFrameTime = 0;
  private lastRenderTime = 0;
  private lastHudPushTime = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLDivElement,
    initialLoadout: LoadoutConfig,
    callbacks: ArenaCallbacks,
    options?: { pvpMode?: boolean }
  ) {
    this.container = container;
    this.loadout = initialLoadout;
    this.activeWeaponId = initialLoadout.primaryWeapon;
    this.thermalProfile = initialLoadout.thermalProfile;
    this.callbacks = callbacks;
    this.pvpMode = Boolean(options?.pvpMode);

    this.bestScore = this.readBestScore();
    this.resetAmmo();

    this.isSoftwareGl = detectSoftwareWebGL();
    const profile = THERMAL_PROFILES[this.thermalProfile];

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#091018', 0.022);

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 140);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, 1.55, 0);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: this.thermalProfile === 'eco' ? 'low-power' : 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxDpr)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && profile.shadowsEnabled;
    this.renderer.setClearColor(0x091018, 1);

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // Environment map for metallic PBR drones & blasters
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTex;
    roomEnv.dispose();
    pmrem.dispose();

    // Lighting rig: warm key + cool sky/ground fill + crisp rim
    const hemi = new THREE.HemisphereLight('#b6d4fe', '#141e2e', 1.1);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff1e0', 2.0);
    key.position.set(8, 14, 10);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#38bdf8', 1.25);
    rim.position.set(-10, 6, -12);
    this.scene.add(rim);

    // Procedural textures
    this.sharedMetalTex = createBrushedMetalTexture('#2a3441');
    this.floorTex = createArenaFloorTexture();

    // Tactical floor / landmark environment (Solo Arena Sim only — hidden in real-world PvP)
    this.arenaEnvironmentGroup = this.buildArenaEnvironment();
    this.arenaEnvironmentGroup.visible = !this.pvpMode;
    this.scene.add(this.arenaEnvironmentGroup);

    // Tactical 3D Cover Walls (Solo Arena only — hidden in real-world PvP matches)
    this.coverWalls = buildDefaultCoverWalls();
    this.coverWallGroup = this.buildCoverWallGroup();
    this.coverWallGroup.visible = !this.pvpMode;
    this.scene.add(this.coverWallGroup);

    // Viewmodel blaster attached to camera (responsive offset for portrait mobile)
    this.blasterMount = new THREE.Group();
    this.updateBlasterFraming(width / height);
    this.blasterMount.position.set(this.blasterBaseX, this.blasterBaseY, this.blasterBaseZ);
    this.camera.add(this.blasterMount);
    this.mountBlaster(this.activeWeaponId);

    // Object Pools
    const beamHex = BEAM_COLORS[this.loadout.beamColor].hex;
    this.laserGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6);
    this.laserGeo.rotateX(Math.PI / 2);
    this.laserMat = new THREE.MeshBasicMaterial({
      color: beamHex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    for (let i = 0; i < 40; i++) {
      const mesh = new THREE.Mesh(this.laserGeo, this.laserMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.laserPool.push({
        active: false,
        mesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        damage: 0,
        splashRadius: 0,
        weaponId: 'rifle',
      });
    }

    this.orbGeo = new THREE.SphereGeometry(0.32, 10, 10);
    this.orbMat = new THREE.MeshBasicMaterial({
      color: '#ff4d6d',
      transparent: true,
      opacity: 0.95,
    });
    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(this.orbGeo, this.orbMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.orbPool.push({
        active: false,
        mesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        damage: 14,
      });
    }

    // Physical Frag/EMP Grenade Pool
    this.grenadeGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.28, 10);
    this.grenadeMat = new THREE.MeshStandardMaterial({
      color: '#4b5563',
      emissive: '#ef4444',
      emissiveIntensity: 0.45,
      roughness: 0.4,
      metalness: 0.72,
    });
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.grenadePool.push({
        active: false,
        mesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        fuse: 0,
      });
    }

    // Instanced particle spark pool (1 draw call)
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.95,
    });
    const maxParticles = 96;
    this.particleMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    for (let i = 0; i < maxParticles; i++) {
      this.particlePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        scale: 0,
        color: new THREE.Color('#38bdf8'),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _colorTmp.set('#38bdf8'));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    // EMP expanding shock ring
    this.empRingMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.08, 8, 36),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.empRingMesh.rotation.x = Math.PI / 2;
    this.empRingMesh.position.set(0, 1.35, 0);
    this.empRingMesh.visible = false;
    this.scene.add(this.empRingMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    // Spawn preview wave only in Solo mode (multiplayer PvP uses real opponents, zero bots)
    if (!this.pvpMode) {
      this.spawnWave(1);
    }
    this.pushHud(true);
    this.renderer.render(this.scene, this.camera);

    this.lastFrameTime = performance.now();
    this.lastRenderTime = this.lastFrameTime;
    this.scheduleNextTick();
  }

  private updateBlasterFraming(aspect: number): void {
    const portrait = aspect < 0.9;
    this.blasterBaseX = portrait ? 0.12 : 0.32;
    this.blasterBaseY = portrait ? -0.34 : -0.28;
    this.blasterBaseZ = portrait ? -0.7 : -0.58;
  }

  private buildArenaEnvironment(): THREE.Group {
    const group = new THREE.Group();

    const floorGeo = new THREE.PlaneGeometry(110, 110);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0b131d',
      roughness: 0.92,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    group.add(floor);

    // Clean distance rings on floor for AR depth reference (zero gl.LINES aliasing)
    for (const r of [8, 14, 22, 30]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.06, r + 0.06, 64),
        new THREE.MeshBasicMaterial({
          color: r === 14 ? '#0ea5e9' : '#334155',
          transparent: true,
          opacity: r === 14 ? 0.42 : 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02 + r * 0.001;
      group.add(ring);
    }

    // 8 radial tactical sector spokes leading to perimeter pylons
    const spokeGeo = new THREE.PlaneGeometry(0.08, 25);
    const spokeMat = new THREE.MeshBasicMaterial({
      color: '#1e3a5f',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const spoke = new THREE.Mesh(spokeGeo, spokeMat);
      spoke.rotation.x = -Math.PI / 2;
      spoke.rotation.z = -a;
      spoke.position.set(Math.sin(a) * 16.5, 0.015, -Math.cos(a) * 16.5);
      group.add(spoke);
    }

    // Perimeter silhouette pylons for 360-degree orientation cues
    const pylonGeo = new THREE.BoxGeometry(1.1, 7.5, 1.1);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: '#16202c',
      roughness: 0.6,
      metalness: 0.55,
    });
    const beaconGeo = new THREE.BoxGeometry(1.16, 0.22, 1.16);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: '#06b6d4',
      transparent: true,
      opacity: 0.78,
    });

    const pylonCount = 8;
    for (let i = 0; i < pylonCount; i++) {
      const a = (i * Math.PI * 2) / pylonCount;
      const dist = 28;
      const p = new THREE.Mesh(pylonGeo, pylonMat);
      p.position.set(Math.sin(a) * dist, 3.75, -Math.cos(a) * dist);
      p.lookAt(0, 3.75, 0);
      group.add(p);

      const b = new THREE.Mesh(beaconGeo, beaconMat);
      b.position.set(Math.sin(a) * dist, 6.2, -Math.cos(a) * dist);
      b.lookAt(0, 6.2, 0);
      group.add(b);
    }

    return group;
  }

  private buildCoverWallGroup(): THREE.Group {
    const group = new THREE.Group();
    this.coverWallMeshes = [];
    this.coverWallSolidMats = [];

    const capMat = new THREE.MeshBasicMaterial({
      color: '#e2e8f0',
      transparent: true,
      opacity: 0.72,
    });

    for (const wall of this.coverWalls) {
      const w = wall.maxX - wall.minX;
      const h = wall.maxY - wall.minY;
      const d = wall.maxZ - wall.minZ;
      const cx = (wall.minX + wall.maxX) * 0.5;
      const cy = (wall.minY + wall.maxY) * 0.5;
      const cz = (wall.minZ + wall.maxZ) * 0.5;

      const bodyMat = new THREE.MeshStandardMaterial({
        color: '#283340',
        roughness: 0.72,
        metalness: 0.3,
        transparent: false,
        opacity: 1,
      });
      this.coverWallSolidMats.push(bodyMat);

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
      mesh.position.set(cx, cy, cz);
      mesh.userData.wallId = wall.id;
      group.add(mesh);
      this.coverWallMeshes.push(mesh);

      // Clean tactical white edge bar on top of each wall for clear visual readability
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.07, d + 0.04), capMat);
      cap.position.set(cx, wall.maxY + 0.01, cz);
      group.add(cap);

      // Subtle vertical accent strips on outer sides
      const sideMat = new THREE.MeshBasicMaterial({
        color: '#64748b',
        transparent: true,
        opacity: 0.48,
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.14, d + 0.03), sideMat);
      strip.position.set(cx, 0.55, cz);
      group.add(strip);
    }

    return group;
  }

  private mountBlaster(weaponId: WeaponId): void {
    if (this.blaster) {
      this.blasterMount.remove(this.blaster.group);
      this.blaster.dispose();
    }
    this.blaster = buildBlasterModel(
      weaponId,
      this.loadout.beamColor,
      this.loadout.attachments,
      this.sharedMetalTex
    );
    this.blasterMount.add(this.blaster.group);
    if (this.laserMat) {
      this.laserMat.color.set(BEAM_COLORS[this.loadout.beamColor].hex);
    }
  }

  private readBestScore(): number {
    if (typeof window === 'undefined') return 0;
    try {
      const val = Number(window.localStorage.getItem(BEST_SCORE_KEY) || '0');
      return Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
    } catch {
      return 0;
    }
  }

  private writeBestScore(score: number): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(score)));
    } catch {
      // Ignore quota errors
    }
  }

  private resetAmmo(): void {
    for (const id of WEAPON_ORDER) {
      const spec = computeEffectiveWeapon(id, this.loadout.attachments);
      this.ammoMap[id] = spec.magSize;
      this.heatMap[id] = 0;
      this.overheatMap[id] = false;
    }
  }

  public setPvpMode(enabled: boolean): void {
    this.pvpMode = enabled;
    this.coverWallGroup.visible = !enabled;
    this.arenaEnvironmentGroup.visible = !enabled && !this.cameraActive;
    if (enabled) {
      this.clearPools();
      this.lockedTargetName = null;
      this.enemyBlockedNoticeTimer = 0;
      this.vitals = {
        hp: Math.min(100, Math.max(0, this.vitals.hp)),
        maxHp: 100,
        shield: 0,
        maxShield: 0,
        timeSinceLastHit: 10,
      };
    }
    this.pushHud(true);
  }

  public setExternalPvpHp(nextHp: number): void {
    if (!this.pvpMode) return;
    const clamped = Math.max(0, Math.min(100, Math.round(nextHp)));
    if (this.vitals.hp === clamped && this.vitals.shield === 0) return;
    this.vitals = {
      hp: clamped,
      maxHp: 100,
      shield: 0,
      maxShield: 0,
      timeSinceLastHit: 0,
    };
    this.pushHud(true);
  }

  public applyExternalPvpDamage(
    nextHp: number,
    maxHp: number,
    isCrit: boolean,
    attackerName?: string
  ): void {
    const clampedMax = Math.max(1, Math.round(maxHp));
    const clampedHp = Math.max(0, Math.min(clampedMax, Math.round(nextHp)));
    this.vitals = {
      hp: clampedHp,
      maxHp: clampedMax,
      shield: 0,
      maxShield: 0,
      timeSinceLastHit: 0,
    };
    this.damageFlash = isCrit ? 0.95 : 0.72;
    this.damageDirAngle = 0;
    this.damageDirSeq++;
    this.trauma = Math.min(1, this.trauma + (isCrit ? 0.65 : 0.42));
    if (attackerName) {
      this.showBanner(`HIT BY ${attackerName.toUpperCase()}${isCrit ? ' · HEADSHOT' : ''}`, 1.6);
    }
    this.pushHud(true);
  }

  public triggerPvpHitMarker(isCrit: boolean): void {
    this.hitMarkerKind = isCrit ? 'crit' : 'normal';
    this.hitMarkerSeq++;
    this.pushHud(true);
  }

  public setCameraActive(active: boolean): void {
    this.cameraActive = active;
    if (active) {
      this.renderer.setClearColor(0x000000, 0);
      this.scene.fog = null;
      this.arenaEnvironmentGroup.visible = false;
      this.coverWallGroup.visible = !this.pvpMode;
      if (!this.pvpMode) {
        this.coverWallSolidMats.forEach((m) => {
          m.transparent = true;
          m.opacity = 0.28;
          m.depthWrite = false;
          m.needsUpdate = true;
        });
      }
    } else {
      this.renderer.setClearColor(0x091018, 1);
      this.scene.fog = new THREE.FogExp2('#091018', 0.022);
      this.arenaEnvironmentGroup.visible = !this.pvpMode;
      this.coverWallGroup.visible = !this.pvpMode;
      if (!this.pvpMode) {
        this.coverWallSolidMats.forEach((m) => {
          m.transparent = false;
          m.opacity = 1;
          m.depthWrite = true;
          m.needsUpdate = true;
        });
      }
    }
    this.pushHud(true);
  }

  public setThermalProfile(profileId: ThermalProfileId): void {
    this.thermalProfile = profileId;
    const profile = THERMAL_PROFILES[profileId];
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, profile.maxDpr)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && profile.shadowsEnabled;
    this.pushHud(true);
  }

  public setGyroEnabled(enabled: boolean): void {
    this.gyroEnabled = enabled;
    this.gyroAutoDisabledByUser = !enabled;
    this.screenAngleDeg = readScreenOrientationDeg();
    if (enabled && this.latestGyro) {
      computeDeviceQuaternion(this.latestGyro, this.screenAngleDeg, this.gyroRawQuat);
      this.gyroYawOffset = -extractWorldYaw(this.gyroRawQuat);
      this.gyroCalibrated = true;
      this.yaw = 0;
      this.pitch = 0;
      this.calibratedYaw = 0;
    } else if (!enabled) {
      this.gyroCalibrated = false;
    }
    this.pushHud(true);
  }

  public calibrateCenter(): void {
    this.screenAngleDeg = readScreenOrientationDeg();
    if (this.gyroEnabled && this.latestGyro) {
      computeDeviceQuaternion(this.latestGyro, this.screenAngleDeg, this.gyroRawQuat);
      this.gyroYawOffset = -extractWorldYaw(this.gyroRawQuat);
      this.gyroCalibrated = true;
      this.yaw = 0;
      this.pitch = 0;
      this.calibratedYaw = 0;
    } else {
      this.calibratedYaw = this.yaw;
      if (!this.latestGyro) {
        this.yaw = 0;
        this.pitch = 0;
        this.calibratedYaw = 0;
      }
    }
    this.showBanner('Center Calibrated', 1.4);
    this.pushHud(true);
  }

  public startGame(): void {
    audioEngine.unlock();
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.fireHeld = false;
    this.pointerDown = false;
    this.vitals = this.pvpMode
      ? { hp: 100, maxHp: 100, shield: 0, maxShield: 0, timeSinceLastHit: 10 }
      : { hp: 100, maxHp: 100, shield: 50, maxShield: 50, timeSinceLastHit: 10 };
    this.wave = 1;
    this.matchTimeRemaining = 180;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.kills = 0;
    this.empCooldown = 0;
    this.grenades = 2;
    this.reserveMags = 3;
    this.isAiming = false;
    this.adsBlend = 0;
    this.manualCoverActive = false;
    this.enemyBlockedNoticeTimer = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.waveClearDelay = 0;
    this.damageFlash = 0;
    this.damageDirAngle = null;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.calibratedYaw = 0;
    this.screenAngleDeg = readScreenOrientationDeg();
    if (this.gyroEnabled && this.latestGyro) {
      computeDeviceQuaternion(this.latestGyro, this.screenAngleDeg, this.gyroRawQuat);
      this.gyroYawOffset = -extractWorldYaw(this.gyroRawQuat);
      this.gyroCalibrated = true;
    }
    this.resetAmmo();
    this.clearPools();
    if (this.pvpMode) {
      this.coverWallGroup.visible = false;
      this.arenaEnvironmentGroup.visible = false;
      this.showBanner('PVP LIVE · REAL-WORLD AR', 2.0);
    } else {
      this.spawnWave(1);
      this.showBanner('WAVE 1 · DRONES INBOUND', 2.0);
    }
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.gameState === 'playing') {
      this.gameState = 'paused';
      document.body.dataset.state = 'paused';
      this.fireHeld = false;
      this.pointerDown = false;
      this.isAiming = false;
      this.keys.clear();
      this.pushHud(true);
    } else if (this.gameState === 'paused') {
      this.gameState = 'playing';
      document.body.dataset.state = 'playing';
      this.lastFrameTime = performance.now();
      this.pushHud(true);
    }
  }

  public setFireHeld(held: boolean): void {
    audioEngine.unlock();
    this.fireHeld = held;
  }

  public setAiming(aiming: boolean): void {
    this.isAiming = aiming;
    this.pushHud(true);
  }

  public toggleAiming(): void {
    this.isAiming = !this.isAiming;
    this.pushHud(true);
  }

  public setCameraCover(active: boolean): void {
    if (this.cameraCoverActive === active) return;
    this.cameraCoverActive = active;
    if (active && this.gameState === 'playing') {
      this.showBanner('COVER ACTIVE · SHIELDED', 1.3);
    }
    this.pushHud(true);
  }

  public toggleManualCover(): void {
    this.manualCoverActive = !this.manualCoverActive;
    if (this.manualCoverActive && this.gameState === 'playing') {
      this.showBanner('TACTICAL COVER · ACTIVE', 1.3);
    }
    this.pushHud(true);
  }

  public switchWeapon(weaponId: WeaponId): void {
    if (this.activeWeaponId === weaponId) return;
    this.activeWeaponId = weaponId;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reserveMags = 3;
    this.mountBlaster(weaponId);
    audioEngine.playReload();
    roomNetcode.updateSelf({ weapon: weaponId });
    this.pushHud(true);
  }

  public triggerReload(): void {
    if (this.gameState !== 'playing' || this.reloading) return;
    const spec = computeEffectiveWeapon(this.activeWeaponId, this.loadout.attachments);
    if (this.ammoMap[this.activeWeaponId] >= spec.magSize) return;
    this.reloading = true;
    this.reloadDuration = spec.reloadSeconds;
    this.reloadTimer = spec.reloadSeconds;
    audioEngine.playReload();
    this.pushHud(true);
  }

  public throwGrenade(): void {
    if (this.gameState !== 'playing' || this.grenades <= 0) return;
    const slot = this.grenadePool.find((g) => !g.active);
    if (!slot) return;
    audioEngine.unlock();
    this.grenades = Math.max(0, this.grenades - 1);
    slot.active = true;
    slot.fuse = 0.92;

    this.camera.getWorldDirection(_fwd);
    slot.pos.copy(this.camera.position).addScaledVector(_fwd, 0.7);
    slot.pos.y -= 0.14;
    slot.vel.copy(_fwd).multiplyScalar(14.5);
    slot.vel.y += 3.6;

    slot.mesh.position.copy(slot.pos);
    slot.mesh.visible = true;
    audioEngine.playShot('plasma');
    this.showBanner('GRENADE OUT', 1.0);
    this.pushHud(true);
  }

  public triggerEmp(): void {
    if (this.gameState !== 'playing' || this.empCooldown > 0) return;
    audioEngine.unlock();
    audioEngine.playEmpBlast();
    this.empCooldown = this.empMaxCooldown;
    this.empRingTimer = 0.72;
    this.empRingMesh.visible = true;
    this.trauma = Math.min(1, this.trauma + 0.58);
    this.hitstopTimer = 0.045;

    // Clear all incoming enemy plasma orbs
    for (const orb of this.orbPool) {
      if (orb.active) {
        this.spawnBurst(orb.pos, '#38bdf8', 4, 4.5);
        orb.active = false;
        orb.mesh.visible = false;
      }
    }

    // Damage all active enemies & strip shields
    for (const enemy of this.enemies) {
      if (enemy.dying) continue;
      if (enemy.shieldHp > 0) {
        enemy.shieldHp = 0;
        if (enemy.visual.shieldMesh) enemy.visual.shieldMesh.visible = false;
      }
      this.applyEnemyDamage(enemy, 45, false, enemy.visual.group.position, 'EMP');
    }

    this.showBanner('EMP Blast · Shields Disrupted', 1.6);
    this.pushHud(true);
  }

  private showBanner(text: string, duration: number): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private clearPools(): void {
    for (const l of this.laserPool) {
      l.active = false;
      l.mesh.visible = false;
    }
    for (const o of this.orbPool) {
      o.active = false;
      o.mesh.visible = false;
    }
    for (const g of this.grenadePool) {
      g.active = false;
      g.mesh.visible = false;
    }
    for (const e of this.enemies) {
      this.scene.remove(e.visual.group);
      e.visual.dispose();
    }
    this.enemies = [];
  }

  private spawnWave(waveNum: number): void {
    if (this.pvpMode) return;
    for (const e of this.enemies) {
      this.scene.remove(e.visual.group);
      e.visual.dispose();
    }
    this.enemies = [];

    const plan = buildWavePlan(waveNum);
    const totalNonBoss = plan.scouts + plan.shields;
    let spawnIdx = 0;

    for (let i = 0; i < plan.scouts; i++) {
      const visual = buildScoutDrone();
      const idx = spawnIdx++;
      const radius = 10.2 + (i % 2) * 3.0;
      const height = 1.6 + (i % 3) * 0.35;
      const { pos, angle } = pickForwardArcSpawn(
        this.calibratedYaw,
        idx,
        Math.max(1, totalNonBoss),
        radius,
        height,
        this.coverWalls
      );
      visual.group.position.set(pos.x, pos.y, pos.z);
      visual.group.scale.setScalar(0.08);
      this.scene.add(visual.group);

      const maxHp = Math.round(55 * plan.enemyHpScale);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'scout',
        name: 'SCOUT DRONE',
        visual,
        hp: maxHp,
        maxHp,
        shieldHp: 0,
        maxShieldHp: 0,
        patrolAnchorAngle: angle,
        patrolSpan: 0.24 + (i % 2) * 0.08,
        patrolPhase: i * 1.4,
        orbitAngle: angle,
        orbitRadius: radius,
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.55 + (i % 3) * 0.08) * plan.enemySpeedScale,
        baseHeight: height,
        bobPhase: i * 1.1,
        attackTimer: 2.3 + i * 0.7,
        telegraphTimer: 0,
        isTelegraphing: false,
        flashTimer: 0,
        spawnIntroTimer: 0.45,
        occludedByWall: false,
        dying: false,
        deathTimer: 0,
        hitRadius: 1.05,
        weakPointsAlive: 1,
        speedScale: plan.enemySpeedScale,
      });
    }

    for (let i = 0; i < plan.shields; i++) {
      const visual = buildHeavyShieldDrone();
      const idx = spawnIdx++;
      const radius = 12.8 + (i % 2) * 2.2;
      const height = 1.85 + (i % 2) * 0.45;
      const { pos, angle } = pickForwardArcSpawn(
        this.calibratedYaw,
        idx,
        Math.max(1, totalNonBoss),
        radius,
        height,
        this.coverWalls
      );
      visual.group.position.set(pos.x, pos.y, pos.z);
      visual.group.scale.setScalar(0.08);
      this.scene.add(visual.group);

      const maxHp = Math.round(115 * plan.enemyHpScale);
      const maxShieldHp = Math.round(75 * plan.enemyHpScale);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'shield',
        name: 'SHIELD DRONE',
        visual,
        hp: maxHp,
        maxHp,
        shieldHp: maxShieldHp,
        maxShieldHp,
        patrolAnchorAngle: angle,
        patrolSpan: 0.2,
        patrolPhase: i * 2.1,
        orbitAngle: angle,
        orbitRadius: radius,
        orbitSpeed: (i % 2 === 0 ? -1 : 1) * 0.35 * plan.enemySpeedScale,
        baseHeight: height,
        bobPhase: i * 1.7,
        attackTimer: 2.9 + i * 0.85,
        telegraphTimer: 0,
        isTelegraphing: false,
        flashTimer: 0,
        spawnIntroTimer: 0.5,
        occludedByWall: false,
        dying: false,
        deathTimer: 0,
        hitRadius: 1.6,
        weakPointsAlive: 1,
        speedScale: plan.enemySpeedScale,
      });
    }

    if (plan.bossCount > 0) {
      const visual = buildHydraBoss();
      const { pos, angle } = pickForwardArcSpawn(
        this.calibratedYaw,
        0,
        1,
        15.8,
        3.4,
        this.coverWalls
      );
      visual.group.position.set(pos.x, pos.y, pos.z);
      visual.group.scale.setScalar(0.08);
      this.scene.add(visual.group);

      const maxHp = Math.round(520 * plan.enemyHpScale);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'hydra',
        name: 'HYDRA CORE',
        visual,
        hp: maxHp,
        maxHp,
        shieldHp: 0,
        maxShieldHp: 0,
        patrolAnchorAngle: angle,
        patrolSpan: 0.28,
        patrolPhase: 0,
        orbitAngle: angle,
        orbitRadius: 15.8,
        orbitSpeed: 0.28 * plan.enemySpeedScale,
        baseHeight: 3.4,
        bobPhase: 0,
        attackTimer: 2.2,
        telegraphTimer: 0,
        isTelegraphing: false,
        flashTimer: 0,
        spawnIntroTimer: 0.6,
        occludedByWall: false,
        dying: false,
        deathTimer: 0,
        hitRadius: 2.5,
        weakPointsAlive: 3,
        speedScale: plan.enemySpeedScale,
      });
      this.showBanner(`WAVE ${waveNum} · HYDRA CORE`, 2.6);
    }
  }

  private fireShot(): void {
    if (this.gameState !== 'playing' || this.reloading) return;
    const spec = computeEffectiveWeapon(this.activeWeaponId, this.loadout.attachments);
    if (this.overheatMap[this.activeWeaponId]) return;

    if (this.ammoMap[this.activeWeaponId] <= 0) {
      this.triggerReload();
      return;
    }

    this.ammoMap[this.activeWeaponId] = Math.max(0, this.ammoMap[this.activeWeaponId] - 1);
    this.fireCooldown = 1 / spec.fireRate;
    const heatResult = addWeaponHeat(this.heatMap[this.activeWeaponId], spec.heatPerShot);
    this.heatMap[this.activeWeaponId] = heatResult.heat;
    if (heatResult.overheated) {
      this.overheatMap[this.activeWeaponId] = true;
      audioEngine.playOverheat();
      this.showBanner('Weapon Overheated', 1.2);
    }

    this.recoilAmount = Math.min(1, this.recoilAmount + spec.recoilKick * 8);
    this.muzzleFlashTimer = 0.05;
    this.trauma = Math.min(1, this.trauma + spec.recoilKick * 1.9);
    audioEngine.playShot(this.activeWeaponId);

    // Spawn visual tracer from blaster muzzle along center aim direction
    this.camera.getWorldDirection(_fwd);
    if (this.blaster) {
      this.blaster.muzzlePoint.getWorldPosition(_v1);
    } else {
      _v1.copy(this.camera.position).addScaledVector(_fwd, 0.7);
    }

    const slot = this.laserPool.find((l) => !l.active);
    if (slot) {
      slot.active = true;
      slot.weaponId = this.activeWeaponId;
      slot.damage = spec.damage;
      slot.splashRadius = spec.splashRadius;
      slot.life = 0.75;
      slot.pos.copy(_v1);
      // Tighter weapon spread when aiming down sights (ADS)
      const spreadScale = this.isAiming ? 0.32 : 1.0;
      _v2.copy(_fwd);
      _v2.x += (Math.random() - 0.5) * spec.spreadRad * spreadScale;
      _v2.y += (Math.random() - 0.5) * spec.spreadRad * spreadScale;
      _v2.normalize();
      slot.vel.copy(_v2).multiplyScalar(spec.projectileSpeed);

      slot.mesh.position.copy(slot.pos);
      slot.mesh.scale.set(
        this.activeWeaponId === 'plasma' ? 3.2 : 1,
        this.activeWeaponId === 'plasma' ? 3.2 : 1,
        spec.boltLength / 1.5
      );
      _v3.copy(slot.pos).add(_v2);
      slot.mesh.lookAt(_v3);
      slot.mesh.visible = true;
    }

    // Immediate snappy raycast hit check for responsive laser-tag feel (Solo non-plasma only; PvP uses real-world camera AI)
    if (!this.pvpMode && this.activeWeaponId !== 'plasma') {
      this.resolveRaycastShot(spec.damage);
    }

    if (this.ammoMap[this.activeWeaponId] === 0 && !this.reloading) {
      this.triggerReload();
    }
  }

  private resolveRaycastShot(baseDamage: number): void {
    if (this.pvpMode) return;
    this.raycaster.setFromCamera(this.screenCenter, this.camera);
    const targets: THREE.Object3D[] = [];
    const lookup = new Map<THREE.Object3D, { enemy: EnemyEntity; isWeak: boolean }>();

    for (const enemy of this.enemies) {
      if (enemy.dying) continue;
      for (const wp of enemy.visual.weakPointMeshes) {
        if (!wp.visible) continue;
        targets.push(wp);
        lookup.set(wp, { enemy, isWeak: true });
      }
      for (const bm of enemy.visual.bodyHitMeshes) {
        targets.push(bm);
        lookup.set(bm, { enemy, isWeak: false });
      }
    }

    // Include cover walls so bullets never pierce through solid barriers
    const wallHits = this.raycaster.intersectObjects(this.coverWallMeshes, false);
    const nearestWallDist = wallHits.length > 0 ? wallHits[0].distance : Infinity;

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0 || hits[0].distance > nearestWallDist) {
      if (wallHits.length > 0) {
        this.spawnBurst(wallHits[0].point, '#e2e8f0', 6, 4.2);
      }
      return;
    }

    const first = hits[0];
    const meta = lookup.get(first.object);
    if (!meta) return;

    const { enemy, isWeak } = meta;
    const isShielded = enemy.shieldHp > 0 && !isWeak;
    const result = calculateCombatDamage({
      baseDamage,
      isWeakPoint: isWeak,
      isShielded,
      distanceMeters: first.distance,
    });

    if (enemy.kind === 'hydra' && isWeak && typeof first.object.userData.weakPointHp === 'number') {
      first.object.userData.weakPointHp -= result.finalDamage;
      if (first.object.userData.weakPointHp <= 0 && first.object.visible) {
        first.object.visible = false;
        enemy.weakPointsAlive = Math.max(0, enemy.weakPointsAlive - 1);
        this.hitstopTimer = 0.06;
        this.trauma = Math.min(1, this.trauma + 0.5);
        audioEngine.playExplosion(true);
        this.spawnBurst(first.point, '#facc15', 18, 9);
        this.showBanner('Weak Point Destroyed!', 1.5);
        this.score += 250 * this.combo;
      }
    }

    this.applyEnemyDamage(enemy, result.finalDamage, result.isCrit, first.point);
    this.spawnBurst(
      first.point,
      result.isCrit ? '#facc15' : result.shieldBlocked ? '#38bdf8' : BEAM_COLORS[this.loadout.beamColor].hex,
      result.isCrit ? 9 : 5,
      result.isCrit ? 7 : 4.5
    );
  }

  private applyEnemyDamage(
    enemy: EnemyEntity,
    amount: number,
    isCrit: boolean,
    hitWorldPos: THREE.Vector3,
    label?: string
  ): void {
    if (enemy.dying) return;
    let remaining = amount;
    let shieldBlocked = false;

    if (enemy.shieldHp > 0 && !isCrit) {
      shieldBlocked = true;
      const absorbed = Math.min(enemy.shieldHp, remaining);
      enemy.shieldHp -= absorbed;
      remaining -= absorbed * 0.45;
      if (enemy.shieldHp <= 0) {
        enemy.shieldHp = 0;
        if (enemy.visual.shieldMesh) enemy.visual.shieldMesh.visible = false;
        this.spawnBurst(enemy.visual.group.position, '#38bdf8', 16, 8);
        audioEngine.playExplosion(false);
        label = 'SHIELD BREAK';
      }
    }

    enemy.hp = Math.max(0, enemy.hp - Math.round(remaining));
    enemy.flashTimer = 0.065;
    enemy.visual.flashMaterials.forEach((m) => {
      m.emissive.setHex(0xffffff);
      m.emissiveIntensity = 3.2;
    });

    this.hitMarkerSeq++;
    this.hitMarkerKind = isCrit ? 'crit' : shieldBlocked ? 'shield' : 'normal';
    audioEngine.playHit(isCrit, shieldBlocked);

    // Emit floating 3D-projected damage number
    this.emitDamageNumber(hitWorldPos, Math.round(amount), isCrit, shieldBlocked, label);
    roomNetcode.sendTagEvent(enemy.name, Math.round(amount), isCrit);

    if (enemy.hp <= 0) {
      enemy.dying = true;
      enemy.deathTimer = 0.38;
      this.kills++;
      this.comboTimer = 4.2;
      this.combo = Math.min(8, this.combo + 1);
      const pts = enemy.kind === 'hydra' ? 1200 : enemy.kind === 'shield' ? 240 : 120;
      this.score += pts * this.combo;
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        this.writeBestScore(this.bestScore);
      }
      roomNetcode.updateSelf({ score: this.score });
      this.hitstopTimer = enemy.kind === 'hydra' ? 0.08 : 0.032;
      this.trauma = Math.min(1, this.trauma + (enemy.kind === 'hydra' ? 0.7 : 0.28));
      audioEngine.playExplosion(enemy.kind === 'hydra');
      this.showBanner(`TARGET DOWN · ${enemy.name}`, 1.7);
      this.spawnBurst(
        enemy.visual.group.position,
        enemy.kind === 'hydra' ? '#fb7185' : '#f97316',
        enemy.kind === 'hydra' ? 28 : 16,
        enemy.kind === 'hydra' ? 12 : 7.5
      );
    }
  }

  private emitDamageNumber(
    worldPos: THREE.Vector3,
    value: number,
    isCrit: boolean,
    isShielded: boolean,
    label?: string
  ): void {
    _proj.copy(worldPos);
    _proj.y += 0.35;
    _proj.project(this.camera);
    if (_proj.z < -1 || _proj.z > 1) return;

    const jitterX = (Math.random() - 0.5) * 4;
    const jitterY = (Math.random() - 0.5) * 3;
    const xPct = ((_proj.x + 1) * 0.5) * 100 + jitterX;
    const yPct = ((-_proj.y + 1) * 0.5) * 100 + jitterY;

    this.callbacks.onDamageNumber({
      id: this.nextDamageId++,
      x: Math.max(8, Math.min(92, xPct)),
      y: Math.max(12, Math.min(82, yPct)),
      value,
      isCrit,
      isShielded,
      label,
    });
  }

  private spawnBurst(origin: THREE.Vector3, hex: string, count: number, speed: number): void {
    let spawned = 0;
    for (const p of this.particlePool) {
      if (p.active) continue;
      p.active = true;
      p.pos.copy(origin);
      p.vel.set(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.2) * 2,
        (Math.random() - 0.5) * 2
      )
        .normalize()
        .multiplyScalar(speed * (0.45 + Math.random() * 0.75));
      p.maxLife = 0.28 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.scale = 0.7 + Math.random() * 0.9;
      p.color.set(hex);
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnEnemyOrb(enemy: EnemyEntity, damage: number): void {
    const slot = this.orbPool.find((o) => !o.active);
    if (!slot) return;
    slot.active = true;
    slot.damage = damage;
    slot.life = 4.5;
    slot.pos.copy(enemy.visual.group.position);
    _v1.copy(this.camera.position).sub(slot.pos).normalize();
    const speed = enemy.kind === 'hydra' ? 10.5 : 8.5;
    slot.vel.copy(_v1).multiplyScalar(speed);
    slot.mesh.position.copy(slot.pos);
    slot.mesh.scale.setScalar(enemy.kind === 'hydra' ? 1.45 : 1.0);
    slot.mesh.visible = true;
  }

  private updateSimulation(dt: number, nowMs: number): void {
    // Smooth banner timeout
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }

    // Camera keyboard & gyro updates (drag/keys add smoothly on top of world-space gyro)
    const turnSpeed = 1.95;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) this.yaw += turnSpeed * dt;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) this.yaw -= turnSpeed * dt;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) this.pitch += turnSpeed * 0.7 * dt;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) this.pitch -= turnSpeed * 0.7 * dt;

    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.05, 1.05);

    // Trauma shake decay
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shake = this.trauma * this.trauma * 0.045;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    if (this.gyroEnabled && this.latestGyro && this.gameState === 'playing') {
      // True 3D world-locked quaternion tracking (works cleanly in BOTH portrait & landscape)
      computeDeviceQuaternion(this.latestGyro, this.screenAngleDeg, this.gyroRawQuat);
      if (!this.gyroCalibrated) {
        this.gyroYawOffset = -extractWorldYaw(this.gyroRawQuat);
        this.gyroCalibrated = true;
      }
      applyCalibrationAndDrag(
        this.gyroRawQuat,
        this.gyroYawOffset,
        this.yaw,
        this.pitch,
        this.gyroTargetQuat
      );
      if (shake > 0.0005) {
        _euler.set(shakeX, shakeY, 0, 'YXZ');
        this.gyroShakeQuat.setFromEuler(_euler);
        this.gyroTargetQuat.multiply(this.gyroShakeQuat);
      }
      const slerpAlpha = 1 - Math.exp(-18 * dt);
      this.camera.quaternion.slerp(this.gyroTargetQuat, slerpAlpha);
    } else {
      // Desktop mouse/keyboard orbit fallback
      _euler.set(this.pitch + shakeX, this.yaw + shakeY, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);
    }

    // Idle camera gently breathes in title mode
    if (this.gameState === 'title') {
      this.swayTime += dt;
      this.yaw = Math.sin(this.swayTime * 0.25) * 0.14;
    }

    // Update blaster sway, ADS sight-centering, per-weapon optic FOV zoom, recoil, and muzzle flash
    const optic = WEAPON_CATALOG[this.activeWeaponId]?.optic ?? WEAPON_CATALOG.rifle.optic;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, this.isAiming && this.gameState === 'playing' ? 1 : 0, 12, dt);
    const targetFov = THREE.MathUtils.lerp(68, optic.adsFov, this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this.recoilAmount = THREE.MathUtils.damp(this.recoilAmount, 0, this.isAiming ? 16 : 12, dt);
    this.swayTime += dt;
    const swayAmp = THREE.MathUtils.lerp(1, optic.swayScale, this.adsBlend);
    const bobX = Math.sin(this.swayTime * 1.7) * 0.008 * swayAmp;
    const bobY = Math.cos(this.swayTime * 3.4) * 0.006 * swayAmp;
    const adsX = THREE.MathUtils.lerp(this.blasterBaseX, 0.0, this.adsBlend);
    const adsY = THREE.MathUtils.lerp(this.blasterBaseY, -0.24, this.adsBlend);
    const adsZ = THREE.MathUtils.lerp(this.blasterBaseZ, -0.44, this.adsBlend);

    this.blasterMount.visible = !(
      this.isAiming &&
      this.gameState === 'playing' &&
      optic.hideGunInAds &&
      this.adsBlend > 0.45
    );
    this.blasterMount.position.set(
      adsX + bobX,
      adsY + bobY,
      adsZ + this.recoilAmount * (this.isAiming ? 0.05 : 0.09)
    );
    this.blasterMount.rotation.set(this.recoilAmount * (this.isAiming ? 0.08 : 0.14), 0, 0);

    if (this.blaster) {
      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= dt;
        this.blaster.muzzleFlash.visible = true;
        this.blaster.muzzleFlash.rotation.z += dt * 28;
      } else {
        this.blaster.muzzleFlash.visible = false;
      }
    }

    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    }
    if (this.enemyBlockedNoticeTimer > 0) {
      this.enemyBlockedNoticeTimer -= dt;
    }

    // EMP expanding ring
    if (this.empRingTimer > 0) {
      this.empRingTimer -= dt;
      const p = 1 - Math.max(0, this.empRingTimer / 0.72);
      const scale = 1 + p * 22;
      this.empRingMesh.scale.set(scale, scale, 1);
      (this.empRingMesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
      if (this.empRingTimer <= 0) this.empRingMesh.visible = false;
    }

    // Particles always advance for snappy hitstop visuals
    this.updateParticles(dt);

    // Hitstop freezes combat sim momentarily
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.gameState !== 'playing') {
      if (!this.pvpMode) {
        this.animatePreviewDrones(dt);
      }
      return;
    }

    // Match countdown timer
    this.matchTimeRemaining = Math.max(0, this.matchTimeRemaining - dt);

    // Cooldowns & heat dissipation
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.empCooldown = Math.max(0, this.empCooldown - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    for (const id of WEAPON_ORDER) {
      const spec = computeEffectiveWeapon(id, this.loadout.attachments);
      const cooled = stepWeaponHeat(this.heatMap[id], this.overheatMap[id], dt, spec.coolingRate);
      this.heatMap[id] = cooled.heat;
      this.overheatMap[id] = cooled.overheated;
    }

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const spec = computeEffectiveWeapon(this.activeWeaponId, this.loadout.attachments);
        this.ammoMap[this.activeWeaponId] = spec.magSize;
        this.reserveMags = this.reserveMags > 1 ? this.reserveMags - 1 : 3;
        this.reloading = false;
      }
    }

    // Fire trigger check
    if ((this.fireHeld || this.pointerDown || this.keys.has('Space')) && this.fireCooldown <= 0) {
      this.fireShot();
    }

    // Player shield recharge (Solo Arena only — PvP uses real server-synced 100 HP)
    if (!this.pvpMode) {
      this.vitals = stepShieldRecharge(this.vitals, dt);
    }

    // Update projectiles, grenades & patrolling enemies (no bots or virtual walls in PvP)
    this.updateLasers(dt);
    if (!this.pvpMode) {
      this.updateGrenades(dt);
      this.updateOrbs(dt);
      this.updateEnemies(dt);
      this.updateAimLock(nowMs);
    } else {
      this.lockedTargetName = null;
    }
  }

  private animatePreviewDrones(dt: number): void {
    for (const enemy of this.enemies) {
      enemy.bobPhase += dt * 1.4;
      enemy.patrolPhase += dt * 0.45;
      enemy.spawnIntroTimer = Math.max(0, enemy.spawnIntroTimer - dt);
      const introScale = 1 - Math.pow(enemy.spawnIntroTimer / 0.45, 2);
      enemy.visual.group.scale.setScalar(Math.max(0.08, introScale));
      const a = enemy.patrolAnchorAngle + Math.sin(enemy.patrolPhase) * enemy.patrolSpan * 0.65;
      const safe = resolveEnemyWallCollision(
        {
          x: -Math.sin(a) * enemy.orbitRadius,
          y: enemy.baseHeight + Math.sin(enemy.bobPhase) * 0.35,
          z: -Math.cos(a) * enemy.orbitRadius,
        },
        enemy.hitRadius + 0.35,
        this.coverWalls
      );
      enemy.visual.group.position.set(safe.x, safe.y, safe.z);
      enemy.visual.group.lookAt(this.camera.position);
      enemy.visual.spinRings.forEach((r, i) => {
        r.rotation.z += dt * (i % 2 === 0 ? 0.8 : -0.6);
      });
    }
  }

  private updateLasers(dt: number): void {
    for (const l of this.laserPool) {
      if (!l.active) continue;
      const prevX = l.pos.x;
      const prevY = l.pos.y;
      const prevZ = l.pos.z;
      l.life -= dt;
      l.pos.addScaledVector(l.vel, dt);
      l.mesh.position.copy(l.pos);

      // Swept wall collision so laser/plasma projectiles never fly through solid walls (Solo mode virtual walls)
      if (!this.pvpMode) {
        const wallHit = findFirstWallHit(
          { x: prevX, y: prevY, z: prevZ },
          { x: l.pos.x, y: l.pos.y, z: l.pos.z },
          this.coverWalls,
          l.weaponId === 'plasma' ? 0.16 : 0.04
        );
        if (wallHit) {
          _v3.set(wallHit.point.x, wallHit.point.y, wallHit.point.z);
          this.spawnBurst(_v3, l.weaponId === 'plasma' ? BEAM_COLORS[this.loadout.beamColor].hex : '#e2e8f0', l.weaponId === 'plasma' ? 12 : 5, 6);
          if (l.weaponId === 'plasma') {
            audioEngine.playExplosion(false);
          }
          l.active = false;
          l.mesh.visible = false;
          continue;
        }
      }

      if (l.weaponId === 'plasma') {
        for (const enemy of this.enemies) {
          if (enemy.dying) continue;
          const dist = l.pos.distanceTo(enemy.visual.group.position);
          if (dist < enemy.hitRadius + 0.55) {
            this.spawnBurst(l.pos, BEAM_COLORS[this.loadout.beamColor].hex, 18, 9);
            audioEngine.playExplosion(true);
            this.trauma = Math.min(1, this.trauma + 0.35);
            // Apply splash damage to nearby enemies
            for (const other of this.enemies) {
              if (other.dying) continue;
              const sd = l.pos.distanceTo(other.visual.group.position);
              if (sd <= l.splashRadius + other.hitRadius) {
                const factor = sd <= other.hitRadius + 0.8 ? 1 : 0.6;
                this.applyEnemyDamage(
                  other,
                  Math.round(l.damage * factor),
                  false,
                  other.visual.group.position
                );
              }
            }
            l.active = false;
            l.mesh.visible = false;
            break;
          }
        }
      }

      if (l.life <= 0) {
        l.active = false;
        l.mesh.visible = false;
      }
    }
  }

  private updateGrenades(dt: number): void {
    for (const g of this.grenadePool) {
      if (!g.active) continue;
      const prev = { x: g.pos.x, y: g.pos.y, z: g.pos.z };
      g.fuse -= dt;
      g.vel.y -= 13.5 * dt;
      g.pos.addScaledVector(g.vel, dt);

      // Bounce off floor
      if (g.pos.y < 0.16) {
        g.pos.y = 0.16;
        g.vel.y = Math.abs(g.vel.y) * 0.36;
        g.vel.x *= 0.68;
        g.vel.z *= 0.68;
      }

      // Bounce off cover walls
      const wallHit = findFirstWallHit(prev, { x: g.pos.x, y: g.pos.y, z: g.pos.z }, this.coverWalls, 0.15);
      if (wallHit) {
        g.pos.set(wallHit.point.x, wallHit.point.y, wallHit.point.z);
        g.vel.multiplyScalar(-0.35);
      }

      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 11;
      g.mesh.rotation.z += dt * 7;

      // Early impact trigger if directly hitting an enemy
      const directHit = this.enemies.some(
        (e) => !e.dying && g.pos.distanceTo(e.visual.group.position) < e.hitRadius + 0.55
      );

      if (g.fuse <= 0 || directHit) {
        this.detonateGrenade(g.pos);
        g.active = false;
        g.mesh.visible = false;
      }
    }
  }

  private detonateGrenade(origin: THREE.Vector3): void {
    audioEngine.playEmpBlast();
    audioEngine.playExplosion(true);
    this.trauma = Math.min(1, this.trauma + 0.65);
    this.hitstopTimer = 0.05;
    this.empRingMesh.position.set(origin.x, Math.max(0.5, origin.y), origin.z);
    this.empRingTimer = 0.68;
    this.empRingMesh.visible = true;
    this.spawnBurst(origin, '#facc15', 26, 11);

    // Clear nearby incoming orbs
    for (const orb of this.orbPool) {
      if (orb.active && orb.pos.distanceTo(origin) < 8.5) {
        orb.active = false;
        orb.mesh.visible = false;
      }
    }

    // Blast damage to enemies within 9.5m radius
    for (const enemy of this.enemies) {
      if (enemy.dying) continue;
      const d = enemy.visual.group.position.distanceTo(origin);
      if (d <= 9.5 + enemy.hitRadius) {
        if (enemy.shieldHp > 0) {
          enemy.shieldHp = 0;
          if (enemy.visual.shieldMesh) enemy.visual.shieldMesh.visible = false;
        }
        const falloff = d < 3.5 ? 1.0 : Math.max(0.45, 1 - (d - 3.5) / 8);
        this.applyEnemyDamage(enemy, Math.round(120 * falloff), false, enemy.visual.group.position, 'BLAST');
      }
    }
  }

  private updateOrbs(dt: number): void {
    for (const orb of this.orbPool) {
      if (!orb.active) continue;
      const prev = { x: orb.pos.x, y: orb.pos.y, z: orb.pos.z };
      orb.life -= dt;
      orb.pos.addScaledVector(orb.vel, dt);
      orb.mesh.position.copy(orb.pos);

      // Swept wall collision: cover walls COMPLETELY block enemy bullets/orbs
      const wallHit = findFirstWallHit(
        prev,
        { x: orb.pos.x, y: orb.pos.y, z: orb.pos.z },
        this.coverWalls,
        0.16
      );
      if (wallHit) {
        _v3.set(wallHit.point.x, wallHit.point.y, wallHit.point.z);
        this.spawnBurst(_v3, '#f87171', 7, 4.8);
        this.enemyBlockedNoticeTimer = 0.65;
        orb.active = false;
        orb.mesh.visible = false;
        continue;
      }

      const dist = orb.pos.distanceTo(this.camera.position);
      if (dist < 1.1) {
        // Real-world wall cover or manual cover guard deflects damage safely
        if (this.cameraCoverActive || this.manualCoverActive) {
          this.spawnBurst(orb.pos, '#38bdf8', 7, 5);
          this.enemyBlockedNoticeTimer = 0.9;
          this.showBanner('COVER BLOCKED · 0 DMG', 1.0);
          orb.active = false;
          orb.mesh.visible = false;
          continue;
        }

        const hadShield = this.vitals.shield > 0;
        this.vitals = applyPlayerDamage(this.vitals, orb.damage);
        this.damageFlash = 0.85;
        this.trauma = Math.min(1, this.trauma + 0.42);
        audioEngine.playPlayerHurt(hadShield);

        this.camera.getWorldDirection(_fwd);
        _right.crossVectors(_fwd, _upAxis).normalize();
        this.damageDirAngle = computeScreenDamageAngle(
          { x: _fwd.x, z: _fwd.z },
          { x: _right.x, z: _right.z },
          orb.pos,
          this.camera.position
        );
        this.damageDirSeq++;

        orb.active = false;
        orb.mesh.visible = false;
        roomNetcode.updateSelf({ hp: Math.round(this.vitals.hp) });

        if (this.vitals.hp <= 0) {
          this.gameState = 'gameover';
          document.body.dataset.state = 'gameover';
          this.fireHeld = false;
          this.pointerDown = false;
          this.isAiming = false;
          this.pushHud(true);
        }
        continue;
      }

      if (orb.life <= 0) {
        orb.active = false;
        orb.mesh.visible = false;
      }
    }
  }

  private updateEnemies(dt: number): void {
    if (this.pvpMode) return;
    const plan = buildWavePlan(this.wave);
    let activeTelegraphs = this.enemies.filter((e) => !e.dying && e.isTelegraphing).length;
    let aliveCount = 0;
    const playerCoverOn = this.cameraCoverActive || this.manualCoverActive;
    const playerPos = {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    };

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (e.flashTimer > 0) {
        e.flashTimer -= dt;
        if (e.flashTimer <= 0) {
          e.visual.flashMaterials.forEach((m) => {
            const orig = e.visual.baseEmissive.get(m);
            if (orig) {
              m.emissive.setHex(orig.hex);
              m.emissiveIntensity = orig.intensity;
            }
          });
        }
      }

      if (e.dying) {
        e.deathTimer -= dt;
        const s = Math.max(0.01, e.deathTimer / 0.38);
        e.visual.group.scale.setScalar(s);
        e.visual.group.rotation.z += dt * 7;
        e.visual.group.position.y -= dt * 2.2;
        if (e.deathTimer <= 0) {
          this.scene.remove(e.visual.group);
          e.visual.dispose();
          this.enemies.splice(i, 1);
        }
        continue;
      }

      aliveCount++;

      // Smooth spawn-in reveal scale so bots never pop into existence harshly
      if (e.spawnIntroTimer > 0) {
        e.spawnIntroTimer = Math.max(0, e.spawnIntroTimer - dt);
        const introScale = 1 - Math.pow(e.spawnIntroTimer / 0.5, 2);
        e.visual.group.scale.setScalar(Math.max(0.08, introScale));
      }

      e.bobPhase += dt * (e.kind === 'scout' ? 2.1 : 1.15);
      e.patrolPhase += dt * Math.abs(e.orbitSpeed);

      // Lateral patrol inside the forward tactical sector (no sudden blindside spawns behind player)
      const desiredAngle = e.patrolAnchorAngle + Math.sin(e.patrolPhase) * e.patrolSpan;
      const maxOffsetFromForward = 1.22; // ~70 deg each side of calibrated forward
      const clampedAngle =
        this.calibratedYaw +
        THREE.MathUtils.clamp(desiredAngle - this.calibratedYaw, -maxOffsetFromForward, maxOffsetFromForward);
      e.orbitAngle = clampedAngle;

      const radialWave =
        e.kind === 'scout'
          ? Math.sin(e.bobPhase * 0.65) * 1.25
          : e.kind === 'shield'
            ? Math.sin(e.bobPhase * 0.35) * 0.5
            : Math.sin(e.bobPhase * 0.45) * 0.85;

      const r = Math.max(7.2, e.orbitRadius + radialWave);
      const rawPos = {
        x: -Math.sin(e.orbitAngle) * r,
        y: Math.max(1.25, e.baseHeight + Math.sin(e.bobPhase) * (e.kind === 'hydra' ? 0.5 : 0.38)),
        z: -Math.cos(e.orbitAngle) * r,
      };

      // Hard anti-clipping resolution so robots never fly through solid walls
      const safePos = resolveEnemyWallCollision(rawPos, e.hitRadius + 0.38, this.coverWalls);
      e.visual.group.position.set(safePos.x, safePos.y, safePos.z);
      e.visual.group.lookAt(this.camera.position);

      // Strict Line-Of-Sight check against cover walls
      const hasLOS = !playerCoverOn && hasLineOfSight(safePos, playerPos, this.coverWalls);
      e.occludedByWall = !hasLOS;

      e.visual.spinRings.forEach((ring, idx) => {
        if (e.kind === 'hydra') {
          ring.rotation.z += dt * (idx === 0 ? 0.9 : -0.55);
          ring.rotation.x += dt * (idx === 1 ? 0.35 : 0.08);
        } else {
          ring.rotation.z += dt * 1.2;
        }
      });

      // Telegraphed attack token logic — strictly gated on Line Of Sight & Cover!
      if (!hasLOS) {
        if (e.isTelegraphing) {
          e.isTelegraphing = false;
          if (e.spawnIntroTimer <= 0) e.visual.group.scale.setScalar(1);
        }
        // Gently hold fire while player is hidden behind wall/cover
        e.attackTimer = Math.max(0.65, e.attackTimer);
      } else if (e.isTelegraphing) {
        e.telegraphTimer -= dt;
        const pulse = 1 + Math.sin(e.telegraphTimer * 35) * 0.08;
        if (e.spawnIntroTimer <= 0) e.visual.group.scale.setScalar(pulse);
        if (e.telegraphTimer <= 0) {
          e.isTelegraphing = false;
          if (e.spawnIntroTimer <= 0) e.visual.group.scale.setScalar(1);
          const dmg = e.kind === 'hydra' ? 18 : e.kind === 'shield' ? 15 : 10;
          this.spawnEnemyOrb(e, dmg);
          e.attackTimer = (e.kind === 'hydra' ? 2.4 : e.kind === 'shield' ? 3.8 : 4.4) / e.speedScale;
        }
      } else {
        e.attackTimer -= dt;
        if (e.attackTimer <= 0 && activeTelegraphs < plan.maxConcurrentAttackers) {
          e.isTelegraphing = true;
          e.telegraphTimer = e.kind === 'hydra' ? 0.55 : 0.48;
          activeTelegraphs++;
          audioEngine.playTelegraph();
        }
      }
    }

    // Wave progression
    if (aliveCount === 0 && this.enemies.length === 0) {
      if (this.waveClearDelay === 0) {
        this.waveClearDelay = 1.6;
        audioEngine.playWaveClear();
        this.showBanner(`WAVE ${this.wave} CLEARED`, 1.5);
      } else {
        this.waveClearDelay -= dt;
        if (this.waveClearDelay <= 0) {
          this.waveClearDelay = 0;
          this.wave++;
          this.matchTimeRemaining = Math.min(240, this.matchTimeRemaining + 45);
          this.grenades = Math.min(this.maxGrenades, this.grenades + 1);
          this.reserveMags = 3;
          this.vitals.shield = this.vitals.maxShield;
          this.vitals.hp = Math.min(this.vitals.maxHp, this.vitals.hp + 20);
          this.spawnWave(this.wave);
          this.showBanner(
            this.wave % 3 === 0 ? `WAVE ${this.wave} · HYDRA CORE` : `WAVE ${this.wave} · ENGAGE`,
            2.1
          );
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    let anyChange = false;
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      anyChange = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.y -= 9.8 * dt;
      const ratio = p.life / p.maxLife;
      const s = p.scale * ratio;
      _scale.set(s, s, s);
      _quat.identity();
      _mat4.compose(p.pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChange) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateAimLock(nowMs: number): void {
    this.raycaster.setFromCamera(this.screenCenter, this.camera);
    const meshes: THREE.Object3D[] = [];
    const owner = new Map<THREE.Object3D, EnemyEntity>();
    for (const e of this.enemies) {
      if (e.dying) continue;
      for (const m of e.visual.bodyHitMeshes) {
        meshes.push(m);
        owner.set(m, e);
      }
      for (const wp of e.visual.weakPointMeshes) {
        if (wp.visible) {
          meshes.push(wp);
          owner.set(wp, e);
        }
      }
    }
    const wallHit = this.raycaster.intersectObjects(this.coverWallMeshes, false)[0];
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    const blocked = wallHit && hit && wallHit.distance < hit.distance;
    const target = hit && !blocked ? owner.get(hit.object) : undefined;
    this.lockedTargetName = target ? target.name : null;

    if (target && nowMs - this.lastAimLockEmit > 600) {
      this.lastAimLockEmit = nowMs;
      roomNetcode.sendAimLock(this.yaw, this.pitch, target.name);
    }
  }

  private computeEnemyBarsAndArrows(): {
    bars: EnemyBarProjection[];
    arrows: OffscreenArrow[];
  } {
    const bars: EnemyBarProjection[] = [];
    const arrows: OffscreenArrow[] = [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    for (const e of this.enemies) {
      if (e.dying) continue;
      _proj.copy(e.visual.group.position);
      _proj.y += e.kind === 'hydra' ? 2.65 : e.kind === 'shield' ? 1.55 : 1.05;
      _proj.project(this.camera);

      // Compute offscreen direction chevron so players never lose track of flanking bots
      const behind = _proj.z > 1;
      const sx = ((_proj.x + 1) * 0.5) * w;
      const sy = ((-_proj.y + 1) * 0.5) * h;

      if (behind || sx < 12 || sx > w - 12 || sy < 16 || sy > h - 16) {
        const rightSide = behind ? _proj.x < 0 : sx > w / 2;
        arrows.push({
          id: e.id,
          side: rightSide ? 'right' : 'left',
          yPct: Math.max(24, Math.min(72, (sy / Math.max(1, h)) * 100 || 50)),
        });
        continue;
      }

      bars.push({
        id: e.id,
        kind: e.kind,
        x: sx,
        y: sy,
        hpRatio: Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp))),
        shieldRatio: e.maxShieldHp > 0 ? Math.max(0, Math.min(1, e.shieldHp / e.maxShieldHp)) : 0,
        isBoss: e.kind === 'hydra',
        weakPointsLeft: e.kind === 'hydra' ? e.weakPointsAlive : undefined,
        name: e.name,
        occluded: e.occludedByWall,
        isLocked: this.lockedTargetName === e.name,
        telegraphing: e.isTelegraphing,
      });
    }
    return { bars, arrows };
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPushTime < 85) return;
    this.lastHudPushTime = now;

    const spec = computeEffectiveWeapon(this.activeWeaponId, this.loadout.attachments);
    const boss = this.enemies.find((e) => e.kind === 'hydra' && !e.dying);
    const { bars, arrows } = this.computeEnemyBarsAndArrows();
    const coverReason: 'none' | 'wall' | 'camera' | 'manual' = this.cameraCoverActive
      ? 'camera'
      : this.manualCoverActive
        ? 'manual'
        : this.enemyBlockedNoticeTimer > 0
          ? 'wall'
          : 'none';

    this.callbacks.onHudUpdate({
      state: this.gameState,
      hp: Math.round(this.vitals.hp),
      maxHp: this.vitals.maxHp,
      shield: Math.round(this.vitals.shield),
      maxShield: this.vitals.maxShield,
      wave: this.wave,
      isBossWave: this.wave % 3 === 0,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      enemiesLeft: this.enemies.filter((e) => !e.dying).length,
      combo: this.combo,
      kills: this.kills,
      matchTimeRemaining: this.matchTimeRemaining,
      weaponId: this.activeWeaponId,
      ammo: this.ammoMap[this.activeWeaponId],
      maxAmmo: spec.magSize,
      reserveMags: this.reserveMags,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer / Math.max(0.1, this.reloadDuration)) : 0,
      heat: this.heatMap[this.activeWeaponId],
      overheated: this.overheatMap[this.activeWeaponId],
      grenades: this.grenades,
      maxGrenades: this.maxGrenades,
      isAiming: this.isAiming,
      inCover: coverReason !== 'none',
      coverReason,
      empCooldown: this.empCooldown,
      empMaxCooldown: this.empMaxCooldown,
      lockedTargetName: this.lockedTargetName,
      recoilBloom: this.recoilAmount,
      hitMarkerKind: this.hitMarkerKind,
      hitMarkerSeq: this.hitMarkerSeq,
      damageFlash: this.damageFlash,
      damageDirAngle: this.damageDirAngle,
      damageDirSeq: this.damageDirSeq,
      thermalProfile: this.thermalProfile,
      cameraActive: this.cameraActive,
      gyroActive: this.gyroEnabled,
      bannerText: this.bannerText,
      bossName: boss ? boss.name : null,
      bossHpRatio: boss ? Math.max(0, boss.hp / Math.max(1, boss.maxHp)) : 0,
      bossWeakPoints: boss ? boss.weakPointsAlive : 0,
      enemyBars: bars,
      offscreenArrows: arrows,
    });
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    const profile = THERMAL_PROFILES[this.thermalProfile];
    const minFrameMs = 1000 / Math.max(15, profile.targetRenderFps);

    this.updateSimulation(dt, now);

    // Thermal FPS pacing on real GPUs so Android phones stay cool
    if (this.isSoftwareGl || now - this.lastRenderTime >= minFrameMs - 2) {
      this.lastRenderTime = now;
      this.renderer.render(this.scene, this.camera);
      this.pushHud(false);
    }

    this.scheduleNextTick();
  };

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && status === gl.UNSIGNALED) {
          this.timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.timeoutId = window.setTimeout(this.tick, 80);
        }
      };
      this.timeoutId = window.setTimeout(poll, 5);
    } else {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space') e.preventDefault();
    this.keys.add(e.code);

    if (this.gameState === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      this.startGame();
      return;
    }

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (this.gameState === 'playing' || this.gameState === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (this.gameState !== 'playing') return;

    if (e.code === 'Digit1') this.switchWeapon('smg');
    else if (e.code === 'Digit2') this.switchWeapon('pistol');
    else if (e.code === 'Digit3') this.switchWeapon('rifle');
    else if (e.code === 'Digit4') this.switchWeapon('sniper');
    else if (e.code === 'Digit5') this.switchWeapon('plasma');
    else if (e.code === 'KeyR') this.triggerReload();
    else if (e.code === 'KeyG') this.throwGrenade();
    else if (e.code === 'KeyF' || e.code === 'ShiftLeft') this.toggleAiming();
    else if (e.code === 'KeyQ') this.toggleManualCover();
    else if (e.code === 'KeyE') this.triggerEmp();
    else if (e.code === 'KeyC') this.calibrateCenter();
    else if (e.code === 'KeyM') audioEngine.setMuted(!audioEngine.isMuted());
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent): void => {
    audioEngine.unlock();
    this.dragActive = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.gameState === 'playing' && e.button === 0) {
      this.pointerDown = true;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragActive) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = 0.0046;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
  };

  private onPointerUp = (): void => {
    this.dragActive = false;
    this.pointerDown = false;
  };

  private onDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    if (!Number.isFinite(e.alpha) || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
    this.screenAngleDeg = readScreenOrientationDeg();
    this.latestGyro = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };

    // Auto-enable real 3D gyro on Android / non-iOS browsers that don't require requestPermission()
    const devOri = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    const needsPrompt = typeof devOri.requestPermission === 'function';
    if (!this.gyroEnabled && !this.gyroAutoDisabledByUser && !needsPrompt) {
      this.gyroEnabled = true;
      this.pushHud(true);
    }

    if (this.gyroEnabled && !this.gyroCalibrated) {
      computeDeviceQuaternion(this.latestGyro, this.screenAngleDeg, this.gyroRawQuat);
      this.gyroYawOffset = -extractWorldYaw(this.gyroRawQuat);
      this.gyroCalibrated = true;
    }
  };

  private onOrientationChange = (): void => {
    this.screenAngleDeg = readScreenOrientationDeg();
    this.handleResize();
    this.scheduleDeferredResize();
  };

  private onFullscreenChange = (): void => {
    this.screenAngleDeg = readScreenOrientationDeg();
    this.handleResize();
    this.scheduleDeferredResize();
  };

  private scheduleDeferredResize(): void {
    this.pendingResizeTimers.forEach((id) => window.clearTimeout(id));
    this.pendingResizeTimers = [
      window.setTimeout(this.handleResize, 120),
      window.setTimeout(this.handleResize, 320),
    ];
  }

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.pointerDown = false;
    this.fireHeld = false;
    this.dragActive = false;
  };

  private handleResize = (): void => {
    const vv = window.visualViewport;
    const w = Math.max(
      1,
      Math.round(Math.max(this.container.clientWidth || 0, vv?.width || 0, window.innerWidth || 0))
    );
    const h = Math.max(
      1,
      Math.round(Math.max(this.container.clientHeight || 0, vv?.height || 0, window.innerHeight || 0))
    );
    this.screenAngleDeg = readScreenOrientationDeg();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateBlasterFraming(w / h);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  };

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    this.screenAngleDeg = readScreenOrientationDeg();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.onOrientationChange);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.onFullscreenChange);
    window.screen?.orientation?.addEventListener?.('change', this.onOrientationChange);
    window.addEventListener('deviceorientation', this.onDeviceOrientation);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    this.handleResize();
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    this.pendingResizeTimers.forEach((id) => window.clearTimeout(id));
    this.pendingResizeTimers = [];

    const canvas = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.onOrientationChange);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.onFullscreenChange);
    window.screen?.orientation?.removeEventListener?.('change', this.onOrientationChange);
    window.removeEventListener('deviceorientation', this.onDeviceOrientation);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.resizeObserver?.disconnect();

    this.clearPools();
    this.blaster?.dispose();
    this.laserGeo.dispose();
    this.laserMat.dispose();
    this.orbGeo.dispose();
    this.orbMat.dispose();
    this.grenadeGeo.dispose();
    this.grenadeMat.dispose();
    this.coverWallSolidMats.forEach((m) => m.dispose());
    this.coverWallMeshes.forEach((m) => m.geometry.dispose());
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.empRingMesh.geometry.dispose();
    (this.empRingMesh.material as THREE.Material).dispose();
    this.sharedMetalTex.dispose();
    this.floorTex.dispose();
    this.envTex?.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
