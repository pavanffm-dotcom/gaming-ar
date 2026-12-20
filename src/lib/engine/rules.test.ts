import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addWeaponHeat,
  applyPlayerDamage,
  buildRearCameraConstraintCandidates,
  buildWavePlan,
  calculateCombatDamage,
  computeScreenDamageAngle,
  computeSphericalSpawn,
  generateRoomCode,
  getCameraConstraints,
  isValidRoomCode,
  normalizeRoomCode,
  pickRearCameraDeviceId,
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

test('thermal camera constraints enforce rear camera in eco mode and disable camera in sim mode', () => {
  const eco = getCameraConstraints('eco');
  assert.ok(eco && typeof eco.video === 'object');
  const hd = getCameraConstraints('hd');
  assert.ok(hd && typeof hd.video === 'object');
  const ecoVideo = eco.video as MediaTrackConstraints;
  const hdVideo = hd.video as MediaTrackConstraints;
  assert.deepEqual(ecoVideo.facingMode, { exact: 'environment' });
  assert.deepEqual(hdVideo.facingMode, { exact: 'environment' });
  assert.ok((ecoVideo.width as ConstrainULongRange).ideal! < (hdVideo.width as ConstrainULongRange).ideal!);
  assert.equal((ecoVideo.frameRate as ConstrainDoubleRange).ideal, 30);
  assert.equal((ecoVideo.width as ConstrainULongRange).max, undefined);
  assert.equal(getCameraConstraints('sim'), null);

  const candidates = buildRearCameraConstraintCandidates('eco', 'cam-rear-0');
  assert.equal((candidates[0].video as MediaTrackConstraints).deviceId && true, true);
  assert.deepEqual((candidates[2].video as MediaTrackConstraints).facingMode, { exact: 'environment' });

  const picked = pickRearCameraDeviceId(
    [
      { deviceId: 'front-1', kind: 'videoinput', label: 'camera2 1, facing front' },
      { deviceId: 'back-wide', kind: 'videoinput', label: 'camera2 2, facing back ultra wide' },
      { deviceId: 'back-main', kind: 'videoinput', label: 'camera2 0, facing back' },
    ],
    'front-1'
  );
  assert.equal(picked, 'back-main');
  assert.equal(
    pickRearCameraDeviceId([{ deviceId: 'selfie', kind: 'videoinput', label: 'Front Camera' }], 'selfie'),
    null
  );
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
import {
  buildDefaultCoverWalls,
  evaluateCameraFrameCover,
  findFirstWallHit,
  formatMatchTimer,
  hasLineOfSight,
  pickForwardArcSpawn,
  resolveEnemyWallCollision,
} from './rules';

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

test('cover walls block line of sight and incoming projectile segments', () => {
  const walls = buildDefaultCoverWalls();
  const player = { x: 0, y: 1.55, z: 0 };
  const behindLeftBarrier = { x: -4.2, y: 1.6, z: -11.5 };
  const openCenterDrone = { x: 0, y: 2.6, z: -12.0 };

  assert.equal(hasLineOfSight(behindLeftBarrier, player, walls), false);
  const hit = findFirstWallHit(behindLeftBarrier, player, walls);
  assert.ok(hit && hit.wall.id === 'left-mid');
  assert.ok(hit.point.z < -6.8 && hit.point.z > -7.6);

  assert.equal(hasLineOfSight(openCenterDrone, player, walls), true);
});

test('robot wall collision pushes enemies outside cover barriers', () => {
  const walls = buildDefaultCoverWalls();
  const inside = { x: -4.2, y: 1.4, z: -7.2 };
  const pushed = resolveEnemyWallCollision(inside, 1.0, walls);
  const left = walls.find((w) => w.id === 'left-mid')!;
  const clearOutside =
    pushed.x <= left.minX - 0.99 ||
    pushed.x >= left.maxX + 0.99 ||
    pushed.z <= left.minZ - 0.99 ||
    pushed.z >= left.maxZ + 0.99;
  assert.equal(clearOutside, true);
});

test('forward arc spawns stay visible in front half and clear of cover walls', () => {
  const walls = buildDefaultCoverWalls();
  for (let i = 0; i < 6; i++) {
    const { pos } = pickForwardArcSpawn(0, i, 6, 12.5, 2.2, walls);
    assert.ok(pos.z < 0, `expected enemy ${i} in front (-Z), got z=${pos.z}`);
    const pushed = resolveEnemyWallCollision(pos, 1.0, walls);
    assert.ok(Math.abs(pushed.x - pos.x) < 0.01 && Math.abs(pushed.z - pos.z) < 0.01);
  }
});

test('match timer formats MM:SS and camera cover heuristic triggers on uniform walls', () => {
  assert.equal(formatMatchTimer(167.4), '02:47');
  assert.equal(formatMatchTimer(5), '00:05');
  assert.equal(formatMatchTimer(-3), '00:00');
  assert.equal(evaluateCameraFrameCover(9, 2.2), true);
  assert.equal(evaluateCameraFrameCover(42, 18.5), false);
});

