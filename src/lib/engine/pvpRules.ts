export interface NormalizedBox {
  /** Normalized 0..1 coordinates within camera frame */
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
  label: string;
}

export interface PersonOcclusionResult {
  visible: boolean;
  blocked: boolean;
  blockedBy: string | null;
  targetBox: NormalizedBox | null;
  coverBoxes: NormalizedBox[];
  isHeadshot: boolean;
  reason: 'clear' | 'no_person' | 'behind_cover' | 'wall_cover';
}

export interface IncomingPvpHit {
  id: string;
  attackerUid: string;
  attackerName: string;
  weapon: string;
  damage: number;
  isCrit: boolean;
}

export interface SurvivorSnapshot {
  uid: string;
  name: string;
  alive: boolean;
  kills: number;
  score: number;
  hp: number;
}

export const COVER_OBJECT_LABELS = new Set<string>([
  'chair',
  'couch',
  'dining table',
  'bed',
  'bench',
  'refrigerator',
  'tv',
  'potted plant',
  'suitcase',
  'backpack',
  'door',
  'car',
  'truck',
  'bus',
  'motorcycle',
  'bicycle',
  'umbrella',
  'vase',
  'bottle',
  'book',
  'laptop',
  'fire hydrant',
  'stop sign',
  'parking meter',
  'toilet',
  'sink',
  'oven',
  'microwave',
  'toaster',
]);

export function sanitizePasscode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 4);
}

export function isValidPasscode(raw: string): boolean {
  const cleaned = raw.trim();
  return cleaned === '' || /^\d{4}$/.test(cleaned);
}

export function verifyRoomPasscode(requiredPasscode: string, enteredPasscode: string): boolean {
  const required = requiredPasscode.trim();
  if (!required) return true;
  return required === sanitizePasscode(enteredPasscode);
}

export function computeCountdownRemaining(matchStartAtMs: number, nowMs: number): number {
  if (!Number.isFinite(matchStartAtMs) || matchStartAtMs <= 0) return 0;
  const remainingMs = matchStartAtMs - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.max(0, Math.ceil(remainingMs / 1000));
}

function boxCenterX(b: NormalizedBox): number {
  return b.x + b.width * 0.5;
}

function boxCenterY(b: NormalizedBox): number {
  return b.y + b.height * 0.5;
}

function boxCoversPoint(b: NormalizedBox, px: number, py: number, pad = 0.03): boolean {
  return (
    px >= b.x - pad &&
    px <= b.x + b.width + pad &&
    py >= b.y - pad &&
    py <= b.y + b.height + pad
  );
}

function computeOverlapAreaRatio(person: NormalizedBox, cover: NormalizedBox): number {
  const x1 = Math.max(person.x, cover.x);
  const y1 = Math.max(person.y, cover.y);
  const x2 = Math.min(person.x + person.width, cover.x + cover.width);
  const y2 = Math.min(person.y + person.height, cover.y + cover.height);
  if (x2 <= x1 || y2 <= y1) return 0;
  const inter = (x2 - x1) * (y2 - y1);
  const personArea = Math.max(0.0001, person.width * person.height);
  return inter / personArea;
}

export function evaluatePersonOcclusion(params: {
  detections: NormalizedBox[];
  wallCoverActive: boolean;
  aimX?: number;
  aimY?: number;
}): PersonOcclusionResult {
  const aimX = params.aimX ?? 0.5;
  const aimY = params.aimY ?? 0.5;

  const coverObjects = params.detections.filter(
    (d) => COVER_OBJECT_LABELS.has(d.label) && d.score >= 0.34
  );

  if (params.wallCoverActive) {
    return {
      visible: false,
      blocked: true,
      blockedBy: 'WALL',
      targetBox: null,
      coverBoxes: coverObjects,
      isHeadshot: false,
      reason: 'wall_cover',
    };
  }

  const persons = params.detections
    .filter((d) => d.label === 'person' && d.score >= 0.42 && d.width * d.height >= 0.015)
    .sort((a, b) => {
      const da = Math.hypot(boxCenterX(a) - aimX, boxCenterY(a) - aimY);
      const db = Math.hypot(boxCenterX(b) - aimX, boxCenterY(b) - aimY);
      return da - db;
    });

  if (persons.length === 0) {
    const directCover = coverObjects.find((cover) => boxCoversPoint(cover, aimX, aimY, 0.015));
    if (directCover) {
      return {
        visible: false,
        blocked: true,
        blockedBy: directCover.label.toUpperCase(),
        targetBox: null,
        coverBoxes: coverObjects,
        isHeadshot: false,
        reason: 'behind_cover',
      };
    }
    return {
      visible: false,
      blocked: false,
      blockedBy: null,
      targetBox: null,
      coverBoxes: coverObjects,
      isHeadshot: false,
      reason: 'no_person',
    };
  }

  const primary = persons[0];
  const centerHitsPerson = boxCoversPoint(primary, aimX, aimY, 0.045);

  const blockingCover = coverObjects.find((cover) => {
    const coversCrosshair = boxCoversPoint(cover, aimX, aimY, 0.015);
    const overlapRatio = computeOverlapAreaRatio(primary, cover);
    const lowerTorsoCovered =
      overlapRatio >= 0.4 && cover.y + cover.height >= primary.y + primary.height * 0.6;
    return (coversCrosshair && overlapRatio >= 0.14) || lowerTorsoCovered;
  });

  if (blockingCover) {
    return {
      visible: true,
      blocked: true,
      blockedBy: blockingCover.label.toUpperCase(),
      targetBox: primary,
      coverBoxes: coverObjects,
      isHeadshot: false,
      reason: 'behind_cover',
    };
  }

  if (!centerHitsPerson) {
    return {
      visible: true,
      blocked: false,
      blockedBy: null,
      targetBox: primary,
      coverBoxes: coverObjects,
      isHeadshot: false,
      reason: 'no_person',
    };
  }

  // Top 24% of detected person bounding box counts as headshot weak-point
  const headBottomY = primary.y + primary.height * 0.24;
  const isHeadshot = aimY <= headBottomY;

  return {
    visible: true,
    blocked: false,
    blockedBy: null,
    targetBox: primary,
    coverBoxes: coverObjects,
    isHeadshot,
    reason: 'clear',
  };
}

/**
 * Strict line-of-sight damage gate for real-world AR PvP:
 * Damage is ONLY permitted when an exposed human is clearly detected under the crosshair.
 * If blocked by a wall, plastic, tree/plant, chair, car, or if no person is visible, returns false (0 DMG).
 */
export function canDealPvpDamage(occlusion: PersonOcclusionResult | null): boolean {
  if (!occlusion) return false;
  return occlusion.reason === 'clear' && occlusion.visible && !occlusion.blocked && occlusion.targetBox !== null;
}

export interface PvpShotGateResult {
  allowed: boolean;
  mode: 'camera' | 'gps' | 'blocked' | 'none';
  isCrit: boolean;
  blockedBy: string | null;
}

/**
 * Light Wars AR dual-sensor hit gate:
 * 1. Real-world wall/object cover (chair, car, plant, door, close wall) ALWAYS blocks (0 DMG).
 * 2. Exposed human detected under crosshair -> camera AI lock (1.5x headshot on upper box).
 * 3. Server-tracked opponent phone GPS beacon aligned in forward crosshair cone (±18°)
 *    with no blocking cover -> GPS lock (real weapon damage even from far away or dim lighting).
 */
export function resolvePvpShotGate(params: {
  occlusion: PersonOcclusionResult | null;
  targetHasGps: boolean;
  targetRelBearingDeg: number;
  gpsLockHalfConeDeg?: number;
}): PvpShotGateResult {
  const { occlusion, targetHasGps, targetRelBearingDeg } = params;
  const cone = Math.max(8, Math.min(35, params.gpsLockHalfConeDeg ?? 18));

  if (occlusion?.blocked) {
    return {
      allowed: false,
      mode: 'blocked',
      isCrit: false,
      blockedBy: occlusion.blockedBy || 'COVER',
    };
  }

  if (canDealPvpDamage(occlusion)) {
    return {
      allowed: true,
      mode: 'camera',
      isCrit: Boolean(occlusion?.isHeadshot),
      blockedBy: null,
    };
  }

  if (targetHasGps && Number.isFinite(targetRelBearingDeg) && Math.abs(targetRelBearingDeg) <= cone) {
    return {
      allowed: true,
      mode: 'gps',
      isCrit: false,
      blockedBy: null,
    };
  }

  return {
    allowed: false,
    mode: 'none',
    isCrit: false,
    blockedBy: null,
  };
}

export function applyIncomingPvpHit(
  currentHp: number,
  alreadyAlive: boolean,
  processedIds: Set<string>,
  hit: IncomingPvpHit
): {
  nextHp: number;
  nextAlive: boolean;
  applied: boolean;
  damageApplied: number;
  eliminatedNow: boolean;
} {
  if (!alreadyAlive || processedIds.has(hit.id)) {
    return {
      nextHp: Math.max(0, Math.round(currentHp)),
      nextAlive: alreadyAlive,
      applied: false,
      damageApplied: 0,
      eliminatedNow: false,
    };
  }

  const dmg = Math.max(1, Math.min(200, Math.round(hit.damage)));
  const nextHp = Math.max(0, Math.round(currentHp) - dmg);
  const nextAlive = nextHp > 0;

  return {
    nextHp,
    nextAlive,
    applied: true,
    damageApplied: dmg,
    eliminatedNow: alreadyAlive && !nextAlive,
  };
}

export function determineMatchWinner(players: SurvivorSnapshot[]): SurvivorSnapshot | null {
  if (players.length === 0) return null;
  const alive = players.filter((p) => p.alive && p.hp > 0);
  if (players.length >= 2 && alive.length === 1) {
    return alive[0];
  }
  const ranked = [...players].sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (a.kills !== b.kills) return b.kills - a.kills;
    if (a.score !== b.score) return b.score - a.score;
    return b.hp - a.hp;
  });
  return ranked[0] || null;
}
