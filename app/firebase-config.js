// Firebase web config: the app's own project, practice-app-503d7 (separate from drumhof.com and Drumsheet).
// Public by design: every Firebase web app ships it. The Firestore rules (firestore.rules) decide who may read or write.
export const firebaseConfig = {
  apiKey: "AIzaSyC-mvZX-T9acf5BYKBWCynijWOK9gkcqws",
  authDomain: "practice-app-503d7.firebaseapp.com",
  projectId: "practice-app-503d7",
  storageBucket: "practice-app-503d7.firebasestorage.app",
  messagingSenderId: "692430198464",
  appId: "1:692430198464:web:e7304626a3379a30bdbf25"
};

// Google Calendar syncing (core/calendar.js) with any Google account, also one that isn't the Practime sign-in (e.g. a
// school account): the OAuth "Web client ID" of this project (Firebase console → Authentication → Sign-in method →
// Google → Web SDK configuration), with https://practime.app under its Authorized JavaScript origins in Google Cloud
// → APIs & Services → Credentials. Public by design, like the config above. Empty: syncing only works for teachers
// who sign in to Practime with Google, with that same account.
export const googleClientId = "692430198464-krj5tfrbv07al6slm6vbcbd6fjtvbjqm.apps.googleusercontent.com";
