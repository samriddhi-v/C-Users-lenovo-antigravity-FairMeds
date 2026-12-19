import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  getGoogleAuthErrorInfo,
  loginWithGoogle,
  logoutUser,
  testFirestoreConnection,
  type AuthErrorInfo,
} from '../lib/firebase';

export interface AuthSessionState {
  user: User | null;
  authReady: boolean;
  authListenerError: string | null;
  signingIn: boolean;
  signingOut: boolean;
  signInError: AuthErrorInfo | null;
  signOutError: string | null;
  clearSignInError: () => void;
  clearSignOutError: () => void;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
}

/**
 * Single shared Firebase Auth session listener for all workspaces.
 * Prevents duplicate onAuthStateChanged subscriptions, deduplicates rapid clicks,
 * and surfaces safe, user-facing errors without leaking credentials or internals.
 */
export function useAuthSession(): AuthSessionState {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authListenerError, setAuthListenerError] = useState<string | null>(null);

  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signInError, setSignInError] = useState<AuthErrorInfo | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const signingInRef = useRef(false);
  const signingOutRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    testFirestoreConnection().catch(() => {});

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!mountedRef.current) return;
        setUser(nextUser);
        setAuthReady(true);
        setAuthListenerError(null);
        if (nextUser) {
          setSignInError(null);
        }
      },
      () => {
        if (!mountedRef.current) return;
        setAuthReady(true);
        setAuthListenerError('Unable to verify your sign-in session right now. Please refresh and try again.');
      }
    );

    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, []);

  const clearSignInError = useCallback(() => {
    setSignInError(null);
  }, []);

  const clearSignOutError = useCallback(() => {
    setSignOutError(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    if (signingInRef.current || signingOutRef.current) {
      return null;
    }

    signingInRef.current = true;
    setSigningIn(true);
    setSignInError(null);
    setSignOutError(null);

    try {
      const credential = await loginWithGoogle();
      if (mountedRef.current) {
        setUser(credential.user);
        setAuthReady(true);
        setSignInError(null);
      }
      return credential.user;
    } catch (error) {
      const info = getGoogleAuthErrorInfo(error);
      if (mountedRef.current) {
        setSignInError(info);
      }
      return null;
    } finally {
      signingInRef.current = false;
      if (mountedRef.current) {
        setSigningIn(false);
      }
    }
  }, []);

  const signOutUser = useCallback(async (): Promise<void> => {
    if (signingOutRef.current) {
      return;
    }

    signingOutRef.current = true;
    setSigningOut(true);
    setSignOutError(null);
    setSignInError(null);

    try {
      await logoutUser();
      if (mountedRef.current) {
        setUser(null);
      }
    } catch {
      if (mountedRef.current) {
        setSignOutError('Could not sign out right now. Please try again.');
      }
    } finally {
      signingOutRef.current = false;
      if (mountedRef.current) {
        setSigningOut(false);
      }
    }
  }, []);

  return {
    user,
    authReady,
    authListenerError,
    signingIn,
    signingOut,
    signInError,
    signOutError,
    clearSignInError,
    clearSignOutError,
    signInWithGoogle,
    signOutUser,
  };
}
