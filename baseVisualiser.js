const Microphone = require('./microphone');
const utils = require('./utils');

// Shared setup, frame loop and teardown for every visualiser.
// Subclasses must provide a static title, draw() and getProfileHue(), and call start() at the end of their constructor.
// Most will also list their settings, which become controls in the panel (see panel.js).
class BaseVisualiser {
    constructor(defaultProfiles, audioPromise) {
        // this.constructor is the subclass being created, like getClass() in Java
        this.name = this.constructor.title;
        // Copies, because require() returns the same array each time and profiles are edited in place
        this.defaultProfiles = defaultProfiles.map(profile => ({ ...this.settingDefaults(), ...structuredClone(profile) }));
        this.profiles = utils.loadProfiles(this);
        this.profileIndex = Number(localStorage.getItem(`${this.name}-profileIndex`)) || 0;

        this.canvas = document.querySelector('#myCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;

        this.microphone = new Microphone.Microphone(audioPromise);
        this.active = true;

        // Kept so teardown can remove the same function it added
        this.resizeListener = () => this.resize();
        window.addEventListener('resize', this.resizeListener);
    }

    get profile() {
        return this.profiles[this.profileIndex];
    }

    // The visualiser's controls. Each key is the profile value it changes
    get settings() {
        return [];
    }

    // Used for any setting a profile doesn't have, so a new one works without editing every profile
    settingDefaults() {
        return Object.fromEntries(this.settings
            .filter(setting => 'default' in setting)
            .map(setting => [setting.key, setting.default]));
    }

    // What the panel needs to show and change the current profile
    get settingsSource() {
        return {
            settings: this.settings,
            get: key => this.profile[key],
            set: (key, value) => {
                this.profile[key] = value;
                this.updateControls();
                utils.updateTheme(this);
            },
        };
    }

    selectProfile(index) {
        this.profileIndex = index;
        localStorage.setItem(`${this.name}-profileIndex`, index);
        this.updateControls();
        utils.updateTheme(this);
    }

    // Not part of the constructor: these call subclass methods, which need the subclass's own fields to be set first
    start() {
        this.updateControls();
        utils.updateTheme(this);
        this.animate();
    }

    animate() {
        if (!this.active) {
            return;
        }
        if (this.microphone.initialised) {
            this.microphone.update();
            this.draw();
        }
        requestAnimationFrame(() => this.animate());
    }

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    }

    teardown() {
        this.active = false;
        window.removeEventListener('resize', this.resizeListener);

        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // Called when a setting changes or a different profile is selected
    updateControls() { }

    // Draw one frame
    draw() {
        throw new Error(`${this.name} must implement draw()`);
    }

    // The hue used to colour the UI: for the profile at the given index, or the current one if there isn't one
    getProfileHue() {
        throw new Error(`${this.name} must implement getProfileHue()`);
    }
}

module.exports = BaseVisualiser;
