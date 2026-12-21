import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Persist authenticated sessions cleanly across page refreshes.
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted private browsing modes; Firebase falls back safely.
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export interface AuthErrorInfo {
  code: string;
  provider?: 'email' | 'google';
  userMessage: string;
  userMessageHi: string;
  isCancelled: boolean;
  isRetryable: boolean;
}

export class AuthSignInError extends Error {
  public readonly info: AuthErrorInfo;

  constructor(info: AuthErrorInfo) {
    super(info.userMessage);
    this.name = 'AuthSignInError';
    this.info = info;
  }
}

function extractAuthErrorCode(error: unknown): string {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : '';
}

export function getGoogleAuthErrorInfo(error: unknown): AuthErrorInfo {
  if (error instanceof AuthSignInError && error.info.provider !== 'email') {
    return { ...error.info, provider: 'google' };
  }

  const rawCode = extractAuthErrorCode(error);

  switch (rawCode) {
    case 'auth/popup-blocked':
      return {
        code: rawCode,
        provider: 'google',
        userMessage:
          'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.',
        userMessageHi:
          'आपके ब्राउज़र ने Google साइन-इन पॉपअप रोक दिया है। कृपया इस साइट के लिए पॉपअप की अनुमति दें और फिर प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/popup-closed-by-user':
      return {
        code: rawCode,
        provider: 'google',
        userMessage: 'Sign-in was cancelled before finishing. You can try again whenever you are ready.',
        userMessageHi: 'साइन-इन पूरा होने से पहले बंद कर दिया गया। आप कभी भी फिर प्रयास कर सकते हैं।',
        isCancelled: true,
        isRetryable: true,
      };
    case 'auth/cancelled-popup-request':
      return {
        code: rawCode,
        provider: 'google',
        userMessage: 'The previous sign-in window was cancelled by a newer request. Please try once more.',
        userMessageHi: 'पिछला साइन-इन अनुरोध नए अनुरोध से रद्द हो गया। कृपया एक बार फिर प्रयास करें।',
        isCancelled: true,
        isRetryable: true,
      };
    case 'auth/unauthorized-domain':
      return {
        code: rawCode,
        provider: 'google',
        userMessage:
          'This domain is not authorized for Google sign-in yet. Add this hostname under Firebase Console → Authentication → Settings → Authorized domains.',
        userMessageHi:
          'यह डोमेन अभी Google साइन-इन के लिए अधिकृत नहीं है। कृपया इसे Firebase Console के Authorized domains में जोड़ें।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        provider: 'google',
        userMessage:
          'Google sign-in is currently disabled for this project. Enable the Google provider in Firebase Console → Authentication → Sign-in method.',
        userMessageHi:
          'इस प्रोजेक्ट के लिए Google साइन-इन अभी बंद है। कृपया Firebase Console में Google प्रदाता को सक्षम करें।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/network-request-failed':
      return {
        code: rawCode,
        provider: 'google',
        userMessage: 'Could not reach Google sign-in due to a network issue. Check your connection and try again.',
        userMessageHi: 'नेटवर्क समस्या के कारण Google साइन-इन से संपर्क नहीं हो सका। इंटरनेट जाँचें और फिर प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code: rawCode,
        provider: 'google',
        userMessage: 'An account already exists with this email using a different sign-in method.',
        userMessageHi: 'इस ईमेल के साथ किसी अन्य साइन-इन तरीके से खाता पहले से मौजूद है।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/too-many-requests':
      return {
        code: rawCode,
        provider: 'google',
        userMessage: 'Too many sign-in attempts in a short time. Please wait a moment and try again.',
        userMessageHi: 'कम समय में बहुत अधिक प्रयास हुए हैं। कृपया कुछ क्षण रुककर फिर प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/user-mismatch':
      return {
        code: rawCode,
        provider: 'google',
        userMessage:
          'Please choose the same Google account that is currently signed in to verify your identity.',
        userMessageHi:
          'अपनी पहचान की पुष्टि करने के लिए कृपया वही Google खाता चुनें जिससे आप अभी साइन इन हैं।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/user-disabled':
      return {
        code: rawCode,
        provider: 'google',
        userMessage: 'This account has been disabled. Please contact your administrator.',
        userMessageHi: 'यह खाता अक्षम कर दिया गया है। कृपया व्यवस्थापक से संपर्क करें।',
        isCancelled: false,
        isRetryable: false,
      };
    default:
      return {
        code: rawCode || 'auth/unknown',
        provider: 'google',
        userMessage: 'Google sign-in could not be completed. Please try again.',
        userMessageHi: 'Google साइन-इन पूरा नहीं हो सका। कृपया पुनः प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
  }
}

export function getEmailAuthErrorInfo(error: unknown): AuthErrorInfo {
  if (error instanceof AuthSignInError && error.info.provider !== 'google') {
    return { ...error.info, provider: 'email' };
  }

  const rawCode = extractAuthErrorCode(error);

  switch (rawCode) {
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Please enter a valid email address.',
        userMessageHi: 'कृपया एक मान्य ईमेल पता दर्ज करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/missing-password':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Please enter your password.',
        userMessageHi: 'कृपया अपना पासवर्ड दर्ज करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Incorrect email or password. Please check your details and try again.',
        userMessageHi: 'ईमेल या पासवर्ड गलत है। कृपया अपना विवरण जाँचें और पुनः प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/email-not-verified':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Please verify your email address using the link sent to your inbox before continuing.',
        userMessageHi: 'जारी रखने से पहले कृपया अपने इनबॉक्स में भेजे गए लिंक से ईमेल सत्यापित करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/email-already-in-use':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'An account with this email already exists. Try signing in or resetting your password.',
        userMessageHi: 'इस ईमेल से खाता पहले से मौजूद है। साइन इन करें या पासवर्ड रीसेट करें।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/weak-password':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Password is too weak. Please use at least 8 characters with letters and numbers.',
        userMessageHi: 'पासवर्ड कमजोर है। कृपया अक्षरों और अंकों के साथ कम से कम 8 वर्ण उपयोग करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        provider: 'email',
        userMessage:
          'Email/password authentication is not enabled in Firebase yet. Enable it under Firebase Console → Authentication → Sign-in method → Email/Password.',
        userMessageHi:
          'इस प्रोजेक्ट में ईमेल/पासवर्ड साइन-इन अभी चालू नहीं है। कृपया Firebase Console → Authentication → Sign-in method में इसे सक्षम करें।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/too-many-requests':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Too many attempts in a short time. Please wait a few minutes and try again.',
        userMessageHi: 'कम समय में बहुत अधिक प्रयास हुए हैं। कृपया कुछ मिनट रुककर पुनः प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/user-disabled':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'This account has been disabled. Please contact your administrator.',
        userMessageHi: 'यह खाता अक्षम कर दिया गया है। कृपया व्यवस्थापक से संपर्क करें।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/network-request-failed':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Network error while reaching authentication service. Check your connection and try again.',
        userMessageHi: 'नेटवर्क समस्या के कारण प्रमाणीकरण सेवा से संपर्क नहीं हो सका। इंटरनेट जाँचें और फिर प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/unauthorized-domain':
      return {
        code: rawCode,
        provider: 'email',
        userMessage:
          'This domain is not authorized for email authentication actions yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.',
        userMessageHi:
          'यह डोमेन अभी ईमेल प्रमाणीकरण के लिए अधिकृत नहीं है। कृपया इसे Firebase Console के Authorized domains में जोड़ें।',
        isCancelled: false,
        isRetryable: false,
      };
    default:
      return {
        code: rawCode || 'auth/unknown',
        provider: 'email',
        userMessage: 'Unable to complete authentication. Please verify your details and try again.',
        userMessageHi: 'प्रमाणीकरण पूरा नहीं हो सका। कृपया विवरण जाँचें और पुनः प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
  }
}

export function isAuthSignInError(error: unknown): error is AuthSignInError {
  return error instanceof AuthSignInError;
}

const EMAIL_VALIDATION_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmailAddress(email: string): { valid: boolean; messageEn?: string; messageHi?: string } {
  const trimmed = email.trim();
  if (!trimmed) {
    return { valid: false, messageEn: 'Email address is required.', messageHi: 'ईमेल पता आवश्यक है।' };
  }
  if (!EMAIL_VALIDATION_REGEX.test(trimmed)) {
    return { valid: false, messageEn: 'Enter a valid email address.', messageHi: 'एक मान्य ईमेल पता दर्ज करें।' };
  }
  if (trimmed.length > 160) {
    return {
      valid: false,
      messageEn: 'Email address must be 160 characters or fewer.',
      messageHi: 'ईमेल पता 160 वर्णों से अधिक नहीं होना चाहिए।',
    };
  }
  return { valid: true };
}

export function validateNewPassword(
  password: string,
  confirmPassword?: string
): { valid: boolean; messageEn?: string; messageHi?: string } {
  if (password.length < 8) {
    return {
      valid: false,
      messageEn: 'Password must be at least 8 characters long.',
      messageHi: 'पासवर्ड कम से कम 8 वर्णों का होना चाहिए।',
    };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      messageEn: 'Password must include at least one letter and one number.',
      messageHi: 'पासवर्ड में कम से कम एक अक्षर और एक अंक होना चाहिए।',
    };
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return {
      valid: false,
      messageEn: 'Passwords do not match.',
      messageHi: 'दोनों पासवर्ड मेल नहीं खाते।',
    };
  }
  return { valid: true };
}

let pendingGoogleSignIn: Promise<Awaited<ReturnType<typeof signInWithPopup>>> | null = null;

export async function loginWithGoogle() {
  if (pendingGoogleSignIn) {
    return pendingGoogleSignIn;
  }

  pendingGoogleSignIn = signInWithPopup(auth, googleProvider)
    .catch((error: unknown) => {
      const info = getGoogleAuthErrorInfo(error);
      throw new AuthSignInError(info);
    })
    .finally(() => {
      pendingGoogleSignIn = null;
    });

  return pendingGoogleSignIn;
}

export async function loginWithEmailPassword(email: string, password: string) {
  const cleanEmail = email.trim().toLowerCase();
  const emailCheck = validateEmailAddress(cleanEmail);
  if (!emailCheck.valid) {
    throw new AuthSignInError({
      code: 'auth/invalid-email',
      userMessage: emailCheck.messageEn || 'Enter a valid email address.',
      userMessageHi: emailCheck.messageHi || 'एक मान्य ईमेल पता दर्ज करें।',
      isCancelled: false,
      isRetryable: true,
    });
  }
  if (!password) {
    throw new AuthSignInError({
      code: 'auth/missing-password',
      userMessage: 'Please enter your password.',
      userMessageHi: 'कृपया अपना पासवर्ड दर्ज करें।',
      isCancelled: false,
      isRetryable: true,
    });
  }

  try {
    return await signInWithEmailAndPassword(auth, cleanEmail, password);
  } catch (error) {
    throw new AuthSignInError(getEmailAuthErrorInfo(error));
  }
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName?: string
) {
  const cleanEmail = email.trim().toLowerCase();
  const emailCheck = validateEmailAddress(cleanEmail);
  if (!emailCheck.valid) {
    throw new AuthSignInError({
      code: 'auth/invalid-email',
      userMessage: emailCheck.messageEn || 'Enter a valid email address.',
      userMessageHi: emailCheck.messageHi || 'एक मान्य ईमेल पता दर्ज करें।',
      isCancelled: false,
      isRetryable: true,
    });
  }
  const pwCheck = validateNewPassword(password);
  if (!pwCheck.valid) {
    throw new AuthSignInError({
      code: 'auth/weak-password',
      userMessage: pwCheck.messageEn || 'Password does not meet security requirements.',
      userMessageHi: pwCheck.messageHi || 'पासवर्ड सुरक्षा आवश्यकताओं को पूरा नहीं करता।',
      isCancelled: false,
      isRetryable: true,
    });
  }

  try {
    const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    const trimmedName = displayName?.trim();
    if (trimmedName && trimmedName.length >= 2) {
      try {
        await updateProfile(credential.user, { displayName: trimmedName.slice(0, 100) });
      } catch {
        // Profile display name update failure should not abort account creation.
      }
    }
    let verificationEmailSent = false;
    try {
      await sendEmailVerification(credential.user);
      verificationEmailSent = true;
    } catch {
      // Verification email can be retried from the Clinic verification screen.
    }
    return { credential, verificationEmailSent };
  } catch (error) {
    throw new AuthSignInError(getEmailAuthErrorInfo(error));
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const emailCheck = validateEmailAddress(cleanEmail);
  if (!emailCheck.valid) {
    throw new AuthSignInError({
      code: 'auth/invalid-email',
      userMessage: emailCheck.messageEn || 'Enter a valid email address.',
      userMessageHi: emailCheck.messageHi || 'एक मान्य ईमेल पता दर्ज करें।',
      isCancelled: false,
      isRetryable: true,
    });
  }

  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (error) {
    const rawCode = extractAuthErrorCode(error);
    // Avoid leaking whether an account exists for reset requests when Firebase returns user-not-found.
    if (rawCode === 'auth/user-not-found') {
      return;
    }
    throw new AuthSignInError(getEmailAuthErrorInfo(error));
  }
}

export async function sendVerificationEmailToCurrentUser(): Promise<void> {
  const current = auth.currentUser;
  if (!current) {
    throw new AuthSignInError({
      code: 'auth/user-not-found',
      userMessage: 'Please sign in first to send a verification email.',
      userMessageHi: 'सत्यापन ईमेल भेजने के लिए कृपया पहले साइन इन करें।',
      isCancelled: false,
      isRetryable: true,
    });
  }
  try {
    await sendEmailVerification(current);
  } catch (error) {
    throw new AuthSignInError(getEmailAuthErrorInfo(error));
  }
}

export async function reloadCurrentAuthUser() {
  const current = auth.currentUser;
  if (!current) return null;
  await current.reload();
  await current.getIdToken(true);
  return auth.currentUser;
}

export interface LinkedAuthProviders {
  hasGoogle: boolean;
  hasPassword: boolean;
  providerIds: string[];
}

export function getLinkedAuthProviders(
  user: { providerData?: Array<{ providerId?: string | null }> } | null | undefined
): LinkedAuthProviders {
  const providerIds = (user?.providerData ?? [])
    .map((p) => p?.providerId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
  return {
    hasGoogle: providerIds.includes('google.com'),
    hasPassword: providerIds.includes('password'),
    providerIds,
  };
}

export function getAccountLinkErrorInfo(error: unknown): AuthErrorInfo {
  if (error instanceof AuthSignInError && error.info.provider === 'email') {
    return error.info;
  }

  const rawCode = extractAuthErrorCode(error);

  switch (rawCode) {
    case 'auth/provider-already-linked':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Email/password login is already linked to this account.',
        userMessageHi: 'इस खाते से ईमेल/पासवर्ड साइन-इन पहले से जुड़ा हुआ है।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/credential-already-in-use':
    case 'auth/email-already-in-use':
      return {
        code: rawCode,
        provider: 'email',
        userMessage:
          'This email credential is already linked to a different Firebase account. No duplicate account was created.',
        userMessageHi:
          'यह ईमेल क्रेडेंशियल पहले से किसी अन्य Firebase खाते से जुड़ा है। कोई डुप्लिकेट खाता नहीं बनाया गया।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/requires-recent-login':
      return {
        code: rawCode,
        provider: 'email',
        userMessage:
          'For your security, please verify your Google account again before setting a password.',
        userMessageHi:
          'आपकी सुरक्षा के लिए, पासवर्ड सेट करने से पहले कृपया अपने Google खाते की पुनः पुष्टि करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/weak-password':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Password is too weak. Please use at least 8 characters with letters and numbers.',
        userMessageHi: 'पासवर्ड कमजोर है। कृपया अक्षरों और अंकों के साथ कम से कम 8 वर्ण उपयोग करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/operation-not-allowed':
      return {
        code: rawCode,
        provider: 'email',
        userMessage:
          'Email/password authentication is not enabled in Firebase yet. Enable it under Firebase Console → Authentication → Sign-in method → Email/Password.',
        userMessageHi:
          'इस प्रोजेक्ट में ईमेल/पासवर्ड साइन-इन अभी चालू नहीं है। कृपया Firebase Console → Authentication → Sign-in method में इसे सक्षम करें।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/network-request-failed':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Network error while linking email/password login. Check your connection and try again.',
        userMessageHi: 'नेटवर्क समस्या के कारण ईमेल/पासवर्ड लिंक नहीं हो सका। इंटरनेट जाँचें और फिर प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/too-many-requests':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'Too many attempts in a short time. Please wait a few minutes and try again.',
        userMessageHi: 'कम समय में बहुत अधिक प्रयास हुए हैं। कृपया कुछ मिनट रुककर पुनः प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/user-disabled':
      return {
        code: rawCode,
        provider: 'email',
        userMessage: 'This account has been disabled. Please contact your administrator.',
        userMessageHi: 'यह खाता अक्षम कर दिया गया है। कृपया व्यवस्थापक से संपर्क करें।',
        isCancelled: false,
        isRetryable: false,
      };
    default:
      return getEmailAuthErrorInfo(error);
  }
}

export async function reauthenticateCurrentUserWithGoogle() {
  const current = auth.currentUser;
  if (!current) {
    throw new AuthSignInError({
      code: 'auth/user-not-found',
      provider: 'google',
      userMessage: 'Please sign in with your existing Google account first.',
      userMessageHi: 'कृपया पहले अपने मौजूदा Google खाते से साइन इन करें।',
      isCancelled: false,
      isRetryable: true,
    });
  }

  try {
    return await reauthenticateWithPopup(current, googleProvider);
  } catch (error) {
    throw new AuthSignInError(getGoogleAuthErrorInfo(error));
  }
}

/**
 * Links an Email/Password credential to the currently authenticated Google user
 * using Firebase's linkWithCredential API. Preserves the original UID, email,
 * Clinic ownership, member records, and permissions without creating a duplicate account.
 */
export async function linkEmailPasswordToCurrentUser(newPassword: string) {
  const current = auth.currentUser;
  if (!current) {
    throw new AuthSignInError({
      code: 'auth/user-not-found',
      provider: 'email',
      userMessage: 'Please sign in with your existing Google account first.',
      userMessageHi: 'कृपया पहले अपने मौजूदा Google खाते से साइन इन करें।',
      isCancelled: false,
      isRetryable: true,
    });
  }

  const email = current.email?.trim().toLowerCase() || '';
  if (!email) {
    throw new AuthSignInError({
      code: 'auth/missing-email',
      provider: 'email',
      userMessage: 'No email address is attached to your signed-in account.',
      userMessageHi: 'आपके साइन-इन खाते से कोई ईमेल पता जुड़ा नहीं है।',
      isCancelled: false,
      isRetryable: false,
    });
  }

  const providers = getLinkedAuthProviders(current);
  if (!providers.hasGoogle) {
    throw new AuthSignInError({
      code: 'auth/operation-not-allowed',
      provider: 'email',
      userMessage:
        'Please sign in with your existing Google account before linking email/password login.',
      userMessageHi:
        'ईमेल/पासवर्ड साइन-इन जोड़ने से पहले कृपया अपने मौजूदा Google खाते से साइन इन करें।',
      isCancelled: false,
      isRetryable: false,
    });
  }

  if (providers.hasPassword) {
    throw new AuthSignInError(getAccountLinkErrorInfo({ code: 'auth/provider-already-linked' }));
  }

  const pwCheck = validateNewPassword(newPassword);
  if (!pwCheck.valid) {
    throw new AuthSignInError({
      code: 'auth/weak-password',
      provider: 'email',
      userMessage: pwCheck.messageEn || 'Password does not meet security requirements.',
      userMessageHi: pwCheck.messageHi || 'पासवर्ड सुरक्षा आवश्यकताओं को पूरा नहीं करता।',
      isCancelled: false,
      isRetryable: true,
    });
  }

  try {
    const credential = EmailAuthProvider.credential(email, newPassword);
    const result = await linkWithCredential(current, credential);
    try {
      await result.user.reload();
    } catch {
      // Non-fatal; providerData on result.user already reflects the linked credential.
    }
    return auth.currentUser ?? result.user;
  } catch (error) {
    throw new AuthSignInError(getAccountLinkErrorInfo(error));
  }
}

export async function logoutUser() {
  return signOut(auth);
}
