// Optional accounts: signing in syncs the whole bag to Supabase. Without a sign-in the app works as before.
// shortcut: one row holds the whole bag (photos included) and the newest save wins, upgrade to per-disc rows if bags get huge or shared.
const cloud = (typeof CLOUD !== 'undefined' && CLOUD.url && window.supabase)
  ? supabase.createClient(CLOUD.url, CLOUD.key, {auth: {detectSessionInUrl: false}}) : null;
const META = 'discbag-sync'; // {user, at: cloud version this phone last matched, dirty: unsent changes}
let me = null, rev = 0, timer, sending = false, delTimer;
const WELCOME = 'discbag-welcome';
const skipWelcome = () => { try { localStorage.setItem(WELCOME, 'skipped'); } catch (e) {} };
// show the sign-up screen once: not when keys are missing, already skipped, or a saved session exists
const needsWelcome = () => {
  if (typeof CLOUD === 'undefined' || !CLOUD.url) return false;
  try { return !localStorage.getItem(WELCOME) && !localStorage.getItem('sb-' + new URL(CLOUD.url).hostname.split('.')[0] + '-auth-token'); } catch (e) { return false; }
};
const sync = {text: '', choice: null};
const meta = () => { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch (e) { return {}; } };
const setMeta = m => { try { localStorage.setItem(META, JSON.stringify(m)); } catch (e) {} };
const status = text => { sync.text = text; if (['settings', 'welcome'].includes(view.tab)) render(); }; // never re-render a form someone is typing in

function cloudSaved() { // called after every local save
  setMeta({...meta(), edited: true, ...(me && {user: me.id, dirty: true})}); // edited: this phone no longer holds only the examples
  if (!me) return;
  rev++;
  clearTimeout(timer); timer = setTimeout(push, 1500);
}
async function push() {
  if (!me) return;
  if (sending) { timer = setTimeout(push, 1500); return; }
  sending = true; const sent = rev;
  const {data, error} = await cloud.from('user_data').upsert({user_id: me.id, data: state}).select('updated_at').single();
  sending = false;
  if (error) return status('Not synced yet: ' + error.message);
  setMeta({user: me.id, at: data.updated_at, dirty: rev !== sent});
  if (rev !== sent) timer = setTimeout(push, 1500);
  status('Synced');
}
function take(theirs, at) {
  state = theirs; save(); clearTimeout(timer); // save() marked it unsent, but it is the cloud copy
  setMeta({user: me.id, at, dirty: false}); sync.choice = null; sync.text = 'Synced';
  if (view.tab !== 'form') render();
}
async function connect() {
  if (!me) return;
  const {data: row, error} = await cloud.from('user_data').select('data,updated_at').maybeSingle();
  if (error) return status('Could not reach your account: ' + error.message);
  const raw = meta(), m = raw.user === me.id ? raw : {}, untouched = state.examples && !raw.edited;
  if (!row) return untouched ? status('Synced') : push();
  let theirs; try { theirs = clean(row.data); } catch (e) { return status('Your account data could not be read, so this phone was left alone.'); }
  if (row.updated_at === m.at) return m.dirty ? push() : status('Synced');
  if (!m.dirty && (m.at || untouched)) return take(theirs, row.updated_at);
  sync.choice = {theirs, at: row.updated_at}; render(); // both sides changed: let the person pick
}

if (cloud) {
  cloud.auth.onAuthStateChange((event, session) => {
    me = session?.user ?? null;
    if (me && view.tab === 'welcome') { view = {tab: 'bag'}; history.replaceState(view, ''); render(); enter(); }
    if (me) setTimeout(connect); // not awaited inside the callback, the auth client can deadlock
  });
  addEventListener('online', () => me && (meta().dirty ? push() : connect()));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me) meta().dirty ? push() : connect(); });
}

async function auth(mode, f) {
  status('');
  const creds = {email: f.email.trim(), password: f.password};
  const {data, error} = mode === 'up' ? await cloud.auth.signUp(creds) : await cloud.auth.signInWithPassword(creds);
  if (error) return status(error.message);
  if (!data.session) status('Check your email for a confirmation link, then sign in.');
}

const cloudActions = {
  usecloud() { take(sync.choice.theirs, sync.choice.at); },
  usephone() { setMeta({user: me.id, at: sync.choice.at, dirty: true}); sync.choice = null; push(); render(); },
  syncnow() { status('Syncing...'); meta().dirty ? push() : connect(); },
  async signout() { await cloud.auth.signOut(); me = null; sync.choice = null; sync.del = false; skipWelcome(); setMeta({}); status(''); },
  async deleteaccount() { // two taps: the first only arms the button for a few seconds
    if (!sync.del) { sync.del = true; clearTimeout(delTimer); delTimer = setTimeout(() => { sync.del = false; if (view.tab === 'settings') render(); }, 6000); return render(); }
    const {error} = await cloud.rpc('delete_my_account');
    sync.del = false;
    if (error) return status('Could not delete the account: ' + error.message);
    await cloud.auth.signOut({scope: 'local'}); me = null; sync.choice = null; skipWelcome(); setMeta({});
    status('Your account and its saved discs were deleted. The discs on this phone stay.');
  } // the discs stay on this phone
};

function accountCard() {
  if (!cloud) return '';
  if (sync.choice) return `<div class="card"><h2>Which discs?</h2><p>Your account and this phone both have changes.</p>
    <button data-act="usecloud">Use my account's ${count(sync.choice.theirs.discs.length)}</button>
    <button class="danger" data-act="usephone">Replace my account with this phone's ${count(state.discs.length)}</button></div>`;
  if (me) return `<div class="card"><h2>Account</h2><p>${esc(me.email)}<br><span class="mute">${esc(sync.text)}</span></p>
    <div class="grid"><button data-act="syncnow">Sync now</button><button data-act="signout">Sign out</button></div>
    <button class="danger" data-act="deleteaccount">${sync.del ? 'Tap again to permanently delete your account' : 'Delete my account'}</button>
    ${sync.del ? '<p class="mute">This erases your saved discs from the account. The discs on this phone stay.</p>' : ''}</div>`;
  return authForm();
}

function authForm() {
  return `<form class="card" data-form="auth"><h2>Account</h2><p class="mute">Optional. Sign in to back up your discs and use them on another phone.</p>
    ${field('Email', 'email', '', 'type="email" required autocomplete="email"')}${field('Password', 'password', '', 'type="password" required minlength="8" autocomplete="current-password"')}
    ${sync.text ? `<p class="warn" role="alert">${esc(sync.text)}</p>` : ''}
    <div class="grid"><button type="submit" data-mode="in">Sign in</button><button type="submit" data-mode="up">Create account</button></div></form>`;
}
