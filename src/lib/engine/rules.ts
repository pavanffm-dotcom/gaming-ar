export type GameMode = 'solo' | 'ffa' | 'teams';

export type ThermalProfileId = 'eco' | 'balanced' | 'hd' | 'sim';

export interface ThermalProfile {
  id: ThermalProfileId;
  label: string;
  shortLabel: string;
  description: string;
  useCamera: boolean;
  cameraWidth: number;
  cameraHeight: number;
  cameraFps: number;
  maxDpr: number;
  targetRenderFps: number;
  shadowsEnabled: boolean;
}

export const THERMAL_PROFILES: Record<ThermalProfileId, ThermalProfile> = {
  eco: {
    id: 'eco',
    label: 'Eco Cool',
    shortLabel: 'Eco 30fps',
    description: 'Low-heat 540p rear camera at 30fps and 1.0x render scale. Recommended for Android phones.',
    useCamera: true,
    cameraWidth: 960,
    cameraHeight: 540,
    cameraFps: 30,
    maxDpr: 1.0,
    targetRenderFps: 30,
    shadowsEnabled: false,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced AR',
    shortLabel: 'Bal 45fps',
    description: '720p rear camera at 30fps with crisp 1.25x WebGL detail for modern phones.',
    useCamera: true,
    cameraWidth: 1280,
    cameraHeight: 720,
    cameraFps: 30,
    maxDpr: 1.25,
    targetRenderFps: 45,
    shadowsEnabled: false,
  },
  hd: {
    id: 'hd',
    label: 'High Quality',
    shortLabel: 'HD 60fps',
    description: '1080p rear camera and up to 1.75x WebGL pixel ratio. May warm older phones faster.',
    useCamera: true,
    cameraWidth: 1920,
    cameraHeight: 1080,
    cameraFps: 60,
    maxDpr: 1.75,
    targetRenderFps: 60,
    shadowsEnabled: true,
  },
  sim: {
    id: 'sim',
    label: 'Arena Sim',
    shortLabel: 'Cam Off',
    description: 'Disables rear camera completely for zero camera heat, desktop testing, or night play.',
    useCamera: false,
    cameraWidth: 0,
    cameraHeight: 0,
    cameraFps: 0,
    maxDpr: 1.5,
    targetRenderFps: 60,
    shadowsEnabled: false,
  },
};

export interface CameraDeviceInfo {
  deviceId: string;
  kind: string;
  label?: string;
}

export function isLikelyFrontCameraLabel(label?: string): boolean {
  if (!label) return false;
  return /\b(front|user|selfie|facetime|inner|true\s*depth)\b/i.test(label);
}

export function isLikelyRearCameraLabel(label?: string): boolean {
  if (!label) return false;
  return /\b(back|rear|environment|world|main|wide|primary|camera\s*0|facing\s*back)\b/i.test(label);
}

export function pickRearCameraDeviceId(
  devices: CameraDeviceInfo[],
  excludeDeviceId?: string | null
): string | null {
  const videoInputs = devices.filter(
    (d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== excludeDeviceId
  );
  if (videoInputs.length === 0) return null;

  // Prefer explicitly labeled rear/back cameras and avoid ultra-wide/telephoto if main exists
  const rearMatches = videoInputs.filter(
    (d) => isLikelyRearCameraLabel(d.label) && !isLikelyFrontCameraLabel(d.label)
  );
  if (rearMatches.length > 0) {
    const standardRear = rearMatches.filter(
      (d) => !/\b(ultra[- ]?wide|tele(?:photo)?|macro|depth|dual|triple)\b/i.test(d.label || '')
    );
    const pool = standardRear.length > 0 ? standardRear : rearMatches;
    const primary = pool.find((d) =>
      /\b(camera\d*\s*0|back\s*camera|main|primary)\b/i.test(d.label || '')
    );
    return (primary || pool[0]).deviceId;
  }

  // Next, pick any camera that is not explicitly a front/selfie lens
  const nonFront = videoInputs.filter((d) => !isLikelyFrontCameraLabel(d.label));
  if (nonFront.length > 0) {
    return nonFront[0].deviceId;
  }

  return null;
}

export function getCameraConstraints(profileId: ThermalProfileId): MediaStreamConstraints | null {
  const profile = THERMAL_PROFILES[profileId];
  if (!profile.useCamera) return null;
  // Use exact: 'environment' with ideal-only dimensions so Android/iOS browsers never
  // reject a high-res rear sensor and silently fall back to the front selfie camera.
  return {
    audio: false,
    video: {
      facingMode: { exact: 'environment' },
      width: { ideal: profile.cameraWidth },
      height: { ideal: profile.cameraHeight },
      frameRate: { ideal: profile.cameraFps },
    },
  };
}

export function buildRearCameraConstraintCandidates(
  profileId: ThermalProfileId,
  rearDeviceId?: string | null
): MediaStreamConstraints[] {
  const profile = THERMAL_PROFILES[profileId];
  if (!profile.useCamera) return [];

  const candidates: MediaStreamConstraints[] = [];

  if (rearDeviceId) {
    candidates.push({
      audio: false,
      video: {
        deviceId: { exact: rearDeviceId },
        width: { ideal: profile.cameraWidth },
        height: { ideal: profile.cameraHeight },
        frameRate: { ideal: profile.cameraFps },
      },
    });
    candidates.push({
      audio: false,
      video: {
        deviceId: { exact: rearDeviceId },
      },
    });
  }

  candidates.push({
    audio: false,
    video: {
      facingMode: { exact: 'environment' },
      width: { ideal: profile.cameraWidth },
      height: { ideal: profile.cameraHeight },
      frameRate: { ideal: profile.cameraFps },
    },
  });

  candidates.push({
    audio: false,
    video: {
      facingMode: { exact: 'environment' },
    },
  });

  // Final fallback for single-camera laptops/desktops with no rear lens
  candidates.push({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: profile.cameraWidth },
      height: { ideal: profile.cameraHeight },
      frameRate: { ideal: profile.cameraFps },
    },
  });

  return candidates;
}

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== 4) return false;
  for (let i = 0; i < code.length; i++) {
    if (!/^[A-Z0-9]$/.test(code[i])) return false;
  }
  return true;
}

export function generateRoomCode(seedRandom: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(seedRandom() * ROOM_CODE_ALPHABET.length) % ROOM_CODE_ALPHABET.length;
    out += ROOM_CODE_ALPHABET[idx];
  }
  return out;
}

export type EnemyKind = 'scout' | 'shield' | 'hydra';

export interface WavePlan {
  wave: number;
  isBossWave: boolean;
  scouts: number;
  shields: number;
  bossCount: number;
  enemyHpScale: number;
  enemySpeedScale: number;
  maxConcurrentAttackers: number;
}

export function buildWavePlan(wave: number): WavePlan {
  const w = Math.max(1, Math.floor(wave));
  const isBossWave = w % 3 === 0;
  const scouts = isBossWave ? Math.min(4, 2 + Math.floor(w / 4)) : Math.min(10, 3 + w);
  const shields = isBossWave
    ? Math.min(2, 1 + Math.floor(w / 6))
    : w >= 2
      ? Math.min(5, Math.floor(w / 2))
      : 0;
  const bossCount = isBossWave ? 1 : 0;
  const enemyHpScale = Number((1 + (w - 1) * 0.14).toFixed(2));
  const enemySpeedScale = Number(Math.min(1.85, 1 + (w - 1) * 0.06).toFixed(2));
  const maxConcurrentAttackers = Math.min(5, 2 + Math.floor((w - 1) / 2));

  return {
    wave: w,
    isBossWave,
    scouts,
    shields,
    bossCount,
    enemyHpScale,
    enemySpeedScale,
    maxConcurrentAttackers,
  };
}

export interface DamageInput {
  baseDamage: number;
  isWeakPoint?: boolean;
  isShielded?: boolean;
  distanceMeters?: number;
  falloffStart?: number;
  falloffEnd?: number;
  empMultiplier?: number;
}

export interface DamageResult {
  finalDamage: number;
  isCrit: boolean;
  shieldBlocked: boolean;
}

export function calculateCombatDamage(input: DamageInput): DamageResult {
  const {
    baseDamage,
    isWeakPoint = false,
    isShielded = false,
    distanceMeters = 6,
    falloffStart = 18,
    falloffEnd = 36,
    empMultiplier = 1,
  } = input;

  let falloff = 1;
  if (distanceMeters > falloffStart) {
    const span = Math.max(1, falloffEnd - falloffStart);
    const t = Math.min(1, (distanceMeters - falloffStart) / span);
    falloff = 1 - t * 0.35;
  }

  const weakMult = isWeakPoint ? 2.0 : 1.0;
  const shieldMult = isShielded && !isWeakPoint ? 0.45 : 1.0;
  const raw = baseDamage * falloff * weakMult * shieldMult * empMultiplier;
  const finalDamage = Math.max(1, Math.round(raw));

  return {
    finalDamage,
    isCrit: isWeakPoint,
    shieldBlocked: isShielded && !isWeakPoint,
  };
}

export interface PlayerVitalState {
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  timeSinceLastHit: number;
}

export function applyPlayerDamage(state: PlayerVitalState, amount: number): PlayerVitalState {
  const dmg = Math.max(0, Math.round(amount));
  const absorbedByShield = Math.min(state.shield, dmg);
  const remaining = dmg - absorbedByShield;
  return {
    ...state,
    shield: Math.max(0, state.shield - absorbedByShield),
    hp: Math.max(0, state.hp - remaining),
    timeSinceLastHit: 0,
  };
}

export function stepShieldRecharge(
  state: PlayerVitalState,
  dt: number,
  rechargeDelay = 3.2,
  rechargeRate = 16
): PlayerVitalState {
  const nextDelay = state.timeSinceLastHit + dt;
  if (state.hp <= 0 || state.shield >= state.maxShield || nextDelay < rechargeDelay) {
    return {
      ...state,
      timeSinceLastHit: nextDelay,
    };
  }
  return {
    ...state,
    shield: Math.min(state.maxShield, state.shield + rechargeRate * dt),
    timeSinceLastHit: nextDelay,
  };
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function computeSphericalSpawn(
  forwardYaw: number,
  radius: number,
  azimuthOffsetRad: number,
  elevationRad: number
): Vec3 {
  const clampedElev = Math.max(-0.22, Math.min(0.68, elevationRad));
  const horizontalRadius = radius * Math.cos(clampedElev);
  const angle = forwardYaw + azimuthOffsetRad;
  return {
    x: -Math.sin(angle) * horizontalRadius,
    y: radius * Math.sin(clampedElev) + 1.2,
    z: -Math.cos(angle) * horizontalRadius,
  };
}

export function stepWeaponHeat(
  currentHeat: number,
  overheated: boolean,
  dt: number,
  coolingRate: number
): { heat: number; overheated: boolean } {
  const rate = overheated ? coolingRate * 1.18 : coolingRate;
  const nextHeat = Math.max(0, currentHeat - rate * dt);
  if (overheated && nextHeat <= 0.15) {
    return { heat: nextHeat, overheated: false };
  }
  return { heat: nextHeat, overheated };
}

export function addWeaponHeat(
  currentHeat: number,
  heatPerShot: number
): { heat: number; overheated: boolean } {
  const nextHeat = Math.min(1, currentHeat + heatPerShot);
  return {
    heat: nextHeat,
    overheated: nextHeat >= 1,
  };
}

export function computeScreenDamageAngle(
  cameraForwardXZ: { x: number; z: number },
  cameraRightXZ: { x: number; z: number },
  sourcePos: Vec3,
  playerPos: Vec3 = { x: 0, y: 0, z: 0 }
): number {
  const dx = sourcePos.x - playerPos.x;
  const dz = sourcePos.z - playerPos.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len;
  const nz = dz / len;
  const forwardDot = nx * cameraForwardXZ.x + nz * cameraForwardXZ.z;
  const rightDot = nx * cameraRightXZ.x + nz * cameraRightXZ.z;
  return Math.atan2(rightDot, forwardDot);
}

export interface CoverWall {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

function makeWall(
  id: string,
  label: string,
  cx: number,
  cz: number,
  width: number,
  height: number,
  depth: number
): CoverWall {
  return {
    id,
    label,
    minX: cx - width / 2,
    maxX: cx + width / 2,
    minY: 0,
    maxY: height,
    minZ: cz - depth / 2,
    maxZ: cz + depth / 2,
  };
}

/**
 * Tactical barricade layout in world space around player origin (0, 1.55, 0) facing -Z.
 * Leaves center firing lanes clear while providing real flanking cover for bots and player.
 */
export function buildDefaultCoverWalls(): CoverWall[] {
  return [
    makeWall('left-mid', 'Alpha Barrier', -4.2, -7.2, 3.0, 2.55, 0.6),
    makeWall('right-mid', 'Bravo Barrier', 4.2, -7.2, 3.0, 2.55, 0.6),
    makeWall('center-low', 'Mid Bunker', 0, -10.8, 3.4, 1.5, 0.6),
    makeWall('left-far', 'West Pillar', -8.0, -12.8, 3.4, 3.1, 0.7),
    makeWall('right-far', 'East Pillar', 8.0, -12.8, 3.4, 3.1, 0.7),
    makeWall('rear-guard', 'Rear Shield', 0, 6.2, 4.4, 2.5, 0.6),
  ];
}

export interface SegmentHit {
  hit: boolean;
  t: number; // 0..1 along segment a->b
  point: Vec3;
  wall: CoverWall;
}

/**
 * Slab-method 3D segment vs AABB intersection for continuous projectile & LOS checks.
 */
export function segmentIntersectsWall(a: Vec3, b: Vec3, wall: CoverWall, pad = 0): SegmentHit | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;

  const minX = wall.minX - pad;
  const maxX = wall.maxX + pad;
  const minY = wall.minY - pad;
  const maxY = wall.maxY + pad;
  const minZ = wall.minZ - pad;
  const maxZ = wall.maxZ + pad;

  let tMin = 0;
  let tMax = 1;

  const axes: Array<[number, number, number, number]> = [
    [a.x, dx, minX, maxX],
    [a.y, dy, minY, maxY],
    [a.z, dz, minZ, maxZ],
  ];

  for (const [origin, dir, lo, hi] of axes) {
    if (Math.abs(dir) < 1e-8) {
      if (origin < lo || origin > hi) return null;
      continue;
    }
    const inv = 1 / dir;
    let t1 = (lo - origin) * inv;
    let t2 = (hi - origin) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return {
    hit: true,
    t: tMin,
    point: {
      x: a.x + dx * tMin,
      y: a.y + dy * tMin,
      z: a.z + dz * tMin,
    },
    wall,
  };
}

export function findFirstWallHit(a: Vec3, b: Vec3, walls: CoverWall[], pad = 0): SegmentHit | null {
  let closest: SegmentHit | null = null;
  for (const wall of walls) {
    const hit = segmentIntersectsWall(a, b, wall, pad);
    if (hit && (!closest || hit.t < closest.t)) {
      closest = hit;
    }
  }
  return closest;
}

export function hasLineOfSight(a: Vec3, b: Vec3, walls: CoverWall[]): boolean {
  return findFirstWallHit(a, b, walls, 0) === null;
}

/**
 * Push an enemy smoothly outside every cover wall AABB + clearance radius
 * so robots never float or clip through solid walls.
 */
export function resolveEnemyWallCollision(
  pos: Vec3,
  radius: number,
  walls: CoverWall[]
): Vec3 {
  let x = pos.x;
  let y = pos.y;
  let z = pos.z;

  for (const wall of walls) {
    const minX = wall.minX - radius;
    const maxX = wall.maxX + radius;
    const minZ = wall.minZ - radius;
    const maxZ = wall.maxZ + radius;
    const maxY = wall.maxY + radius * 0.65;

    if (y < maxY && x > minX && x < maxX && z > minZ && z < maxZ) {
      const penLeft = x - minX;
      const penRight = maxX - x;
      const penFront = z - minZ;
      const penBack = maxZ - z;
      const minPen = Math.min(penLeft, penRight, penFront, penBack);
      if (minPen === penLeft) x = minX;
      else if (minPen === penRight) x = maxX;
      else if (minPen === penFront) z = minZ;
      else z = maxZ;
    }
  }

  return { x, y, z };
}

/**
 * Deterministic forward-cone spawn positions so enemies enter visibly in front
 * of the player instead of ambushing blindly from behind or inside walls.
 */
export function pickForwardArcSpawn(
  forwardYaw: number,
  index: number,
  total: number,
  radius: number,
  height: number,
  walls: CoverWall[]
): { pos: Vec3; angle: number } {
  const spreadRad = Math.min(1.65, 0.72 + Math.max(0, total - 2) * 0.14);
  const t = total <= 1 ? 0.5 : index / (total - 1);
  const offset = (t - 0.5) * spreadRad;
  const angle = forwardYaw + offset;
  const raw: Vec3 = {
    x: -Math.sin(angle) * radius,
    y: height,
    z: -Math.cos(angle) * radius,
  };
  const safe = resolveEnemyWallCollision(raw, 1.35, walls);
  return { pos: safe, angle };
}

export function formatMatchTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Ultra-cheap heuristic for rear-camera close-wall obstruction cover detection.
 * Triggers when camera is pressed close to a uniform surface (wall/door/desk/couch back).
 */
export function evaluateCameraFrameCover(luminanceStdDev: number, edgeDiffMean: number): boolean {
  return luminanceStdDev < 18 && edgeDiffMean < 6.5;
}

