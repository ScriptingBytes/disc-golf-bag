"""End-to-end check: python3 test.py  (needs playwright)"""
import functools, http.server, pathlib, tempfile, threading
from playwright.sync_api import sync_playwright

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(pathlib.Path(__file__).parent)))
threading.Thread(target=server.serve_forever, daemon=True).start()
tmp = pathlib.Path(tempfile.mkdtemp())

with sync_playwright() as p:
    browser = p.chromium.launch()
    context = browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
    context.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    pg = context.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(f'http://127.0.0.1:{server.server_port}/')
    text = lambda: pg.inner_text('#app')
    nav = lambda name: pg.click(f'nav >> text={name}')
    def enter(sel, value): pg.fill(sel, value); pg.press(sel, 'Tab')

    nav('Gaps'); assert 'Destroyer and Wraith' in text()
    pg.click('[aria-label="Choose a disc: Understable distance driver"]')
    assert pg.locator('#f-pickbrand option').count() > 10, 'only a few brands'
    pg.select_option('#f-pickbrand', 'Discraft'); first = pg.locator('button.item').first
    assert 'Discraft' in first.inner_text(); first.click()
    assert pg.input_value('#f-q').startswith('Discraft ')
    pg.go_back(); assert pg.input_value('#f-pickbrand') == 'Discraft', 'brand lost on back'
    nav('Bag'); pg.click('text=Add a disc')
    pg.focus('#f-name'); assert pg.locator('#names option').count() == 0
    enter('#f-brand', 'Innova'); pg.focus('#f-name'); assert pg.locator('#names option').count() > 100
    enter('#f-name', 'Sidewinder'); assert pg.input_value('#f-turn') == '-3'
    pg.set_input_files('#f-photo', str(pathlib.Path(__file__).parent / 'icon-192.png')); pg.click('text=Save disc')
    pg.click('button.item:has-text("Sidewinder")'); pg.fill('#f-feet', '300'); pg.click('text=Save throw'); assert '300 ft' in text()
    pg.go_back(); assert 'add a disc' in text().lower(), 'back button'
    pg.reload(); assert 'Sidewinder' in text(), 'not saved'

    nav('My bags')
    with pg.expect_download() as dl: pg.click('text=Back up my discs')
    backup = tmp / 'backup.json'; dl.value.save_as(backup)
    nav('Bag'); pg.click('text=Remove the examples'); assert 'Sidewinder' not in text()
    nav('My bags'); pg.set_input_files('#f-restore', str(backup)); pg.click('text=from the file'); assert 'Sidewinder' in text(), 'restore'

    bad = tmp / 'bad.json'; bad.write_text('{"nope":1}')
    nav('My bags'); pg.set_input_files('#f-restore', str(bad)); pg.wait_for_selector('text=not a disc bag backup')
    bad.write_text('{"bags":[{"id":"main","name":"<img src=x onerror=alert(1)>"}],"discs":[{"name":"x","speed":"<b>","color":"url(//e)","bag":"main"}]}')
    pg.set_input_files('#f-restore', str(bad)); pg.click('text=from the file')
    assert pg.locator('#app img, #app b').count() == 0, 'markup from a backup file ran'

    pg.evaluate('navigator.serviceWorker.ready'); context.set_offline(True); pg.reload(); assert 'add a disc' in text().lower(), 'offline'
    # inside the APK, backup goes through the Android share sheet instead of a download
    context.set_offline(False)
    app = context.new_page(); app.on('pageerror', lambda e: errors.append(str(e)))
    app.add_init_script("""window.shared = null; window.Capacitor = {isNativePlatform: () => true, Plugins: {
        Filesystem: {writeFile: async o => { window.written = o.data; return {uri: 'file:///cache/' + o.path}; }},
        Share: {share: async o => { window.shared = o.files[0]; }}}};""")
    app.goto(pg.url); app.click('nav >> text=My bags'); app.click('text=Back up my discs')
    app.wait_for_function('window.shared')
    assert app.evaluate('JSON.parse(window.written).bags.length') >= 1
    assert not errors, errors
    print('ok'); browser.close()
