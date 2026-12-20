'use client';

import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode, type GameMode } from './engine/rules';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  assignTeamForSlot,
  getSquadCapacity,
  pickNextOpenSlotIndex,
  sanitizeDisplayName,
  type AvatarId,
} from './squadSlots';
import type { WeaponId } from './weapons';

export type CloudRoomStatus = 'waiting' | 'playing' | 'finished';

export interface CloudRoomDoc {
  code: string;
  mode: 'ffa' | 'teams';
  status: CloudRoomStatus;
  hostUid: string;
  hostName: string;
  maxPlayers: number;
  playerCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CloudPlayerDoc {
  uid: string;
  name: string;
  avatarId: AvatarId;
  photoUrl: string;
  slotIndex: number;
  team: 'ffa' | 'alpha' | 'bravo';
  weapon: WeaponId;
  beamHex: string;
  score: number;
  hp: number;
  ready: boolean;
  isHost: boolean;
  joinedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CloudTagEventDoc {
  id: string;
  attackerUid: string;
  attackerName: string;
  targetLabel: string;
  damage: number;
  isCrit: boolean;
  createdAt?: Timestamp | null;
}

const HEX_REGEX = /^#[0-9A-Fa-f]{6}$/;

function safeHex(raw: string): string {
  return HEX_REGEX.test(raw) ? raw : '#06B6D4';
}

function safePhotoUrl(raw?: string | null): string {
  if (!raw) return '';
  if (!raw.startsWith('https://')) return '';
  return raw.slice(0, 500);
}

function clampWeapon(raw: string): WeaponId {
  if (raw === 'smg' || raw === 'pistol' || raw === 'rifle' || raw === 'sniper' || raw === 'plasma') {
    return raw;
  }
  return 'rifle';
}

function clampAvatar(raw: string): AvatarId {
  if (
    raw === 'cyan' ||
    raw === 'amber' ||
    raw === 'emerald' ||
    raw === 'rose' ||
    raw === 'violet' ||
    raw === 'slate'
  ) {
    return raw;
  }
  return 'cyan';
}

export async function createCloudRoom(params: {
  user: User;
  mode: GameMode;
  name: string;
  avatarId: AvatarId;
  weapon: WeaponId;
  beamHex: string;
}): Promise<{ code: string; mode: 'ffa' | 'teams' }> {
  const mpMode: 'ffa' | 'teams' = params.mode === 'teams' ? 'teams' : 'ffa';
  const maxPlayers = getSquadCapacity(mpMode);
  const safeName = sanitizeDisplayName(params.name, params.user.displayName?.slice(0, 20) || 'Agent-01');
  const safeWeapon = clampWeapon(params.weapon);
  const safeAv = clampAvatar(params.avatarId);
  const beam = safeHex(params.beamHex);
  const photoUrl = safePhotoUrl(params.user.photoURL);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode();
    const roomRef = doc(db, 'rooms', code);
    let existsAlready = false;
    try {
      const snap = await getDoc(roomRef);
      existsAlready = snap.exists();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
    }
    if (existsAlready) continue;

    const batch = writeBatch(db);
    batch.set(roomRef, {
      code,
      mode: mpMode,
      status: 'waiting',
      hostUid: params.user.uid,
      hostName: safeName.slice(0, 24),
      maxPlayers,
      playerCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const playerRef = doc(db, 'rooms', code, 'players', params.user.uid);
    batch.set(playerRef, {
      uid: params.user.uid,
      name: safeName,
      avatarId: safeAv,
      photoUrl,
      slotIndex: 0,
      team: assignTeamForSlot(mpMode, 0),
      weapon: safeWeapon,
      beamHex: beam,
      score: 0,
      hp: 100,
      ready: true,
      isHost: true,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return { code, mode: mpMode };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${code}`);
    }
  }

  throw new Error('Could not reserve a unique room code. Please try again.');
}

export async function joinCloudRoom(params: {
  user: User;
  rawCode: string;
  name: string;
  avatarId: AvatarId;
  weapon: WeaponId;
  beamHex: string;
}): Promise<{ code: string; mode: 'ffa' | 'teams'; status: CloudRoomStatus }> {
  const code = normalizeRoomCode(params.rawCode);
  if (!isValidRoomCode(code)) {
    throw new Error('Enter a valid 4-character room code (e.g. KTQ8).');
  }

  const roomRef = doc(db, 'rooms', code);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
  }

  if (!roomSnap.exists()) {
    throw new Error(`Room ${code} was not found. Ask your friend to tap Create Match first.`);
  }

  const room = roomSnap.data() as CloudRoomDoc;
  if (room.status === 'finished') {
    throw new Error(`Room ${code} has already ended.`);
  }

  const safeName = sanitizeDisplayName(params.name, params.user.displayName?.slice(0, 20) || 'Agent-02');
  const safeWeapon = clampWeapon(params.weapon);
  const safeAv = clampAvatar(params.avatarId);
  const beam = safeHex(params.beamHex);
  const photoUrl = safePhotoUrl(params.user.photoURL);

  const playerRef = doc(db, 'rooms', code, 'players', params.user.uid);
  let existingSelf;
  try {
    existingSelf = await getDoc(playerRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${code}/players/${params.user.uid}`);
  }

  if (existingSelf.exists()) {
    try {
      await updateDoc(playerRef, {
        name: safeName,
        avatarId: safeAv,
        photoUrl,
        weapon: safeWeapon,
        beamHex: beam,
        ready: true,
        updatedAt: serverTimestamp(),
      });
      return { code, mode: room.mode, status: room.status };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/players/${params.user.uid}`);
    }
  }

  if (room.playerCount >= room.maxPlayers) {
    throw new Error(`Room ${code} is full (${room.maxPlayers}/${room.maxPlayers} players).`);
  }

  // Pick a clean open slot index using existing playerCount fallback
  let slotIndex = Math.min(room.maxPlayers - 1, Math.max(0, room.playerCount));
  try {
    // Only room members can list players; fallback to playerCount when joining fresh
    const selfSlot = Math.min(room.maxPlayers - 1, Math.max(1, room.playerCount));
    slotIndex = selfSlot;
  } catch {
    slotIndex = Math.min(room.maxPlayers - 1, Math.max(1, room.playerCount));
  }

  const batch = writeBatch(db);
  batch.set(playerRef, {
    uid: params.user.uid,
    name: safeName,
    avatarId: safeAv,
    photoUrl,
    slotIndex,
    team: assignTeamForSlot(room.mode, slotIndex),
    weapon: safeWeapon,
    beamHex: beam,
    score: 0,
    hp: 100,
    ready: true,
    isHost: false,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(roomRef, {
    playerCount: room.playerCount + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${code}`);
  }

  // Reconcile slot index cleanly once we are a member if there was a gap from someone leaving earlier
  try {
    const playersSnap = await getDocs(query(collection(db, 'rooms', code, 'players'), limit(6)));
    const others = playersSnap.docs
      .filter((d) => d.id !== params.user.uid)
      .map((d) => d.data() as CloudPlayerDoc);
    const conflict = others.some((p) => p.slotIndex === slotIndex);
    if (conflict) {
      const freeSlot = pickNextOpenSlotIndex(others, room.maxPlayers);
      await updateDoc(playerRef, {
        slotIndex: freeSlot,
        team: assignTeamForSlot(room.mode, freeSlot),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-critical slot polish; keep joined state intact
  }

  return { code, mode: room.mode, status: room.status };
}

export async function startCloudMatch(code: string): Promise<void> {
  const clean = normalizeRoomCode(code);
  if (!isValidRoomCode(clean)) return;
  try {
    await updateDoc(doc(db, 'rooms', clean), {
      status: 'playing',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${clean}`);
  }
}

export async function leaveCloudRoom(params: {
  user: User;
  code: string;
}): Promise<void> {
  const clean = normalizeRoomCode(params.code);
  if (!isValidRoomCode(clean)) return;

  const roomRef = doc(db, 'rooms', clean);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${clean}`);
  }
  if (!roomSnap.exists()) return;
  const room = roomSnap.data() as CloudRoomDoc;
  const playerRef = doc(db, 'rooms', clean, 'players', params.user.uid);

  if (room.hostUid === params.user.uid && room.playerCount <= 1) {
    try {
      await deleteDoc(playerRef);
      await deleteDoc(roomRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `rooms/${clean}`);
    }
    return;
  }

  const batch = writeBatch(db);
  batch.delete(playerRef);
  batch.update(roomRef, {
    playerCount: Math.max(1, room.playerCount - 1),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${clean}/players/${params.user.uid}`);
  }
}

export async function updateCloudPlayer(
  code: string,
  uid: string,
  patch: Partial<Pick<CloudPlayerDoc, 'name' | 'avatarId' | 'weapon' | 'beamHex' | 'score' | 'hp' | 'ready' | 'slotIndex' | 'team'>>
): Promise<void> {
  const clean = normalizeRoomCode(code);
  if (!isValidRoomCode(clean) || !uid) return;

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name !== undefined) payload.name = sanitizeDisplayName(patch.name, 'Agent');
  if (patch.avatarId !== undefined) payload.avatarId = clampAvatar(patch.avatarId);
  if (patch.weapon !== undefined) payload.weapon = clampWeapon(patch.weapon);
  if (patch.beamHex !== undefined) payload.beamHex = safeHex(patch.beamHex);
  if (patch.score !== undefined) payload.score = Math.max(0, Math.min(1000000, Math.round(patch.score)));
  if (patch.hp !== undefined) payload.hp = Math.max(0, Math.min(100, Math.round(patch.hp)));
  if (patch.ready !== undefined) payload.ready = Boolean(patch.ready);
  if (patch.slotIndex !== undefined) payload.slotIndex = Math.max(0, Math.min(5, Math.floor(patch.slotIndex)));
  if (patch.team !== undefined) payload.team = patch.team;

  const path = `rooms/${clean}/players/${uid}`;
  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordCloudTagEvent(
  code: string,
  user: User,
  params: {
    attackerName: string;
    targetLabel: string;
    damage: number;
    isCrit: boolean;
  }
): Promise<void> {
  const clean = normalizeRoomCode(code);
  if (!isValidRoomCode(clean)) return;
  const path = `rooms/${clean}/events`;
  try {
    await addDoc(collection(db, path), {
      attackerUid: user.uid,
      attackerName: sanitizeDisplayName(params.attackerName, 'Agent'),
      targetLabel: params.targetLabel.trim().slice(0, 40) || 'Drone',
      damage: Math.max(1, Math.min(500, Math.round(params.damage))),
      isCrit: Boolean(params.isCrit),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeCloudRoom(
  code: string,
  onRoom: (room: CloudRoomDoc | null) => void,
  onError?: (err: Error) => void
): () => void {
  const clean = normalizeRoomCode(code);
  if (!isValidRoomCode(clean)) {
    onRoom(null);
    return () => {};
  }
  const path = `rooms/${clean}`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      onRoom(snap.exists() ? (snap.data() as CloudRoomDoc) : null);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeCloudPlayers(
  code: string,
  onPlayers: (players: CloudPlayerDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const clean = normalizeRoomCode(code);
  if (!isValidRoomCode(clean)) {
    onPlayers([]);
    return () => {};
  }
  const path = `rooms/${clean}/players`;
  const q = query(collection(db, path), limit(6));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as CloudPlayerDoc)
        .sort((a, b) => a.slotIndex - b.slotIndex);
      onPlayers(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeCloudEvents(
  code: string,
  onEvents: (events: CloudTagEventDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const clean = normalizeRoomCode(code);
  if (!isValidRoomCode(clean)) {
    onEvents([]);
    return () => {};
  }
  const path = `rooms/${clean}/events`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(10));
  return onSnapshot(
    q,
    (snap) => {
      onEvents(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CloudTagEventDoc, 'id'>),
        }))
      );
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
