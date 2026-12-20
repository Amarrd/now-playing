const BaseVisualiser = require('../baseVisualiser');
const Gradient = require('javascript-color-gradient');
const iro = require('@jaames/iro');
const colourPicker = require('../../colourPicker');
const { Flock, EDGE } = require('./simulation');
const Swell = require('./swell');
const BirdColours = require('./birdColours');
const { Darts, toRgb, toHsl } = require('./darts.mjs');

const FOLLOW_SECONDS = 0.6; // The camera lags behind the flock, so you can see it move
const GRADIENT_STEPS = 500;
// The setting that turns each light in darts.mjs on or off
const LIGHT_KEYS = {
    fill: 'fillLight', sun: 'sunLight', behind: 'backLight', front: 'frontLight', left: 'leftLight', right: 'rightLight', under: 'underLight',
};

function gradientOf(profile) {
    return new Gradient().setColorGradient(...profile.gradientColours).setMidpoint(GRADIENT_STEPS).getColors();
}

// Colour by swell or ripple, starting from the Hue setting. Otherwise the colours come from the gradient
function isFromHue(profile) {
    return profile.colourBy !== 'gradient' && profile.baseColour === 'hue';
}

// A flock of paper darts in 3D. The music changes how they fly, and can change their colour (see birdColours.js)
class FlockVisualiser extends BaseVisualiser {
    static title = 'Flock';
    static is3d = true;

    constructor(audioPromise) {
        super(require('./defaultProfiles.json'), audioPromise);
        this.flock = new Flock();
        this.swell = new Swell();
        this.birdColours = new BirdColours();
        this.darts = new Darts(this.canvas);
        this.darts.resize(window.innerWidth, window.innerHeight);
        this.lookingAt = [0, 0, 0];
        this.cameraAngle = 0;
        this.start();
    }

    get settings() {
        return [
            { key: 'birds', label: 'Birds', type: 'slider', tab: 'Shape', min: 250, max: 5000, step: 250, default: 3000 },
            { key: 'birdSize', label: 'Bird size', type: 'slider', tab: 'Shape', min: 0.1, max: 2, step: 0.05, default: 1.2 },
            { key: 'spacing', label: 'Spacing', type: 'slider', tab: 'Shape', min: 1, max: 4, step: 0.1, default: 1.6 },
            { key: 'distance', label: 'Distance', type: 'slider', tab: 'Shape', min: 10, max: 120, step: 5, default: 40 },
            { key: 'speed', label: 'Speed', type: 'slider', tab: 'Motion', min: 10, max: 100, step: 5, default: 50 },
            { key: 'together', label: 'Stay together', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 50 },
            { key: 'follow', label: 'Follow each other', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 50 },
            { key: 'stir', label: 'Stir with volume', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 0 },
            { key: 'swerve', label: 'Swerve', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 0 },
            { key: 'swerveSkip', label: 'Swells to skip', type: 'slider', tab: 'Motion', min: 0, max: 8, default: 0 },
            { key: 'bassWave', label: 'Bass wave', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 0 },
            { key: 'orbit', label: 'Camera drift', type: 'slider', tab: 'Motion', min: -10, max: 10, default: 2 },
            {
                key: 'colourBy', label: 'Colour by', type: 'choice', tab: 'Colour', default: 'gradient',
                options: [{ value: 'gradient', label: 'Gradient' }, { value: 'swell', label: 'Swell' }, { value: 'ripple', label: 'Ripple' }],
            },
            // visible() is only called later, by the panel, so it can use this.profile
            {
                key: 'baseColour', label: 'Base colour', type: 'choice', tab: 'Colour', visible: () => this.colourBy !== 'gradient', default: 'hue',
                options: [{ value: 'hue', label: 'Hue' }, { value: 'gradient', label: 'Gradient' }],
            },
            { key: 'gradient', label: 'Configure gradient', type: 'action', tab: 'Colour', visible: () => !this.fromHue, run: () => colourPicker.createColourGradientPicker(this) },
            { key: 'hue', label: 'Hue', type: 'hue', tab: 'Colour', visible: () => this.fromHue, default: 20 },
            { key: 'hueShift', label: 'Hue shift', type: 'slider', tab: 'Colour', visible: () => this.colourBy !== 'gradient', min: -360, max: 360, step: 5, default: 90 },
            { key: 'variation', label: 'Variation', type: 'slider', tab: 'Colour', visible: () => this.colourBy === 'swell', min: 0, max: 100, step: 5, default: 50 },
            {
                key: 'rippleTime', label: 'Ripple time', type: 'slider', tab: 'Colour', visible: () => this.colourBy === 'ripple',
                min: 0.3, max: 3, step: 0.1, default: 1, format: seconds => `${seconds} s`,
            },
            {
                key: 'fade', label: 'Fade', type: 'slider', tab: 'Colour', visible: () => this.colourBy === 'ripple',
                min: 0.1, max: 2, step: 0.05, default: 0.4, format: seconds => `${seconds} s`,
            },
            { key: 'underLight', label: 'From below', type: 'toggle', tab: 'Lights', default: false },
            { key: 'frontLight', label: 'From the camera', type: 'toggle', tab: 'Lights', default: false },
            { key: 'leftLight', label: 'From the left', type: 'toggle', tab: 'Lights', default: false },
            { key: 'rightLight', label: 'From the right', type: 'toggle', tab: 'Lights', default: false },
            { key: 'fillLight', label: 'All round', type: 'toggle', tab: 'Lights', default: true },
            { key: 'sunLight', label: 'Sun', type: 'toggle', tab: 'Lights', default: true },
            { key: 'backLight', label: 'From behind', type: 'toggle', tab: 'Lights', default: true },
            // Not softLight, its key before it was removed for a while: profiles saved back then would bring back old values
            { key: 'softness', label: 'Soft light', type: 'slider', tab: 'Lights', min: 0, max: 100, step: 5, default: 100 },
            { key: 'evenLight', label: 'Even light', type: 'slider', tab: 'Lights', min: 0, max: 100, step: 5, default: 0 },
            { key: 'distanceFade', label: 'Distance fade', type: 'slider', tab: 'Lights', min: 0, max: 100, step: 5, default: 100 },
        ];
    }

    get colourBy() {
        return this.profile.colourBy;
    }

    // Whether the birds' resting colour is the Hue setting, not the gradient
    get fromHue() {
        return isFromHue(this.profile);
    }

    updateControls() {
        this.gradientArray = gradientOf(this.profile);
        this.darts.setLights(this.profile.softness / 100, this.profile.evenLight / 100, name => this.profile[LIGHT_KEYS[name]]);
        if (this.flock.count !== this.profile.birds) {
            this.flock.resize(this.profile.birds);
            this.darts.setCount(this.profile.birds);
        }
    }

    getProfileHue(index = this.profileIndex) {
        const profile = this.profiles[index];
        if (isFromHue(profile)) {
            return profile.hue + profile.hueShift / 2; // The middle of the range, like Flow Field
        }
        return new iro.Color(gradientOf(this.profiles[index])[GRADIENT_STEPS / 2]).hue;
    }

    draw() {
        const { elapsed, bass, fullness } = this.microphone;
        const { flock, profile } = this;
        this.swell.update(elapsed, bass.level, this.microphone.getVolume());
        this.birdColours.update(elapsed, this.swell.level, flock.count, profile.variation / 100);
        const rippleSeconds = this.colourBy === 'ripple' ? profile.rippleTime : 0;
        flock.update(elapsed, { ...profile, rippleSeconds }, { bass: bass.level, fullness: fullness.level, swell: this.swell.level });

        // The gradient dialog swaps the gradient without calling updateControls
        if (this.coloursFrom !== this.gradientArray) {
            this.coloursFrom = this.gradientArray;
            this.colours = this.gradientArray.map(toRgb);
            this.gradientHsl = this.gradientArray.map(toHsl);
        }
        const colourOf = {
            gradient: bird => this.colourOf(bird),
            swell: bird => this.birdColours.swellColourOf(bird, profile.hue, profile.hueShift, this.fromHue ? null : this.gradientHsl, this.placeOf(bird)),
            ripple: bird => this.rippleColourOf(bird),
        }[this.colourBy];
        this.darts.place(flock, profile.birdSize, elapsed, colourOf);

        const catchUp = 1 - Math.exp(-elapsed / FOLLOW_SECONDS);
        this.lookingAt = this.lookingAt.map((value, axis) => value + (flock.centre[axis] - value) * catchUp);
        this.cameraAngle += profile.orbit * 0.02 * elapsed;
        this.darts.render(this.lookingAt, profile.distance, this.cameraAngle, profile.distanceFade / 100);
    }

    // Shifted by the hue shift as the ripple reaches a bird, easing back to its resting colour over the fade time
    rippleColourOf(bird) {
        const { hue, hueShift, fade } = this.profile;
        const left = Math.max(1 - (this.flock.clock - this.flock.litAt[bird]) / fade, 0);
        return this.birdColours.paint(bird, left * left * hueShift, hue, this.fromHue ? null : this.gradientHsl, this.placeOf(bird));
    }

    // From one end of the gradient in the middle of the flock to the other at the edges
    colourOf(bird) {
        return this.colours[Math.min(Math.floor(this.placeOf(bird) * this.colours.length), this.colours.length - 1)];
    }

    // Where a bird is along the gradient: 0 in the middle of the flock, and 1 at the edge or beyond
    placeOf(bird) {
        const { positions, centre, spread } = this.flock;
        const i = bird * 3;
        return Math.hypot(positions[i] - centre[0], positions[i + 1] - centre[1], positions[i + 2] - centre[2]) / (spread * EDGE);
    }

    resize() {
        this.darts.resize(window.innerWidth, window.innerHeight);
    }

    teardown() {
        super.teardown();
        this.darts.dispose();
    }
}

module.exports = FlockVisualiser;
