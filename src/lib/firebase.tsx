import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

export interface CloudCreationRecord {
  id: string;
  userId: string;
  kind: 'image' | 'music' | 'video' | 'research' | 'decision' | 'document' | 'world';
  title: string;
  prompt?: string;
  model: string;
  summary?: string;
}

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  cloudCreations: CloudCreationRecord[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  saveCreationToCloud: (
    input: Omit<CloudCreationRecord, 'id' | 'userId'> & { id?: string },
  ) => Promise<void>;
  syncThemeToCloud: (theme: string) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

async function ensureUserDocs(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeFirestoreId(user.uid);
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'JARVIS User').slice(
      0,
      80,
    );
    const photoUrl = (user.photoURL || '').slice(0, 512);

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName,
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoUrl) payload.photoUrl = photoUrl;
      await setDoc(userRef, payload);
    } else {
      const patch: Record<string, unknown> = {
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (photoUrl) patch.photoUrl = photoUrl;
      await updateDoc(userRef, patch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  if (user.email) {
    const privatePath = `users/${uid}/private/profile`;
    const privRef = doc(db, 'users', uid, 'private', 'profile');
    try {
      const privSnap = await getDoc(privRef);
      const cleanEmail = user.email.slice(0, 254);
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid,
          email: cleanEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privRef, {
          email: cleanEmail,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, privatePath);
    }
  }
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudCreations, setCloudCreations] = useState<CloudCreationRecord[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        void ensureUserDocs(nextUser).catch((e) => {
          console.error('Workspace profile sync error:', e);
        });
      } else {
        setCloudCreations([]);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setCloudCreations([]);
      return;
    }

    const uid = sanitizeFirestoreId(user.uid);
    const path = `users/${uid}/creations`;
    const q = query(
      collection(db, 'users', uid, 'creations'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(25),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: CloudCreationRecord[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          items.push({
            id: String(d.id || docSnap.id),
            userId: String(d.userId || uid),
            kind: (d.kind as CloudCreationRecord['kind']) || 'research',
            title: String(d.title || 'Untitled'),
            prompt: typeof d.prompt === 'string' ? d.prompt : undefined,
            model: String(d.model || 'gemini-4-hydrogen'),
            summary: typeof d.summary === 'string' ? d.summary : undefined,
          });
        });
        setCloudCreations(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch {
          // keep UI resilient while error is logged cleanly
        }
      },
    );

    return () => unsub();
  }, [authReady, user]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const saveCreationToCloud: FirebaseContextValue['saveCreationToCloud'] = async (input) => {
    if (!user || !user.emailVerified) return;
    const uid = sanitizeFirestoreId(user.uid);
    const id = sanitizeFirestoreId(input.id || `${input.kind}_${Date.now()}`);
    const path = `users/${uid}/creations/${id}`;
    try {
      await ensureUserDocs(user);
      const ref = doc(db, 'users', uid, 'creations', id);
      const snap = await getDoc(ref);
      const cleanTitle =
        (input.title || 'Studio Creation').trim().slice(0, 140) || 'Studio Creation';
      const cleanModel = (input.model || 'gemini-4-hydrogen').trim().slice(0, 100);
      const cleanPrompt = input.prompt?.trim().slice(0, 2000);
      const cleanSummary = input.summary?.trim().slice(0, 4000);

      if (!snap.exists()) {
        const payload: Record<string, unknown> = {
          id,
          userId: uid,
          kind: input.kind,
          title: cleanTitle,
          model: cleanModel,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanPrompt) payload.prompt = cleanPrompt;
        if (cleanSummary) payload.summary = cleanSummary;
        await setDoc(ref, payload);
      } else {
        const patch: Record<string, unknown> = {
          title: cleanTitle,
          updatedAt: serverTimestamp(),
        };
        if (cleanSummary) patch.summary = cleanSummary;
        await updateDoc(ref, patch);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const syncThemeToCloud = async (theme: string) => {
    if (!user || !user.emailVerified) return;
    const uid = sanitizeFirestoreId(user.uid);
    const path = `users/${uid}`;
    try {
      const ref = doc(db, 'users', uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          preferredTheme: theme.slice(0, 32),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        cloudCreations,
        signInWithGoogle,
        signOutUser,
        saveCreationToCloud,
        syncThemeToCloud,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}

export async function listUserCloudMemories(uidRaw: string): Promise<Record<string, unknown>[]> {
  const uid = sanitizeFirestoreId(uidRaw);
  const path = `users/${uid}/memories`;
  try {
    const q = query(
      collection(db, 'users', uid, 'memories'),
      where('userId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
