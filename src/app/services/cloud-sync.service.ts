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
import { StorageChange, StoredCountry, StoredYearState } from '../interfaces';
import { StorageService } from './storage.service';

export interface CloudUser {
  name: string;
  email: string;
  photoUrl: string | null;
}

/** One Firestore document per user: users/{uid}. */
interface CloudDocument {
  country?: StoredCountry;
  years?: Record<string, StoredYearState>;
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
 * For each year (and the country) the copy with the newer `updatedAt` wins.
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

      // Merge: the newer side wins per year; anything newer locally goes up.
      const localChanged: boolean = this._applyCloud(snapshot.data() as CloudDocument | undefined);
      await this._uploadNewer(documentRef, snapshot.data() as CloudDocument | undefined);

      this._documentRef = documentRef;
      this.user.set({
        name: user.displayName || user.email || 'Signed in',
        email: user.email ?? '',
        photoUrl: user.photoURL,
      });

      if (localChanged) this._remoteChanges.next();

      // Live updates from the user's other devices. Our own writes echo back first as
      // pending; they are skipped, and the updatedAt check ignores anything not newer.
      this._stopListening = onSnapshot(documentRef, (update: DocumentSnapshot) => {
        if (update.metadata.hasPendingWrites) return;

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

  /** Copies anything newer in the cloud into localStorage. Returns whether something changed. */
  private _applyCloud(cloud: CloudDocument | undefined): boolean {
    let changed: boolean = false;

    Object.entries(cloud?.years ?? {}).forEach(([year, remote]: [string, StoredYearState]) => {
      const local: StoredYearState | null = this._storageService.loadStoredYear(Number(year));

      if (!local || (remote.updatedAt ?? 0) > (local.updatedAt ?? 0)) {
        this._storageService.writeStoredYear(Number(year), remote);
        changed = true;
      }
    });

    const localCountry: StoredCountry | null = this._storageService.loadStoredCountry();

    if (cloud?.country && (!localCountry || cloud.country.updatedAt > localCountry.updatedAt)) {
      this._storageService.writeCountry(cloud.country);
      changed = true;
    }

    return changed;
  }

  /** Uploads whatever is newer locally than in the cloud (all of it for a new account). */
  private async _uploadNewer(
    documentRef: DocumentReference,
    cloud: CloudDocument | undefined,
  ): Promise<void> {
    const upload: CloudDocument = { years: {} };

    this._storageService.listStoredYears().forEach((year: number) => {
      const local: StoredYearState | null = this._storageService.loadStoredYear(year);
      const remote: StoredYearState | undefined = cloud?.years?.[year];

      if (local && (!remote || (local.updatedAt ?? 0) > (remote.updatedAt ?? 0))) {
        upload.years![year] = local;
      }
    });

    const localCountry: StoredCountry | null = this._storageService.loadStoredCountry();

    if (localCountry && (!cloud?.country || localCountry.updatedAt > cloud.country.updatedAt)) {
      upload.country = localCountry;
    }

    if (Object.keys(upload.years!).length || upload.country) {
      await this._modules!.firestore.setDoc(documentRef, upload, { merge: true });
    }
  }

  private async _push(change: StorageChange): Promise<void> {
    if (!this._documentRef || !this._modules) return;

    const update: CloudDocument =
      change.kind === 'year'
        ? { years: { [change.year]: this._storageService.loadStoredYear(change.year)! } }
        : { country: this._storageService.loadStoredCountry()! };

    try {
      await this._modules.firestore.setDoc(this._documentRef, update, { merge: true });
    } catch (error: unknown) {
      console.error('Cloud sync failed', error);
      this.error.set('Could not save to the cloud. Your changes are kept on this device.');
    }
  }
}
