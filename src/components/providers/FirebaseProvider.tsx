'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from '@/src/lib/firebase';
import { loadOrCreateUserProfile, saveUserProfile, type UserProfileDoc } from '@/src/lib/userProfile';
import { loadLoadout, saveLoadout } from '@/src/lib/weapons';

interface FirebaseContextValue {
  user: User | null;
  profile: UserProfileDoc | null;
  profileLoading: boolean;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  updateCloudProfile: (
    patch: Partial<
      Pick<UserProfileDoc, 'displayName' | 'avatarId' | 'primaryWeapon' | 'beamColor' | 'thermalProfile'>
    >
  ) => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  profile: null,
  profileLoading: false,
  authReady: false,
  authBusy: false,
  authError: null,
  signInWithGoogle: async () => null,
  signOutUser: async () => {},
  updateCloudProfile: async () => {},
  refreshProfile: async () => {},
  clearAuthError: () => {},
});

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const hydrateUserProfile = useCallback(async (nextUser: User) => {
    setProfileLoading(true);
    try {
      const localLoadout = loadLoadout();
      const loaded = await loadOrCreateUserProfile(nextUser, localLoadout);
      setProfile(loaded);
      // Mirror persistent Firestore profile back into localStorage for fast AR startup
      saveLoadout({
        ...localLoadout,
        playerName: loaded.displayName,
        avatarId: loaded.avatarId,
        primaryWeapon: loaded.primaryWeapon,
        beamColor: loaded.beamColor,
        thermalProfile: loaded.thermalProfile,
      });
    } catch {
      // Allow UI to continue smoothly if offline
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void hydrateUserProfile(nextUser);
      } else {
        setProfile(null);
      }
    });
    return unsubscribe;
  }, [hydrateUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await hydrateUserProfile(cred.user);
      return cred.user;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      if (message.includes('popup-closed-by-user')) {
        setAuthError('Sign-in popup was closed. Tap again to connect.');
      } else if (message.includes('popup-blocked')) {
        setAuthError('Popup blocked by browser. Allow popups to sign in.');
      } else {
        setAuthError('Sign-in failed. Please try again.');
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [hydrateUserProfile]);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setProfile(null);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const updateCloudProfile = useCallback(
    async (
      patch: Partial<
        Pick<UserProfileDoc, 'displayName' | 'avatarId' | 'primaryWeapon' | 'beamColor' | 'thermalProfile'>
      >
    ) => {
      if (!user) return;
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
      try {
        await saveUserProfile(user.uid, patch);
      } catch {
        // Silently tolerate transient offline edits
      }
    },
    [user]
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await hydrateUserProfile(user);
  }, [user, hydrateUserProfile]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        profile,
        profileLoading,
        authReady,
        authBusy,
        authError,
        signInWithGoogle,
        signOutUser,
        updateCloudProfile,
        refreshProfile,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebaseAuth() {
  return useContext(FirebaseContext);
}
