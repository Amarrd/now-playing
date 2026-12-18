const Microphone = require('./microphone');
const utils = require('./utils');

// Shared setup, frame loop and teardown for every visualiser.
// Subclasses must provide draw() and getProfileHue(), and call start() at the end of their constructor.
class BaseVisualiser {
    constructor(name, defaultProfiles, audioPromise) {
        this.name = name;
        // Copies, because require() returns the same array each time and profiles are edited in place
        this.defaultProfiles = structuredClone(defaultProfiles);
        this.profiles = structuredClone(defaultProfiles);
        utils.loadProfiles(this);
        this.profileIndex = Number(localStorage.getItem(`${name}-profileIndex`)) || 0;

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

    // Not part of the constructor: these call subclass methods, which need the subclass's own fields to be set first
    start() {
        this.setupControls();
        utils.setupProfiles(this);
        utils.setOptions(this);
        this.updateControls();
        utils.updateColours(this);
        this.animate();
        utils.toggleProfileTransition(this, document.querySelector('#profileTransition').value);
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

        ['#profiles', '#controls-container'].forEach(id => {
            let container = document.querySelector(id);
            container.style.top = (window.innerHeight - container.offsetHeight) / 2 + 'px';
        });
    }

    teardown() {
        this.active = false;
        window.removeEventListener('resize', this.resizeListener);
        utils.toggleProfileTransition(this, 0);

        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        document.querySelector('#profiles').replaceChildren();
        document.querySelector('#controls').replaceChildren();
    }

    // Add the visualiser's own settings to the #controls panel
    setupControls() { }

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
