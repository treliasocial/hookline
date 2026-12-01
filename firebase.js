/* Firebase login + shared keys for HookLine (loaded as a module). */
const V = '13.3.0';
const cfg = window.HL_FIREBASE || {};
async function boot() {
  if (!cfg.config || !cfg.config.apiKey) { window.HL_FB = { enabled: false }; return; }
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
  ]);
  const app = initializeApp(cfg.config), auth = A.getAuth(app), db = F.getFirestore(app);
  const owner = (cfg.owner || '').toLowerCase();
  const isOwner = u => !!(u && u.email && owner && u.email.toLowerCase() === owner && u.emailVerified);
  window.HL_FB = {
    enabled: true, owner,
    onUser: cb => A.onAuthStateChanged(auth, cb),
    signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signUp: async (e, p) => { const c = await A.createUserWithEmailAndPassword(auth, e, p); try { await A.sendEmailVerification(c.user); } catch {} return c; },
    reset: e => A.sendPasswordResetEmail(auth, e),
    google: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    signOut: () => A.signOut(auth),
    resendVerify: () => auth.currentUser && A.sendEmailVerification(auth.currentUser),
    reload: async () => { await auth.currentUser?.reload(); await auth.currentUser?.getIdToken(true); return auth.currentUser; },
    async profile(u) {
      const ref = F.doc(db, 'users', u.uid);
      let s = await F.getDoc(ref);
      if (!s.exists()) {
        await F.setDoc(ref, { email: u.email || '', name: u.displayName || '', role: isOwner(u) ? 'admin' : 'pending', createdAt: F.serverTimestamp(), lastLogin: F.serverTimestamp() });
        s = await F.getDoc(ref);
      } else {
        F.updateDoc(ref, { lastLogin: F.serverTimestamp() }).catch(() => {});
        if (isOwner(u) && s.data().role !== 'admin') { await F.updateDoc(ref, { role: 'admin' }); s = await F.getDoc(ref); }
      }
      return s.data();
    },
    async keys() { const s = await F.getDoc(F.doc(db, 'settings', 'keys')); return s.exists() ? s.data() : {}; },
    saveKeys: k => F.setDoc(F.doc(db, 'settings', 'keys'), k, { merge: true }),
    async users() { const q = await F.getDocs(F.collection(db, 'users')); return q.docs.map(d => ({ uid: d.id, ...d.data() })); },
    setRole: (uid, role) => F.updateDoc(F.doc(db, 'users', uid), { role })
  };
}
boot().catch(e => { window.HL_FB = { enabled: true, error: e.message || String(e) }; })
  .finally(() => window.dispatchEvent(new Event('hl-fb')));
