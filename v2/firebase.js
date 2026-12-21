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
  // Several accounts can stay signed in on one browser, each in its own Firebase app ("slot") with its own
  // saved session. The list of accounts used here lives in localStorage; switching picks a slot and reloads.
  const ACCTS = 'hl_accounts', ACTIVE = 'hl_active';
  const readA = () => { try { return JSON.parse(localStorage.getItem(ACCTS) || '[]'); } catch { return []; } };
  const writeA = l => { try { localStorage.setItem(ACCTS, JSON.stringify(l.slice(0, 8))); } catch {} };
  const setActive = sl => { try { localStorage.setItem(ACTIVE, sl); } catch {} };
  let slot = 'default'; try { slot = localStorage.getItem(ACTIVE) || 'default'; } catch {}
  const appFor = sl => sl === 'default' ? initializeApp(cfg.config) : initializeApp(cfg.config, sl);
  const app = appFor(slot), auth = A.getAuth(app), db = F.getFirestore(app);
  const hintFor = () => (readA().find(a => a.slot === slot) || {}).email || '';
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
    // Google always shows its account chooser, so a second HookLine account can use a different Google login.
    google: () => { const g = new A.GoogleAuthProvider(), hint = hintFor(); g.setCustomParameters(hint ? { prompt: 'select_account', login_hint: hint } : { prompt: 'select_account' }); return A.signInWithPopup(auth, g); },
    signOut: async () => { const id = uid(); writeA(readA().map(a => a.uid === id ? { ...a, out: true } : a)); await A.signOut(auth); },
    slot, hint: hintFor,
    accounts: () => readA(),
    remember(u) {
      const google = (u.providerData || []).some(x => x.providerId === 'google.com');
      const rest = readA().filter(a => a.uid !== u.uid && !(a.slot === slot));
      writeA([{ uid: u.uid, email: u.email || '', name: u.displayName || '', photo: u.photoURL || '', google, slot, at: Date.now(), out: false }, ...rest]);
    },
    // Point the next page load at another account's slot (or a fresh slot to add an account).
    switchTo(id) { const a = readA().find(x => x.uid === id); if (!a) return null; setActive(a.slot); return a; },
    addAccount() { const used = new Set(readA().map(a => a.slot)); let sl = ''; do { sl = 'a' + Math.random().toString(36).slice(2, 8); } while (used.has(sl)); setActive(sl); return sl; },
    async forget(id) {
      const a = readA().find(x => x.uid === id); if (!a) return;
      if (a.slot === slot) await A.signOut(auth); else { try { await A.signOut(A.getAuth(appFor(a.slot))); } catch {} }
      writeA(readA().filter(x => x.uid !== id));
    },
    async signOutAll() {
      for (const a of readA()) { try { await A.signOut(a.slot === slot ? auth : A.getAuth(appFor(a.slot))); } catch {} }
      writeA([]); setActive('default'); try { await A.signOut(auth); } catch {}
    },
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
