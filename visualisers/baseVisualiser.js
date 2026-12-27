const Microphone = require('../microphone');
const ProfileList = require('../profileList');
const storage = require('../profileStorage');
const utils = require('../utils');

// The profiles of each visualiser shown so far, by name. Kept when switching, so unsaved changes are still there on the way back
const opened = {};

// Shared setup, frame loop and teardown for every visualiser.
// Subclasses must provide a static title and defaultProfiles, draw() and getProfileHue(), and call start() at the end of their constructor.
// Most will also list their settings, which become controls in the panel (see panel.js).
class BaseVisualiser {
    // The name shown on screen. The title is also used to store profiles, so to rename a visualiser, override this instead
    static get label() {
        return this.title;
    }

    // pickProfile is optional. It's given the ProfileList and returns the index of the profile to start on, instead of the last one shown.
    // Selecting it afterwards would be too late for anything the subclass creates from the profile, such as Flow Field's lines
    constructor(audioPromise, pickProfile) {
        // this.constructor is the subclass being created, like getClass() in Java
        this.name = this.constructor.title;
        opened[this.name] ??= new ProfileList(this.name, this.constructor.defaultProfiles, this.settingDefaults());
        this.profileList = opened[this.name];
        if (pickProfile) {
            this.profileList.select(pickProfile(this.profileList));
        }

        this.canvas = this.freshCanvas();
        // 3D visualisers leave ctx out and set up their own drawing, as a canvas can only ever be one or the other
        this.ctx = this.constructor.is3d ? null : this.canvas.getContext('2d');
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;

        this.microphone = new Microphone.Microphone(audioPromise);
        this.active = true;
        this.view = null; // 3D visualisers can set this to a CameraView, for the controller to move
        this.frameMs = 0; // How long our code took on the last frame, for the performance bar. Leaves out the graphics card

        // Kept so teardown can remove the same function it added
        this.resizeListener = () => this.resize();
        window.addEventListener('resize', this.resizeListener);
    }

    // For every visualiser shown so far, not just the current one
    static hasUnsavedChanges() {
        return Object.values(opened).some(list => list.changedIds().length > 0);
    }

    // Runs change, which replaces the shared profiles, then loads the new ones. Any with unsaved changes are left as they are
    static changeSharedProfiles(change) {
        const changed = Object.values(opened).map(list => ({ list, ids: list.changedIds() }));
        changed.forEach(({ list, ids }) => ids.forEach(id => storage.keepBase(list.name, id)));
        change();
        changed.forEach(({ list, ids }) => list.reload(ids));
    }

    // Replaces the last visualiser's canvas, which may have been used for the other kind of drawing
    freshCanvas() {
        const canvas = document.createElement('canvas');
        canvas.id = 'myCanvas';
        document.querySelector('#myCanvas').replaceWith(canvas);
        return canvas;
    }

    get profile() {
        return this.profileList.current;
    }

    get profiles() {
        return this.profileList.profiles;
    }

    get profileIndex() {
        return this.profileList.index;
    }

    // The colour behind everything, as CSS. The song details are shaded to match. Override it if it can change
    get background() {
        return 'black';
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
    // have its own get() and set(value), which then has to remember the change for undo (see gradientSettings.js). It can also
    // have a profileKey, the value in the profile to compare with the saved and shared ones, or partOf, the key of the setting to
    // reset in place of this one
    get settingsSource() {
        const settings = this.settings;
        const find = key => settings.find(setting => setting.key === key);
        const profileKeyOf = key => {
            const { get, profileKey = get ? null : key } = find(key);
            return profileKey;
        };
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
                this.showProfile();
            },
            // Puts a setting back to how it was last saved. Returns whether there was anything to put back
            reset: key => {
                const setting = find(find(key).partOf ?? key);
                const profileKey = profileKeyOf(setting.key);
                if (profileKey === null || !this.profileList.isUnsaved(profileKey)) {
                    return false;
                }
                this.rememberForUndo(`${setting.label} reset`); // Not the setting's key, or it could be undone as one with the last change
                this.profileList.putBack(profileKey);
                this.showProfile();
                return true;
            },
            isUnsaved: key => profileKeyOf(key) !== null && this.profileList.isUnsaved(profileKeyOf(key)),
            differsFromShared: key => profileKeyOf(key) !== null && this.profileList.differsFromShared(profileKeyOf(key)),
        };
    }

    // Call before changing the profile, with the key of the setting. Keeps a copy to go back to
    rememberForUndo(key) {
        this.profileList.rememberForUndo(key);
    }

    selectProfile(index) {
        this.profileList.select(index);
        this.showProfile();
    }

    // Call after switching to a different profile, or replacing the current one
    showProfile() {
        this.updateControls();
        utils.updateTheme(this);
    }

    // Not part of the constructor: these call subclass methods, which need the subclass's own fields to be set first
    start() {
        this.showProfile();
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
