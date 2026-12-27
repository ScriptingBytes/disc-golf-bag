# Accounts test against a fake Supabase (no network): sign up, sync, second phone, conflict, sign out.
import functools, http.server, json, threading, time
from playwright.sync_api import sync_playwright

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8771), functools.partial(Q, directory='.'))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:8771/index.html'
PAGES = []
store = {'row': None, 'n': 0, 'unexpected': []}  # the fake database: one row, as RLS would show one person
SESSION = {'access_token': 'a.b.c', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 9999999999, 'refresh_token': 'r',
           'user': {'id': 'u1', 'aud': 'authenticated', 'email': 'me@example.com', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2026-01-01T00:00:00Z'}}

def fake(route, request):
    u, one = request.url, 'pgrst.object' in (request.headers.get('accept') or '')
    def send(body, status=200): route.fulfill(status=status, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(body))
    if request.method == 'OPTIONS':
        return route.fulfill(status=204, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
    if '/auth/v1/signup' in u or '/auth/v1/token' in u: return send(SESSION)
    if '/rest/v1/rpc/delete_my_account' in u: store['deleted'] = True; store['row'] = None; return send(None)
    if '/auth/v1/logout' in u: return route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
    if '/rest/v1/user_data' in u and request.method == 'GET':
        row = store['row']
        return send(row if one else ([row] if row else [])) if row or not one else send({'message': 'none'}, 406)
    if '/rest/v1/user_data' in u and request.method == 'POST':
        store['n'] += 1; store['row'] = {'data': request.post_data_json['data'], 'updated_at': f'2026-01-01T00:00:{store["n"]:02d}Z'}
        return send({'updated_at': store['row']['updated_at']} if one else [{'updated_at': store['row']['updated_at']}], 201)
    store['unexpected'].append(request.method + ' ' + u); send({}, 404)

def phone(b, skip=True):
    ctx = b.new_context(viewport={'width': 390, 'height': 844})
    if skip: ctx.add_init_script("localStorage.setItem('discbag-welcome', 'skipped')")
    ctx.route('**/config.js', lambda r: r.fulfill(content_type='text/javascript', body="const CLOUD={url:'https://fake.supabase.co',key:'anon'};"))
    ctx.route('https://fake.supabase.co/**', fake); pg = ctx.new_page(); pg.goto(URL); PAGES.append(pg); return pg
def nav(pg, name): pg.click(f'nav >> text={name}')
def sign_in(pg, mode='Sign in'):
    nav(pg, 'Settings'); pg.fill('#f-email', 'me@example.com'); pg.fill('#f-password', 'password1'); pg.click(f'button:text-is("{mode}")')
def add_disc(pg, name):
    nav(pg, 'Bag'); pg.click('[aria-label="Add a disc"]'); pg.fill('#f-name', name); pg.click('text=Save disc')
def wait(cond, what, pg=None):
    for _ in range(80):
        if cond(): return
        (pg or PAGES[-1]).wait_for_timeout(100)  # sleeping would stall the fake server, which runs on this thread
    raise AssertionError(what + ' ' + str(store['unexpected']))
names = lambda: [d['name'] for d in store['row']['data']['discs']] if store['row'] else []

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-fake-ui-for-media-stream'])
    # no keys configured: no account card at all
    nokeys = b.new_context(); nokeys.route('**/config.js', lambda r: r.fulfill(content_type='text/javascript', body="const CLOUD={url:'',key:''};"))
    plain = nokeys.new_page(); plain.goto(URL); assert 'Welcome' not in plain.inner_text('body'), 'no welcome without keys'
    nav(plain, 'Settings'); assert 'Create account' not in plain.inner_text('body') and 'Back up my discs' in plain.inner_text('body'), 'account form without keys'

    # first launch with keys: welcome screen with the lost-benefits list and a skip; skipping is remembered
    w = phone(b, skip=False); assert 'welcome to disc bag' in w.inner_text('body').lower() and 'without an account you lose' in w.inner_text('body').lower()
    assert w.locator('nav').is_hidden(), 'no tabs on the welcome screen'
    w.click('text=Continue without an account'); w.wait_for_selector('nav >> text=Bag'); w.reload(); assert w.locator('nav').is_visible(), 'skip is remembered'
    # signing up from the welcome screen lands on the Bag tab
    w2 = phone(b, skip=False); w2.fill('#f-email', 'me@example.com'); w2.fill('#f-password', 'password1'); w2.click('button:text-is("Create account")')
    w2.wait_for_selector('nav >> text=Bag'); assert 'tournament bag' in w2.inner_text('#app').lower()
    nav(w2, 'Settings'); w2.click('text=Delete my account'); assert 'tap again' in w2.inner_text('#app').lower() and not store.get('deleted'), 'first tap only arms'
    w2.click('text=Tap again'); wait(lambda: store.get('deleted'), 'account deleted'); w2.wait_for_selector('text=were deleted'); assert w2.locator('button:text-is("Create account")').count() == 1

    one = phone(b); sign_in(one, 'Create account'); one.wait_for_selector('text=me@example.com')
    assert store['row'] is None, 'example discs must not be uploaded'
    add_disc(one, 'Pilot'); wait(lambda: 'Pilot' in names(), 'first upload')

    two = phone(b); sign_in(two); two.wait_for_selector('text=Synced')  # a second phone with only examples takes the account's discs
    nav(two, 'Bag'); assert 'pilot' in two.inner_text('body').lower(), 'second phone pulled'
    add_disc(two, 'Magnet'); wait(lambda: 'Magnet' in names(), 'second phone upload')

    three = phone(b); add_disc(three, 'Hex')  # real data that never synced, so signing in must ask
    sign_in(three); three.wait_for_selector('text=Which discs?')
    assert 'Hex' not in names(), 'nothing may be overwritten before the choice'
    three.click('text=Use my account'); three.wait_for_selector('text=Synced'); nav(three, 'Bag')
    assert 'magnet' in three.inner_text('body').lower() and 'hex' not in three.inner_text('body').lower()

    four = phone(b); add_disc(four, 'Hex'); sign_in(four); four.wait_for_selector('text=Which discs?')
    four.click('text=Replace my account'); wait(lambda: 'Hex' in names() and 'Pilot' not in names(), 'phone wins')

    four.click('text=Sign out'); four.wait_for_selector('button:text-is("Sign in")'); nav(four, 'Bag')
    assert 'hex' in four.inner_text('body').lower(), 'discs stay after sign out'
    assert not store['unexpected'], store['unexpected']
    print('ok'); b.close()
