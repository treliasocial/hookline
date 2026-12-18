/* HookLine v2 ↔ Firebase: sign-in, profile, saved packs and channel profiles (loaded as a module).
   Plans and usage are never written here: the server owns them. */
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
  const uid = () => auth.currentUser && auth.currentUser.uid;
  const packsCol = () => F.collection(db, 'userdata', uid(), 'packs');
  // Firestore rejects undefined values; drop them before writing.
  const clean = o => JSON.parse(JSON.stringify(o));
  window.HL_FB = {
    enabled: true,
    onUser: cb => A.onAuthStateChanged(auth, cb),
    signIn: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signUp: async (e, p) => { const c = await A.createUserWithEmailAndPassword(auth, e, p); try { await A.sendEmailVerification(c.user); } catch {} return c; },
    reset: e => A.sendPasswordResetEmail(auth, e),
    google: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    signOut: () => A.signOut(auth),
    resendVerify: () => auth.currentUser && A.sendEmailVerification(auth.currentUser),
    reload: async () => { await auth.currentUser?.reload(); await auth.currentUser?.getIdToken(true); return auth.currentUser; },
    token: (force = false) => auth.currentUser ? auth.currentUser.getIdToken(force) : Promise.resolve(null),
    // v2 sign-ups start as "user" on the Free plan. Existing v1 profiles are kept as they are.
    async profile(u) {
      const ref = F.doc(db, 'users', u.uid);
      let s = await F.getDoc(ref);
      const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })();
      if (!s.exists()) {
        const base = { email: u.email || '', name: u.displayName || '', createdAt: F.serverTimestamp(), lastLogin: F.serverTimestamp() };
        // Older published rules only accept "pending" without a time zone; fall back so sign-up still works.
        try { await F.setDoc(ref, { ...base, role: 'user', tz }); } catch { await F.setDoc(ref, { ...base, role: 'pending' }); }
        s = await F.getDoc(ref);
      } else F.updateDoc(ref, { lastLogin: F.serverTimestamp(), tz }).catch(() => F.updateDoc(ref, { lastLogin: F.serverTimestamp() }).catch(() => {}));
      return s.data();
    },
    async keys() { try { const s = await F.getDoc(F.doc(db, 'settings', 'keys')); return s.exists() ? s.data() : {}; } catch { return {}; } },
    saveKeys: k => F.setDoc(F.doc(db, 'settings', 'keys'), k, { merge: true }),
    async users() { const q = await F.getDocs(F.collection(db, 'users')); return q.docs.map(d => ({ uid: d.id, ...d.data() })); },
    setUser: (id, patch) => F.updateDoc(F.doc(db, 'users', id), patch),
    // Saved packs (library + planner)
    async packs() { const q = await F.getDocs(F.query(packsCol(), F.orderBy('at', 'desc'), F.limit(500))); return q.docs.map(d => ({ ...d.data(), id: d.id })); },
    savePack: p => F.setDoc(F.doc(packsCol(), p.id), clean(p)),
    updatePack: (id, patch) => F.setDoc(F.doc(packsCol(), id), clean(patch), { merge: true }),
    deletePack: id => F.deleteDoc(F.doc(packsCol(), id)),
    // Channel profiles and preferences
    async meta() { const s = await F.getDoc(F.doc(db, 'userdata', uid(), 'meta', 'prefs')); return s.exists() ? s.data() : {}; },
    saveMeta: m => F.setDoc(F.doc(db, 'userdata', uid(), 'meta', 'prefs'), clean(m), { merge: true })
  };
}
boot().catch(e => { window.HL_FB = { enabled: true, error: e.message || String(e) }; })
  .finally(() => window.dispatchEvent(new Event('hl-fb')));
