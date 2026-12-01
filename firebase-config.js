/* HookLine ↔ Firebase. These values are public by design (Firebase web config is not a secret).
   Your data is protected by the Firestore security rules in firestore.rules, not by hiding this file. */
window.HL_FIREBASE = {
  owner: '',      // owner/admin email
  config: null    // paste the firebaseConfig object from Firebase console → Project settings → Your apps
};
