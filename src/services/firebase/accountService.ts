import { doc, getDoc, getDocFromServer, setDoc } from 'firebase/firestore';
import { LOGIN_ERROR_EVENT, LOGIN_ERROR_KEY, LOGIN_MODE_KEY, LOGIN_ROLE_KEY, type LoginMode } from '../../features/auth/constants';
import type { User, UserRole } from '../../types';
import { auth, db } from './client';

export class AdminAccessDeniedError extends Error {
  constructor() {
    super('Admin access denied');
    this.name = 'AdminAccessDeniedError';
  }
}

export class AccountLookupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountLookupError';
  }
}

function setLoginError(message: string) {
  localStorage.setItem(LOGIN_ERROR_KEY, message);
  window.dispatchEvent(new Event(LOGIN_ERROR_EVENT));
}

export async function resolveUser(firebaseUser: NonNullable<typeof auth.currentUser>): Promise<User> {
  const requestedRole = (localStorage.getItem(LOGIN_ROLE_KEY) as UserRole | null) || 'INSPECTOR';
  const loginMode = (localStorage.getItem(LOGIN_MODE_KEY) as LoginMode | null) || 'SIGN_IN';
  const userRef = doc(db, 'users', firebaseUser.uid);
  const staging = auth.app?.options.projectId === 'texinspect-staging';
  let snapshot;
  try {
    snapshot = await (staging ? getDocFromServer(userRef) : getDoc(userRef));
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (typeof window !== 'undefined' && window.location?.hostname === 'localhost') {
      console.warn('Firestore account lookup failed', { code });
    }
    const message = code === 'permission-denied'
      ? 'Could not verify this account because Firestore access was denied. Contact an administrator.'
      : 'Could not verify this account because the service is temporarily unavailable. Check your connection and try again.';
    setLoginError(message);
    // End the failed authentication session so retrying the same Google account
    // triggers a fresh account lookup.
    await auth.signOut();
    throw new AccountLookupError(message);
  }
  const existingUser = snapshot.exists() ? (snapshot.data() as User) : null;

  if (staging && (!existingUser || existingUser.active !== true || existingUser.id !== firebaseUser.uid ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(existingUser.factoryId) ||
    !['INSPECTOR', 'MANAGER', 'ADMIN'].includes(existingUser.role))) {
    setLoginError('This staging account needs an active profile and factory assignment. Contact your administrator.');
    await auth.signOut();
    throw new AdminAccessDeniedError();
  }

  if (!existingUser && loginMode === 'SIGN_IN') {
    setLoginError('No account found for this Google login. If you already have an account, select the same Google email you used to register. If the issue persists, contact an administrator.');
    await auth.signOut();
    throw new AdminAccessDeniedError();
  }

  if (requestedRole === 'ADMIN' && existingUser?.role !== 'ADMIN') {
    setLoginError('This account is not listed as an admin in Firebase.');
    localStorage.setItem(LOGIN_ROLE_KEY, 'INSPECTOR');
    await auth.signOut();
    throw new AdminAccessDeniedError();
  }

  const role: UserRole = existingUser?.role === 'ADMIN' && requestedRole === 'ADMIN'
    ? 'ADMIN'
    : staging && existingUser?.role === 'MANAGER' ? 'MANAGER' : 'INSPECTOR';

  const user: User = {
    id: firebaseUser.uid,
    name: existingUser?.name || firebaseUser.displayName || 'Inspector',
    role,
    factoryId: existingUser?.factoryId || 'factory-1'
  };

  if (!existingUser) {
    await setDoc(userRef, {
      ...user,
      role: 'INSPECTOR',
      email: firebaseUser.email || '',
      photoURL: firebaseUser.photoURL || '',
      createdAt: new Date().toISOString(),
    });
  }

  localStorage.setItem(LOGIN_ROLE_KEY, role);
  localStorage.setItem(LOGIN_MODE_KEY, 'SIGN_IN');
  return user;
}

