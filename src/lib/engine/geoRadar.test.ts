import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBearingDeg,
  computeDistanceMeters,
  computeRelativeAngleDeg,
  formatDistanceMeters,
  headingToCardinal,
  isGpsBearingReliable,
  isTargetInForwardCone,
  isValidGeoPoint,
  normalizeCompassHeadingDeg,
  projectBearingToRadarX,
  smoothGeoPoint,
  smoothHeadingDeg,
} from './geoRadar';

test('geoRadar validates coordinates and ignores unset 0,0 defaults', () => {
  assert.equal(isValidGeoPoint(28.6139, 77.209), true);
  assert.equal(isValidGeoPoint(0, 0), false);
  assert.equal(isValidGeoPoint(95, 77.2), false);
  assert.equal(isValidGeoPoint(undefined, 77.2), false);
});

test('geoRadar computes accurate Haversine distance and compact labels', () => {
  const a = { lat: 28.6139, lng: 77.209 };
  const b = { lat: 28.61408, lng: 77.209 }; // ~20m north
  const dist = computeDistanceMeters(a, b);
  assert.ok(dist > 18 && dist < 22, `expected ~20m, got ${dist}`);
  assert.equal(formatDistanceMeters(dist), '20m');
  assert.equal(formatDistanceMeters(1450), '1.5km');
});

test('geoRadar computes compass bearings, relative angles, and radar strip projection', () => {
  const origin = { lat: 28.6139, lng: 77.209 };
  const north = { lat: 28.615, lng: 77.209 };
  const east = { lat: 28.6139, lng: 77.2102 };
  const south = { lat: 28.6128, lng: 77.209 };

  assert.ok(Math.abs(computeBearingDeg(origin, north) - 0) < 2);
  assert.ok(Math.abs(computeBearingDeg(origin, east) - 90) < 2);
  assert.ok(Math.abs(computeBearingDeg(origin, south) - 180) < 2);

  assert.equal(computeRelativeAngleDeg(90, 90), 0);
  assert.equal(computeRelativeAngleDeg(10, 350), 20);
  assert.equal(computeRelativeAngleDeg(350, 10), -20);

  assert.equal(projectBearingToRadarX(0, 60), 0.5);
  assert.equal(projectBearingToRadarX(-90, 60), 0.04);
  assert.equal(projectBearingToRadarX(90, 60), 0.96);

  assert.equal(isTargetInForwardCone(15, 22), true);
  assert.equal(isTargetInForwardCone(-40, 22), false);

  assert.equal(headingToCardinal(0), 'N');
  assert.equal(headingToCardinal(46), 'NE');
  assert.equal(headingToCardinal(90), 'E');
  assert.equal(headingToCardinal(270), 'W');
  assert.equal(headingToCardinal(359), 'N');
});

test('geoRadar fixes landscape compass offset, ignores non-absolute alpha, and rejects close noisy bearings', () => {
  // Reject non-absolute relative alpha so compass never points randomly
  assert.equal(normalizeCompassHeadingDeg({ alpha: 45, isAbsolute: false, screenAngleDeg: 0 }), null);
  // Portrait facing North (alpha=0) -> 0°
  assert.equal(normalizeCompassHeadingDeg({ alpha: 0, isAbsolute: true, screenAngleDeg: 0 }), 0);
  // Landscape-left (screenAngleDeg=90) adjusts heading by +90°
  assert.equal(normalizeCompassHeadingDeg({ alpha: 0, isAbsolute: true, screenAngleDeg: 90 }), 90);
  // iOS webkitCompassHeading respected with landscape-right rotation
  assert.equal(
    normalizeCompassHeadingDeg({ alpha: null, webkitCompassHeading: 10, isAbsolute: false, screenAngleDeg: 270 }),
    280
  );

  // Shortest-arc smoothing wraps cleanly across 359° <-> 1°
  const wrapped = smoothHeadingDeg(355, 5, 0.5);
  assert.equal(wrapped, 0);

  // Smooth GPS coordinates smoothly
  const smoothed = smoothGeoPoint({ lat: 28.61, lng: 77.2 }, { lat: 28.62, lng: 77.22 }, 0.5);
  assert.ok(Math.abs(smoothed.lat - 28.615) < 1e-6);

  // Close-range indoor (3m with ±10m accuracy) must NOT project a noisy fake bearing
  assert.equal(isGpsBearingReliable(3, 10, 10), false);
  // Poor cell-tower accuracy (±45m) must NOT project a fake bearing
  assert.equal(isGpsBearingReliable(30, 45, 5), false);
  // Outdoor well-separated phones (28m with ±5m accuracy) ARE reliable on top compass
  assert.equal(isGpsBearingReliable(28, 5, 5), true);
});
