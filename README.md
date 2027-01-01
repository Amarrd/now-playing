# now-playing

A visualiser that adds profiles and control functionality to a range of JS canvas-based animations. It can optionally provide song information via an integration with ACRCloud.

Click the visuals or press 'M' to open the controls. From there you can switch visualiser, pick one of its profiles, and edit, save, reset, copy or delete it. Copy adds a new profile at the end, including any unsaved changes, and saves it straight away. Undo brings back a deleted profile, until something else is changed or the page is reloaded. If a song has been detected, details can be toggled by pressing 'S'.

The profile changes every minute, except while the controls are open. Turn on Shuffle visualisers in the General tab to switch to a random profile of a different visualiser each time instead. To stay on one for a while, lock it with A or Enter while the controls are closed, and press again to unlock. The lock isn't remembered between visits. Songs are identified automatically once ACRCloud credentials have been entered, but not while it's silent. After 5 seconds of silence the song details are hidden, and once there's been 3 seconds of music again it looks up what's playing. After a miss it waits 1 minute before trying again, then 2, 4 and so on up to 10, as ACRCloud's free plan only allows 100 lookups. If the limit is reached it pauses until the next day (midnight UTC), even if the app is reopened; turning auto identify off and on again tries sooner. Both can be changed in the controls, and are remembered between visits.

An Xbox controller works too. Press one of its buttons with the page open for the browser to find it. The mouse cursor is hidden while you use it, or after a few seconds without moving the mouse. The buttons are listed below, and in the app under Controller buttons in the General tab.

In Flock, the right stick and triggers, or the keys below, move the camera while the controls are closed. A reset icon shows in the corner until you click the right stick, press 0 or click the icon to go back. This is never saved in the profile. It stays through profile changes, but not when switching visualiser.

| Key | Controller | Panel closed | Panel open |
|---|---|---|---|
| M | Menu | Open | Close (so does Escape or B) |
| Left / Right | D-pad or left stick | Switch visualiser | Adjust the highlighted control (hold to go faster) |
| Up / Down | D-pad or left stick | Switch profile | Move the highlight |
| [ / ] | LB / RB | | Switch tab |
| Enter | A | Lock or unlock the profile | Press the highlighted control |
| - / + | LT / RT | Zoom out or in (Flock) | Switch profile |
| Shift + arrows | Right stick | Rotate the camera (Flock) | |
| S | | Show or hide song details | Same |
| | X | Show or hide song details | Put the highlighted setting back to its saved value |
| H | Click the left stick (controls closed) | Show or hide the listening history | Switch to it |
| | Y | Identify the song | Same |
| 0 | Click the right stick | Reset the camera (Flock) | Save the profile |
| Ctrl+Z or Cmd+Z | Click the left stick | | Undo the last change to this profile, including a reset, or bring back one just deleted |
| F | View | Fullscreen on or off | Same |
| Shift+S | | Download the profiles as a file | Same |

An access key & access secret will be required to use the identification functionality. Accounts with a free trial, plus a limited number of free requests, can be created at [ACR's website](https://www.acrcloud.com/). Keys should be created for an 'Audio & Video Recognition' project.

When running the app locally, the keys can go in a file instead of being typed in: copy `environment.example.json` to `environment.json` and fill it in, then reload. Git ignores `environment.json`, and it isn't part of the live site, where the keys are still entered in the app. If the file has keys, they're used instead of any entered in the app.

The album comes from [MusicBrainz](https://musicbrainz.org/), which is free and needs no key, preferring the full album over a single or compilation. The song's ISRC (its recording code) is sent to look it up. If there's no answer within about 4 seconds, ACRCloud's album is shown. The listening history saves whichever album was shown.

Press 'L' to show or hide an input level meter, for setting the gain of whatever feeds the audio input.

Press 'B' to show or hide a bass monitor, comparing the bass in the music with the level that Flow's Bass thickness and Bass curve and Flock's Bass wave follow, and when it thinks new notes start.

Press 'P' to show or hide a performance bar: frames a second, a graph of the last 4 seconds with late frames in orange, the slowest frame in that time, how long the app's own code takes each frame, and the size being drawn. A low frame rate with a low code time means the graphics card can't keep up, so try a smaller window. A high code time means the processor can't, so try fewer birds or particles.

Press 'N' to turn volume normalising on or off (on by default). It evens out the input level, so the visualisers look similar at any amp volume, a little livelier when it's louder.

The songs identified are kept in a listening history, on the left. A session starts with its first song, and ends after 45 minutes without music. Up and Down scroll through its songs, newest first, and Left and Right switch to an older or newer session.

Access credentials, saved profiles, app-wide settings and the listening history are stored in your browser's local storage.

## Sharing profiles between devices

Profiles can be shared through a private GitHub repo, `now-playing-data`, set at the top of `dataRepo.js`. To connect a device:

1. On GitHub, create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with access to only that repo, and Contents set to Read and write. Use one for each device, so each can be revoked separately.
2. In the app, choose Share profiles between devices in the General tab, and paste it in. It's kept in that browser's local storage.

Save still only saves on the device. Push, next to it, commits the selected profile as it was last saved. Any others waiting to be pushed keep their dot until you select and push them. Other devices fetch them when the page loads, or when they push. While the app is open, it also checks every minute and offers to sync if another device has pushed: A, Enter or a click to do it, B or Escape to dismiss. Syncing doesn't reload the page.

Fetching never replaces a profile with changes that haven't been pushed. Small dots in the controls mark the profiles and settings that differ from the shared ones: hollow for changes that haven't been saved, solid for those saved but not pushed. Press a setting's hollow dot to put just that setting back to its saved value. If another device has pushed a different version too, Push says which: press it again to replace theirs, or Reset to use it. Copies are pushed like any other profile. Delete asks whether to push it straight away. If you only delete it here, your other devices keep it, and it can't be pushed later, as a deleted profile can't be selected: undo it and delete it again instead. If a profile was deleted here but changed on another device, it comes back. Reset goes back to the shared version, or to `defaultProfiles.json` if the profile has never been pushed. To bring back a default after that, or one that was deleted, remove its entry from the visualiser's file in the data repo. Deleted profiles are `null` there.

Without a token, or offline, the app works as before. `profileStorage.js` explains how the versions are layered.

## Adding a control

Each visualiser lists its settings, and the panel builds the controls from the list. Adding one is a line in `settings`, e.g. in `visualisers/circles/index.js`:

```js
{ key: 'ringCount', label: 'Ring count', type: 'slider', tab: 'Shape', min: 1, max: 30, default: 10 }
```

Read it when drawing with `this.profile.ringCount`. `default` is used by any profile that doesn't have the setting yet, and a new `tab` name creates the tab. The types are listed in `controls/index.js`. Settings shared by every visualiser are in `appSettings` in `script.js`.

To colour by a gradient, give each default profile a `gradientColours` list of at least two hex colours, and add `...gradientSettings(this)` to `settings` for the controls that edit it (`visualisers/gradientSettings.js`). Circles and Flock both do this.

## Adding a visualiser

Each visualiser has its own folder in `visualisers/`. To add one:

1. Create a folder with the two files below.
2. Add it to the end of the list in `visualisers/index.js`.

The app does the rest: the canvas, the audio, switching, the controls panel, saving, undo, and matching the panel's colour to the profile.

`visualisers/pulse/defaultProfiles.json` has the starting profiles, at least one. Anything left out uses the setting's `default`:

```json
[{ "hue": 200 }, { "hue": 20, "size": 80 }]
```

`visualisers/pulse/index.js` is a circle that grows with the volume:

```js
const BaseVisualiser = require('../baseVisualiser');

class PulseVisualiser extends BaseVisualiser {
    static title = 'Pulse';
    static defaultProfiles = require('./defaultProfiles.json');

    constructor(audioPromise, pickProfile) {
        super(audioPromise, pickProfile);
        // Set up any fields of your own here, before start()
        this.start();
    }

    get settings() {
        return [
            { key: 'size', label: 'Size', type: 'slider', tab: 'Shape', min: 10, max: 100, default: 50 },
            { key: 'hue', label: 'Hue', type: 'hue', tab: 'Colour', default: 180 },
        ];
    }

    // Colours the panel and the profile buttons. Called without an index for the current profile
    getProfileHue(index = this.profileIndex) {
        return this.profiles[index].hue;
    }

    // Called for every frame
    draw() {
        const { width, height } = this.canvas;
        this.ctx.clearRect(0, 0, width, height);
        this.ctx.beginPath();
        this.ctx.arc(width / 2, height / 2, this.microphone.getVolume() * this.profile.size * 20, 0, 2 * Math.PI);
        this.ctx.fillStyle = `hsl(${this.profile.hue}, 100%, 50%)`;
        this.ctx.fill();
    }
}

module.exports = PulseVisualiser;
```

Things to know:

- The title is also the name its profiles are saved under, so changing it later loses any saved ones.
- Saved profiles are matched to `defaultProfiles.json` by position, so add new ones at the end and don't remove any. Delete them in the app instead.
- For the sound, `this.microphone` has `getVolume()`, `getSamples()` (the level of each slice of sound, low to high), `bass.level` (0 to 1), `fullness.level` (0 to 1: how loud the music is compared with its recent loudest, over a second or so) and `signals` (see Sound lab below).
- Optional methods: `updateControls()` runs when a setting or profile changes, for anything worth working out once and not every frame. `resize()` runs when the window changes size; call `super.resize()` first.
- For 3D, add `static is3d = true`. The canvas is then left for you to set up, and there's no `this.ctx`. `visualisers/flock` does this with Three.js, which has to be loaded with `import`, so it's kept in its own `.mjs` file.
- For a camera the controller can move, set `this.view` to a `CameraView` (`visualisers/cameraView.js`), and use its `turn`, `tilt` and `distance` when drawing.
- `settings` is read before your constructor's own fields are set, so don't use them in it, except inside an action's `run`.

## Building

Requires Node.js. Install dependencies once with `npm install`, then:

- `npm run dev` builds `bundle.js`, rebuilds on every change and serves the site at http://127.0.0.1:8000 with live reload.
- `npm run build` writes a minified `bundle.js`.
- `npm run lint` checks the code for likely mistakes with ESLint.

To develop without music playing, add `?audio=synth` to the URL (e.g. http://127.0.0.1:8000/?audio=synth). A generated beat replaces the microphone, starting on your first click or key press. It's silent: only the visualisers hear it. Add `&sweep` as well to turn it slowly down and back up, with sound and the current level on screen. Or add `&sections` to swap every 8 seconds between a quiet, sparse passage and a heavy one. See `synthAudio.js` to change the tempo, patterns or chords.

Add `&song` to show made-up song details, to see how they look without identifying a song. S hides and shows them.

To use music playing on the same computer, without the microphone or a cable, add `?audio=share` instead. Click the prompt, then pick the tab playing the music in Chrome's sharing window and leave its audio on. It asks again each time the page loads. The volume keys still work, and shouldn't change what the visuals receive when sharing a tab.

## Dev pages

`dev.html` (http://127.0.0.1:8000/dev.html) lists the labs, simulations, test modes and debugging keys. It also opens from Dev pages in the General tab, which only shows on the dev server or once profile sharing is connected. The list is written by hand, so add new pages to it. Pages in `testing/` aren't committed, so they're only listed on the dev server.

## Sound lab

`lab.html` (http://127.0.0.1:8000/lab.html) shows what the visualisers hear and what they do with it, live, from a test beat, a music file or the audio input. It's for comparing ways of reacting to the music before changing a visualiser. The band signals it shows come from `soundSignals.js`, and any visualiser can read them, e.g. `this.microphone.signals.bands.mid.hit`. They're for adding effects on top: replacing the visualisers' main response with them was tried and taken out, as sharing hits across a whole band lost the ripples that come from each dot following its own slice of sound. It runs the app's own audio code, but has its own copy of the Circles size and colour steps (`updateDot` in `lab.js`), so keep that in step with `visualisers/circles/index.js`.

Each deploy is stamped with its commit id. The deployed app checks for a newer one every minute and offers to refresh: A, Enter or a click to do it, B or Escape to dismiss. See `updates.js`.

`bundle.js` is not committed. Each push to `main` runs a GitHub Action (`.github/workflows/deploy.yml`) that builds it and deploys the site to GitHub Pages.
