'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '@/src/lib/firebase';
import { formatGoogleAuthError } from '@/src/lib/authErrors';
import { loadOrCreateUserProfile, saveUserProfile, type UserProfileDoc } from '@/src/lib/userProfile';
import { loadLoadout, saveLoadout } from '@/src/lib/weapons';

interface FirebaseContextValue {
  user: User | null;
  profile: UserProfileDoc | null;
  profileLoading: boolean;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  authErrorCode: string | null;
  isEmbeddedPreview: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signInWithGoogleRedirect: () => Promise<void>;
  resetAuthBusy: () => void;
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
  authErrorCode: null,
  isEmbeddedPreview: false,
  signInWithGoogle: async () => null,
  signInWithGoogleRedirect: async () => {},
  resetAuthBusy: () => {},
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
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [isEmbeddedPreview, setIsEmbeddedPreview] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let embedded = false;
    try {
      embedded = window.self !== window.top;
    } catch {
      embedded = true;
    }
    const nextEmbedded = embedded;
    queueMicrotask(() => setIsEmbeddedPreview(nextEmbedded));
  }, []);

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
    let active = true;
    // Complete any full-page redirect Google Sign-In flow gracefully
    getRedirectResult(auth)
      .then((cred) => {
        if (!active || !cred?.user) return;
        setUser(cred.user);
        setAuthReady(true);
        setAuthError(null);
        setAuthErrorCode(null);
        void hydrateUserProfile(cred.user);
      })
      .catch((err) => {
        if (!active) return;
        const hostname = typeof window !== 'undefined' ? window.location.hostname : undefined;
        const formatted = formatGoogleAuthError(err, hostname);
        setAuthErrorCode(formatted.code);
        setAuthError(formatted.message);
      });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setAuthError(null);
        setAuthErrorCode(null);
        void hydrateUserProfile(nextUser);
      } else {
        setProfile(null);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrateUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      // Keep signInWithPopup as the first async call to preserve browser user gesture
      const cred = await signInWithPopup(auth, googleProvider);
      setUser(cred.user);
      setAuthReady(true);
      // Hydrate Firestore profile in background so UI never stalls after account selection
      void hydrateUserProfile(cred.user);
      return cred.user;
    } catch (err) {
      const hostname = typeof window !== 'undefined' ? window.location.hostname : undefined;
      const formatted = formatGoogleAuthError(err, hostname);
      console.error('Google Sign-In failed:', formatted.code, err);
      setAuthErrorCode(formatted.code);
      setAuthError(formatted.message);
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [hydrateUserProfile]);

  const signInWithGoogleRedirect = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const hostname = typeof window !== 'undefined' ? window.location.hostname : undefined;
      const formatted = formatGoogleAuthError(err, hostname);
      console.error('Google Redirect Sign-In failed:', formatted.code, err);
      setAuthErrorCode(formatted.code);
      setAuthError(formatted.message);
      setAuthBusy(false);
    }
  }, []);

  const resetAuthBusy = useCallback(() => {
    setAuthBusy(false);
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await signOut(auth);
      setUser(null);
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

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthErrorCode(null);
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        profile,
        profileLoading,
        authReady,
        authBusy,
        authError,
        authErrorCode,
        isEmbeddedPreview,
        signInWithGoogle,
        signInWithGoogleRedirect,
        resetAuthBusy,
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
