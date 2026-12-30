// The saved game. This browser always keeps a copy. When the player is signed in (signin.js), their account keeps one too, in a place
// only they can read, so the same game opens wherever they sign in. Without an account the browser's copy is the only one.
const KEY = 'ringroad-save-1', WAIT = [45e3, 3e3], AGAIN = [5e3, 2e4, 6e4, 18e4];

// state: 'none' this browser only, 'wait' still asking, 'read' signed in but not known to be allowed to save, 'on' the account has the game.
// known: there is an account. slow: it is not answering. bad: the last save to it failed. lost: it stopped taking saves. kept: this browser can store things.
export const acct = { state: 'none', known: false, slow: false, bad: false, lost: false, name: '', at: 0, kept: true };
let here = null, there = null, rival = null, doc = null, tell = null, stop = null, who = null, turn = 0, seen = false, held = false, force = false, busy = null, timer = 0, late = 0, due = 0, sent = 0, hush = 0, fails = 0, next = 0;
const mine = new Set(), uid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

// ---- what a save looks like ---------------------------------------------------------------------------------------------------
// id names one game from New game onwards. rev names one version of it in the account. base is the version this copy grew from, and sig
// the progress in that version, so it is always clear whether this copy or the account's has moved on since. who is the account it belongs to.
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d), str = v => (typeof v === 'string' && v ? v.slice(0, 2000) : null);
const place = v => (Math.abs(num(v, -1e4, 1e4, 1e4)) < 1200 ? v : null); // somewhere in the city, or nowhere
const ticks = o => Object.fromEntries(Object.keys(o && typeof o === 'object' ? o : {}).filter(k => o[k]).slice(0, 99).map(k => [k, 1]));
export function clean(d) {
  if (!d || typeof d !== 'object') return null; const lap = num(d.best?.lap, 1, 1e5, 0);
  const r = { v: 1, id: str(d.id), at: num(d.at, 0, 9e15, 0), started: !!d.started, money: num(d.money, -1e9, 1e9, 500), done: ticks(d.done), coffee: ticks(d.coffee), best: lap ? { lap } : {}, fares: num(d.fares, 0, 1e9, 0), drops: num(d.drops, 0, 1e9, 0), t: num(d.t, 0, 24, 16.8), x: place(d.x), z: place(d.z), yaw: num(d.yaw, -1e4, 1e4, 0) };
  for (const k of ['rev', 'base', 'sig', 'who']) if (str(d[k])) r[k] = str(d[k]); if (d.opt && typeof d.opt === 'object') r.opt = { ...d.opt }; return r;
}
const keys = o => Object.keys(o).sort(), prog = d => JSON.stringify([d.money, keys(d.done), keys(d.coffee), d.best.lap || 0, d.fares, d.drops]);
export const blank = d => !d?.started || (d.money <= 500 && !keys(d.done).length && !keys(d.coffee).length && !d.best.lap && !d.fares && !d.drops);
// How far along a game is, for suggesting which of two to keep.
export const ahead = (a, b) => keys(a.done).length - keys(b.done).length || keys(a.coffee).length - keys(b.coffee).length || a.money - b.money;
const unsent = d => !d.base || prog(d) !== d.sig, moved = (a, b) => a.id !== b.id || prog(a) !== prog(b) || Math.hypot(a.x - b.x, a.z - b.z) > 25;
// Which copy to go on with: this browser's, the account's, both joined (one game played in two places), or whichever the player says.
export function weigh(h, a) {
  if (!a) return 'here'; if (!h?.started) return 'there'; if (a.rev && a.rev === h.base) return 'here'; if (!unsent(h) || blank(h)) return 'there'; if (blank(a)) return 'here'; return a.id && a.id === h.id ? 'both' : 'ask';
}
const join = (h, a) => { const n = a.at > h.at ? a : h, laps = [h, a].map(d => d.best.lap).filter(Boolean); return { ...n, done: { ...h.done, ...a.done }, coffee: { ...h.coffee, ...a.coffee }, best: laps.length ? { lap: Math.min(...laps) } : {}, fares: Math.max(h.fares, a.fares), drops: Math.max(h.drops, a.drops) }; };

// ---- this browser ---------------------------------------------------------------------------------------------------------------
const keep = d => { here = d; try { localStorage.setItem(KEY, JSON.stringify(d)); acct.kept = true; } catch { acct.kept = false; /* private window */ } return d; };
// d: the game that was running when a new version of the page took over, if any.
export function load(d) { let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* nothing readable */ } here = clean(d?.started ? d : s || d); if (here) here.id ||= uid(); return here; }
export const stamp = p => clean({ ...p, id: here?.id || uid(), base: here?.base, sig: here?.sig, who: here?.who, at: Date.now() });
// k: 0 whenever convenient, 1 soon, 2 at once because the page may be about to go.
export const save = (p, k = 0) => { keep(stamp(p)); send(k); };
export const fresh = () => { here = clean({ id: uid(), base: here?.base, sig: here?.sig, who: here?.who, opt: here?.opt }); };
// After signing out, the next person at this browser should not find the last one's game. The settings stay.
export const forget = () => { keep(clean({ opt: here?.opt })); };
export const copies = () => ({ here, there: rival });
export const pending = () => !!doc && !!here?.started && (force || !there || moved(here, there));

// ---- the account ------------------------------------------------------------------------------------------------------------------
export function close() {
  turn++; stop?.(); clearTimeout(timer); clearTimeout(late); mine.clear(); stop = doc = there = rival = who = null; timer = due = sent = hush = fails = next = 0; busy = null; seen = held = force = false; Object.assign(acct, { state: 'none', known: false, slow: false, bad: false, lost: false, name: '', at: 0 });
}
const none = () => { const lost = acct.state === 'on'; close(); acct.lost = lost; tell.change(); };
// ask: a promise of where this player's game is kept, { id, name, may, doc }, or of nothing when there is no account. may: known to be allowed to
// save. doc: { set(body), onSnapshot(next, error) }, as in Firestore and in Claude's page storage.
// on.playing(): is a game running. on.change(): something in acct is different. on.found(w): the account has another game, and w is what weigh() makes of it; answer with take().
export async function open(ask, on) {
  close(); const me = turn; tell = on; acct.state = 'wait'; late = setTimeout(() => { acct.slow = true; tell.change(); }, 9e3); tell.change();
  const spot = await Promise.resolve(ask).catch(() => null); if (me !== turn) return; if (!spot) return none();
  who = spot.id; if (here?.who && here.who !== who) here = here.opt ? clean({ opt: here.opt }) : null; // someone else's game
  acct.known = true; acct.name = spot.name || ''; doc = spot.doc; listen(0, spot.may); tell.change();
}
function listen(n, may) {
  const me = turn; stop = doc.onSnapshot(s => {
    if (me !== turn || s.metadata.fromCache || s.metadata.hasPendingWrites) return; // only what the store itself says counts
    const a = s.exists ? clean(s.data()) : null; if (!seen) { seen = true; clearTimeout(late); acct.slow = false; acct.state = a || may ? 'on' : 'read'; if (a) acct.at = a.at; }
    if (a?.rev && a.rev === there?.rev) return; there = a; if (a?.rev && mine.has(a.rev) && here) { if (!held) { grew(a); send(0); } return; } // our own save coming back
    const w = weigh(here, a); if (w === 'here') { held = false; rival = null; send(1); return tell.change(); }
    if (here?.started && tell.playing() && a.id === here.id && prog(a) === prog(here)) { held = false; rival = null; grew(a); return tell.change(); } // only stood somewhere else: not worth a question
    rival = a; held = true; tell.found(w);
  }, e => { if (me !== turn) return; if (e?.code === 'unavailable' && n < 6) setTimeout(() => me === turn && listen(n + 1, may), AGAIN[Math.min(n, 3)]); else none(); });
}
const grew = a => { here.base = a.rev; here.sig = prog(a); here.who = who; };
// Goes on with 'here', 'there' or 'both', and makes sure that the account ends up with the same.
export function take(w) {
  const a = rival; rival = null; held = false; if (!a) return here; const d = w === 'there' ? a : w === 'both' ? join(here, a) : here;
  keep(clean({ ...d, rev: null, opt: here?.opt, base: there?.rev, sig: there && prog(there), who })); force = w !== 'there' || there !== a; send(1); return here;
}
// One save at a time, only when something worth keeping has changed, and not more often than needed.
function send(k) {
  if (!doc || !seen || held || !pending()) return; if (busy) { next = Math.max(next, k); return; } if (k === 2) { clearTimeout(timer); return void write(); }
  const now = Date.now(), at = Math.max(now, sent + WAIT[k], hush); if (timer && due <= at) return; clearTimeout(timer); due = at; timer = setTimeout(write, at - now);
}
function write() { timer = 0; if (busy || held || !pending()) return busy; return (busy = put()); }
const FATAL = ['invalid_argument', 'transform_error', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed'];
async function put() {
  const me = turn, { base, sig, opt, who: _, ...d } = here, rev = uid(), b = { ...d, rev }, was = force; sent = Date.now(); mine.add(rev); force = false; let t, bad = null;
  try { await Promise.race([doc.set(b), new Promise((_, no) => { t = setTimeout(() => no({ code: 'late' }), 25e3); })]); } catch (e) { bad = e?.code || 'unknown'; } clearTimeout(t); if (me !== turn) return;
  if (FATAL.includes(bad)) return none(); acct.bad = !!bad; if (bad) { force ||= was; hush = Date.now() + AGAIN[Math.min(fails++, 3)]; } else { if (!held) { there = clean(b); grew(there); keep(here); } fails = hush = 0; acct.state = 'on'; acct.at = Date.now(); }
  busy = null; const k = bad ? 1 : next; next = 0; tell.change(); send(k);
}
// Before signing out: true once the account has everything, false if it could not be reached in time.
export async function flush(ms = 7000) {
  const end = Date.now() + ms, nap = t => new Promise(r => setTimeout(r, t));
  while (doc && !held && pending() && Date.now() < end) { hush = 0; if (seen) write(); await Promise.race([busy || nap(250), nap(Math.max(0, end - Date.now()))]); if (acct.bad) await nap(500); }
  return !here?.started || (!!doc && !held && !pending());
}
globalThis.addEventListener?.('online', () => { hush = 0; send(1); });
