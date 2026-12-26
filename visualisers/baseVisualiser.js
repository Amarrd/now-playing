const Microphone = require('../microphone');
const storage = require('../profileStorage');
const utils = require('../utils');

const SAME_CHANGE_MS = 1000; // Changes to one setting closer together than this are undone as one, e.g. dragging a slider
const MOST_UNDO_STEPS = 50;
const RESET = 'reset';

// The profiles of each visualiser shown so far, by name. Kept when switching, so unsaved changes are still there on the way back
const opened = {};

// Shared setup, frame loop and teardown for every visualiser.
// Subclasses must provide a static title, draw() and getProfileHue(), and call start() at the end of their constructor.
// Most will also list their settings, which become controls in the panel (see panel.js).
class BaseVisualiser {
    constructor(defaultProfiles, audioPromise) {
        // this.constructor is the subclass being created, like getClass() in Java
        this.name = this.constructor.title;
        // Copies, because require() returns the same array each time and profiles are edited in place
        this.defaultProfiles = defaultProfiles.map(profile => ({ ...this.settingDefaults(), ...structuredClone(profile) }));
        if (!opened[this.name]) {
            const profiles = utils.loadProfiles(this);
            opened[this.name] = {
                name: this.name,
                defaultProfiles: this.defaultProfiles,
                profiles,
                undoSteps: profiles.map(() => []), // Separate for each profile, oldest first
            };
        }
        this.profiles = opened[this.name].profiles;
        this.undoSteps = opened[this.name].undoSteps;
        this.profileIndex = Number(localStorage.getItem(`${this.name}-profileIndex`)) || 0;
        if (!this.profiles[this.profileIndex]) {
            this.profileIndex = 0; // The one showing last time has been removed
        }

        this.canvas = this.freshCanvas();
        // 3D visualisers leave ctx out and set up their own drawing, as a canvas can only ever be one or the other
        this.ctx = this.constructor.is3d ? null : this.canvas.getContext('2d');
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;

        this.microphone = new Microphone.Microphone(audioPromise);
        this.active = true;
        this.frameMs = 0; // How long our code took on the last frame, for the performance bar. Leaves out the graphics card

        // Kept so teardown can remove the same function it added
        this.resizeListener = () => this.resize();
        window.addEventListener('resize', this.resizeListener);
    }

    // For every visualiser shown so far, not just the current one
    static hasUnsavedChanges() {
        return Object.values(opened).some(utils.hasUnsavedChanges);
    }

    // Runs change, which replaces the shared profiles, then loads the new ones. Any with unsaved changes are left as they are
    static changeSharedProfiles(change) {
        const unchanged = Object.values(opened).flatMap(visualiser => visualiser.profiles
            .map((_, index) => ({ visualiser, index }))
            .filter(({ index }) => {
                const changed = utils.hasProfileChanged(visualiser, index);
                if (changed) {
                    storage.keepBase(visualiser.name, index + 1);
                }
                return !changed;
            }));
        change();
        unchanged
            .filter(({ visualiser, index }) => utils.hasProfileChanged(visualiser, index))
            .forEach(({ visualiser, index }) => {
                visualiser.profiles[index] = utils.loadProfiles(visualiser)[index];
            });
    }

    // Replaces the last visualiser's canvas, which may have been used for the other kind of drawing
    freshCanvas() {
        const canvas = document.createElement('canvas');
        canvas.id = 'myCanvas';
        document.querySelector('#myCanvas').replaceWith(canvas);
        return canvas;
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

    // What the panel needs to show and change the current profile. A setting that isn't simply a value in the profile can
    // have its own get() and set(value), which then has to remember the change for undo (see gradientSettings.js)
    get settingsSource() {
        const settings = this.settings;
        const find = key => settings.find(setting => setting.key === key);
        return {
            settings,
            get: key => find(key).get ? find(key).get() : this.profile[key],
            set: (key, value) => {
                if (find(key).set) {
                    find(key).set(value);
                    return;
                }
                this.rememberForUndo(key);
                this.profile[key] = value;
                this.updateControls();
                utils.updateTheme(this);
            },
        };
    }

    // Call before changing the profile, with the key of the setting. Keeps a copy to go back to
    rememberForUndo(key) {
        const steps = this.undoSteps[this.profileIndex];
        const last = steps.at(-1);
        const now = performance.now();
        if (last && last.key === key && now - last.time < SAME_CHANGE_MS) {
            last.time = now;
            return;
        }
        steps.push({ key, time: now, profile: structuredClone(this.profile), saved: utils.savedProfile(this) });
        if (steps.length > MOST_UNDO_STEPS) {
            steps.shift();
        }
    }

    // Puts back the copy from before the last change. Returns the key of what was undone, or null if there's nothing left
    undo() {
        const step = this.undoSteps[this.profileIndex].pop();
        if (!step) {
            return null;
        }
        // Resetting deletes the saved copy, so that needs to come back too
        const restoreSaved = step.key === RESET && step.saved !== null;
        // Skip steps where nothing changed in the end, such as moving a slider and putting it back
        if (!restoreSaved && JSON.stringify(step.profile) === JSON.stringify(this.profile)) {
            return this.undo();
        }
        if (restoreSaved) {
            utils.restoreSavedProfile(this, step.saved);
        }
        this.profiles[this.profileIndex] = step.profile;
        this.updateControls();
        utils.updateTheme(this);
        return step.key;
    }

    resetProfile() {
        this.rememberForUndo(RESET);
        utils.resetProfile(this);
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
            const start = performance.now();
            this.microphone.update();
            this.draw();
            this.frameMs = performance.now() - start;
        }
        requestAnimationFrame(() => this.animate());
    }

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    }

    teardown() {
        this.active = false;
        this.microphone.close();
        window.removeEventListener('resize', this.resizeListener);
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
