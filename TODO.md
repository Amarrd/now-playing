# TODO

## Hosting & moving development to the Mac
- [x] Host on GitHub Pages — already live at https://amarrd.github.io/now-playing/, deploying from `main`
- [x] Export edited profiles with `Shift+S` on each visualiser
- [x] Copy exported profiles into `flowDefaultProfiles.json` / `circleDefaultProfiles.json` so they become the defaults
- [ ] Rebuild `bundle.js` on the Mac and push, so the hosted site picks up the new default profiles
- [ ] Note the ACR access key/secret before switching the media PC over (localStorage doesn't carry over to the new URL)
- [ ] On the media PC: open the hosted URL, allow microphone access, re-enter ACR credentials
- [ ] Media PC shortcut to launch in Chrome kiosk mode: `chrome.exe --kiosk https://amarrd.github.io/now-playing/`
- [ ] Once hosted and working, delete the local repo copy on the media PC (push any uncommitted changes first)

## Build & tooling
- [ ] Add `package.json` recording dependencies (`audio-encoder`, `form-data`, `javascript-color-gradient`, `@jaames/iro`, `p5`) and `build` / `dev` scripts, so a fresh clone builds on any machine
- [ ] Add `.gitignore` (`node_modules/`, `.DS_Store`) and remove the committed `.DS_Store`
- [ ] Replace browserify with Vite (dev server with live reload) or esbuild (drop-in faster build)
- [ ] Drop Node polyfills from `acrCloud.js`: use native `FormData` and `crypto.subtle` (HMAC-SHA1) instead of `crypto`, `Buffer` and `form-data` to shrink `bundle.js` (currently ~1.4 MB)
- [ ] Optional: build and deploy via a GitHub Action (e.g. to GitHub Pages) and stop committing `bundle.js`

## Bugs
- [ ] `acrCloud.js` `submitCredentials`: `status.code === (3001 || 3014)` only matches 3001, so invalid credentials returning 3014 are treated as valid
- [ ] `script.js` `saveToFile`: `document.removeChild(download)` throws because the link was never appended; remove it and call `URL.revokeObjectURL(url)` instead
- [ ] `index.html` line 5: Google Fonts link uses curly quotes (`“...”`) instead of straight quotes, so Roboto never loads

## Code tidy-up
- [ ] Replace inline `onclick="myBundle.foo()"` handlers with `addEventListener`, removing most of the wrapper exports in `script.js`
- [ ] Remove dead code: `barVisualiser.js` (imported but not selectable) and `circleP5test.js` (unused experiment)
- [ ] Optional: extract shared constructor setup from the visualisers into a base class
