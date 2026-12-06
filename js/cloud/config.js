// Firebase project for the cloud saves (console: molecular-medicine-quiz).
// This config is public by design: it only names the project. Who may read or
// write what is decided by firestore.rules (each account only its own save).
export const firebaseConfig = {
  apiKey: 'AIzaSyBXKzS-hrEH73cxatakD4uBTs9yS4MfJ6k',
  authDomain: 'molecular-medicine-quiz.firebaseapp.com',
  projectId: 'molecular-medicine-quiz',
  storageBucket: 'molecular-medicine-quiz.firebasestorage.app',
  messagingSenderId: '623334079384',
  appId: '1:623334079384:web:95ca738d1eb414c202c9ed',
};

// Firebase JS SDK (ES modules from Google's CDN), loaded only once someone
// signs in or this device is linked to an account.
export const SDK = 'https://www.gstatic.com/firebasejs/12.6.0';

// Accounts are username + password. Firebase wants an e-mail address, so the
// username becomes <name>@USER_DOMAIN — a reserved domain (.invalid) that can
// never receive mail. Consequence: a forgotten password can't be reset by
// mail; Marco can set a new one with the Firebase Admin tools.
export const USER_DOMAIN = 'nutzer.neuroquiz.invalid';
export const USERNAME_RE = /^[a-z0-9_-]{3,20}$/;
