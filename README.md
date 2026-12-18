# now-playing

A visualiser that adds profiles and control functionality to a range of JS canvas-based animations. It can optionally provide song information via an integration with ACRCloud.

Visualiser types can be cycled through using the arrows on the top left and right of the window.

Profiles can be edited and saved, with an option to restore to the default. 

Controls can be toggled by clicking anywhere on the screen. If a song has been detected, details can be toggled by pressing 'S'.

An access key & access secret will be required to use the identification functionality. Accounts with a free trial, plus a limited number of free requests, can be created at [ACR's website](https://www.acrcloud.com/). Keys should be created for an 'Audio & Video Recognition' project.

Press 'L' to show or hide an input level meter, for setting the gain of whatever feeds the audio input.

Press 'N' to turn volume normalising on or off (off by default). It evens out the input level, so the visualisers look similar at any amp volume, a little livelier when it's louder.

Access credentials and saved profiles are stored in your browser's local storage.

## Building

Requires Node.js. Install dependencies once with `npm install`, then:

- `npm run dev` builds `bundle.js`, rebuilds on every change and serves the site at http://127.0.0.1:8000 with live reload.
- `npm run build` writes a minified `bundle.js`.
- `npm run lint` checks the code for likely mistakes with ESLint.

To develop without music playing, add `?audio=synth` to the URL (e.g. http://127.0.0.1:8000/?audio=synth). A generated beat replaces the microphone, starting on your first click or key press. It's silent: only the visualisers hear it. Add `&sweep` as well to turn it slowly down and back up, with sound and the current level on screen. See `synthAudio.js` to change the tempo, patterns or chords.

`bundle.js` is not committed. Each push to `main` runs a GitHub Action (`.github/workflows/deploy.yml`) that builds it and deploys the site to GitHub Pages.
