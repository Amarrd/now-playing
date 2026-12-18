# now-playing

A visualiser that adds profiles and control functionality to a range of JS canvas-based animations. It can optionally provide song information via an integration with ACRCloud.

Click the visuals or press 'M' to open the controls. From there you can switch visualiser, pick one of its profiles, and edit, save or reset it. If a song has been detected, details can be toggled by pressing 'S'.

The profile changes every minute, except while the controls are open. Songs are identified automatically once ACRCloud credentials have been entered, but not while it's silent. After a miss it waits 1 minute before trying again, then 2, 4 and so on up to 10, as ACRCloud's free plan only allows 100 lookups. If the limit is reached it pauses until the next day (midnight UTC), even if the app is reopened; turning auto identify off and on again tries sooner. Both can be changed in the controls, and go back to these defaults when the page is reloaded.

An Xbox controller works too. Press one of its buttons with the page open for the browser to find it. The mouse cursor is hidden while you use it, or after a few seconds without moving the mouse.

| Key | Controller | Panel closed | Panel open |
|---|---|---|---|
| M | Menu | Open | Close (so does Escape or B) |
| Left / Right | D-pad or left stick | Switch visualiser | Adjust the highlighted control (hold to go faster) |
| Up / Down | D-pad or left stick | Switch profile | Move the highlight |
| [ / ] | LB / RB | | Switch tab |
| Enter | A | | Press the highlighted control |
| | LT / RT | | Switch profile |
| S | X | Show or hide song details | Same |
| | Y | Identify the song | Same |
| | Click the right stick | | Save the profile |
| Ctrl+Z or Cmd+Z | Click the left stick | | Undo the last change to this profile, including a reset |
| F | View | Fullscreen on or off | Same |
| Shift+S | | Download the profiles as a file | Same |

An access key & access secret will be required to use the identification functionality. Accounts with a free trial, plus a limited number of free requests, can be created at [ACR's website](https://www.acrcloud.com/). Keys should be created for an 'Audio & Video Recognition' project.

Press 'L' to show or hide an input level meter, for setting the gain of whatever feeds the audio input.

Press 'B' to show or hide a bass monitor, comparing the bass in the music with the level that Flow Field's Bass thickness and Bass curve follow, and when it thinks new notes start.

Press 'N' to turn volume normalising on or off (on by default). It evens out the input level, so the visualisers look similar at any amp volume, a little livelier when it's louder.

Access credentials and saved profiles are stored in your browser's local storage.

## Adding a control

Each visualiser lists its settings, and the panel builds the controls from the list. Adding one is a line in `settings`, e.g. in `circleVisualiser.js`:

```js
{ key: 'ringCount', label: 'Ring count', type: 'slider', tab: 'Shape', min: 1, max: 30, default: 10 }
```

Read it when drawing with `this.profile.ringCount`. `default` is used by any profile that doesn't have the setting yet, and a new `tab` name creates the tab. The types are listed in `controls/index.js`. Settings shared by every visualiser are in `appSettings` in `script.js`.

## Building

Requires Node.js. Install dependencies once with `npm install`, then:

- `npm run dev` builds `bundle.js`, rebuilds on every change and serves the site at http://127.0.0.1:8000 with live reload.
- `npm run build` writes a minified `bundle.js`.
- `npm run lint` checks the code for likely mistakes with ESLint.

To develop without music playing, add `?audio=synth` to the URL (e.g. http://127.0.0.1:8000/?audio=synth). A generated beat replaces the microphone, starting on your first click or key press. It's silent: only the visualisers hear it. Add `&sweep` as well to turn it slowly down and back up, with sound and the current level on screen. Or add `&sections` to swap every 8 seconds between a quiet, sparse passage and a heavy one. See `synthAudio.js` to change the tempo, patterns or chords.

## Sound lab

`lab.html` (http://127.0.0.1:8000/lab.html) shows what the visualisers hear and what they do with it, live, from a test beat, a music file or the audio input. It's for comparing ways of reacting to the music before changing a visualiser. The band signals it shows come from `soundSignals.js`, and any visualiser can read them, e.g. `this.microphone.signals.bands.mid.hit`. They're for adding effects on top: replacing the visualisers' main response with them was tried and taken out, as sharing hits across a whole band lost the ripples that come from each dot following its own slice of sound. It runs the app's own audio code, but has its own copy of the Circles size and colour steps (`updateDot` in `lab.js`), so keep that in step with `circleVisualiser.js`.

Each deploy is stamped with its commit id. The deployed app checks for a newer one every minute and offers to refresh: A, Enter or a click to do it, B or Escape to dismiss. See `updates.js`.

`bundle.js` is not committed. Each push to `main` runs a GitHub Action (`.github/workflows/deploy.yml`) that builds it and deploys the site to GitHub Pages.
