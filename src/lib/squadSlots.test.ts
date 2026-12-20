import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignTeamForSlot,
  buildSquadSlots,
  getPlayerInitials,
  getSquadCapacity,
  pickNextOpenSlotIndex,
  sanitizeDisplayName,
} from './squadSlots';

test('squad capacity returns 4 for FFA, 6 for Teams, and 1 for Solo', () => {
  assert.equal(getSquadCapacity('solo'), 1);
  assert.equal(getSquadCapacity('ffa'), 4);
  assert.equal(getSquadCapacity('teams'), 6);
});

test('buildSquadSlots places host in slot 0 and keeps remaining + slots open', () => {
  const slots = buildSquadSlots('ffa', [
    {
      id: 'u1',
      name: 'Alpha Wolf',
      avatarId: 'cyan',
      slotIndex: 0,
      team: 'ffa',
      weapon: 'rifle',
      beamHex: '#06B6D4',
      score: 0,
      hp: 100,
      isHost: true,
    },
  ]);

  assert.equal(slots.length, 4);
  assert.equal(slots[0].occupant?.id, 'u1');
  assert.equal(slots[1].occupant, null);
  assert.equal(slots[2].occupant, null);
  assert.equal(slots[3].occupant, null);
});

test('pickNextOpenSlotIndex fills gaps left by departing players', () => {
  const idx = pickNextOpenSlotIndex([{ slotIndex: 0 }, { slotIndex: 2 }], 4);
  assert.equal(idx, 1);

  const full = pickNextOpenSlotIndex(
    [{ slotIndex: 0 }, { slotIndex: 1 }, { slotIndex: 2 }, { slotIndex: 3 }],
    4
  );
  assert.equal(full, 3);
});

test('buildSquadSlots resolves conflicting slotIndex values without dropping players', () => {
  const slots = buildSquadSlots('teams', [
    {
      id: 'p1',
      name: 'One',
      avatarId: 'cyan',
      slotIndex: 0,
      team: 'alpha',
      weapon: 'rifle',
      beamHex: '#06B6D4',
      score: 0,
      hp: 100,
    },
    {
      id: 'p2',
      name: 'Two',
      avatarId: 'rose',
      slotIndex: 0,
      team: 'bravo',
      weapon: 'sniper',
      beamHex: '#EF4444',
      score: 0,
      hp: 100,
    },
  ]);

  assert.equal(slots.length, 6);
  assert.equal(slots[0].occupant?.id, 'p1');
  assert.equal(slots[1].occupant?.id, 'p2');
  assert.equal(slots[0].teamLabel, 'ALPHA');
  assert.equal(slots[1].teamLabel, 'BRAVO');
});

test('assignTeamForSlot, initials, and display name sanitization stay safe', () => {
  assert.equal(assignTeamForSlot('ffa', 1), 'ffa');
  assert.equal(assignTeamForSlot('teams', 0), 'alpha');
  assert.equal(assignTeamForSlot('teams', 1), 'bravo');
  assert.equal(getPlayerInitials('Rohan Sharma'), 'RS');
  assert.equal(getPlayerInitials('Agent-01'), 'A0');
  assert.equal(sanitizeDisplayName('   '), 'Agent-01');
  assert.equal(sanitizeDisplayName('A'.repeat(40)).length, 20);
});
