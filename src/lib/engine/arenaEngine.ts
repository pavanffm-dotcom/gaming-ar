'use client';

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audioEngine } from '../audio';
import { roomNetcode } from '../netcode';
import {
  BEAM_COLORS,
  computeEffectiveWeapon,
  type LoadoutConfig,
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
  addWeaponHeat,
  applyPlayerDamage,
  buildWavePlan,
  calculateCombatDamage,
  computeScreenDamageAngle,
  computeSphericalSpawn,
  type EnemyKind,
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
  weaponId: WeaponId;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  heat: number;
  overheated: boolean;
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

interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  name: string;
  visual: EnemyVisualRefs;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  baseHeight: number;
  bobPhase: number;
  attackTimer: number;
  telegraphTimer: number;
  isTelegraphing: boolean;
  flashTimer: number;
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

  // Pools
  private laserPool: PooledLaser[] = [];
  private orbPool: PooledOrb[] = [];
  private particlePool: PooledParticle[] = [];
  private particleMesh: THREE.InstancedMesh;
  private laserGeo: THREE.CylinderGeometry;
  private laserMat: THREE.MeshBasicMaterial;
  private orbGeo: THREE.SphereGeometry;
  private orbMat: THREE.MeshBasicMaterial;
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
  private calibratedGyroAlpha: number | null = null;
  private gyroEnabled = false;
  private latestGyro: { alpha: number; beta: number; gamma: number } | null = null;
  private dragActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private keys = new Set<string>();
  private fireHeld = false;
  private pointerDown = false;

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
  private reloading = false;
  private reloadTimer = 0;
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
    callbacks: ArenaCallbacks
  ) {
    this.container = container;
    this.loadout = initialLoadout;
    this.activeWeaponId = initialLoadout.primaryWeapon;
    this.thermalProfile = initialLoadout.thermalProfile;
    this.callbacks = callbacks;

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

    // Tactical floor / landmark environment (hidden backdrop opacity when camera feed is live)
    this.arenaEnvironmentGroup = this.buildArenaEnvironment();
    this.scene.add(this.arenaEnvironmentGroup);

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
    // Spawn preview wave immediately so the background world feels alive even before clicking Start
    this.spawnWave(1);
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

  public setCameraActive(active: boolean): void {
    this.cameraActive = active;
    if (active) {
      this.renderer.setClearColor(0x000000, 0);
      this.scene.fog = null;
      this.arenaEnvironmentGroup.visible = false;
    } else {
      this.renderer.setClearColor(0x091018, 1);
      this.scene.fog = new THREE.FogExp2('#091018', 0.022);
      this.arenaEnvironmentGroup.visible = true;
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
    if (enabled && this.latestGyro) {
      this.calibratedGyroAlpha = this.latestGyro.alpha;
    }
    this.pushHud(true);
  }

  public calibrateCenter(): void {
    this.calibratedYaw = this.yaw;
    if (this.latestGyro) {
      this.calibratedGyroAlpha = this.latestGyro.alpha;
    } else {
      this.yaw = 0;
      this.pitch = 0;
      this.calibratedYaw = 0;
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
    this.vitals = { hp: 100, maxHp: 100, shield: 50, maxShield: 50, timeSinceLastHit: 10 };
    this.wave = 1;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.kills = 0;
    this.empCooldown = 0;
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
    this.resetAmmo();
    this.clearPools();
    this.spawnWave(1);
    this.showBanner('Wave 1 · Drones Inbound', 2.0);
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.gameState === 'playing') {
      this.gameState = 'paused';
      document.body.dataset.state = 'paused';
      this.fireHeld = false;
      this.pointerDown = false;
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

  public switchWeapon(weaponId: WeaponId): void {
    if (this.activeWeaponId === weaponId) return;
    this.activeWeaponId = weaponId;
    this.reloading = false;
    this.reloadTimer = 0;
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
    this.reloadTimer = spec.reloadSeconds;
    audioEngine.playReload();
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
    for (const e of this.enemies) {
      this.scene.remove(e.visual.group);
      e.visual.dispose();
    }
    this.enemies = [];
  }

  private spawnWave(waveNum: number): void {
    for (const e of this.enemies) {
      this.scene.remove(e.visual.group);
      e.visual.dispose();
    }
    this.enemies = [];

    const plan = buildWavePlan(waveNum);
    const totalNonBoss = plan.scouts + plan.shields;
    let spawnIdx = 0;

    // Place first 2 drones directly in front cone so player sees immediate targets
    const pickAzimuth = (idx: number, total: number): number => {
      if (idx === 0) return -0.18;
      if (idx === 1) return 0.24;
      if (idx === 2) return -0.62;
      if (idx === 3) return 0.68;
      return ((idx - 4) / Math.max(1, total - 4)) * Math.PI * 1.4 - Math.PI * 0.7;
    };

    for (let i = 0; i < plan.scouts; i++) {
      const visual = buildScoutDrone();
      const az = pickAzimuth(spawnIdx++, totalNonBoss);
      const radius = 9.5 + (i % 3) * 2.4;
      const elev = 0.08 + (i % 3) * 0.12;
      const pos = computeSphericalSpawn(this.calibratedYaw, radius, az, elev);
      visual.group.position.set(pos.x, pos.y, pos.z);
      this.scene.add(visual.group);

      const maxHp = Math.round(55 * plan.enemyHpScale);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'scout',
        name: 'Scout Drone',
        visual,
        hp: maxHp,
        maxHp,
        shieldHp: 0,
        maxShieldHp: 0,
        orbitAngle: this.calibratedYaw + az,
        orbitRadius: radius,
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.28 + Math.random() * 0.14) * plan.enemySpeedScale,
        baseHeight: pos.y,
        bobPhase: Math.random() * Math.PI * 2,
        attackTimer: 2.2 + i * 0.65,
        telegraphTimer: 0,
        isTelegraphing: false,
        flashTimer: 0,
        dying: false,
        deathTimer: 0,
        hitRadius: 1.05,
        weakPointsAlive: 1,
        speedScale: plan.enemySpeedScale,
      });
    }

    for (let i = 0; i < plan.shields; i++) {
      const visual = buildHeavyShieldDrone();
      const az = pickAzimuth(spawnIdx++, totalNonBoss);
      const radius = 12 + (i % 2) * 2.2;
      const elev = 0.14 + (i % 2) * 0.08;
      const pos = computeSphericalSpawn(this.calibratedYaw, radius, az, elev);
      visual.group.position.set(pos.x, pos.y, pos.z);
      this.scene.add(visual.group);

      const maxHp = Math.round(115 * plan.enemyHpScale);
      const maxShieldHp = Math.round(75 * plan.enemyHpScale);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'shield',
        name: 'Shield Drone',
        visual,
        hp: maxHp,
        maxHp,
        shieldHp: maxShieldHp,
        maxShieldHp,
        orbitAngle: this.calibratedYaw + az,
        orbitRadius: radius,
        orbitSpeed: (i % 2 === 0 ? -1 : 1) * 0.18 * plan.enemySpeedScale,
        baseHeight: pos.y,
        bobPhase: Math.random() * Math.PI * 2,
        attackTimer: 2.8 + i * 0.9,
        telegraphTimer: 0,
        isTelegraphing: false,
        flashTimer: 0,
        dying: false,
        deathTimer: 0,
        hitRadius: 1.6,
        weakPointsAlive: 1,
        speedScale: plan.enemySpeedScale,
      });
    }

    if (plan.bossCount > 0) {
      const visual = buildHydraBoss();
      const pos = computeSphericalSpawn(this.calibratedYaw, 15.5, 0, 0.2);
      visual.group.position.set(pos.x, pos.y + 0.6, pos.z);
      this.scene.add(visual.group);

      const maxHp = Math.round(520 * plan.enemyHpScale);
      this.enemies.push({
        id: this.nextEnemyId++,
        kind: 'hydra',
        name: 'Hydra Core',
        visual,
        hp: maxHp,
        maxHp,
        shieldHp: 0,
        maxShieldHp: 0,
        orbitAngle: this.calibratedYaw,
        orbitRadius: 15.5,
        orbitSpeed: 0.13 * plan.enemySpeedScale,
        baseHeight: pos.y + 0.6,
        bobPhase: 0,
        attackTimer: 2.1,
        telegraphTimer: 0,
        isTelegraphing: false,
        flashTimer: 0,
        dying: false,
        deathTimer: 0,
        hitRadius: 2.5,
        weakPointsAlive: 3,
        speedScale: plan.enemySpeedScale,
      });
      this.showBanner(`Wave ${waveNum} · Hydra Core Boss`, 2.6);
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
      // Add slight weapon spread
      _v2.copy(_fwd);
      _v2.x += (Math.random() - 0.5) * spec.spreadRad;
      _v2.y += (Math.random() - 0.5) * spec.spreadRad;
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

    // Immediate snappy raycast hit check for responsive laser-tag feel (non-plasma)
    if (this.activeWeaponId !== 'plasma') {
      this.resolveRaycastShot(spec.damage);
    }

    if (this.ammoMap[this.activeWeaponId] === 0 && !this.reloading) {
      this.triggerReload();
    }
  }

  private resolveRaycastShot(baseDamage: number): void {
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

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return;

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

    // Camera keyboard & gyro updates
    const turnSpeed = 1.95;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) this.yaw += turnSpeed * dt;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) this.yaw -= turnSpeed * dt;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) this.pitch += turnSpeed * 0.7 * dt;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) this.pitch -= turnSpeed * 0.7 * dt;

    if (this.gyroEnabled && this.latestGyro) {
      const targetYaw = THREE.MathUtils.degToRad(
        this.latestGyro.alpha - (this.calibratedGyroAlpha ?? this.latestGyro.alpha)
      );
      const targetPitch = THREE.MathUtils.clamp(
        THREE.MathUtils.degToRad(this.latestGyro.beta - 78),
        -1.05,
        1.05
      );
      this.yaw = THREE.MathUtils.damp(this.yaw, targetYaw, 10, dt);
      this.pitch = THREE.MathUtils.damp(this.pitch, targetPitch, 10, dt);
    }

    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.05, 1.05);

    // Trauma shake decay
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shake = this.trauma * this.trauma * 0.045;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    _euler.set(this.pitch + shakeX, this.yaw + shakeY, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    // Idle camera gently breathes in title mode
    if (this.gameState === 'title') {
      this.swayTime += dt;
      this.yaw = Math.sin(this.swayTime * 0.25) * 0.14;
    }

    // Update blaster sway, recoil, and muzzle flash
    this.recoilAmount = THREE.MathUtils.damp(this.recoilAmount, 0, 12, dt);
    this.swayTime += dt;
    const bobX = Math.sin(this.swayTime * 1.7) * 0.008;
    const bobY = Math.cos(this.swayTime * 3.4) * 0.006;
    this.blasterMount.position.set(
      this.blasterBaseX + bobX,
      this.blasterBaseY + bobY,
      this.blasterBaseZ + this.recoilAmount * 0.09
    );
    this.blasterMount.rotation.set(this.recoilAmount * 0.14, 0, 0);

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
      // Gently animate preview drones in title mode
      this.animatePreviewDrones(dt);
      return;
    }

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
        this.reloading = false;
      }
    }

    // Fire trigger check
    if ((this.fireHeld || this.pointerDown || this.keys.has('Space')) && this.fireCooldown <= 0) {
      this.fireShot();
    }

    // Player shield recharge
    this.vitals = stepShieldRecharge(this.vitals, dt);

    // Update lasers (mainly Plasma Launcher splash travel + tracer fade)
    this.updateLasers(dt);
    this.updateOrbs(dt);
    this.updateEnemies(dt);
    this.updateAimLock(nowMs);
  }

  private animatePreviewDrones(dt: number): void {
    for (const enemy of this.enemies) {
      enemy.bobPhase += dt * 1.4;
      enemy.orbitAngle += enemy.orbitSpeed * 0.25 * dt;
      enemy.visual.group.position.set(
        -Math.sin(enemy.orbitAngle) * enemy.orbitRadius,
        enemy.baseHeight + Math.sin(enemy.bobPhase) * 0.35,
        -Math.cos(enemy.orbitAngle) * enemy.orbitRadius
      );
      enemy.visual.group.lookAt(this.camera.position);
      enemy.visual.spinRings.forEach((r, i) => {
        r.rotation.z += dt * (i % 2 === 0 ? 0.8 : -0.6);
      });
    }
  }

  private updateLasers(dt: number): void {
    for (const l of this.laserPool) {
      if (!l.active) continue;
      l.life -= dt;
      l.pos.addScaledVector(l.vel, dt);
      l.mesh.position.copy(l.pos);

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

  private updateOrbs(dt: number): void {
    for (const orb of this.orbPool) {
      if (!orb.active) continue;
      orb.life -= dt;
      orb.pos.addScaledVector(orb.vel, dt);
      orb.mesh.position.copy(orb.pos);

      const dist = orb.pos.distanceTo(this.camera.position);
      if (dist < 1.1) {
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
    const plan = buildWavePlan(this.wave);
    let activeTelegraphs = this.enemies.filter((e) => !e.dying && e.isTelegraphing).length;
    let aliveCount = 0;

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
      e.bobPhase += dt * (e.kind === 'scout' ? 2.4 : 1.2);
      e.orbitAngle += e.orbitSpeed * dt;

      // Distinct movement policies per archetype
      const radialWave =
        e.kind === 'scout'
          ? Math.sin(e.bobPhase * 0.7) * 1.6
          : e.kind === 'shield'
            ? Math.sin(e.bobPhase * 0.35) * 0.6
            : Math.sin(e.bobPhase * 0.5) * 1.1;

      const r = e.orbitRadius + radialWave;
      e.visual.group.position.set(
        -Math.sin(e.orbitAngle) * r,
        e.baseHeight + Math.sin(e.bobPhase) * (e.kind === 'hydra' ? 0.55 : 0.42),
        -Math.cos(e.orbitAngle) * r
      );
      e.visual.group.lookAt(this.camera.position);

      e.visual.spinRings.forEach((ring, idx) => {
        if (e.kind === 'hydra') {
          ring.rotation.z += dt * (idx === 0 ? 0.9 : -0.55);
          ring.rotation.x += dt * (idx === 1 ? 0.35 : 0.08);
        } else {
          ring.rotation.z += dt * 1.2;
        }
      });

      // Telegraphed attack token logic
      if (e.isTelegraphing) {
        e.telegraphTimer -= dt;
        const pulse = 1 + Math.sin(e.telegraphTimer * 35) * 0.08;
        e.visual.group.scale.setScalar(pulse);
        if (e.telegraphTimer <= 0) {
          e.isTelegraphing = false;
          e.visual.group.scale.setScalar(1);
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
        this.showBanner(`Wave ${this.wave} Cleared!`, 1.5);
      } else {
        this.waveClearDelay -= dt;
        if (this.waveClearDelay <= 0) {
          this.waveClearDelay = 0;
          this.wave++;
          // Restore partial shield on wave clear
          this.vitals.shield = this.vitals.maxShield;
          this.vitals.hp = Math.min(this.vitals.maxHp, this.vitals.hp + 20);
          this.spawnWave(this.wave);
          this.showBanner(
            this.wave % 3 === 0 ? `Wave ${this.wave} · Hydra Core Boss` : `Wave ${this.wave}`,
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
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    const target = hit ? owner.get(hit.object) : undefined;
    this.lockedTargetName = target ? target.name : null;

    if (target && nowMs - this.lastAimLockEmit > 600) {
      this.lastAimLockEmit = nowMs;
      roomNetcode.sendAimLock(this.yaw, this.pitch, target.name);
    }
  }

  private computeEnemyBars(): EnemyBarProjection[] {
    const out: EnemyBarProjection[] = [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    for (const e of this.enemies) {
      if (e.dying) continue;
      // Only show bars for damaged enemies, boss, or locked target to keep view uncluttered
      if (e.kind !== 'hydra' && e.hp >= e.maxHp && e.shieldHp >= e.maxShieldHp && this.lockedTargetName !== e.name) {
        continue;
      }
      _proj.copy(e.visual.group.position);
      _proj.y += e.kind === 'hydra' ? 2.65 : e.kind === 'shield' ? 1.55 : 1.0;
      _proj.project(this.camera);
      if (_proj.z < -1 || _proj.z > 1) continue;

      const x = ((_proj.x + 1) * 0.5) * w;
      const y = ((-_proj.y + 1) * 0.5) * h;
      if (x < -40 || x > w + 40 || y < 20 || y > h - 40) continue;

      out.push({
        id: e.id,
        kind: e.kind,
        x,
        y,
        hpRatio: Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp))),
        shieldRatio: e.maxShieldHp > 0 ? Math.max(0, Math.min(1, e.shieldHp / e.maxShieldHp)) : 0,
        isBoss: e.kind === 'hydra',
        weakPointsLeft: e.kind === 'hydra' ? e.weakPointsAlive : undefined,
        name: e.name,
      });
    }
    return out;
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPushTime < 85) return;
    this.lastHudPushTime = now;

    const spec = computeEffectiveWeapon(this.activeWeaponId, this.loadout.attachments);
    const boss = this.enemies.find((e) => e.kind === 'hydra' && !e.dying);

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
      weaponId: this.activeWeaponId,
      ammo: this.ammoMap[this.activeWeaponId],
      maxAmmo: spec.magSize,
      reloading: this.reloading,
      heat: this.heatMap[this.activeWeaponId],
      overheated: this.overheatMap[this.activeWeaponId],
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
      enemyBars: this.computeEnemyBars(),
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
    this.latestGyro = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
    if (this.gyroEnabled && this.calibratedGyroAlpha === null) {
      this.calibratedGyroAlpha = e.alpha;
    }
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.pointerDown = false;
    this.fireHeld = false;
    this.dragActive = false;
  };

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateBlasterFraming(w / h);
    this.renderer.setSize(w, h);
  };

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('deviceorientation', this.onDeviceOrientation);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);

    const canvas = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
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
