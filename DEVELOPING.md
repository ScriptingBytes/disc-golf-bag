# Disc golf bag

Installable web app: track discs, bags and throws, spot gaps, search shops. Works offline. No build step, no server code.

- Run locally: `python3 -m http.server`, then open http://localhost:8000
- Test: `python3 test.py`
- Publish: upload this folder to any HTTPS static host (GitHub Pages: Settings > Pages > deploy from branch)
- Install on a phone: open the site, then "Add to Home Screen" (iPhone Safari) or "Install app" (Android Chrome)

## Android app

GitHub builds the APK on every push to `main` (`.github/workflows/android.yml`).
To publish it under Releases, add a repository secret `ANDROID_KEYSTORE_B64` (Settings > Secrets and variables > Actions): the base64 text of a keystore with alias `androiddebugkey` and password `android`. Keep that file private. Android only installs updates signed with the same key.

Discs are saved on the device only. Use Settings > Back up to keep a copy.

## Before a public launch

`discs.js` comes from github.com/Tcutts713/disc_golf_discs, which collected it from trydiscs.com. Get permission from the source first.

## Accounts (Supabase)

Accounts are optional and off until `config.js` has a project URL and anon key.
1. Create a Supabase project, then run `supabase.sql` in its SQL editor.
2. Put the project URL and anon key in `config.js`.
3. `python3 test_cloud.py` checks sign-up, sync, a second phone and conflicts against a fake server.
