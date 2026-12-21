import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  getAccountLinkErrorInfo,
  getEmailAuthErrorInfo,
  getGoogleAuthErrorInfo,
  getLinkedAuthProviders,
  linkEmailPasswordToCurrentUser,
  loginWithEmailPassword,
  loginWithGoogle,
  logoutUser,
  reauthenticateCurrentUserWithGoogle,
  registerWithEmailPassword,
  reloadCurrentAuthUser,
  sendPasswordReset,
  sendVerificationEmailToCurrentUser,
  testFirestoreConnection,
  type AuthErrorInfo,
} from '../lib/firebase';

export interface AuthSessionState {
  user: User | null;
  authReady: boolean;
  authListenerError: string | null;
  signingIn: boolean;
  signingInEmail: boolean;
  signingInGoogle: boolean;
  linkingEmailPassword: boolean;
  reauthenticatingGoogle: boolean;
  signingOut: boolean;
  emailVerified: boolean;
  hasGoogleProvider: boolean;
  hasPasswordProvider: boolean;
  signInError: AuthErrorInfo | null;
  emailAuthError: AuthErrorInfo | null;
  googleAuthError: AuthErrorInfo | null;
  signOutError: string | null;
  clearSignInError: () => void;
  clearEmailAuthError: () => void;
  clearGoogleAuthError: () => void;
  clearSignOutError: () => void;
  signInWithGoogle: () => Promise<User | null>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  registerWithEmail: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ user: User | null; verificationEmailSent: boolean }>;
  resetPassword: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshAuthUser: () => Promise<User | null>;
  linkEmailPassword: (
    newPassword: string
  ) => Promise<{ ok: boolean; error?: AuthErrorInfo; requiresRecentLogin?: boolean }>;
  reauthenticateWithGoogle: () => Promise<{ ok: boolean; error?: AuthErrorInfo }>;
  signOutUser: () => Promise<void>;
}

/**
 * Single shared Firebase Auth session listener for all workspaces.
 * Prevents duplicate onAuthStateChanged subscriptions, deduplicates rapid clicks,
 * and surfaces safe, user-facing errors without leaking credentials or internals.
 */
export function useAuthSession(): AuthSessionState {
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authListenerError, setAuthListenerError] = useState<string | null>(null);

  const [signingInEmail, setSigningInEmail] = useState(false);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [linkingEmailPassword, setLinkingEmailPassword] = useState(false);
  const [reauthenticatingGoogle, setReauthenticatingGoogle] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [hasGoogleProvider, setHasGoogleProvider] = useState(false);
  const [hasPasswordProvider, setHasPasswordProvider] = useState(false);
  const [signInError, setSignInError] = useState<AuthErrorInfo | null>(null);
  const [emailAuthError, setEmailAuthError] = useState<AuthErrorInfo | null>(null);
  const [googleAuthError, setGoogleAuthError] = useState<AuthErrorInfo | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const signingInEmailRef = useRef(false);
  const signingInGoogleRef = useRef(false);
  const linkingEmailRef = useRef(false);
  const reauthGoogleRef = useRef(false);
  const signingOutRef = useRef(false);
  const mountedRef = useRef(true);

  const syncProviderFlags = useCallback((nextUser: User | null) => {
    const linked = getLinkedAuthProviders(nextUser);
    setHasGoogleProvider(linked.hasGoogle);
    setHasPasswordProvider(linked.hasPassword);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    testFirestoreConnection().catch(() => {});

    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!mountedRef.current) return;
        setUser(nextUser);
        setEmailVerified(Boolean(nextUser?.emailVerified));
        syncProviderFlags(nextUser);
        setAuthReady(true);
        setAuthListenerError(null);
        if (nextUser) {
          setSignInError(null);
          setEmailAuthError(null);
          setGoogleAuthError(null);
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
  }, [syncProviderFlags]);

  const clearSignInError = useCallback(() => {
    setSignInError(null);
    setEmailAuthError(null);
    setGoogleAuthError(null);
  }, []);

  const clearEmailAuthError = useCallback(() => {
    setEmailAuthError(null);
    setSignInError((prev) => (prev?.provider === 'email' ? null : prev));
  }, []);

  const clearGoogleAuthError = useCallback(() => {
    setGoogleAuthError(null);
    setSignInError((prev) => (prev?.provider === 'google' ? null : prev));
  }, []);

  const clearSignOutError = useCallback(() => {
    setSignOutError(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    if (signingInGoogleRef.current || signingOutRef.current) {
      return null;
    }

    signingInGoogleRef.current = true;
    setSigningInGoogle(true);
    setGoogleAuthError(null);
    setSignInError((prev) => (prev?.provider === 'google' ? null : prev));
    setSignOutError(null);

    try {
      const credential = await loginWithGoogle();
      if (mountedRef.current) {
        setUser(credential.user);
        setEmailVerified(Boolean(credential.user.emailVerified));
        syncProviderFlags(credential.user);
        setAuthReady(true);
        setSignInError(null);
        setEmailAuthError(null);
        setGoogleAuthError(null);
      }
      return credential.user;
    } catch (error) {
      const info = getGoogleAuthErrorInfo(error);
      if (mountedRef.current) {
        setGoogleAuthError(info);
        setSignInError(info);
      }
      return null;
    } finally {
      signingInGoogleRef.current = false;
      if (mountedRef.current) {
        setSigningInGoogle(false);
      }
    }
  }, [syncProviderFlags]);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<User | null> => {
    if (signingInEmailRef.current || signingOutRef.current) {
      return null;
    }

    signingInEmailRef.current = true;
    setSigningInEmail(true);
    setEmailAuthError(null);
    setGoogleAuthError(null);
    setSignInError(null);
    setSignOutError(null);

    try {
      const credential = await loginWithEmailPassword(email, password);
      if (mountedRef.current) {
        setUser(credential.user);
        setEmailVerified(Boolean(credential.user.emailVerified));
        syncProviderFlags(credential.user);
        setAuthReady(true);
        setSignInError(null);
        setEmailAuthError(null);
        setGoogleAuthError(null);
      }
      return credential.user;
    } catch (error) {
      const info = getEmailAuthErrorInfo(error);
      if (mountedRef.current) {
        setEmailAuthError(info);
        setSignInError(info);
      }
      return null;
    } finally {
      signingInEmailRef.current = false;
      if (mountedRef.current) {
        setSigningInEmail(false);
      }
    }
  }, [syncProviderFlags]);

  const registerWithEmail = useCallback(
    async (
      email: string,
      password: string,
      displayName?: string
    ): Promise<{ user: User | null; verificationEmailSent: boolean }> => {
      if (signingInEmailRef.current || signingOutRef.current) {
        return { user: null, verificationEmailSent: false };
      }

      signingInEmailRef.current = true;
      setSigningInEmail(true);
      setEmailAuthError(null);
      setGoogleAuthError(null);
      setSignInError(null);
      setSignOutError(null);

      try {
        const result = await registerWithEmailPassword(email, password, displayName);
        if (mountedRef.current) {
          setUser(result.credential.user);
          setEmailVerified(Boolean(result.credential.user.emailVerified));
          syncProviderFlags(result.credential.user);
          setAuthReady(true);
          setSignInError(null);
          setEmailAuthError(null);
          setGoogleAuthError(null);
        }
        return {
          user: result.credential.user,
          verificationEmailSent: result.verificationEmailSent,
        };
      } catch (error) {
        const info = getEmailAuthErrorInfo(error);
        if (mountedRef.current) {
          setEmailAuthError(info);
          setSignInError(info);
        }
        return { user: null, verificationEmailSent: false };
      } finally {
        signingInEmailRef.current = false;
        if (mountedRef.current) {
          setSigningInEmail(false);
        }
      }
    },
    [syncProviderFlags]
  );

  const resetPassword = useCallback(async (email: string): Promise<boolean> => {
    setEmailAuthError(null);
    setSignInError((prev) => (prev?.provider === 'email' ? null : prev));
    try {
      await sendPasswordReset(email);
      return true;
    } catch (error) {
      const info = getEmailAuthErrorInfo(error);
      if (mountedRef.current) {
        setEmailAuthError(info);
        setSignInError(info);
      }
      return false;
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    setEmailAuthError(null);
    setSignInError((prev) => (prev?.provider === 'email' ? null : prev));
    try {
      await sendVerificationEmailToCurrentUser();
      return true;
    } catch (error) {
      const info = getEmailAuthErrorInfo(error);
      if (mountedRef.current) {
        setEmailAuthError(info);
        setSignInError(info);
      }
      return false;
    }
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<User | null> => {
    setEmailAuthError(null);
    setSignInError((prev) => (prev?.provider === 'email' ? null : prev));
    try {
      const refreshed = await reloadCurrentAuthUser();
      if (mountedRef.current) {
        setUser(refreshed);
        setEmailVerified(Boolean(refreshed?.emailVerified));
        syncProviderFlags(refreshed);
      }
      return refreshed;
    } catch (error) {
      const info = getEmailAuthErrorInfo(error);
      if (mountedRef.current) {
        setEmailAuthError(info);
        setSignInError(info);
      }
      return null;
    }
  }, [syncProviderFlags]);

  const linkEmailPassword = useCallback(
    async (
      newPassword: string
    ): Promise<{ ok: boolean; error?: AuthErrorInfo; requiresRecentLogin?: boolean }> => {
      if (linkingEmailRef.current || signingOutRef.current) {
        return { ok: false };
      }
      linkingEmailRef.current = true;
      setLinkingEmailPassword(true);
      setEmailAuthError(null);
      setGoogleAuthError(null);

      try {
        const updatedUser = await linkEmailPasswordToCurrentUser(newPassword);
        if (mountedRef.current) {
          setUser(updatedUser);
          setEmailVerified(Boolean(updatedUser.emailVerified));
          syncProviderFlags(updatedUser);
          setEmailAuthError(null);
          setSignInError(null);
        }
        return { ok: true };
      } catch (error) {
        const info = getAccountLinkErrorInfo(error);
        if (mountedRef.current) {
          setEmailAuthError(info);
        }
        return {
          ok: false,
          error: info,
          requiresRecentLogin: info.code === 'auth/requires-recent-login',
        };
      } finally {
        linkingEmailRef.current = false;
        if (mountedRef.current) {
          setLinkingEmailPassword(false);
        }
      }
    },
    [syncProviderFlags]
  );

  const reauthenticateWithGoogle = useCallback(
    async (): Promise<{ ok: boolean; error?: AuthErrorInfo }> => {
      if (reauthGoogleRef.current || signingOutRef.current) {
        return { ok: false };
      }
      reauthGoogleRef.current = true;
      setReauthenticatingGoogle(true);
      setGoogleAuthError(null);

      try {
        const credential = await reauthenticateCurrentUserWithGoogle();
        if (mountedRef.current) {
          setUser(credential.user);
          setEmailVerified(Boolean(credential.user.emailVerified));
          syncProviderFlags(credential.user);
          setGoogleAuthError(null);
          setEmailAuthError(null);
          setSignInError(null);
        }
        return { ok: true };
      } catch (error) {
        const info = getGoogleAuthErrorInfo(error);
        if (mountedRef.current) {
          setGoogleAuthError(info);
        }
        return { ok: false, error: info };
      } finally {
        reauthGoogleRef.current = false;
        if (mountedRef.current) {
          setReauthenticatingGoogle(false);
        }
      }
    },
    [syncProviderFlags]
  );

  const signOutUser = useCallback(async (): Promise<void> => {
    if (signingOutRef.current) {
      return;
    }

    signingOutRef.current = true;
    setSigningOut(true);
    setSignOutError(null);
    setSignInError(null);
    setEmailAuthError(null);
    setGoogleAuthError(null);

    try {
      await logoutUser();
      if (mountedRef.current) {
        setUser(null);
        setEmailVerified(false);
        syncProviderFlags(null);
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
  }, [syncProviderFlags]);

  return {
    user,
    authReady,
    authListenerError,
    signingIn: signingInEmail || signingInGoogle,
    signingInEmail,
    signingInGoogle,
    linkingEmailPassword,
    reauthenticatingGoogle,
    signingOut,
    emailVerified,
    hasGoogleProvider,
    hasPasswordProvider,
    signInError,
    emailAuthError,
    googleAuthError,
    signOutError,
    clearSignInError,
    clearEmailAuthError,
    clearGoogleAuthError,
    clearSignOutError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerificationEmail,
    refreshAuthUser,
    linkEmailPassword,
    reauthenticateWithGoogle,
    signOutUser,
  };
}

