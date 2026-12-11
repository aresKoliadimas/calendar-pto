import type { FirebaseOptions } from 'firebase/app';

/**
 * The Firebase web app config, from Firebase console → Project settings → Your apps.
 * These values only identify the project and are safe to commit: firestore.rules is what
 * keeps each user's data private. Leave it null to run without cloud sync.
 */
export const FIREBASE_CONFIG: FirebaseOptions | null = null;
