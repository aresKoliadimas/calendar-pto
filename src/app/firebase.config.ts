import type { FirebaseOptions } from 'firebase/app';

/**
 * The Firebase web app config, from Firebase console → Project settings → Your apps.
 * These values only identify the project and are safe to commit: firestore.rules is what
 * keeps each user's data private. Leave it null to run without cloud sync.
 */
export const FIREBASE_CONFIG: FirebaseOptions | null = {
  apiKey: 'AIzaSyD1otbzgnm_J02TYsDxX480bDM_7IauDW4',
  authDomain: 'calendar-pto-ac427.firebaseapp.com',
  projectId: 'calendar-pto-ac427',
  storageBucket: 'calendar-pto-ac427.firebasestorage.app',
  messagingSenderId: '842096236970',
  appId: '1:842096236970:web:7b40adeb85c075581833d3',
};
