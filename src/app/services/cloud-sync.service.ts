import { Injectable, signal, WritableSignal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import type { Auth, User } from 'firebase/auth';
import type {
  DocumentReference,
  DocumentSnapshot,
  Firestore,
  Unsubscribe,
} from 'firebase/firestore';
import { FIREBASE_CONFIG } from '../firebase.config';
import { DEFAULT_CARRY_OVER } from '../constants/constants';
import { StorageChange, StoredCountry, StoredPtoDay, StoredYearState } from '../interfaces';
import { StorageService } from './storage.service';

export interface CloudUser {
  name: string;
  email: string;
  photoUrl: string | null;
}

/** A year as the cloud keeps it. updatedAt is the server's time of the last write, for reference. */
interface CloudYear {
  allowance: number;
  taken: StoredPtoDay[];
  carryOver?: boolean;
  updatedAt?: unknown;
}

/** One Firestore document per user: users/{uid}. */
interface CloudDocument {
  country?: { code: string; updatedAt?: unknown };
  years?: Record<string, CloudYear>;
}

/** The parts of a year that matter, without sync bookkeeping. */
function yearData({ allowance, taken, carryOver }: StoredYearState | CloudYear): StoredYearState {
  return { allowance, taken, carryOver: carryOver ?? DEFAULT_CARRY_OVER };
}

function sameYearData(a: StoredYearState | CloudYear, b: StoredYearState | CloudYear): boolean {
  const days = ({ taken }: StoredYearState | CloudYear): string =>
    taken
      .map(({ month, day }: StoredPtoDay) => month * 100 + day)
      .sort((x: number, y: number) => x - y)
      .join();

  return (
    a.allowance === b.allowance &&
    (a.carryOver ?? DEFAULT_CARRY_OVER) === (b.carryOver ?? DEFAULT_CARRY_OVER) &&
    days(a) === days(b)
  );
}

/** A message to show for a Firebase Auth error code, or null when there is nothing to report. */
function authErrorMessage(code: string | undefined): string | null {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null;
    case 'auth/popup-blocked':
      return 'The browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/invalid-email':
      return "That email address doesn't look right.";
    case 'auth/missing-password':
      return 'Enter your password.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Wrong email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Sign in instead.';
    case 'auth/weak-password':
      return 'Use a password of at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'No connection. Check your internet and try again.';
    case 'auth/operation-not-allowed':
      return "This sign-in method isn't enabled in Firebase yet.";
    default:
      return 'Something went wrong. Please try again.';
  }
}

interface FirebaseModules {
  auth: typeof import('firebase/auth');
  firestore: typeof import('firebase/firestore');
}

/**
 * Keeps the browser's localStorage in step with the signed-in user's Firestore document.
 * localStorage stays the app's working copy, so the app works the same signed out or offline.
 * Device clocks are never compared: edits not yet confirmed by the cloud win until they are,
 * and otherwise the cloud's copy is the truth, so conflicts follow the order the server got them.
 */
@Injectable({
  providedIn: 'root',
})
export class CloudSyncService {
  public readonly isAvailable: boolean = FIREBASE_CONFIG !== null;
  public readonly user: WritableSignal<CloudUser | null> = signal<CloudUser | null>(null);
  public readonly isBusy: WritableSignal<boolean> = signal<boolean>(false);
  public readonly error: WritableSignal<string | null> = signal<string | null>(null);
  public readonly notice: WritableSignal<string | null> = signal<string | null>(null);
  /** True while a sign-in, registration or password reset request is in flight. */
  public readonly isSubmitting: WritableSignal<boolean> = signal<boolean>(false);

  private readonly _remoteChanges: Subject<void> = new Subject<void>();

  /** Emits when data from the cloud, or a sign-out, changed what is stored locally. */
  public readonly remoteChanges$: Observable<void> = this._remoteChanges.asObservable();

  private _modules?: FirebaseModules;
  private _auth?: Auth;
  private _firestore?: Firestore;
  private _documentRef?: DocumentReference;
  private _stopListening?: Unsubscribe;

  constructor(private readonly _storageService: StorageService) {}

  public async init(): Promise<void> {
    if (!FIREBASE_CONFIG || this._modules) return;

    const [{ initializeApp }, auth, firestore] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ]);
    const app = initializeApp(FIREBASE_CONFIG);

    this._modules = { auth, firestore };
    this._auth = auth.getAuth(app);
    this._firestore = firestore.initializeFirestore(app, { ignoreUndefinedProperties: true });

    this._storageService.changes$.subscribe((change: StorageChange) => void this._push(change));

    auth.onAuthStateChanged(this._auth, (user: User | null) => void this._onUserChange(user));
  }

  public signInWithGoogle(): Promise<void> {
    return this._runAuth((auth: Auth, { GoogleAuthProvider, signInWithPopup }) =>
      signInWithPopup(auth, new GoogleAuthProvider()),
    );
  }

  public signInWithEmail(email: string, password: string): Promise<void> {
    return this._runAuth((auth: Auth, { signInWithEmailAndPassword }) =>
      signInWithEmailAndPassword(auth, email, password),
    );
  }

  public registerWithEmail(email: string, password: string): Promise<void> {
    return this._runAuth((auth: Auth, { createUserWithEmailAndPassword }) =>
      createUserWithEmailAndPassword(auth, email, password),
    );
  }

  public sendPasswordReset(email: string): Promise<void> {
    return this._runAuth(async (auth: Auth, { sendPasswordResetEmail }) => {
      await sendPasswordResetEmail(auth, email);

      // Firebase does not reveal whether the account exists, so neither does this.
      this.notice.set(`If ${email} has an account, a password reset link is on its way.`);
    });
  }

  public async signOut(): Promise<void> {
    if (!this._auth || !this._modules) return;

    await this._modules.auth.signOut(this._auth);
  }

  private async _runAuth(
    action: (auth: Auth, modules: FirebaseModules['auth']) => Promise<unknown>,
  ): Promise<void> {
    if (!this._auth || !this._modules) return;

    this.error.set(null);
    this.notice.set(null);
    this.isSubmitting.set(true);

    try {
      await action(this._auth, this._modules.auth);
    } catch (error: unknown) {
      const message: string | null = authErrorMessage((error as { code?: string }).code);

      if (message) {
        console.error('Authentication failed', error);
        this.error.set(message);
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  private async _onUserChange(user: User | null): Promise<void> {
    this._stopListening?.();
    this._stopListening = undefined;
    this._documentRef = undefined;

    if (!user) {
      // Signing out leaves nothing behind for the next person on this browser.
      if (this.user()) {
        this._storageService.clearAll();
        this._remoteChanges.next();
      }

      this.user.set(null);

      return;
    }

    const { doc, getDoc, onSnapshot } = this._modules!.firestore;
    const documentRef: DocumentReference = doc(this._firestore!, 'users', user.uid);

    this.isBusy.set(true);
    this.error.set(null);

    try {
      const snapshot: DocumentSnapshot = await getDoc(documentRef);
      const ownsLocalData: boolean = this._storageService.loadSyncedAccount() === user.uid;

      // From here on, edits are sent as they happen, including any made during the merge.
      this._documentRef = documentRef;

      const localChanged: boolean = await this._mergeOnSignIn(
        snapshot.data() as CloudDocument | undefined,
        ownsLocalData,
      );

      this._storageService.saveSyncedAccount(user.uid);
      this.user.set({
        name: user.displayName || user.email || 'Signed in',
        email: user.email ?? '',
        photoUrl: user.photoURL,
      });

      if (localChanged) this._remoteChanges.next();

      // Live updates from the user's other devices. Edits of ours that are still on their way
      // are protected by their pending flag, so every snapshot can be applied.
      this._stopListening = onSnapshot(documentRef, (update: DocumentSnapshot) => {
        if (this._applyCloud(update.data() as CloudDocument | undefined)) {
          this._remoteChanges.next();
        }
      });
    } catch (error: unknown) {
      console.error('Cloud sync failed', error);
      this.error.set('Could not sync with the cloud.');
    } finally {
      this.isBusy.set(false);
    }
  }

  /**
   * First sync after sign-in. Per year (and for the country):
   * - only on this device: it goes up;
   * - changed here for this same account and not saved yet (e.g. offline): it goes up;
   * - otherwise the account's copy wins, including over data this device had before signing in.
   * Returns whether local data changed.
   */
  private async _mergeOnSignIn(
    cloud: CloudDocument | undefined,
    ownsLocalData: boolean,
  ): Promise<boolean> {
    const { serverTimestamp, setDoc } = this._modules!.firestore;
    const upload: CloudDocument = { years: {} };
    let changed: boolean = false;
    const years: Set<number> = new Set<number>([
      ...this._storageService.listStoredYears(),
      ...Object.keys(cloud?.years ?? {}).map(Number),
    ]);

    years.forEach((year: number) => {
      const local: StoredYearState | null = this._storageService.loadStoredYear(year);
      const remote: CloudYear | undefined = cloud?.years?.[year];

      if (local && (!remote || (local.pending && ownsLocalData))) {
        upload.years![year] = { ...yearData(local), updatedAt: serverTimestamp() };
      } else if (remote && (!local || !sameYearData(local, remote))) {
        this._storageService.writeStoredYear(year, yearData(remote));
        changed = true;
      } else if (local?.pending) {
        // Same as the cloud already: nothing left to save.
        this._storageService.writeStoredYear(year, yearData(local));
      }
    });

    const localCountry: StoredCountry | null = this._storageService.loadStoredCountry();

    if (localCountry && (!cloud?.country || (localCountry.pending && ownsLocalData))) {
      upload.country = { code: localCountry.code, updatedAt: serverTimestamp() };
    } else if (cloud?.country && cloud.country.code !== localCountry?.code) {
      this._storageService.writeCountry({ code: cloud.country.code, pending: false });
      changed = true;
    } else if (localCountry?.pending) {
      this._storageService.writeCountry({ code: localCountry.code, pending: false });
    }

    if (Object.keys(upload.years!).length || upload.country) {
      await setDoc(this._documentRef!, upload, { merge: true });
      this._markSaved(upload);
    }

    return changed;
  }

  /**
   * Copies the cloud's data into localStorage, except where this device has edits the cloud has
   * not confirmed yet: those were sent after what this snapshot shows, and the server keeps
   * whichever write reaches it last. Returns whether local data changed.
   */
  private _applyCloud(cloud: CloudDocument | undefined): boolean {
    let changed: boolean = false;

    Object.entries(cloud?.years ?? {}).forEach(([key, remote]: [string, CloudYear]) => {
      const year: number = Number(key);
      const local: StoredYearState | null = this._storageService.loadStoredYear(year);

      if (local?.pending) return;

      if (!local || !sameYearData(local, remote)) {
        this._storageService.writeStoredYear(year, yearData(remote));
        changed = true;
      }
    });

    const localCountry: StoredCountry | null = this._storageService.loadStoredCountry();

    if (cloud?.country && !localCountry?.pending && cloud.country.code !== localCountry?.code) {
      this._storageService.writeCountry({ code: cloud.country.code, pending: false });
      changed = true;
    }

    return changed;
  }

  private async _push(change: StorageChange): Promise<void> {
    if (!this._documentRef || !this._modules) return;

    const { serverTimestamp, setDoc } = this._modules.firestore;
    let update: CloudDocument;

    if (change.kind === 'year') {
      const local: StoredYearState | null = this._storageService.loadStoredYear(change.year);

      if (!local) return;

      update = { years: { [change.year]: { ...yearData(local), updatedAt: serverTimestamp() } } };
    } else {
      const country: StoredCountry | null = this._storageService.loadStoredCountry();

      if (!country) return;

      update = { country: { code: country.code, updatedAt: serverTimestamp() } };
    }

    try {
      await setDoc(this._documentRef, update, { merge: true });

      this._markSaved(update);
      await this._applyLatestFromCache();
    } catch (error: unknown) {
      console.error('Cloud sync failed', error);
      this.error.set('Could not save to the cloud. Your changes are kept on this device.');
    }
  }

  /** Clears the pending flag of what was just saved, unless it was edited again meanwhile. */
  private _markSaved({ years, country }: CloudDocument): void {
    Object.entries(years ?? {}).forEach(([key, saved]: [string, CloudYear]) => {
      const local: StoredYearState | null = this._storageService.loadStoredYear(Number(key));

      if (local?.pending && sameYearData(local, saved)) {
        this._storageService.writeStoredYear(Number(key), yearData(local));
      }
    });

    const localCountry: StoredCountry | null = this._storageService.loadStoredCountry();

    if (country && localCountry?.pending && localCountry.code === country.code) {
      this._storageService.writeCountry({ code: country.code, pending: false });
    }
  }

  /**
   * Another device's change can arrive while ours is still pending, and is skipped then. Once
   * ours is confirmed, the cached document holds the server's latest state: apply it.
   */
  private async _applyLatestFromCache(): Promise<void> {
    if (!this._documentRef || !this._modules) return;

    try {
      const cached: DocumentSnapshot = await this._modules.firestore.getDocFromCache(
        this._documentRef,
      );

      if (this._applyCloud(cached.data() as CloudDocument | undefined)) {
        this._remoteChanges.next();
      }
    } catch {
      // Not cached: the live listener delivers the latest state instead.
    }
  }
}
