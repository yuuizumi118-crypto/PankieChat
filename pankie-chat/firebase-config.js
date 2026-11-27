// Firebase Configuration for Pankie Chat
// 1. Go to https://console.firebase.google.com/ -> Create a project ("Pankie Chat")
// 2. Enable:
//    - Authentication -> Sign-in method -> Anonymous
//    - Firestore Database -> Create database (Test mode while developing)
// 3. Project Settings -> Your apps -> Web app -> Copy firebaseConfig below.

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBroRql4_WqmLPZ6hj1HgK5gDml3rJwOTc",
  authDomain: "pankiechat-9c508.firebaseapp.com",
  databaseURL: "https://pankiechat-9c508-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "pankiechat-9c508",
  storageBucket: "pankiechat-9c508.firebasestorage.app",
  messagingSenderId: "926111276822",
  appId: "1:926111276822:web:34fc74a2cacbe27e3b7a37"
};

export function isFirebaseConfigured() {
  return Boolean(
    FIREBASE_CONFIG &&
    FIREBASE_CONFIG.apiKey &&
    !FIREBASE_CONFIG.apiKey.startsWith("YOUR_") &&
    FIREBASE_CONFIG.projectId &&
    !FIREBASE_CONFIG.projectId.startsWith("YOUR_")
  );
}
