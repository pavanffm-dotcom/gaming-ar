import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyIncomingPvpHit,
  computeCountdownRemaining,
  determineMatchWinner,
  evaluatePersonOcclusion,
  isValidPasscode,
  sanitizePasscode,
  verifyRoomPasscode,
} from './pvpRules';

test('room passcode sanitization and verification work safely', () => {
  assert.equal(sanitizePasscode('12a34b5'), '1234');
  assert.equal(isValidPasscode(''), true);
  assert.equal(isValidPasscode('4829'), true);
  assert.equal(isValidPasscode('12'), false);
  assert.equal(verifyRoomPasscode('', '9999'), true);
  assert.equal(verifyRoomPasscode('4829', '4829'), true);
  assert.equal(verifyRoomPasscode('4829', '0000'), false);
});

test('10-second hide countdown computes exact remaining seconds', () => {
  assert.equal(computeCountdownRemaining(10_000, 0), 10);
  assert.equal(computeCountdownRemaining(10_000, 3_400), 7);
  assert.equal(computeCountdownRemaining(10_000, 9_999), 1);
  assert.equal(computeCountdownRemaining(10_000, 10_000), 0);
  assert.equal(computeCountdownRemaining(10_000, 12_500), 0);
});

test('person occlusion blocks shots when a real object covers the player or crosshair', () => {
  const person = { x: 0.35, y: 0.2, width: 0.3, height: 0.65, score: 0.9, label: 'person' };
  const clear = evaluatePersonOcclusion({ detections: [person], wallCoverActive: false, aimX: 0.5, aimY: 0.5 });
  assert.equal(clear.reason, 'clear');
  assert.equal(clear.blocked, false);
  assert.equal(clear.isHeadshot, false);

  const headshot = evaluatePersonOcclusion({ detections: [person], wallCoverActive: false, aimX: 0.5, aimY: 0.28 });
  assert.equal(headshot.reason, 'clear');
  assert.equal(headshot.isHeadshot, true);

  const chair = { x: 0.33, y: 0.38, width: 0.34, height: 0.5, score: 0.85, label: 'chair' };
  const behindChair = evaluatePersonOcclusion({
    detections: [person, chair],
    wallCoverActive: false,
    aimX: 0.5,
    aimY: 0.55,
  });
  assert.equal(behindChair.reason, 'behind_cover');
  assert.equal(behindChair.blocked, true);
  assert.equal(behindChair.blockedBy, 'CHAIR');

  const behindWall = evaluatePersonOcclusion({ detections: [person], wallCoverActive: true });
  assert.equal(behindWall.reason, 'wall_cover');
  assert.equal(behindWall.blocked, true);
});

test('incoming PvP hit reducer is idempotent and applies exact weapon damage', () => {
  const seen = new Set<string>();
  const hit1 = applyIncomingPvpHit(100, true, seen, {
    id: 'h1',
    attackerUid: 'u2',
    attackerName: 'Rival',
    weapon: 'sniper',
    damage: 50,
    isCrit: false,
  });
  assert.equal(hit1.applied, true);
  assert.equal(hit1.nextHp, 50);
  assert.equal(hit1.eliminatedNow, false);

  seen.add('h1');
  const dup = applyIncomingPvpHit(50, true, seen, {
    id: 'h1',
    attackerUid: 'u2',
    attackerName: 'Rival',
    weapon: 'sniper',
    damage: 50,
    isCrit: false,
  });
  assert.equal(dup.applied, false);
  assert.equal(dup.nextHp, 50);

  const lethal = applyIncomingPvpHit(50, true, seen, {
    id: 'h2',
    attackerUid: 'u2',
    attackerName: 'Rival',
    weapon: 'plasma',
    damage: 65,
    isCrit: false,
  });
  assert.equal(lethal.applied, true);
  assert.equal(lethal.nextHp, 0);
  assert.equal(lethal.nextAlive, false);
  assert.equal(lethal.eliminatedNow, true);
});

test('determineMatchWinner picks last alive player or highest kills/score', () => {
  const winner = determineMatchWinner([
    { uid: 'a', name: 'Alpha', alive: false, kills: 1, score: 200, hp: 0 },
    { uid: 'b', name: 'Bravo', alive: true, kills: 1, score: 150, hp: 35 },
  ]);
  assert.equal(winner?.uid, 'b');

  const tieBreak = determineMatchWinner([
    { uid: 'a', name: 'Alpha', alive: true, kills: 2, score: 400, hp: 60 },
    { uid: 'b', name: 'Bravo', alive: true, kills: 3, score: 350, hp: 40 },
  ]);
  assert.equal(tieBreak?.uid, 'b');
});
