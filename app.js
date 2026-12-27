const KEY = 'discbag-v1';
// name: [brand, speed, glide, turn, fade]
const MOLDS = {Destroyer:['Innova',12,5,-1,3],Wraith:['Innova',11,5,-1,3],Firebird:['Innova',9,3,0,4],Sidewinder:['Innova',9,5,-3,1],Valkyrie:['Innova',9,4,-2,2],TeeBird:['Innova',7,5,0,2],Leopard:['Innova',6,5,-2,1],Roc3:['Innova',5,4,0,3],Mako3:['Innova',5,5,0,0],Buzzz:['Discraft',5,4,-1,1],Zone:['Discraft',4,3,0,3],Aviar:['Innova',2,3,0,1]};
const COLORS = ['#B8480F','#2457A6','#9B2C5E','#0F6B50','#D9A400','#5B3FA0','#1B8A9E','#E36F8A'];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const db = typeof DISCS === 'undefined' ? [] : DISCS; // [brand, name, speed, glide, turn, fade]
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const BRANDS = [...new Set(db.map(r => r[0]))].sort();
const NUMS = ['speed', 'glide', 'turn', 'fade'];
function lookup(name, brand) {
  const n = norm(name), b = norm(brand);
  const named = n ? db.filter(r => norm(r[1]) === n) : [];
  if (!b) return named;
  const exact = named.filter(r => norm(r[0]) === b);
  return exact.length ? exact : named.filter(r => norm(r[0]).startsWith(b));
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

function fromMold(name, i) {
  const [brand, speed, glide, turn, fade] = MOLDS[name];
  return {id: uid(), name, brand, plastic: '', weight: '', speed, glide, turn, fade, color: COLORS[i % COLORS.length], photo: '', bag: 'main', throws: [], lostNote: ''};
}
const sample = () => ({examples: true, active: 'main', bags: [{id: 'main', name: 'Tournament bag'}],
  discs: ['Destroyer','Wraith','Firebird','TeeBird','Leopard','Roc3','Buzzz','Zone','Aviar'].map(fromMold)});

const str = (v, n = 40) => typeof v === 'string' ? v.slice(0, n) : '';
const num = v => Number.isFinite(+v) ? +v : 0;
// saved data and backup files are untrusted: rebuild every field, throw if it is not a bag
function clean(x) {
  const bags = x.bags.map(b => ({id: str(b.id), name: str(b.name) || 'Bag'})).filter(b => b.id && !['storage', 'lost'].includes(b.id));
  if (!bags.length || !Array.isArray(x.discs)) throw new Error('not a bag');
  const ids = new Set([...bags.map(b => b.id), 'storage', 'lost']);
  return {examples: !!x.examples, theme: ['light', 'dark'].includes(x.theme) ? x.theme : 'system', hand: x.hand === 'left' ? 'left' : 'right', style: x.style === 'forehand' ? 'forehand' : 'backhand', active: ids.has(x.active) ? x.active : bags[0].id, bags, discs: x.discs.map(d => ({
    id: str(d.id) || uid(), name: str(d.name) || 'Disc', brand: str(d.brand), plastic: str(d.plastic), weight: num(d.weight) ? String(num(d.weight)) : '',
    speed: num(d.speed), glide: num(d.glide), turn: num(d.turn), fade: num(d.fade),
    color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : COLORS[0],
    photo: typeof d.photo === 'string' && d.photo.startsWith('data:image/jpeg;base64,') ? d.photo : '',
    bag: ids.has(d.bag) ? d.bag : 'storage', lostNote: str(d.lostNote, 500),
    throws: (Array.isArray(d.throws) ? d.throws : []).map(t => ({feet: num(t.feet), style: str(t.style), angle: str(t.angle), date: str(t.date)}))
  }))};
}

let state, saveError = '';
try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      state = clean(JSON.parse(raw));
    } catch (e) {
      localStorage.setItem(KEY + '-unreadable', raw); // keep it, never silently overwrite someone's bag
      state = null;
      saveError = 'Your saved bag could not be read, so example discs are shown. The old data was set aside.';
    }
  }
} catch (e) { saveError = 'This browser is blocking storage. Changes will be lost when you close the page.'; }
state = state || sample();
function applyTheme() { // 'system' leaves the choice to the phone's setting (see style.css)
  document.documentElement.dataset.theme = state.theme || 'system';
  const dark = state.theme === 'dark' || (state.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#121216' : '#FFFFFF';
}
applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveError = ''; }
  catch (e) { saveError = 'Could not save. Browser storage is full or blocked, so recent changes will be lost on close.'; }
  cloudSaved();
}

// stability = turn + fade
const stab = d => d.turn + d.fade;
const SPEEDS = [['putter', 0, 3.5], ['midrange', 3.5, 5.5], ['fairway driver', 5.5, 8.5], ['distance driver', 8.5, 99]];
const SHAPES = [['Understable', s => s < 0], ['Straight', s => s >= 0 && s < 2], ['Overstable', s => s >= 2]];
const kind = d => SPEEDS.find(([, lo, hi]) => d.speed >= lo && d.speed < hi)[0];
const slot = d => SHAPES.find(([, test]) => test(stab(d)))[0] + ' ' + kind(d);
const SLOTS = SPEEDS.flatMap(([k]) => SHAPES.map(([shape]) => shape + ' ' + k));
const gaps = discs => SLOTS.filter(label => !discs.some(d => slot(d) === label));
// every listed disc, any brand, that would fill this gap
const fillers = label => db.filter(([, , speed, , turn, fade]) => slot({speed, turn, fade}) === label)
  .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
const sameFlight = (a, b) => Math.abs(a.speed - b.speed) <= 1 && a.turn === b.turn && a.fade === b.fade;
// copies of one mold are counted, not listed again
const molds = ds => { const m = new Map(); for (const d of ds) { const k = d.brand + '|' + d.name; m.has(k) ? m.get(k).n++ : m.set(k, {d, n: 1}); } return [...m.values()]; };
const listOf = ms => new Intl.ListFormat('en').format(ms.map(m => m.d.name + (m.n > 1 ? ' ×' + m.n : '')));
// one entry per group of discs that fly alike, however many copies there are
const overlaps = discs => {
  const groups = [];
  for (const d of discs) { const g = groups.find(g => g.some(x => sameFlight(x, d))); if (g) g.push(d); else groups.push([d]); }
  return groups.filter(g => g.length > 1).map(molds);
};
const hand = () => state.hand === 'left' ? 'left' : 'right', style = () => state.style === 'forehand' ? 'forehand' : 'backhand';
const mirrored = () => (hand() === 'left') !== (style() === 'forehand'); // a left-hand backhand or right-hand forehand finishes right

let view = {tab: needsWelcome() ? 'welcome' : 'bag'}, shop = {q: '', used: false};
const places = () => [...state.bags, {id: 'storage', name: 'Storage'}, {id: 'lost', name: 'Lost'}];
const inPlace = id => state.discs.filter(d => d.bag === id);
const activePlace = () => places().find(p => p.id === state.active) || state.bags[0];
const gapBag = () => state.bags.find(b => b.id === state.active) || state.bags[0];
const count = n => n + (n === 1 ? ' disc' : ' discs');
const icon = (d, big) => d.photo
  ? `<img class="disc ${big ? 'big' : ''}" src="${esc(d.photo)}" alt="">`
  : `<span class="disc ${big ? 'big' : ''}" style="background:${esc(d.color)}"></span>`;
// overlapped disc images, the first (leftmost) disc on top
const stack = ds => `<span class="stack">${ds.map((d, i) => `<span class="layer" style="z-index:${ds.length - i}">${icon(d)}</span>`).join('')}</span>`;
const options = sel => places().map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
const field = (label, name, value, attrs = '') => `<label>${label}<input id="f-${name}" name="${name}" value="${esc(value)}" ${attrs}></label>`;

const ico = (act, label, vb, svg) => `<button class="ico" data-act="${act}" aria-label="${label}"><svg viewBox="${vb}" width="22" height="22" fill="currentColor">${svg}</svg></button>`;
const PENCIL = '<path d="M22 24H2v-4h20v4zM13.06 5.19l3.75 3.75L7.75 18H4v-3.75l9.06-9.06zm4.82 2.68l-3.75-3.75 1.83-1.83c.39-.39 1.02-.39 1.41 0l2.34 2.34c.39.39.39 1.02 0 1.41l-1.83 1.83z"/>';
const SWAP = '<path d="M888 72L648 312H792V624H456V816H840A144 144 0 0 0 984 672V312H1128Z"/><path d="M312 1128L72 888H216V528A144 144 0 0 1 360 384H744V576H408V888H552Z"/>';
const PLUS = '<circle cx="600" cy="600" r="450" fill="none" stroke="currentColor" stroke-width="75"/><path d="M562 374h75v188h188v75h-188v188h-75v-188h-188v-75h188z"/>';

const NAVICON = {'bag': '<path d="M7 7a5 5 0 0 1 10 0v1h2v13H5V8h2V7zm2 0v1h6V7a3 3 0 0 0-6 0z"/>', 'gaps': '<path d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z"/>', 'shop': '<path d="M3 4h2l2 11h11l2-8H6.2M9 20a1.5 1.5 0 1 0 0 .01M17 20a1.5 1.5 0 1 0 0 .01" fill="none" stroke="currentColor" stroke-width="2"/>', 'settings': '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>'};
const flight = d => `<span class="fn" aria-label="speed ${d.speed}, glide ${d.glide}, turn ${d.turn}, fade ${d.fade}">${[d.speed, d.glide, d.turn, d.fade].map(n => `<i>${n}</i>`).join('')}</span>`;

const screens = {
  bag() {
    const p = activePlace(), list = inPlace(p.id).sort((a, b) => b.speed - a.speed);
    const own = state.bags.some(b => b.id === p.id);
    const title = view.renaming && own
      ? `<form class="row" data-form="rename"><input id="f-rename" name="rename" value="${esc(p.name)}" required maxlength="40" aria-label="Bag name"><button>Save</button></form>`
      : `<h1>${esc(p.name)}${own ? ico('rename', 'Rename this bag', '0 0 24 24', PENCIL) : ''}${ico('switch', 'Switch bag', '0 0 1200 1200', SWAP)}${ico('newbag', 'New bag', '0 0 1200 1200', PLUS)}</h1>`;
    return `<div>${title}<p class="mute">${count(list.length)} · speed, glide, turn, fade</p></div>
    <div class="chips scroll" role="group" aria-label="Bag">${places().map(b => `<button data-act="gapbag" data-id="${esc(b.id)}" aria-pressed="${b.id === p.id}">${esc(b.name)}</button>`).join('')}</div>
    <input id="f-search" type="search" placeholder="Search" aria-label="Search this bag" autocomplete="off">
    ${state.examples ? '<div class="card"><p>These are example discs. Add your own, or start with an empty bag.</p><button data-act="clear">Remove the examples</button></div>' : ''}
    ${list.map(d => `<button class="item" data-act="open" data-id="${esc(d.id)}">${icon(d)}<span class="grow">${esc(d.name)}<br><span class="mute">${esc(d.brand)} ${esc(d.plastic)}</span></span>${flight(d)}</button>`).join('') || '<p class="mute">Nothing here yet. Add a disc to start.</p>'}
`;
  },
  disc() {
    const d = state.discs.find(x => x.id === view.id);
    const ft = d.throws.map(t => t.feet);
    return `<button data-tab="bag">Back to bag</button>
    <div class="row" style="justify-content:flex-start">${icon(d, true)}<div><h1>${esc(d.name)}</h1><p class="mute">${esc([d.brand, d.plastic, d.weight && d.weight + ' g'].filter(Boolean).join(' · '))}</p></div></div>
    <div class="grid four">${['speed','glide','turn','fade'].map(k => `<div class="card stat"><span class="mute">${k}</span><span class="num">${d[k]}</span></div>`).join('')}</div>
    <div class="card"><div class="grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><span class="mute">Average</span><span class="num">${ft.length ? Math.round(ft.reduce((a, b) => a + b, 0) / ft.length) + ' ft' : '–'}</span></div>
      <div class="stat"><span class="mute">Longest</span><span class="num">${ft.length ? Math.max(...ft) + ' ft' : '–'}</span></div>
      <div class="stat"><span class="mute">Throws</span><span class="num">${ft.length}</span></div></div></div>
    <form class="card" data-form="throw"><h2>Log a throw</h2>
      ${field('Distance in feet', 'feet', '', 'type="number" min="1" max="1000" required inputmode="numeric"')}
      <div class="grid"><label>Throw<select id="f-style" name="style"><option>Backhand</option><option>Forehand</option></select></label>
      <label>Angle<select id="f-angle" name="angle"><option>Flat</option><option>Hyzer</option><option>Anhyzer</option></select></label></div>
      <button class="primary">Save throw</button></form>
    ${ft.length ? `<div class="card"><h2>Recent throws</h2>${d.throws.map((t, i) => `<div class="row"><span>${esc(t.style)}, ${esc(t.angle.toLowerCase())}<br><span class="mute">${esc(t.date)}</span></span><span class="num">${t.feet} ft</span><button data-act="unthrow" data-id="${i}" aria-label="Delete this throw">Delete</button></div>`).slice(-8).reverse().join('')}</div>` : ''}
    <div class="card"><label>Where is it?<select id="f-move" data-change="move">${options(d.bag)}</select></label>
      ${d.bag === 'lost' ? `<label>Where and when did you lose it?<input id="f-lost" data-change="lost" maxlength="500" value="${esc(d.lostNote)}"></label>` : ''}</div>
    <div class="grid"><button data-act="edit">Edit disc</button><button class="danger" data-act="delete">${view.confirm ? 'Tap again to delete' : 'Delete disc'}</button></div>`;
  },
  form() {
    const d = state.discs.find(x => x.id === view.id) || {name: '', brand: '', plastic: '', weight: '', speed: '', glide: '', turn: '', fade: '', color: COLORS[state.discs.length % COLORS.length], bag: activePlace().id};
    const num = (label, key, min, max) => field(label, key, d[key], `type="number" step="any" min="${min}" max="${max}" required`);
    return `<h1>${view.id ? 'Edit disc' : 'Add a disc'}</h1>
    <form class="card" data-form="disc">
      <div class="grid">${field('Brand', 'brand', d.brand, 'maxlength="40" list="brands" autocomplete="off"')}${field('Disc name', 'name', d.name, 'required maxlength="40" list="names" autocomplete="off"')}</div>
      <datalist id="names"></datalist>
      <datalist id="brands">${BRANDS.map(b => `<option value="${esc(b)}">`).join('')}</datalist>
      <p class="mute" id="found" aria-live="polite">Flight numbers fill in when we recognize the disc.</p>
      <div class="grid">${num('Speed', 'speed', 1, 15)}${num('Glide', 'glide', 0, 9)}${num('Turn', 'turn', -5, 2)}${num('Fade', 'fade', 0, 7)}</div>
      ${field('Plastic', 'plastic', d.plastic, 'maxlength="40"')}
      <div class="grid">${field('Weight in grams', 'weight', d.weight, 'type="number" min="100" max="200"')}${field('Color', 'color', d.color, 'type="color"')}</div>
      <label>Where is it?<select id="f-bag" name="bag">${options(d.bag)}</select></label>
      <div class="row"><span id="shot-preview" class="mute">Photo (optional)</span><button type="button" data-act="camera">Use the camera</button></div>
      <label>Or pick a photo<input id="f-photo" name="photo" type="file" accept="image/*"></label>
      <button class="primary">Save disc</button><button type="button" data-act="cancel">Cancel</button>
    </form>`;
  },
  gaps() {
    const bag = gapBag(), list = inPlace(bag.id), spots = {}, flip = mirrored();
    for (const d of list) (spots[stab(d) + ',' + d.speed] ||= []).push(d);
    const dots = Object.entries(spots).map(([key, ds]) => {
      const [s, speed] = key.split(',').map(Number);
      const x = Math.min(100, Math.max(0, (flip ? s + 5 : 5 - s) / 10 * 100)), y = (15 - speed) / 14 * 100;
      return `<button class="dot ${view.dot === key ? 'on' : ''}" data-act="dot" data-id="${key}" aria-label="${esc(listOf(molds(ds)))}" style="left:${x}%;top:${y}%">${stack(ds.slice(0, 3))}</button>`;
    }).join('');
    const picked = spots[view.dot] ? molds(spots[view.dot]) : null;
    const withDiscs = state.bags.filter(b => inPlace(b.id).length);
    const over = overlaps(list), missing = gaps(list);
    return `<div><h1>Bag gaps</h1><p class="mute">${esc(bag.name)} · ${hand()}-hand ${style()} · faster discs are higher</p></div>
    ${withDiscs.length > 1 ? `<div class="chips" role="group" aria-label="Bag">${withDiscs.map(b => `<button data-act="gapbag" data-id="${esc(b.id)}" aria-pressed="${b.id === bag.id}">${esc(b.name)}</button>`).join('')}</div>` : ''}
    <div class="row mute"><span>${flip ? 'Understable (left)' : 'Overstable (finishes left)'}</span><span>${flip ? 'Overstable (finishes right)' : 'Understable (right)'}</span></div>
    <div class="chart"><div class="plot">${dots}</div></div>
    <div class="caption mute" aria-live="polite">${picked ? picked.map(m => `<div>${esc(m.d.name)}${m.n > 1 ? ' ×' + m.n : ''} <span class="num">${m.d.speed} ${m.d.glide} ${m.d.turn} ${m.d.fade}</span></div>`).join('') : 'Tap a disc on the chart to see which it is.'}</div>
    ${over.length ? `<div class="card"><h2>Overlap</h2>${over.map(ms => `<div class="row">${stack(ms.slice(0, 4).map(m => m.d))}<span>${esc(listOf(ms))} ${ms.length > 1 ? 'fly about the same.' : '(the same disc, carried more than once).'}</span></div>`).join('')}</div>` : ''}
    <div class="card"><h2>Missing shots</h2>${missing.map(g => `<div class="row"><span>${g}</span><button data-act="picks" data-id="${g}" aria-label="Choose a disc: ${g}">Choose a disc</button></div>`).join('') || '<p>Every speed and shape is covered.</p>'}</div>`;
  },
  picks() {
    const all = fillers(view.gap), brands = [...new Set(all.map(r => r[0]))];
    const list = view.brand ? all.filter(r => r[0] === view.brand) : all;
    return `<button data-tab="gaps">Back to gaps</button>
    <div><h1>${esc(view.gap)}</h1><p class="mute">${count(list.length)} · speed, glide, turn, fade</p></div>
    <label>Brand<select id="f-pickbrand"><option value="">All brands</option>${brands.map(b => `<option ${b === view.brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
    ${list.map(([brand, name, ...nums]) => `<button class="item" data-act="find" data-id="${esc(brand + ' ' + name)}"><span class="grow">${esc(name)}<br><span class="mute">${esc(brand)}</span></span><span class="num">${nums.join(' ')}</span></button>`).join('') || '<p class="mute">No discs in our list fit this gap.</p>'}`;
  },
  shop() {
    return `<h1>Shop</h1><label>Disc to search for<input id="f-q" type="search" value="${esc(shop.q)}" placeholder="Search by disc name" autocomplete="off"></label>
    <div class="grid"><button data-act="cond" data-id="" aria-pressed="${!shop.used}">New</button><button data-act="cond" data-id="1" aria-pressed="${shop.used}">Used</button></div>
    <div class="card" id="links">${links()}</div>
    <p class="mute">These open searches on other sites. Live prices inside the app need partner approval from the sellers.</p>`;
  },
  welcome() {
    return `<h1>Welcome to Disc Bag</h1><p class="mute">Make a free account to keep your bags safe and use them on any phone.</p>
    ${authForm()}
    <div class="card"><h2>Without an account you lose</h2><ul class="perks">
      <li>A backup if you lose, break or reset your phone</li><li>Your bags on a second phone or tablet</li>
      <li>Automatic syncing of every change</li><li>Getting your discs back after reinstalling the app</li></ul>
      <p class="mute">You can still use everything else, and make an account later in Settings.</p></div>
    <button data-act="skip">Continue without an account</button>`;
  },
  switch() {
    return `<h1>Switch bag</h1>
    ${places().map(p => `<button class="item" data-act="pick" data-id="${esc(p.id)}"><span class="grow">${esc(p.name)}<br><span class="mute">${count(inPlace(p.id).length)}${p.id === state.active ? ' · showing' : ''}</span></span></button>`).join('')}
    ${state.bags.length > 1 && state.bags.some(b => b.id === state.active) ? `<button class="danger" data-act="dropbag">${view.confirm ? 'Tap again. Its discs move to Storage' : 'Delete ' + esc(activePlace().name)}</button>` : ''}`;
  },
  newbag() {
    return `<h1>New bag</h1>
    <form class="card" data-form="bag">${field('Bag name', 'name', '', 'required maxlength="40" autocomplete="off"')}<button class="primary">Create bag</button></form>`;
  },
  settings() {
    const pair = (act, a, b, cur) => `<div class="grid">${[a, b].map(([id, label]) => `<button data-act="${act}" data-id="${id}" aria-pressed="${cur === id}">${label}</button>`).join('')}</div>`;
    return `<h1>Settings / Account</h1>
    ${accountCard()}
    <div class="card"><h2>Appearance</h2><div class="grid" style="grid-template-columns:repeat(3,1fr)">${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([id, label]) => `<button data-act="theme" data-id="${id}" aria-pressed="${(state.theme || 'system') === id}">${label}</button>`).join('')}</div></div>
    <div class="card"><h2>How you throw</h2><p class="mute">The Gaps chart shows which way your discs finish for you.</p>
      ${pair('hand', ['right', 'Right hand'], ['left', 'Left hand'], hand())}${pair('style', ['backhand', 'Backhand'], ['forehand', 'Forehand'], style())}</div>
    <div class="card"><h2>Backup</h2><p class="mute">Your discs live only on this phone. Save a backup file now and then.</p>
      <button data-act="backup">Back up my discs</button>
      <label>Restore from a backup file<input id="f-restore" type="file" accept=".json,application/json"></label>
      ${view.message ? `<p class="warn" role="alert">${view.message}</p>` : ''}
      ${view.pending ? `<button class="danger" data-act="restore">Replace my ${count(state.discs.length)} with ${count(view.pending.discs.length)} from the file</button>` : ''}</div>`;
  }
};

function links() {
  const q = encodeURIComponent((shop.q.trim() || 'disc golf') + ' disc golf');
  const a = (href, text) => `<a class="btn" href="${href}" target="_blank" rel="noopener">${text}</a>`;
  const ebay = a(`https://www.ebay.com/sch/i.html?_nkw=${q}&LH_ItemCondition=${shop.used ? 3000 : 1000}`, `${shop.used ? 'Used' : 'New'} on eBay`);
  return shop.used ? ebay : ebay + a(`https://www.google.com/search?q=site%3Ainfinitediscs.com+${q}`, 'Search Infinite Discs') + a(`https://www.google.com/search?q=site%3Aotbdiscs.com+${q}`, 'Search OTB Discs');
}

function render() {
  const app = document.getElementById('app');
  if (view.tab === 'disc' && !state.discs.some(d => d.id === view.id)) view = {tab: 'bag'};
  app.classList.remove('enter'); // only go() and enter() animate, a plain re-render must not replay it
  app.innerHTML = (saveError ? `<p class="card warn" role="alert">${saveError}</p>` : '') + screens[view.tab]();
  const tab = {disc: 'bag', form: 'bag', switch: 'bag', newbag: 'bag', picks: 'gaps'}[view.tab] || view.tab;
  const nav = document.querySelector('nav'); nav.hidden = tab === 'welcome';
  const tabBtn = ([id, name]) => `<button data-tab="${id}"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">${NAVICON[id]}</svg>${name}</button>`;
  if (!nav.children.length) nav.innerHTML = [['bag','Bag'],['gaps','Gaps']].map(tabBtn).join('')
    + '<button class="fab" data-act="new" aria-label="Add a disc"><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true"><path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z"/></svg></button>'
    + [['shop','Shop'],['settings','Settings']].map(tabBtn).join('');
  for (const b of nav.children) { // built once, so the underline can slide between tabs
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
}
// play the entrance animation (rise in, staggered) only when the screen changes, not on every re-render
function enter() {
  const app = document.getElementById('app');
  app.classList.remove('enter'); void app.offsetWidth;
  app.dataset.screen = view.tab;
  let k = 0; // the Bag tab's discs slide in one after another, so their delay counts discs, not siblings
  [...app.children].forEach((c, i) => c.style.animationDelay = (view.tab === 'bag' && c.classList.contains('item') ? 90 + Math.min(k++, 24) * 40 : Math.min(i, 10) * 30) + 'ms');
  app.classList.add('enter');
}
function go(next) { history.pushState(next, ''); view = next; render(); enter(); scrollTo(0, 0); }
addEventListener('popstate', e => { view = e.state || {tab: 'bag'}; render(); enter(); });

const actions = {
  ...cloudActions,
  async backup() {
    const data = JSON.stringify(state), name = 'disc-golf-bag-backup.json';
    if (window.Capacitor?.isNativePlatform()) { // the Android web view ignores download links, so use the share sheet
      const {Filesystem, Share} = window.Capacitor.Plugins;
      try {
        const {uri} = await Filesystem.writeFile({path: name, data, directory: 'CACHE', encoding: 'utf8'});
        await Share.share({files: [uri]});
      } catch (err) {
        if (!/cancel/i.test(err.message)) { view.message = 'Could not save the backup.'; render(); }
      }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], {type: 'application/json'}));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  restore() { state = view.pending; save(); go({tab: 'bag'}); },
  clear() { state.discs = []; state.examples = false; save(); render(); },
  switch: () => go({tab: 'switch'}),
  hand(id) { state.hand = id; save(); render(); },
  theme(id) { state.theme = id; save(); applyTheme(); render(); },
  style(id) { state.style = id; save(); render(); },
  gapbag(id) { state.active = id; view.dot = null; save(); render(); },
  dot(id) { view.dot = view.dot === id ? null : id; render(); },
  skip() { skipWelcome(); go({tab: 'bag'}); },
  newbag: () => go({tab: 'newbag'}),
  rename() { view.renaming = true; render(); document.getElementById('f-rename').select(); },
  open: id => go({tab: 'disc', id}),
  new: () => go({tab: 'form'}),
  edit: () => go({tab: 'form', id: view.id}),
  camera: () => camera(document.querySelector('form[data-form=disc]')),
  cancel: () => go(view.id ? {tab: 'disc', id: view.id} : {tab: 'bag'}),
  unthrow(i) { state.discs.find(d => d.id === view.id).throws.splice(+i, 1); save(); render(); },
  delete() {
    if (!view.confirm) { view.confirm = true; return render(); }
    state.discs = state.discs.filter(d => d.id !== view.id); save(); go({tab: 'bag'});
  },
  picks: gap => go({tab: 'picks', gap}),
  find(name) { shop.q = name; go({tab: 'shop'}); },
  cond(v) { shop.used = !!v; render(); },
  pick(id) { state.active = id; save(); go({tab: 'bag'}); },
  dropbag() {
    if (!view.confirm) { view.confirm = true; return render(); }
    inPlace(state.active).forEach(d => d.bag = 'storage');
    state.bags = state.bags.filter(b => b.id !== state.active);
    state.active = state.bags[0].id; save(); go({tab: 'switch'});
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-tab],[data-act]');
  if (!el) return;
  if (el.dataset.tab) go({tab: el.dataset.tab});
  else actions[el.dataset.act](el.dataset.id);
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'f-search') for (const it of document.querySelectorAll('#app .item')) it.hidden = !it.textContent.toLowerCase().includes(el.value.trim().toLowerCase());
  if (el.id === 'f-q') { shop.q = el.value; document.getElementById('links').innerHTML = links(); }
  // anything the user types is theirs and is never overwritten
  if (el.form?.dataset.form === 'disc') {
    if (NUMS.includes(el.name)) delete el.form.dataset.auto;
    if (el.name === 'brand') { delete el.form.dataset.autoBrand; suggest(el.form); }
  }
});
// the browser narrows these as the user types
function suggest(form) {
  const b = norm(form.elements.brand.value);
  document.getElementById('names').innerHTML = db.filter(r => norm(r[0]) === b).map(r => `<option value="${esc(r[1])}">`).join('');
}
document.addEventListener('focusin', e => { if (e.target.id === 'f-name' && e.target.form.dataset.form === 'disc') suggest(e.target.form); });

function fill(form) {
  const f = form.elements;
  if (form.dataset.autoBrand) { f.brand.value = ''; delete form.dataset.autoBrand; }
  const hits = lookup(f.name.value, f.brand.value);
  const mayFill = form.dataset.auto || NUMS.every(k => f[k].value === '');
  const note = document.getElementById('found');
  if (hits.length === 1) {
    const [brand, name, ...nums] = hits[0];
    if (!f.brand.value) { f.brand.value = brand; form.dataset.autoBrand = '1'; }
    if (mayFill) { NUMS.forEach((k, i) => f[k].value = nums[i]); form.dataset.auto = '1'; }
    note.textContent = `${mayFill ? 'Filled in' : 'Your numbers are kept. The list has'} ${brand} ${name}: ${nums.join(' ')}`;
    return;
  }
  if (form.dataset.auto) { NUMS.forEach(k => f[k].value = ''); delete form.dataset.auto; }
  if (hits.length) note.textContent = `Made by ${hits.map(r => r[0]).join(', ')}. Enter the brand.`;
  else if (f.name.value.trim()) {
    const q = encodeURIComponent(`${f.brand.value} ${f.name.value} disc flight numbers`);
    note.innerHTML = `Not in our list. <a href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">Search the web</a> or read them off the maker's site.`;
  } else note.textContent = 'Flight numbers fill in when we recognize the disc.';
}

document.addEventListener('change', async e => {
  if (e.target.id === 'f-pickbrand') {
    view.brand = e.target.value;
    history.replaceState(view, ''); // so Back from the shop keeps the brand
    return render();
  }
  if (e.target.id === 'f-restore') {
    const file = e.target.files[0];
    if (!file) return;
    try { view.pending = clean(JSON.parse(await file.text())); view.message = ''; }
    catch (err) { view.pending = null; view.message = 'That file is not a disc bag backup.'; }
    return render();
  }
  if (e.target.form?.dataset.form === 'disc' && ['name', 'brand'].includes(e.target.name)) return fill(e.target.form);
  const what = e.target.dataset.change;
  if (!what) return;
  const d = state.discs.find(x => x.id === view.id);
  if (what === 'move') d.bag = e.target.value;
  if (what === 'lost') d.lostNote = e.target.value;
  save(); if (what === 'move') render();
});

const PHOTO = 512; // pixels per side, about 50 KB each, sharp enough for the disc screen
// full-screen camera with a circle to line the disc up in; the circle is exactly the part that gets saved
async function camera(form) {
  const note = document.getElementById('shot-preview');
  if (!navigator.mediaDevices?.getUserMedia) { note.textContent = 'Camera not available here. Pick a photo instead.'; return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}}, audio: false}); }
  catch (err) { note.textContent = 'Camera blocked. Allow it in your settings, or pick a photo instead.'; return; }
  const box = document.createElement('div');
  box.className = 'cam'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Take a photo of the disc');
  box.innerHTML = '<video playsinline muted autoplay></video><div class="ring"></div><p class="hint">Fit the disc inside the circle</p><div class="bar"><button type="button" data-cam="cancel">Cancel</button><button type="button" class="primary" data-cam="snap">Take photo</button></div>';
  const video = box.querySelector('video');
  video.srcObject = stream;
  const close = () => { stream.getTracks().forEach(t => t.stop()); box.remove(); };
  box.addEventListener('click', e => {
    const what = e.target.dataset.cam;
    if (what === 'cancel') close();
    if (what === 'snap' && video.videoWidth) {
      const ew = video.clientWidth, eh = video.clientHeight, k = Math.max(ew / video.videoWidth, eh / video.videoHeight);
      const d = Math.min(ew, eh) * 0.88; // same size as the ring in style.css
      const c = document.createElement('canvas'); c.width = c.height = PHOTO;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(video, ((ew - d) / 2 + (video.videoWidth * k - ew) / 2) / k, ((eh - d) / 2 + (video.videoHeight * k - eh) / 2) / k, d / k, d / k, 0, 0, PHOTO, PHOTO);
      form.dataset.shot = c.toDataURL('image/jpeg', 0.9);
      note.innerHTML = `<img class="disc" src="${form.dataset.shot}" alt="Your photo"> Photo ready`;
      close();
    }
  });
  document.body.append(box);
  box.querySelector('[data-cam="snap"]').focus();
}

// center-crop and shrink so photos fit in browser storage
async function shrink(file) {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height), c = document.createElement('canvas');
  c.width = c.height = PHOTO;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, PHOTO, PHOTO);
  return c.toDataURL('image/jpeg', 0.9);
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, f = Object.fromEntries(new FormData(form)), type = form.dataset.form;
  if (type === 'throw') {
    state.discs.find(d => d.id === view.id).throws.push({feet: +f.feet, style: f.style, angle: f.angle, date: new Date().toLocaleDateString()});
    save(); render();
  } else if (type === 'auth') {
    await auth(e.submitter?.dataset.mode, f);
  } else if (type === 'rename') {
    if (!f.rename.trim()) return;
    state.bags.find(b => b.id === state.active).name = f.rename.trim(); view.renaming = false; save(); render();
  } else if (type === 'bag') {
    if (!f.name.trim()) return;
    const bag = {id: uid(), name: f.name.trim()};
    state.bags.push(bag); state.active = bag.id; save(); go({tab: 'bag'});
  } else {
    if (!f.name.trim()) return;
    const button = form.querySelector('.primary'); button.disabled = true;
    let photo = form.dataset.shot || null; // a picked file wins over the camera shot
    if (f.photo.size) {
      try { photo = await shrink(f.photo); }
      catch (err) { button.disabled = false; button.textContent = 'That photo could not be read. Pick another'; form.elements.photo.value = ''; return; }
    }
    let d = state.discs.find(x => x.id === view.id);
    if (!d) { d = {id: uid(), photo: '', throws: [], lostNote: ''}; state.discs.push(d); }
    Object.assign(d, {name: f.name.trim(), brand: f.brand, plastic: f.plastic, weight: f.weight, color: f.color, bag: f.bag, speed: +f.speed, glide: +f.glide, turn: +f.turn, fade: +f.fade});
    if (photo) d.photo = photo;
    if (places().some(p => p.id === d.bag)) state.active = d.bag;
    save(); go({tab: 'bag'});
  }
});

history.replaceState(view, '');
render(); enter();
navigator.storage?.persist?.(); // ask the browser not to evict the bag
if (!window.Capacitor) navigator.serviceWorker?.register('sw.js'); // the APK already holds its files
