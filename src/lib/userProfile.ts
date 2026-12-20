'use client';

import type { User } from 'firebase/auth';
import { doc, getDoc, increment, serverTimestamp, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import type { ThermalProfileId } from './engine/rules';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { AVATAR_PRESETS, sanitizeDisplayName, type AvatarId } from './squadSlots';
import {
  BEAM_COLORS,
  WEAPON_CATALOG,
  type BeamColorId,
  type LoadoutConfig,
  type WeaponId,
} from './weapons';

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  photoUrl: string;
  avatarId: AvatarId;
  primaryWeapon: WeaponId;
  beamColor: BeamColorId;
  thermalProfile: ThermalProfileId;
  matchesPlayed: number;
  wins: number;
  kills: number;
  bestScore: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function safePhotoUrl(raw?: string | null): string {
  if (!raw || !raw.startsWith('https://')) return '';
  return raw.slice(0, 500);
}

function clampAvatar(raw: string): AvatarId {
  return raw in AVATAR_PRESETS ? (raw as AvatarId) : 'cyan';
}

function clampWeapon(raw: string): WeaponId {
  return raw in WEAPON_CATALOG ? (raw as WeaponId) : 'rifle';
}

function clampBeam(raw: string): BeamColorId {
  return raw in BEAM_COLORS ? (raw as BeamColorId) : 'cyan';
}

function clampThermal(raw: string): ThermalProfileId {
  return raw === 'eco' || raw === 'balanced' || raw === 'hd' || raw === 'sim' ? raw : 'eco';
}

export async function loadOrCreateUserProfile(
  user: User,
  fallbackLoadout: LoadoutConfig
): Promise<UserProfileDoc> {
  const path = `users/${user.uid}`;
  const ref = doc(db, path);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (snap && snap.exists()) {
    const data = snap.data() as UserProfileDoc;
    const latestPhoto = safePhotoUrl(user.photoURL);
    if (latestPhoto && data.photoUrl !== latestPhoto) {
      updateDoc(ref, { photoUrl: latestPhoto, updatedAt: serverTimestamp() }).catch(() => {});
      return { ...data, photoUrl: latestPhoto };
    }
    return data;
  }

  const defaultName = sanitizeDisplayName(
    fallbackLoadout.playerName !== 'Agent-01'
      ? fallbackLoadout.playerName
      : user.displayName?.split(' ')[0] || 'Agent-01',
    'Agent-01'
  );

  const created: Record<string, unknown> = {
    uid: user.uid,
    displayName: defaultName,
    photoUrl: safePhotoUrl(user.photoURL),
    avatarId: clampAvatar(fallbackLoadout.avatarId),
    primaryWeapon: clampWeapon(fallbackLoadout.primaryWeapon),
    beamColor: clampBeam(fallbackLoadout.beamColor),
    thermalProfile: clampThermal(fallbackLoadout.thermalProfile),
    matchesPlayed: 0,
    wins: 0,
    kills: 0,
    bestScore: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, created);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    uid: user.uid,
    displayName: defaultName,
    photoUrl: safePhotoUrl(user.photoURL),
    avatarId: clampAvatar(fallbackLoadout.avatarId),
    primaryWeapon: clampWeapon(fallbackLoadout.primaryWeapon),
    beamColor: clampBeam(fallbackLoadout.beamColor),
    thermalProfile: clampThermal(fallbackLoadout.thermalProfile),
    matchesPlayed: 0,
    wins: 0,
    kills: 0,
    bestScore: 0,
  };
}

export async function saveUserProfile(
  uid: string,
  patch: Partial<Pick<UserProfileDoc, 'displayName' | 'avatarId' | 'primaryWeapon' | 'beamColor' | 'thermalProfile'>>
): Promise<void> {
  if (!uid) return;
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.displayName !== undefined) payload.displayName = sanitizeDisplayName(patch.displayName, 'Agent-01');
  if (patch.avatarId !== undefined) payload.avatarId = clampAvatar(patch.avatarId);
  if (patch.primaryWeapon !== undefined) payload.primaryWeapon = clampWeapon(patch.primaryWeapon);
  if (patch.beamColor !== undefined) payload.beamColor = clampBeam(patch.beamColor);
  if (patch.thermalProfile !== undefined) payload.thermalProfile = clampThermal(patch.thermalProfile);

  try {
    await updateDoc(doc(db, path), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordMatchStats(
  uid: string,
  stats: { won: boolean; kills: number; score: number; previousBestScore: number }
): Promise<void> {
  if (!uid) return;
  const path = `users/${uid}`;
  const safeKills = Math.max(0, Math.min(500, Math.round(stats.kills)));
  const safeScore = Math.max(0, Math.min(10_000_000, Math.round(stats.score)));
  const payload: Record<string, unknown> = {
    matchesPlayed: increment(1),
    kills: increment(safeKills),
    updatedAt: serverTimestamp(),
  };
  if (stats.won) {
    payload.wins = increment(1);
  }
  if (safeScore > stats.previousBestScore) {
    payload.bestScore = safeScore;
  }
  try {
    await updateDoc(doc(db, path), payload);
  } catch {
    // Non-critical stat persistence; never block match finish UI
  }
}
