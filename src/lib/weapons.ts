import type { ThermalProfileId } from './engine/rules';
import { AVATAR_PRESETS, type AvatarId } from './squadSlots';

export type WeaponId = 'smg' | 'pistol' | 'rifle' | 'sniper' | 'plasma';

export type AttachmentId = 'overcharged_barrel' | 'cooling_vent' | 'extended_cap';

export type BeamColorId = 'cyan' | 'green' | 'crimson';

export type WeaponOpticType = 'red_dot' | 'iron_dot' | 'holo' | 'sniper_8x' | 'thermal_3x';

export interface WeaponOpticSpec {
  type: WeaponOpticType;
  label: string;
  magnificationLabel: string;
  adsFov: number;
  videoZoom: number;
  reticleColor: string;
  hideGunInAds: boolean;
  swayScale: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  role: string;
  damage: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadSeconds: number;
  heatPerShot: number;
  coolingRate: number;
  projectileSpeed: number;
  spreadRad: number;
  recoilKick: number;
  splashRadius: number;
  boltLength: number;
  boltRadius: number;
  previewScale: number;
  optic: WeaponOpticSpec;
}

export interface AttachmentSpec {
  id: AttachmentId;
  name: string;
  summary: string;
  damageMult: number;
  coolingMult: number;
  heatMult: number;
  magMult: number;
  recoilMult: number;
}

export interface BeamColorSpec {
  id: BeamColorId;
  name: string;
  hex: string;
  coreHex: string;
  accentBg: string;
}

export const BEAM_COLORS: Record<BeamColorId, BeamColorSpec> = {
  cyan: {
    id: 'cyan',
    name: 'Cyan',
    hex: '#06B6D4',
    coreHex: '#E0F2FE',
    accentBg: 'bg-cyan-500',
  },
  green: {
    id: 'green',
    name: 'Neon Green',
    hex: '#22C55E',
    coreHex: '#DCFCE7',
    accentBg: 'bg-emerald-500',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson',
    hex: '#EF4444',
    coreHex: '#FEE2E2',
    accentBg: 'bg-red-500',
  },
};

export const WEAPON_CATALOG: Record<WeaponId, WeaponSpec> = {
  smg: {
    id: 'smg',
    name: 'Striker SMG',
    shortName: 'SMG',
    role: 'Compact tactical CQB',
    damage: 20,
    fireRate: 11.2,
    magSize: 40,
    reloadSeconds: 1.25,
    heatPerShot: 0.042,
    coolingRate: 0.5,
    projectileSpeed: 74,
    spreadRad: 0.028,
    recoilKick: 0.018,
    splashRadius: 0,
    boltLength: 1.35,
    boltRadius: 0.032,
    previewScale: 1.18,
    optic: {
      type: 'red_dot',
      label: 'Reflex Red Dot',
      magnificationLabel: '1.35×',
      adsFov: 52,
      videoZoom: 1.35,
      reticleColor: '#ff3b30',
      hideGunInAds: true,
      swayScale: 0.25,
    },
  },
  pistol: {
    id: 'pistol',
    name: 'Pulse Pistol',
    shortName: 'Pistol',
    role: 'Tactical RMR sidearm',
    damage: 30,
    fireRate: 5.2,
    magSize: 16,
    reloadSeconds: 1.0,
    heatPerShot: 0.075,
    coolingRate: 0.62,
    projectileSpeed: 72,
    spreadRad: 0.008,
    recoilKick: 0.032,
    splashRadius: 0,
    boltLength: 1.55,
    boltRadius: 0.042,
    previewScale: 1.48,
    optic: {
      type: 'iron_dot',
      label: 'RMR + Night Sights',
      magnificationLabel: '1.2×',
      adsFov: 56,
      videoZoom: 1.2,
      reticleColor: '#ff3b30',
      hideGunInAds: true,
      swayScale: 0.2,
    },
  },
  rifle: {
    id: 'rifle',
    name: 'Viper Rifle',
    shortName: 'Rifle',
    role: 'M4/HK416 carbine',
    damage: 35,
    fireRate: 7.4,
    magSize: 28,
    reloadSeconds: 1.45,
    heatPerShot: 0.064,
    coolingRate: 0.48,
    projectileSpeed: 84,
    spreadRad: 0.014,
    recoilKick: 0.028,
    splashRadius: 0,
    boltLength: 1.95,
    boltRadius: 0.04,
    previewScale: 1.0,
    optic: {
      type: 'holo',
      label: '2× Holo Optic',
      magnificationLabel: '2×',
      adsFov: 40,
      videoZoom: 2.0,
      reticleColor: '#ff3b30',
      hideGunInAds: true,
      swayScale: 0.3,
    },
  },
  sniper: {
    id: 'sniper',
    name: 'Rail Sniper',
    shortName: 'Sniper',
    role: 'Long-range 8× marksman',
    damage: 50,
    fireRate: 2.1,
    magSize: 8,
    reloadSeconds: 1.65,
    heatPerShot: 0.22,
    coolingRate: 0.42,
    projectileSpeed: 120,
    spreadRad: 0.002,
    recoilKick: 0.062,
    splashRadius: 0,
    boltLength: 2.8,
    boltRadius: 0.048,
    previewScale: 0.86,
    optic: {
      type: 'sniper_8x',
      label: '8× Mil-Dot Scope',
      magnificationLabel: '8×',
      adsFov: 16,
      videoZoom: 4.5,
      reticleColor: '#111827',
      hideGunInAds: true,
      swayScale: 0.72,
    },
  },
  plasma: {
    id: 'plasma',
    name: 'Nova Plasma',
    shortName: 'Plasma',
    role: 'Heavy tactical launcher',
    damage: 65,
    fireRate: 1.45,
    magSize: 6,
    reloadSeconds: 1.85,
    heatPerShot: 0.26,
    coolingRate: 0.36,
    projectileSpeed: 44,
    spreadRad: 0.004,
    recoilKick: 0.078,
    splashRadius: 4.0,
    boltLength: 0.78,
    boltRadius: 0.17,
    previewScale: 0.96,
    optic: {
      type: 'thermal_3x',
      label: '3× Rangefinder',
      magnificationLabel: '3×',
      adsFov: 30,
      videoZoom: 3.0,
      reticleColor: '#f59e0b',
      hideGunInAds: true,
      swayScale: 0.42,
    },
  },
};

export const WEAPON_ORDER: WeaponId[] = ['smg', 'pistol', 'rifle', 'sniper', 'plasma'];

export const ATTACHMENTS: Record<AttachmentId, AttachmentSpec> = {
  overcharged_barrel: {
    id: 'overcharged_barrel',
    name: 'Overcharged Barrel',
    summary: '+24% damage, +14% heat per shot',
    damageMult: 1.24,
    coolingMult: 1.0,
    heatMult: 1.14,
    magMult: 1.0,
    recoilMult: 1.15,
  },
  cooling_vent: {
    id: 'cooling_vent',
    name: 'Cooling Vent',
    summary: '+42% faster cooldown, -12% recoil',
    damageMult: 1.0,
    coolingMult: 1.42,
    heatMult: 0.88,
    magMult: 1.0,
    recoilMult: 0.88,
  },
  extended_cap: {
    id: 'extended_cap',
    name: 'Extended Capacitor',
    summary: '+30% magazine capacity',
    damageMult: 1.0,
    coolingMult: 1.0,
    heatMult: 1.0,
    magMult: 1.3,
    recoilMult: 1.0,
  },
};

export const ATTACHMENT_ORDER: AttachmentId[] = [
  'overcharged_barrel',
  'cooling_vent',
  'extended_cap',
];

export interface LoadoutConfig {
  primaryWeapon: WeaponId;
  attachments: AttachmentId[];
  beamColor: BeamColorId;
  thermalProfile: ThermalProfileId;
  playerName: string;
  avatarId: AvatarId;
}

export const DEFAULT_LOADOUT: LoadoutConfig = {
  primaryWeapon: 'rifle',
  attachments: ['cooling_vent'],
  beamColor: 'cyan',
  thermalProfile: 'eco',
  playerName: 'Agent-01',
  avatarId: 'cyan',
};

const STORAGE_KEY = 'pulsegrid_ar_loadout_v1';

export function computeEffectiveWeapon(
  weaponId: WeaponId,
  attachments: AttachmentId[]
): WeaponSpec {
  const base = WEAPON_CATALOG[weaponId] || WEAPON_CATALOG.rifle;
  let damageMult = 1;
  let coolingMult = 1;
  let heatMult = 1;
  let magMult = 1;
  let recoilMult = 1;

  for (const id of attachments) {
    const mod = ATTACHMENTS[id];
    if (!mod) continue;
    damageMult *= mod.damageMult;
    coolingMult *= mod.coolingMult;
    heatMult *= mod.heatMult;
    magMult *= mod.magMult;
    recoilMult *= mod.recoilMult;
  }

  return {
    ...base,
    damage: Math.round(base.damage * damageMult),
    coolingRate: Number((base.coolingRate * coolingMult).toFixed(3)),
    heatPerShot: Number((base.heatPerShot * heatMult).toFixed(3)),
    magSize: Math.max(4, Math.round(base.magSize * magMult)),
    recoilKick: Number((base.recoilKick * recoilMult).toFixed(3)),
  };
}

export function loadLoadout(): LoadoutConfig {
  if (typeof window === 'undefined') return DEFAULT_LOADOUT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LOADOUT;
    const parsed = JSON.parse(raw) as Partial<LoadoutConfig>;
    const primaryWeapon: WeaponId =
      parsed.primaryWeapon && parsed.primaryWeapon in WEAPON_CATALOG
        ? parsed.primaryWeapon
        : DEFAULT_LOADOUT.primaryWeapon;
    const beamColor: BeamColorId =
      parsed.beamColor && parsed.beamColor in BEAM_COLORS
        ? parsed.beamColor
        : DEFAULT_LOADOUT.beamColor;
    const attachments: AttachmentId[] = Array.isArray(parsed.attachments)
      ? parsed.attachments.filter((a): a is AttachmentId => a in ATTACHMENTS).slice(0, 2)
      : DEFAULT_LOADOUT.attachments;
    const thermalProfile: ThermalProfileId =
      parsed.thermalProfile === 'eco' ||
      parsed.thermalProfile === 'balanced' ||
      parsed.thermalProfile === 'hd' ||
      parsed.thermalProfile === 'sim'
        ? parsed.thermalProfile
        : DEFAULT_LOADOUT.thermalProfile;
    const playerName =
      typeof parsed.playerName === 'string' && parsed.playerName.trim().length > 0
        ? parsed.playerName.trim().slice(0, 16)
        : DEFAULT_LOADOUT.playerName;

    const avatarId: AvatarId =
      parsed.avatarId && parsed.avatarId in AVATAR_PRESETS
        ? (parsed.avatarId as AvatarId)
        : DEFAULT_LOADOUT.avatarId;

    return {
      primaryWeapon,
      attachments,
      beamColor,
      thermalProfile,
      playerName,
      avatarId,
    };
  } catch {
    return DEFAULT_LOADOUT;
  }
}

export function saveLoadout(config: LoadoutConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}
