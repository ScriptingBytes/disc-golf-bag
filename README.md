# Disc golf bag

Installable web app: track discs, bags and throws, spot gaps, search shops. Works offline. No build step, no server code.

- Run locally: `python3 -m http.server`, then open http://localhost:8000
- Test: `python3 test.py`
- Publish: upload this folder to any HTTPS static host (GitHub Pages: Settings > Pages > deploy from branch)
- Install on a phone: open the site, then "Add to Home Screen" (iPhone Safari) or "Install app" (Android Chrome)

Discs are saved on the device only. Use My bags > Back up to keep a copy.

## Before a public launch

`discs.js` comes from github.com/Tcutts713/disc_golf_discs, which collected it from trydiscs.com. Get permission from the source first.
