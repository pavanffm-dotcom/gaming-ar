import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addWeaponHeat,
  applyPlayerDamage,
  buildWavePlan,
  calculateCombatDamage,
  computeScreenDamageAngle,
  computeSphericalSpawn,
  generateRoomCode,
  getCameraConstraints,
  isValidRoomCode,
  normalizeRoomCode,
  stepShieldRecharge,
  stepWeaponHeat,
} from './rules';

test('room code generation, normalization, and validation', () => {
  const code = generateRoomCode(() => 0);
  assert.equal(code.length, 4);
  assert.equal(isValidRoomCode(code), true);
  assert.equal(normalizeRoomCode('a9-z!23'), 'A9Z2');
  assert.equal(isValidRoomCode('AB'), false);
  assert.equal(isValidRoomCode('ab12'), false);
});

test('thermal camera constraints protect battery in eco mode and disable camera in sim mode', () => {
  const eco = getCameraConstraints('eco');
  assert.ok(eco && typeof eco.video === 'object');
  const hd = getCameraConstraints('hd');
  assert.ok(hd && typeof hd.video === 'object');
  const ecoVideo = eco.video as MediaTrackConstraints;
  const hdVideo = hd.video as MediaTrackConstraints;
  assert.ok((ecoVideo.width as ConstrainULongRange).max! < (hdVideo.width as ConstrainULongRange).max!);
  assert.equal((ecoVideo.frameRate as ConstrainDoubleRange).max, 30);
  assert.equal(getCameraConstraints('sim'), null);
});

test('wave planner spawns Hydra Core boss every 3 waves and ramps difficulty', () => {
  const w1 = buildWavePlan(1);
  assert.equal(w1.isBossWave, false);
  assert.equal(w1.bossCount, 0);
  assert.equal(w1.shields, 0);
  assert.ok(w1.scouts >= 3);

  const w3 = buildWavePlan(3);
  assert.equal(w3.isBossWave, true);
  assert.equal(w3.bossCount, 1);
  assert.ok(w3.enemyHpScale > w1.enemyHpScale);
  assert.ok(w3.enemySpeedScale > w1.enemySpeedScale);
});

test('combat damage handles weak-point crits, shield mitigation, and range falloff', () => {
  const base = calculateCombatDamage({ baseDamage: 20, distanceMeters: 8 });
  assert.equal(base.finalDamage, 20);
  assert.equal(base.isCrit, false);
  assert.equal(base.shieldBlocked, false);

  const crit = calculateCombatDamage({ baseDamage: 20, isWeakPoint: true, distanceMeters: 8 });
  assert.equal(crit.finalDamage, 40);
  assert.equal(crit.isCrit, true);

  const shielded = calculateCombatDamage({ baseDamage: 20, isShielded: true, distanceMeters: 8 });
  assert.ok(shielded.finalDamage < base.finalDamage);
  assert.equal(shielded.shieldBlocked, true);

  const far = calculateCombatDamage({ baseDamage: 20, distanceMeters: 40 });
  assert.ok(far.finalDamage < base.finalDamage);
});

test('shield absorbs damage first and recharges after delay', () => {
  const start = { hp: 100, maxHp: 100, shield: 50, maxShield: 50, timeSinceLastHit: 5 };
  const hit1 = applyPlayerDamage(start, 30);
  assert.equal(hit1.shield, 20);
  assert.equal(hit1.hp, 100);
  assert.equal(hit1.timeSinceLastHit, 0);

  const hit2 = applyPlayerDamage(hit1, 45);
  assert.equal(hit2.shield, 0);
  assert.equal(hit2.hp, 75);

  const waiting = stepShieldRecharge(hit2, 1.5, 3.0, 20);
  assert.equal(waiting.shield, 0);

  const recharging = stepShieldRecharge(waiting, 2.0, 3.0, 20);
  assert.ok(recharging.shield > 0);
});

test('weapon heat overheats at 1.0 and cools down before clearing overheat lock', () => {
  const over = addWeaponHeat(0.9, 0.25);
  assert.equal(over.heat, 1);
  assert.equal(over.overheated, true);

  const mid = stepWeaponHeat(over.heat, over.overheated, 0.5, 0.5);
  assert.equal(mid.overheated, true);

  const cooled = stepWeaponHeat(mid.heat, mid.overheated, 2.5, 0.5);
  assert.equal(cooled.overheated, false);
  assert.ok(cooled.heat <= 0.15);
});

test('spherical spawn places enemies at requested horizontal distance around forward yaw', () => {
  const front = computeSphericalSpawn(0, 12, 0, 0);
  assert.ok(Math.abs(front.x) < 0.001);
  assert.ok(Math.abs(front.z + 12) < 0.001);

  const right = computeSphericalSpawn(0, 12, -Math.PI / 2, 0);
  assert.ok(right.x > 11.9);
  assert.ok(Math.abs(right.z) < 0.001);
});

import { WEAPON_CATALOG, WEAPON_ORDER } from '../weapons';

test('directional damage indicator angles point forward, right, left, and behind', () => {
  const fwd = { x: 0, z: -1 };
  const right = { x: 1, z: 0 };
  assert.ok(Math.abs(computeScreenDamageAngle(fwd, right, { x: 0, y: 1, z: -10 })) < 0.01);
  assert.ok(Math.abs(computeScreenDamageAngle(fwd, right, { x: 10, y: 1, z: 0 }) - Math.PI / 2) < 0.01);
  assert.ok(Math.abs(computeScreenDamageAngle(fwd, right, { x: -10, y: 1, z: 0 }) + Math.PI / 2) < 0.01);
});

test('arsenal provides 5 distinct guns with stepped damage profiles', () => {
  assert.equal(WEAPON_ORDER.length, 5);
  const damages = WEAPON_ORDER.map((id) => WEAPON_CATALOG[id].damage);
  assert.deepEqual(damages, [20, 30, 35, 50, 65]);
});
