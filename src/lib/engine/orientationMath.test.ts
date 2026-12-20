import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyCalibrationAndDrag,
  computeDeviceQuaternion,
  extractWorldYaw,
  normalizeScreenAngleDeg,
} from './orientationMath';

const FWD = new THREE.Vector3(0, 0, -1);
const UP = new THREE.Vector3(0, 1, 0);

test('normalizeScreenAngleDeg maps browser angles into clean -90/0/90/180 degrees', () => {
  assert.equal(normalizeScreenAngleDeg(0), 0);
  assert.equal(normalizeScreenAngleDeg(90), 90);
  assert.equal(normalizeScreenAngleDeg(270), -90);
  assert.equal(normalizeScreenAngleDeg(-90), -90);
  assert.equal(normalizeScreenAngleDeg(180), 180);
});

test('portrait vertical phone (beta=90) looks straight ahead at the horizon', () => {
  const q = computeDeviceQuaternion({ alpha: 0, beta: 90, gamma: 0 }, 0);
  const look = FWD.clone().applyQuaternion(q);
  const up = UP.clone().applyQuaternion(q);
  assert.ok(Math.abs(look.y) < 0.01, `expected level look.y, got ${look.y}`);
  assert.ok(up.y > 0.99, `expected upright camera up.y, got ${up.y}`);
});

test('tilting phone up in portrait raises look vector upward in world space', () => {
  const qLevel = computeDeviceQuaternion({ alpha: 0, beta: 90, gamma: 0 }, 0);
  const qUp = computeDeviceQuaternion({ alpha: 0, beta: 120, gamma: 0 }, 0);
  const lookLevel = FWD.clone().applyQuaternion(qLevel);
  const lookUp = FWD.clone().applyQuaternion(qUp);
  assert.ok(lookUp.y > lookLevel.y + 0.4, `expected lookUp.y (${lookUp.y}) > lookLevel.y (${lookLevel.y})`);
});

test('landscape-left (angle=90, gamma=-90) keeps horizon level and camera upright', () => {
  const q = computeDeviceQuaternion({ alpha: 0, beta: 0, gamma: -90 }, 90);
  const look = FWD.clone().applyQuaternion(q);
  const up = UP.clone().applyQuaternion(q);
  assert.ok(Math.abs(look.y) < 0.02, `expected level horizon look.y in landscape, got ${look.y}`);
  assert.ok(up.y > 0.98, `expected upright camera up.y in landscape, got ${up.y}`);
});

test('landscape-right (angle=270, gamma=90) keeps horizon level and camera upright', () => {
  const q = computeDeviceQuaternion({ alpha: 0, beta: 0, gamma: 90 }, 270);
  const look = FWD.clone().applyQuaternion(q);
  const up = UP.clone().applyQuaternion(q);
  assert.ok(Math.abs(look.y) < 0.02, `expected level horizon look.y in landscape-right, got ${look.y}`);
  assert.ok(up.y > 0.98, `expected upright camera up.y in landscape-right, got ${up.y}`);
});

test('turning phone horizontally changes world yaw smoothly for calibration', () => {
  const qA = computeDeviceQuaternion({ alpha: 110, beta: 90, gamma: 0 }, 0);
  const yawA = extractWorldYaw(qA);
  const calibrated = applyCalibrationAndDrag(qA, -yawA, 0, 0);
  const yawAfter = extractWorldYaw(calibrated);
  assert.ok(Math.abs(yawAfter) < 0.01, `expected calibrated yaw near 0, got ${yawAfter}`);
});
