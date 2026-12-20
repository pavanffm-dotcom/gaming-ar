import * as THREE from 'three';

export interface DeviceGyroSample {
  alpha: number;
  beta: number;
  gamma: number;
}

const _zee = new THREE.Vector3(0, 0, 1);
const _up = new THREE.Vector3(0, 1, 0);
const _euler = new THREE.Euler();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -PI/2 around X (rear camera points out back)
const _qYaw = new THREE.Quaternion();
const _qDragYaw = new THREE.Quaternion();
const _qDragPitch = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);
const _fwd = new THREE.Vector3();

/**
 * Normalizes screen orientation angle (degrees) across Android, iOS, and desktop browsers.
 */
export function normalizeScreenAngleDeg(rawAngle: number): number {
  if (!Number.isFinite(rawAngle)) return 0;
  const mod = ((rawAngle % 360) + 360) % 360;
  if (mod === 90) return 90;
  if (mod === 180) return 180;
  if (mod === 270) return -90;
  return mod > 180 ? mod - 360 : mod;
}

/**
 * Reads the current screen orientation angle in degrees (safe in SSR and legacy browsers).
 */
export function readScreenOrientationDeg(): number {
  if (typeof window === 'undefined') return 0;
  const so = window.screen?.orientation?.angle;
  if (typeof so === 'number' && Number.isFinite(so)) {
    return normalizeScreenAngleDeg(so);
  }
  const legacy = (window as unknown as { orientation?: number }).orientation;
  if (typeof legacy === 'number' && Number.isFinite(legacy)) {
    return normalizeScreenAngleDeg(legacy);
  }
  return window.innerWidth > window.innerHeight ? 90 : 0;
}

/**
 * Computes the true 3D world-space camera quaternion from a W3C DeviceOrientationEvent
 * sample and the current screen orientation angle (degrees).
 *
 * Matches Three.js DeviceOrientationControls intrinsic Z-X'-Y'' convention:
 * - Portrait (0 deg): tilting phone up raises camera pitch; turning left/right pans yaw.
 * - Landscape (90 / -90 deg): screen stays level with horizon; tilting phone left/right
 *   pans yaw and tilting forward/back pitches up/down — zero sideways/vertical swap!
 */
export function computeDeviceQuaternion(
  gyro: DeviceGyroSample,
  screenAngleDeg: number,
  out: THREE.Quaternion = new THREE.Quaternion()
): THREE.Quaternion {
  const alpha = THREE.MathUtils.degToRad(gyro.alpha);
  const beta = THREE.MathUtils.degToRad(gyro.beta);
  const gamma = THREE.MathUtils.degToRad(gyro.gamma);
  const orient = THREE.MathUtils.degToRad(normalizeScreenAngleDeg(screenAngleDeg));

  _euler.set(beta, alpha, -gamma, 'YXZ');
  out.setFromEuler(_euler);
  out.multiply(_q1);
  out.multiply(_q0.setFromAxisAngle(_zee, -orient));
  return out;
}

/**
 * Extracts horizontal world yaw (radians around +Y) of a camera quaternion facing -Z.
 */
export function extractWorldYaw(quat: THREE.Quaternion): number {
  _fwd.set(0, 0, -1).applyQuaternion(quat);
  if (Math.hypot(_fwd.x, _fwd.z) < 1e-4) {
    return 0;
  }
  return Math.atan2(-_fwd.x, -_fwd.z);
}

/**
 * Applies a world-Y calibration offset (so "Recenter" puts enemies straight ahead of
 * wherever the player holds their phone) plus optional manual touch/mouse drag offsets.
 */
export function applyCalibrationAndDrag(
  deviceQuat: THREE.Quaternion,
  calibrationYawOffsetRad: number,
  dragYawRad: number,
  dragPitchRad: number,
  out: THREE.Quaternion = new THREE.Quaternion()
): THREE.Quaternion {
  _qYaw.setFromAxisAngle(_up, calibrationYawOffsetRad);
  out.copy(_qYaw).multiply(deviceQuat);
  if (Math.abs(dragYawRad) > 1e-5) {
    _qDragYaw.setFromAxisAngle(_up, dragYawRad);
    out.premultiply(_qDragYaw);
  }
  if (Math.abs(dragPitchRad) > 1e-5) {
    _qDragPitch.setFromAxisAngle(_xAxis, dragPitchRad);
    out.multiply(_qDragPitch);
  }
  return out;
}
