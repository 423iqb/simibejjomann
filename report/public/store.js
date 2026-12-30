// Firebase에 저장하고 불러오는 부분. 설정은 Firebase가 이 주소에서 알려줌
const V = 'https://www.gstatic.com/firebasejs/12.6.0/';
const [{ initializeApp }, F] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-firestore-lite.js')]);
const fb = initializeApp(await (await fetch('/__/firebase/init.json')).json()), db = F.getFirestore(fb);
let A, auth;
const login = async () => { if (!A) { A = await import(V + 'firebase-auth.js'); auth = A.getAuth(fb); await auth.authStateReady(); } };
const parts = id => F.collection(db, 'reports', id, 'parts');
export const store = {
  async create(r) { const d = F.doc(F.collection(db, 'reports')); await F.setDoc(d, { ...r, at: F.serverTimestamp() }); return d.id; },
  put: (id, n, bytes) => F.setDoc(F.doc(parts(id), String(n)), { d: F.Bytes.fromUint8Array(bytes) }),
  async user() { await login(); return auth.currentUser?.email || ''; },
  async signIn() { await login(); await A.signInWithPopup(auth, new A.GoogleAuthProvider()); },
  async signOut() { await login(); await A.signOut(auth); },
  async list() { const s = await F.getDocs(F.query(F.collection(db, 'reports'), F.orderBy('at', 'desc'), F.limit(200))); return s.docs.map(d => ({ ...d.data(), id: d.id, at: d.data().at.toMillis() })); },
  async get(id, n) { const s = await F.getDoc(F.doc(parts(id), String(n))); return s.exists() ? s.data().d.toUint8Array() : null; },
  // 문의
  ask: r => F.addDoc(F.collection(db, 'asks'), { ...r, at: F.serverTimestamp() }),
  async asks() { const s = await F.getDocs(F.query(F.collection(db, 'asks'), F.orderBy('at', 'desc'), F.limit(200))); return s.docs.map(d => ({ ...d.data(), id: d.id, at: d.data().at.toMillis() })); },
  removeAsk: r => F.deleteDoc(F.doc(db, 'asks', r.id)),
  async remove(r) { // 조각부터 지워야 자리가 빔
    await Promise.all(Array.from({ length: r.parts }, (_, n) => F.deleteDoc(F.doc(parts(r.id), String(n)))));
    await F.deleteDoc(F.doc(db, 'reports', r.id));
  },
};
