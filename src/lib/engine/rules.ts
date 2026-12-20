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

export function getCameraConstraints(profileId: ThermalProfileId): MediaStreamConstraints | null {
  const profile = THERMAL_PROFILES[profileId];
  if (!profile.useCamera) return null;
  return {
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: profile.cameraWidth, max: profile.cameraWidth },
      height: { ideal: profile.cameraHeight, max: profile.cameraHeight },
      frameRate: { ideal: profile.cameraFps, max: profile.cameraFps },
    },
  };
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
