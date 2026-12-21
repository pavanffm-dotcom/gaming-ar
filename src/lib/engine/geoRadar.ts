export interface GeoPoint {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function isValidGeoPoint(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Great-circle Haversine distance in meters between two phone GPS coordinates.
 */
export function computeDistanceMeters(from: GeoPoint, to: GeoPoint): number {
  const dLat = (to.lat - from.lat) * DEG_TO_RAD;
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat * 0.5);
  const sinDLng = Math.sin(dLng * 0.5);
  const a = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

/**
 * Initial true-north compass bearing in degrees [0, 360) from viewer to opponent.
 */
export function computeBearingDeg(from: GeoPoint, to: GeoPoint): number {
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const raw = Math.atan2(y, x) * RAD_TO_DEG;
  return ((raw % 360) + 360) % 360;
}

/**
 * Shortest signed relative angle in degrees (-180, +180]:
 *   0   = directly ahead of your phone camera
 *  -45  = 45° to your left
 *  +45  = 45° to your right
 */
export function computeRelativeAngleDeg(targetBearingDeg: number, viewerHeadingDeg: number): number {
  let diff = ((targetBearingDeg - viewerHeadingDeg) % 360 + 540) % 360 - 180;
  if (diff === -180) diff = 180;
  return diff;
}

/**
 * Normalize a relative angle into [0, 1] for the horizontal compass radar strip.
 * Clamped to [0.04, 0.96] so off-axis opponents stick cleanly to the left/right edges.
 */
export function projectBearingToRadarX(relativeDeg: number, halfSpanDeg = 60): number {
  const span = Math.max(15, halfSpanDeg);
  const norm = 0.5 + relativeDeg / (span * 2);
  return Math.max(0.04, Math.min(0.96, norm));
}

export function isTargetInForwardCone(relativeDeg: number, halfConeDeg = 22): boolean {
  return Math.abs(relativeDeg) <= Math.max(1, halfConeDeg);
}

export function headingToCardinal(headingDeg: number): string {
  const normalized = ((headingDeg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return CARDINALS[idx];
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) return `${Math.max(1, Math.round(meters))}m`;
  return `${(Math.round(meters / 100) / 10).toFixed(1)}km`;
}

/**
 * Convert raw browser orientation readings into a true-north compass heading [0, 360)
 * compensated for screen rotation (portrait vs landscape-left/right).
 * Returns null if only a non-absolute relative alpha is available so the radar never points randomly.
 */
export function normalizeCompassHeadingDeg(params: {
  alpha: number | null | undefined;
  webkitCompassHeading?: number | null;
  isAbsolute: boolean;
  screenAngleDeg: number;
}): number | null {
  const screenOffset = ((params.screenAngleDeg % 360) + 360) % 360;
  if (typeof params.webkitCompassHeading === 'number' && Number.isFinite(params.webkitCompassHeading)) {
    return ((params.webkitCompassHeading + screenOffset) % 360 + 360) % 360;
  }
  if (!params.isAbsolute) return null;
  if (typeof params.alpha !== 'number' || !Number.isFinite(params.alpha)) return null;
  // Absolute alpha increases counter-clockwise around Z; compass heading increases clockwise from North.
  const baseHeading = (360 - params.alpha) % 360;
  return ((baseHeading + screenOffset) % 360 + 360) % 360;
}

/**
 * Shortest-arc circular exponential smoothing so compass headings never snap across 359° <-> 0°.
 */
export function smoothHeadingDeg(prevDeg: number, nextDeg: number, weight = 0.25): number {
  const w = Math.max(0.05, Math.min(1, weight));
  const delta = computeRelativeAngleDeg(nextDeg, prevDeg);
  return ((prevDeg + delta * w) % 360 + 360) % 360;
}

/**
 * Exponential low-pass smoothing for GPS coordinates to reduce frame-to-frame drift jitter.
 */
export function smoothGeoPoint(prev: GeoPoint | null, next: GeoPoint, weight = 0.35): GeoPoint {
  if (!prev) return next;
  const w = Math.max(0.05, Math.min(1, weight));
  return {
    lat: prev.lat + (next.lat - prev.lat) * w,
    lng: prev.lng + (next.lng - prev.lng) * w,
  };
}

/**
 * Physically validate whether a GPS bearing arrow is trustworthy.
 * When two players stand indoors or 2-8m apart with ±10m GPS accuracy, bearing is random noise
 * and must NOT be projected as a fake floating label on screen.
 */
export function isGpsBearingReliable(
  distMeters: number,
  selfAccuracyM?: number | null,
  targetAccuracyM?: number | null
): boolean {
  if (!Number.isFinite(distMeters) || distMeters < 0) return false;
  const selfAcc = typeof selfAccuracyM === 'number' && Number.isFinite(selfAccuracyM) && selfAccuracyM > 0
    ? selfAccuracyM
    : 12;
  const targetAcc = typeof targetAccuracyM === 'number' && Number.isFinite(targetAccuracyM) && targetAccuracyM > 0
    ? targetAccuracyM
    : 12;
  if (selfAcc > 35 || targetAcc > 35) return false;
  const minTrustDist = Math.max(10, (selfAcc + targetAcc) * 0.9);
  return distMeters >= minTrustDist;
}
