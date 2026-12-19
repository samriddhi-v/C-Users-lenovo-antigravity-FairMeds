import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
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

export function getGoogleAuthErrorInfo(error: unknown): AuthErrorInfo {
  if (error instanceof AuthSignInError) {
    return error.info;
  }

  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';

  switch (rawCode) {
    case 'auth/popup-blocked':
      return {
        code: rawCode,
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
        userMessage: 'Sign-in was cancelled before finishing. You can try again whenever you are ready.',
        userMessageHi: 'साइन-इन पूरा होने से पहले बंद कर दिया गया। आप कभी भी फिर प्रयास कर सकते हैं।',
        isCancelled: true,
        isRetryable: true,
      };
    case 'auth/cancelled-popup-request':
      return {
        code: rawCode,
        userMessage: 'The previous sign-in window was cancelled by a newer request. Please try once more.',
        userMessageHi: 'पिछला साइन-इन अनुरोध नए अनुरोध से रद्द हो गया। कृपया एक बार फिर प्रयास करें।',
        isCancelled: true,
        isRetryable: true,
      };
    case 'auth/unauthorized-domain':
      return {
        code: rawCode,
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
        userMessage: 'Could not reach Google sign-in due to a network issue. Check your connection and try again.',
        userMessageHi: 'नेटवर्क समस्या के कारण Google साइन-इन से संपर्क नहीं हो सका। इंटरनेट जाँचें और फिर प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code: rawCode,
        userMessage: 'An account already exists with this email using a different sign-in method.',
        userMessageHi: 'इस ईमेल के साथ किसी अन्य साइन-इन तरीके से खाता पहले से मौजूद है।',
        isCancelled: false,
        isRetryable: false,
      };
    case 'auth/too-many-requests':
      return {
        code: rawCode,
        userMessage: 'Too many sign-in attempts in a short time. Please wait a moment and try again.',
        userMessageHi: 'कम समय में बहुत अधिक प्रयास हुए हैं। कृपया कुछ क्षण रुककर फिर प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
    case 'auth/user-disabled':
      return {
        code: rawCode,
        userMessage: 'This account has been disabled. Please contact your administrator.',
        userMessageHi: 'यह खाता अक्षम कर दिया गया है। कृपया व्यवस्थापक से संपर्क करें।',
        isCancelled: false,
        isRetryable: false,
      };
    default:
      return {
        code: rawCode || 'auth/unknown',
        userMessage: 'Google sign-in could not be completed. Please try again.',
        userMessageHi: 'Google साइन-इन पूरा नहीं हो सका। कृपया पुनः प्रयास करें।',
        isCancelled: false,
        isRetryable: true,
      };
  }
}

export function isAuthSignInError(error: unknown): error is AuthSignInError {
  return error instanceof AuthSignInError;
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

export async function logoutUser() {
  return signOut(auth);
}

