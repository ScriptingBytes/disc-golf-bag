"""End-to-end check: python3 test.py  (needs playwright)"""
import functools, http.server, pathlib, tempfile, threading
from playwright.sync_api import sync_playwright

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(pathlib.Path(__file__).parent)))
threading.Thread(target=server.serve_forever, daemon=True).start()
tmp = pathlib.Path(tempfile.mkdtemp())

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    context = browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True, permissions=['camera'])
    context.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    context.route('**/config.js', lambda r: r.fulfill(content_type='text/javascript', body="const CLOUD={url:'',key:''};"))
    pg = context.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(f'http://127.0.0.1:{server.server_port}/')
    text = lambda: pg.inner_text('#app')
    nav = lambda name: pg.click(f'nav >> text={name}')
    def enter(sel, value): pg.fill(sel, value); pg.press(sel, 'Tab')

    nav('Gaps'); assert 'Destroyer and Wraith' in text()
    # overlapping disc images: the leftmost disc is painted last, so it is on top
    names = pg.eval_on_selector_all('.card .stack', 'els => els.map(e => e.children.length)'); assert names and names[0] == 2, 'overlap images'
    assert pg.evaluate('''() => { const s = document.querySelector(".card .stack"), [a, b] = [...s.children].map(e => e.getBoundingClientRect());
      const top = document.elementFromPoint((b.left + a.right) / 2, (a.top + a.bottom) / 2); return a.left < b.left && b.left < a.right && s.children[0].contains(top) }'''), 'left disc must be on top'
    nav('Bag'); pg.click('[aria-label="Rename this bag"]')
    pg.fill('#f-rename', 'Course bag'); pg.click('text=Save'); assert 'course bag' in text().lower(), 'rename'
    assert pg.locator('[aria-label="Rename this bag"]').count() == 1
    nav('Gaps'); assert 'Course bag' in text(), 'renamed bag shows on gaps'
    # switch and new-bag icons live on the Bag tab
    nav('Bag'); assert pg.locator('[aria-label="Switch bag"]').count() == 1 and pg.locator('[aria-label="New bag"]').count() == 1
    pg.click('[aria-label="New bag"]'); pg.fill('#f-name', 'Backup bag'); pg.click('text=Create bag')
    pg.wait_for_selector('h1:has-text("Backup bag")'); assert 'nothing here yet' in text().lower(), 'new bag is empty and shown'
    pg.click('[aria-label="Switch bag"]'); pg.click('.item:has-text("Course bag")'); pg.wait_for_selector('h1:has-text("Course bag")')
    assert 'Settings' in pg.inner_text('nav') and 'My bags' not in pg.inner_text('nav')
    nav('Gaps')
    # many copies of one disc make one overlap line, not a pile of pairs; tapping a dot names it
    pg.evaluate('''() => { for (let i = 0; i < 3; i++) state.discs.push({...state.discs.find(d => d.name === "Destroyer"), id: "dup" + i}); save(); render(); }''')
    nav('Gaps'); assert pg.locator('.card:has(h2:text-is("Overlap")) .row').count() <= 2, 'overlaps must be grouped'
    assert 'Destroyer ×4' in text(), 'copies counted'
    pg.click('.dot >> nth=0'); assert pg.locator('.caption .num').count() >= 1, 'dot names the disc'
    # throwing hand and style mirror the chart; another bag with discs adds a bag picker
    left = pg.inner_text('.row.mute span >> nth=0')
    nav('Settings'); pg.click('button:text-is("Left hand")'); nav('Gaps'); assert pg.inner_text('.row.mute span >> nth=0') != left, 'left hand mirrors'
    nav('Settings'); pg.click('button:text-is("Forehand")'); nav('Gaps'); assert pg.inner_text('.row.mute span >> nth=0') == left, 'left-hand forehand is mirrored back'
    nav('Settings'); pg.click('button:text-is("Right hand")'); pg.click('button:text-is("Backhand")')
    pg.evaluate('''() => { state.discs.find(d => d.name === "Wraith").bag = state.bags.find(b => b.name === "Backup bag").id; save(); render(); }''')
    nav('Gaps'); assert pg.locator('.chips button').count() == 2, 'bag picker with two bags'
    pg.click('.chips button[aria-pressed="false"]'); assert 'backup bag' in text().lower()
    pg.click('.chips button[aria-pressed="false"]')
    nav('Settings'); bg = lambda: pg.evaluate("getComputedStyle(document.body).backgroundColor")
    pg.click('button:text-is("Dark")'); assert bg() == 'rgb(18, 18, 22)', 'dark theme'
    pg.reload(); assert bg() == 'rgb(18, 18, 22)', 'dark survives reload'
    pg.click('nav >> text=Settings'); pg.click('button:text-is("Light")'); assert bg() == 'rgb(255, 255, 255)', 'light theme'
    pg.click('button:text-is("System")'); assert pg.evaluate("document.documentElement.dataset.theme") == 'system'
    # shop starts empty
    nav('Shop'); assert pg.input_value('#f-q') == '', 'shop search starts blank'
    nav('Gaps')
    pg.click('[aria-label="Choose a disc: Understable distance driver"]')
    assert pg.locator('#f-pickbrand option').count() > 10, 'only a few brands'
    pg.select_option('#f-pickbrand', 'Discraft'); first = pg.locator('button.item').first
    assert 'Discraft' in first.inner_text(); first.click()
    assert pg.input_value('#f-q').startswith('Discraft ')
    pg.go_back(); assert pg.input_value('#f-pickbrand') == 'Discraft', 'brand lost on back'
    nav('Bag'); pg.click('[aria-label="Add a disc"]')
    pg.click('text=Use the camera'); pg.wait_for_selector('.cam .ring'); pg.wait_for_function('document.querySelector(".cam video").videoWidth > 0')
    pg.click('[data-cam=snap]'); assert pg.locator('.cam').count() == 0 and pg.locator('#shot-preview img').count() == 1, 'camera shot'
    assert pg.eval_on_selector('#shot-preview img', 'i => i.naturalWidth') == 512, 'low-resolution photo'
    enter('#f-name', 'Camera disc'); pg.fill('#f-speed', '5'); pg.fill('#f-glide', '5'); pg.fill('#f-turn', '0'); pg.fill('#f-fade', '2')
    pg.click('text=Save disc'); assert pg.locator('button.item:has-text("Camera disc") img.disc').count() == 1, 'photo not saved'
    pg.click('[aria-label="Add a disc"]'); pg.click('text=Use the camera'); pg.click('[data-cam=cancel]'); assert pg.locator('.cam').count() == 0
    pg.click('text=Cancel')
    nav('Bag'); pg.click('[aria-label="Add a disc"]')
    pg.focus('#f-name'); assert pg.locator('#names option').count() == 0
    enter('#f-brand', 'Innova'); pg.focus('#f-name'); assert pg.locator('#names option').count() > 100
    enter('#f-name', 'Sidewinder'); assert pg.input_value('#f-turn') == '-3'
    pg.set_input_files('#f-photo', str(pathlib.Path(__file__).parent / 'icon-192.png')); pg.click('text=Save disc')
    pg.click('button.item:has-text("Sidewinder")'); pg.fill('#f-feet', '300'); pg.click('text=Save throw'); assert '300 ft' in text()
    pg.go_back(); assert pg.locator('.item').count() > 0, 'back button'
    pg.reload(); assert 'Sidewinder' in text(), 'not saved'

    nav('Settings')
    with pg.expect_download() as dl: pg.click('text=Back up my discs')
    backup = tmp / 'backup.json'; dl.value.save_as(backup)
    nav('Bag'); pg.click('text=Remove the examples'); assert 'Sidewinder' not in text()
    nav('Settings'); pg.set_input_files('#f-restore', str(backup)); pg.click('text=from the file'); assert 'Sidewinder' in text(), 'restore'

    bad = tmp / 'bad.json'; bad.write_text('{"nope":1}')
    nav('Settings'); pg.set_input_files('#f-restore', str(bad)); pg.wait_for_selector('text=not a disc bag backup')
    bad.write_text('{"bags":[{"id":"main","name":"<img src=x onerror=alert(1)>"}],"discs":[{"name":"x","speed":"<b>","color":"url(//e)","bag":"main"}]}')
    pg.set_input_files('#f-restore', str(bad)); pg.click('text=from the file')
    assert pg.locator('#app img, #app b').count() == 0, 'markup from a backup file ran'

    pg.evaluate('navigator.serviceWorker.ready'); context.set_offline(True); pg.reload(); assert pg.locator('.item').count() > 0, 'offline'
    # inside the APK, backup goes through the Android share sheet instead of a download
    context.set_offline(False)
    app = context.new_page(); app.on('pageerror', lambda e: errors.append(str(e)))
    app.add_init_script("""window.shared = null; window.Capacitor = {isNativePlatform: () => true, Plugins: {
        Filesystem: {writeFile: async o => { window.written = o.data; return {uri: 'file:///cache/' + o.path}; }},
        Share: {share: async o => { window.shared = o.files[0]; }}}};""")
    app.goto(pg.url); app.click('nav >> text=Settings'); app.click('text=Back up my discs')
    app.wait_for_function('window.shared')
    assert app.evaluate('JSON.parse(window.written).bags.length') >= 1
    assert not errors, errors
    print('ok'); browser.close()
