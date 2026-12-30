import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function getAuthErrorMessage(error: unknown, providerName?: string): {
  message: string;
  configHint?: string;
  consoleUrl?: string;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code)
      : '';
  const projectId = firebaseConfig.projectId;
  const providersUrl = projectId
    ? `https://console.firebase.google.com/project/${projectId}/authentication/providers`
    : undefined;

  switch (code) {
    case 'auth/popup-closed-by-user':
      return { message: 'Sign-in window was closed before finishing. Please try again.' };
    case 'auth/cancelled-popup-request':
      return { message: 'Another sign-in window is already open.' };
    case 'auth/popup-blocked':
      return { message: 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.' };
    case 'auth/operation-not-allowed':
      if (providerName === 'Email/Password') {
        return {
          message: 'Email/Password sign-in is not turned on yet for this project.',
          configHint:
            'Open Firebase Console → Authentication → Sign-in method, select Email/Password, switch Enable on, and click Save. No app credentials are needed. Or use Continue with Google above to sign in immediately.',
          consoleUrl: providersUrl,
        };
      }
      return {
        message: `${providerName || 'This sign-in method'} is not turned on yet for this project.`,
        configHint: `Open Firebase Console → Authentication → Sign-in method, turn on ${providerName || 'the provider'}, and add its app ID and secret. Or use Continue with Google above to sign in immediately.`,
        consoleUrl: providersUrl,
      };
    case 'auth/unauthorized-domain':
      return {
        message: 'This domain is not yet authorized for sign-in.',
        configHint:
          'Add this app URL domain in Firebase Console → Authentication → Settings → Authorized domains.',
        consoleUrl: projectId
          ? `https://console.firebase.google.com/project/${projectId}/authentication/settings`
          : undefined,
      };
    case 'auth/invalid-email':
      return { message: 'Please enter a valid email address.' };
    case 'auth/user-disabled':
      return { message: 'This account has been disabled.' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'Email or password did not match an account. Please double-check and try again.' };
    case 'auth/email-already-in-use':
      return { message: 'An account with this email already exists. Try signing in instead.' };
    case 'auth/weak-password':
      return { message: 'Please choose a password with at least 6 characters.' };
    case 'auth/too-many-requests':
      return { message: 'Too many attempts. Please wait a minute before trying again.' };
    case 'auth/account-exists-with-different-credential':
      return {
        message:
          'An account already exists using the same email with a different sign-in method. Sign in with the method you used previously.',
      };
    case 'auth/network-request-failed':
      return { message: 'Network error while connecting to sign-in. Check your connection and try again.' };
    default:
      return {
        message:
          error instanceof Error && error.message
            ? error.message
            : 'Unable to sign in right now. Please try again.',
      };
  }
}
