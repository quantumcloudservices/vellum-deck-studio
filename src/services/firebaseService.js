// Zero-cost Firebase Spark Tier adapter for Vellum Deck Studio.
// Supports Google Sign-In, Email/Password auth, and per-user Cloud Firestore vault sync.
// Gracefully falls back to local device accounts when no Firebase config is supplied.

const CONFIG_KEY = 'sigil_firebase_config_v1';

let appPromise = null;

function readEnvConfig() {
  try {
    const env = import.meta.env || {};
    if (env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID) {
      return {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${env.VITE_FIREBASE_PROJECT_ID}.firebasestorage.app`,
        messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
        appId: env.VITE_FIREBASE_APP_ID || '',
      };
    }
  } catch {
    // ignore outside Vite
  }
  return null;
}

export function getFirebaseConfig() {
  const fromEnv = readEnvConfig();
  if (fromEnv) return fromEnv;
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.apiKey && parsed?.projectId) return parsed;
  } catch {
    // ignore
  }
  return null;
}

export function saveFirebaseConfig(configObj) {
  if (!configObj || typeof configObj !== 'object' || !configObj.apiKey || !configObj.projectId) {
    throw new Error('Firebase config requires at least apiKey and projectId.');
  }
  const clean = {
    apiKey: String(configObj.apiKey).trim(),
    authDomain: String(configObj.authDomain || `${configObj.projectId}.firebaseapp.com`).trim(),
    projectId: String(configObj.projectId).trim(),
    storageBucket: String(configObj.storageBucket || '').trim(),
    messagingSenderId: String(configObj.messagingSenderId || '').trim(),
    appId: String(configObj.appId || '').trim(),
  };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(clean));
  appPromise = null;
  return clean;
}

export function clearFirebaseConfig() {
  try {
    localStorage.removeItem(CONFIG_KEY);
  } catch {
    // ignore
  }
  appPromise = null;
}

export function isFirebaseEnvConfigured() {
  return Boolean(readEnvConfig());
}

export function isFirebaseConfigured() {
  return Boolean(getFirebaseConfig());
}

function formatAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'This sign-in provider needs to be enabled in Firebase Console → Authentication → Sign-in method.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This hostname is not in Firebase Authorized Domains yet. Add it in Firebase Console → Authentication → Settings.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the Google popup — redirecting to sign in.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in window was closed before completing.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'That email already has an account — switch to Sign In.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak — use at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts — wait a moment and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error — check your connection and try again.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'For security, please sign out and sign back in before completing this action.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password.';
  }
  return err?.message || 'Firebase authentication failed.';
}

function mapFirebaseUser(user) {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email?.split('@')[0] || 'Planeswalker',
    photoURL: user.photoURL || null,
    emailVerified: Boolean(user.emailVerified),
    providerIds: (user.providerData || []).map((p) => p.providerId),
    creationTime: user.metadata?.creationTime || null,
  };
}

export async function getFirebaseClients() {
  const cfg = getFirebaseConfig();
  if (!cfg) throw new Error('Firebase is not configured yet.');
  if (!appPromise) {
    appPromise = (async () => {
      const [{ initializeApp, getApps }, { getAuth }, { getFirestore }] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);
      const existing = getApps().find((a) => a.name === 'sigil-cloud');
      const app = existing || initializeApp(cfg, 'sigil-cloud');
      // Optional zero-cost Firebase App Check (reCAPTCHA v3) when site key is supplied
      try {
        const siteKey = import.meta.env?.VITE_FIREBASE_APPCHECK_SITE_KEY || '';
        if (siteKey && typeof window !== 'undefined') {
          const { initializeAppCheck, ReCaptchaV3Provider } = await import('firebase/app-check');
          initializeAppCheck(app, {
            provider: new ReCaptchaV3Provider(siteKey),
            isTokenAutoRefreshEnabled: true,
          });
        }
      } catch {
        // non-fatal if App Check isn't enabled yet
      }
      return { app, auth: getAuth(app), db: getFirestore(app) };
    })();
  }
  return appPromise;
}

export async function subscribeFirebaseAuth(onUser) {
  if (!isFirebaseConfigured()) {
    onUser(null);
    return () => {};
  }
  const { auth } = await getFirebaseClients();
  const { onAuthStateChanged } = await import('firebase/auth');
  return onAuthStateChanged(auth, (user) => {
    onUser(mapFirebaseUser(user));
  });
}

export async function completeGoogleRedirectFirebase() {
  if (!isFirebaseConfigured()) return null;
  try {
    const { auth } = await getFirebaseClients();
    const { getRedirectResult } = await import('firebase/auth');
    const res = await getRedirectResult(auth);
    return res?.user ? mapFirebaseUser(res.user) : null;
  } catch {
    return null;
  }
}

export async function signInWithGoogleFirebase() {
  const { auth } = await getFirebaseClients();
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    return mapFirebaseUser(cred.user);
  } catch (err) {
    if (err?.code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw new Error(formatAuthError(err));
  }
}

export async function signInWithEmailFirebase(email, password, createNew = false, displayName = '') {
  const { auth } = await getFirebaseClients();
  const {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    updateProfile,
    sendEmailVerification,
  } = await import('firebase/auth');
  try {
    const cred = createNew
      ? await createUserWithEmailAndPassword(auth, email, password)
      : await signInWithEmailAndPassword(auth, email, password);
    if (createNew && cred.user) {
      const cleanName = String(displayName || '').trim();
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName });
      }
      sendEmailVerification(cred.user).catch(() => {});
    }
    return mapFirebaseUser(cred.user);
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function sendPasswordResetFirebase(email) {
  const { auth } = await getFirebaseClients();
  const { sendPasswordResetEmail } = await import('firebase/auth');
  try {
    await sendPasswordResetEmail(auth, String(email || '').trim());
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function resendVerificationEmailFirebase() {
  const { auth } = await getFirebaseClients();
  if (!auth.currentUser) throw new Error('Sign in first to verify your email.');
  const { sendEmailVerification } = await import('firebase/auth');
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (err) {
    throw new Error(formatAuthError(err));
  }
}

export async function updateCloudProfileFirebase({ displayName }) {
  const { auth } = await getFirebaseClients();
  if (!auth.currentUser) throw new Error('Not signed in.');
  const cleanName = String(displayName || '').trim();
  if (!cleanName) throw new Error('Display name cannot be empty.');
  const { updateProfile } = await import('firebase/auth');
  await updateProfile(auth.currentUser, { displayName: cleanName });
  return mapFirebaseUser(auth.currentUser);
}

export async function signOutFirebase() {
  if (!isFirebaseConfigured()) return;
  const { auth } = await getFirebaseClients();
  const { signOut } = await import('firebase/auth');
  await signOut(auth);
}

export async function pushVaultToFirestore(uid, payload) {
  const { db } = await getFirebaseClients();
  const { doc, setDoc } = await import('firebase/firestore');
  const ref = doc(db, 'users', uid, 'vaults', 'default');
  // Exclude bulky Scryfall catalog cache so docs stay tiny & well under Firestore's 1 MB limit.
  // Artwork & metadata re-hydrate cleanly from Scryfall API + IndexedDB cache.
  const { customCatalog: _omitCatalog, ...compact } = payload || {};
  void _omitCatalog;
  const updatedAt = new Date().toISOString();
  const body = {
    ...compact,
    updatedAt,
  };
  const byteSize = new TextEncoder().encode(JSON.stringify(body)).length;
  if (byteSize > 900_000) {
    throw new Error('Your cloud vault is approaching Firestore’s 1 MB free-tier document limit. Export a JSON backup or trim old entries.');
  }
  await setDoc(ref, body, { merge: true });
  return updatedAt;
}

export async function pullVaultFromFirestore(uid) {
  const { db } = await getFirebaseClients();
  const { doc, getDoc } = await import('firebase/firestore');
  const ref = doc(db, 'users', uid, 'vaults', 'default');
  const snap = await getDoc(ref);
  return snap.exists() ? snap.data() : null;
}

export async function deleteCloudAccountAndVault() {
  const { auth, db } = await getFirebaseClients();
  const user = auth.currentUser;
  if (!user) throw new Error('No cloud user signed in.');
  const [{ doc, getDoc, setDoc, deleteDoc }, { deleteUser }] = await Promise.all([
    import('firebase/firestore'),
    import('firebase/auth'),
  ]);
  // Snapshot vault & social docs first so auth/requires-recent-login never causes permanent data loss!
  const vaultRef = doc(db, 'users', user.uid, 'vaults', 'default');
  const profileRef = doc(db, 'publicProfiles', user.uid);
  const binderRef = doc(db, 'tradeBinders', user.uid);
  let vaultBackup = null;
  let profileBackup = null;
  let binderBackup = null;
  let handleRef = null;
  let handleBackup = null;
  let codeRef = null;
  let codeBackup = null;
  let emailRef = null;
  let emailBackup = null;
  try {
    const [vs, ps, bs] = await Promise.all([
      getDoc(vaultRef).catch(() => null),
      getDoc(profileRef).catch(() => null),
      getDoc(binderRef).catch(() => null),
    ]);
    if (vs?.exists()) vaultBackup = vs.data();
    if (ps?.exists()) {
      profileBackup = ps.data();
      if (profileBackup?.handle) {
        handleRef = doc(db, 'handles', profileBackup.handle);
        const hs = await getDoc(handleRef).catch(() => null);
        if (hs?.exists()) handleBackup = hs.data();
      }
      if (profileBackup?.friendCode) {
        codeRef = doc(db, 'friendCodes', profileBackup.friendCode);
        const cs = await getDoc(codeRef).catch(() => null);
        if (cs?.exists()) codeBackup = cs.data();
      }
    }
    if (bs?.exists()) binderBackup = bs.data();
    if (user.email) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(user.email).trim().toLowerCase()));
      const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      emailRef = doc(db, 'emailLookups', hash);
      const es = await getDoc(emailRef).catch(() => null);
      if (es?.exists()) emailBackup = es.data();
    }
  } catch {
    // non-fatal snapshot read
  }

  // Delete Firestore docs while still authenticated
  await Promise.all([
    vaultBackup ? deleteDoc(vaultRef).catch(() => {}) : Promise.resolve(),
    profileBackup ? deleteDoc(profileRef).catch(() => {}) : Promise.resolve(),
    binderBackup ? deleteDoc(binderRef).catch(() => {}) : Promise.resolve(),
    handleBackup && handleRef ? deleteDoc(handleRef).catch(() => {}) : Promise.resolve(),
    codeBackup && codeRef ? deleteDoc(codeRef).catch(() => {}) : Promise.resolve(),
    emailBackup && emailRef ? deleteDoc(emailRef).catch(() => {}) : Promise.resolve(),
  ]);

  try {
    await deleteUser(user);
  } catch (err) {
    // Roll back deleted Firestore docs so the user never loses data on requires-recent-login!
    await Promise.all([
      vaultBackup ? setDoc(vaultRef, vaultBackup).catch(() => {}) : Promise.resolve(),
      profileBackup ? setDoc(profileRef, profileBackup).catch(() => {}) : Promise.resolve(),
      binderBackup ? setDoc(binderRef, binderBackup).catch(() => {}) : Promise.resolve(),
      handleBackup && handleRef ? setDoc(handleRef, handleBackup).catch(() => {}) : Promise.resolve(),
      codeBackup && codeRef ? setDoc(codeRef, codeBackup).catch(() => {}) : Promise.resolve(),
      emailBackup && emailRef ? setDoc(emailRef, emailBackup).catch(() => {}) : Promise.resolve(),
    ]);
    if (err?.code === 'auth/requires-recent-login') {
      throw new Error('For security, please sign out and sign back in before deleting your account.');
    }
    throw new Error(formatAuthError(err));
  }
}
