// Who is playing. On the game's Claude page that is the Claude account the player already uses. Elsewhere, when firebase-config.js names a
// Firebase project, players sign in with Google or with an email address and a password. Without either there are no accounts, and a game
// is saved in the browser only.
const $ = id => document.getElementById(id);
// kind: 'none', 'claude' or 'firebase'. ready: it is known whether someone is signed in. user: their email address. failed: sign-in could not load.
export const sign = { kind: 'none', ready: false, user: '', failed: false };
let F = null, auth = null, store = null, on = null, busy = false, fresh = false;

// ---- the two kinds of account ----------------------------------------------------------------------------------------------------------
async function claudeSpot(claude) {
  const [user, db] = await Promise.all([claude.use('user'), claude.use('db')]); if (!user || !db) return null; const id = await user.id(); if (!id) return null;
  const [me, ...may] = await Promise.all([user.me(), user.isOwner(), user.canEdit(), user.can('data.write')]); return { id, name: me?.name || '', may: may.includes(true), doc: db.doc(`data/users/${id}/save`) };
}
// Firestore's names for what went wrong, in save.js's words: refused for good, or worth trying again.
const wrong = e => ({ code: ['permission-denied', 'unauthenticated', 'not-found', 'failed-precondition', 'invalid-argument'].includes(e?.code) ? 'not_granted' : e?.code === 'resource-exhausted' ? 'resource_exhausted' : 'unavailable' });
function firebaseSpot(u) {
  const ref = F.doc(store, 'saves', u.uid);
  return { id: u.uid, name: u.email || u.displayName || '', may: true, doc: { set: b => F.setDoc(ref, b).catch(e => { throw wrong(e); }), onSnapshot: (next, err) => F.onSnapshot(ref, { includeMetadataChanges: true }, s => next({ exists: s.exists(), data: () => s.data(), metadata: s.metadata }), e => err(wrong(e))) } };
}

// h.enter(spot): someone is signed in, and spot (a promise) is where their game is kept. h.leave(): nobody is. h.change(): something in sign is different.
// h.done(): the player has just signed in with the sheet.
export async function begin(h) {
  on = h; if (window.claude?.use) { sign.kind = 'claude'; return on.enter(claudeSpot(window.claude)); }
  let conf = null; try { conf = (await import('./firebase-config.js')).default; } catch { /* a copy without sign-in */ } if (!conf?.apiKey) return;
  sign.kind = 'firebase'; bind(); on.change();
  try {
    F = await import('../lib/firebase.js'); const app = F.initializeApp(conf); store = F.getFirestore(app);
    auth = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence], popupRedirectResolver: F.browserPopupRedirectResolver });
    F.onAuthStateChanged(auth, u => { sign.ready = true; sign.user = u ? u.email || u.displayName || 'your account' : ''; if (u) on.enter(Promise.resolve(firebaseSpot(u))); else on.leave(); on.change(); });
  } catch (e) { console.error(e); sign.failed = true; on.change(); }
}
export const leave = () => (auth ? F.signOut(auth) : Promise.resolve());

// ---- the sign-in sheet --------------------------------------------------------------------------------------------------------------------
const SAY = {
  'auth/invalid-credential': 'That email and password don’t match. Check them, or tap Forgot password.', 'auth/email-already-in-use': 'That email already has an account. Sign in instead, or use Google if that is how you joined.', 'auth/weak-password': 'Use a password of at least 6 characters.', 'auth/password-does-not-meet-requirements': 'That password is too simple. Make it longer, with letters and numbers.', 'auth/invalid-email': 'That doesn’t look like an email address.', 'auth/missing-email': 'Enter your email address first.', 'auth/missing-password': 'Enter your password.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes, or tap Forgot password.', 'auth/network-request-failed': 'No connection. Check your internet and try again.', 'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.', 'auth/user-disabled': 'This account has been turned off.', 'auth/unauthorized-domain': 'Google sign-in isn’t set up for this web address yet.', 'auth/operation-not-allowed': 'This way of signing in is turned off.', 'auth/operation-not-supported-in-this-environment': 'Google sign-in doesn’t work inside this app. Open the page in Chrome or Safari.', 'auth/web-storage-unsupported': 'This browser blocks the storage that sign-in needs. Allow it, or use another browser.' };
for (const k of ['wrong-password', 'user-not-found', 'invalid-login-credentials']) SAY['auth/' + k] = SAY['auth/invalid-credential'];
const QUIET = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];
const say = (t, good) => { const e = $('signX'); e.textContent = t; e.hidden = !t; e.classList.toggle('good', !!good); };
function mode(create) {
  fresh = create; $('signH').textContent = create ? 'Create an account' : 'Sign in'; $('signB').textContent = create ? 'Create account' : 'Sign in'; $('signT').textContent = create ? 'I already have an account' : 'Create an account'; $('signR').hidden = create; $('signN').hidden = !create; $('signW').autocomplete = create ? 'new-password' : 'current-password'; say('');
}
const working = v => { busy = v; for (const b of $('signS').querySelectorAll('button,input')) if (b.id !== 'signC') b.disabled = v; $('signS').setAttribute('aria-busy', String(v)); };
// Runs one try at signing in. True when it worked.
async function attempt(f) {
  if (busy) return false; if (!auth) { say(sign.failed ? 'Sign-in could not load. Check your internet and reload the page.' : 'Sign-in is still loading. Try again in a moment.'); return false; }
  say(''); working(true); try { await f(); $('signW').value = ''; return true; } catch (e) { if (!SAY[e?.code] && !QUIET.includes(e?.code)) console.error(e); say(QUIET.includes(e?.code) ? '' : SAY[e?.code] || 'Sign-in didn’t work. Try again in a moment.'); return false; } finally { working(false); }
}
// The Google window has to open straight from the tap, so nothing may be waited for before this.
export const google = done => attempt(() => { const p = new F.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return F.signInWithPopup(auth, p); }).then(ok => { if (ok) done?.(); });
function bind() {
  const done = () => on.done();
  $('signT').addEventListener('click', () => { mode(!fresh); $('signE').focus(); });
  const address = () => { const mail = $('signE').value.trim(), ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail); if (!ok) { say(SAY[mail ? 'auth/invalid-email' : 'auth/missing-email']); $('signE').focus(); } return ok && mail; };
  $('signF').addEventListener('submit', e => { e.preventDefault(); const mail = address(), pw = $('signW').value; if (!mail) return; if (!pw) { say(SAY['auth/missing-password']); return $('signW').focus(); } if (fresh && pw.length < 6) { say(SAY['auth/weak-password']); return $('signW').focus(); } attempt(() => (fresh ? F.createUserWithEmailAndPassword : F.signInWithEmailAndPassword)(auth, mail, pw)).then(ok => { if (ok) done(); else $('signW').focus(); }); });
  $('signR').addEventListener('click', () => { const mail = address(); if (mail) attempt(() => F.sendPasswordResetEmail(auth, mail)).then(ok => { if (ok) say(`If ${mail} has an account, a link to set a new password is on its way. Look in spam too.`, true); }); });
  $('signV').addEventListener('click', () => { const w = $('signW'), show = w.type === 'password'; w.type = show ? 'text' : 'password'; $('signV').textContent = show ? 'Hide' : 'Show'; $('signV').setAttribute('aria-pressed', String(show)); w.focus(); });
  // Google's own mark for this button, from Google. Without it the button still says what it does.
  for (const b of document.querySelectorAll('.gg')) { const i = new Image(20, 20); i.alt = ''; i.onload = () => b.prepend(i); i.referrerPolicy = 'no-referrer'; i.src = 'https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg'; }
  $('signG').addEventListener('click', () => google(done));
}
// Makes the sheet ready to be shown.
export const ask = () => { mode(false); $('signW').type = 'password'; $('signV').textContent = 'Show'; };
