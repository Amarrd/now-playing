const BaseVisualiser = require('../baseVisualiser');
const Gradient = require('javascript-color-gradient');
const iro = require('@jaames/iro');
const gradientSettings = require('../gradientSettings');
const CameraView = require('../cameraView');
const utils = require('../../utils');
const { Flock, EDGE, WIND, HOMING, ROAMING_DISTANCE, TURN_SECONDS } = require('./simulation');
const Swell = require('./swell');
const { Darts, CAMERA_TILT, toRgb, toHsl, hslToRgb } = require('./darts.mjs');

const FOLLOW_SECONDS = 0.6; // The camera lags behind the flock, so you can see it move
const GRADIENT_STEPS = 500;
// With Base colour on Hue. Each bird has one of the lightnesses, for texture, like the particles in Flow Field
const LIGHTNESSES = [0.45, 0.55, 0.65];
const SATURATION = 0.9;
// The setting that turns each light in darts.mjs on or off
const LIGHT_KEYS = {
    fill: 'fillLight', sun: 'sunLight', behind: 'backLight', front: 'frontLight', left: 'leftLight', right: 'rightLight', under: 'underLight',
};

const percent = value => `${value}%`;

// Shows a slider's range as 1 to 10. The profile keeps the real value, which is what the simulation uses
const outOfTen = (min, max) => value => Number(utils.map(value, min, max, 1, 10).toFixed(1));

function gradientOf(profile) {
    return new Gradient().setColorGradient(...profile.gradientColours).setMidpoint(GRADIENT_STEPS).getColors();
}

// A flock of paper darts, fish or swallows in 3D. The music changes how they fly, and can change their colour
class FlockVisualiser extends BaseVisualiser {
    static title = 'Flock';
    static defaultProfiles = require('./defaultProfiles.json');
    static is3d = true;

    constructor(audioPromise, pickProfile) {
        super(audioPromise, pickProfile);
        this.flock = new Flock();
        this.swell = new Swell();
        this.rgb = [0, 0, 0];
        this.darts = new Darts(this.canvas);
        this.darts.resize(window.innerWidth, window.innerHeight);
        this.lookingAt = [0, 0, 0];
        this.cameraAngle = 0;
        this.view = new CameraView(CAMERA_TILT, () => this.profile.distance);
        this.start();
    }

    get settings() {
        return [
            {
                key: 'shape', label: 'Shape', type: 'choice', tab: 'Shape', default: 'dart',
                options: [{ value: 'dart', label: 'Dart' }, { value: 'fish', label: 'Fish' }, { value: 'swallow', label: 'Swallow' }],
            },
            { key: 'birds', label: 'Count', type: 'slider', tab: 'Shape', min: 250, max: 5000, step: 250, default: 3000 },
            { key: 'birdSize', label: 'Size', type: 'slider', tab: 'Shape', min: 0.1, max: 2, step: 0.05, default: 1.2 },
            { key: 'sizeVariation', label: 'Size variation', type: 'slider', tab: 'Shape', min: 0, max: 100, step: 5, default: 0 },
            { key: 'spacing', label: 'Spacing', type: 'slider', tab: 'Shape', min: 1, max: 4, step: 0.1, default: 1.6 },
            { key: 'distance', label: 'Distance', type: 'slider', tab: 'Shape', min: 10, max: 120, step: 5, default: 40 },
            { key: 'speed', label: 'Speed', type: 'slider', tab: 'Motion', min: 10, max: 100, step: 5, default: 50 },
            { key: 'together', label: 'Stay together', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 50 },
            { key: 'follow', label: 'Follow each other', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 50 },
            { key: 'wind', label: 'Wind', type: 'slider', tab: 'Motion', min: 1, max: 15, step: 0.5, default: WIND, format: outOfTen(1, 15) },
            { key: 'homing', label: 'Homing', type: 'slider', tab: 'Motion', min: 1, max: 10, step: 0.5, default: HOMING },
            {
                key: 'roaming', label: 'Roaming distance', type: 'slider', tab: 'Motion', min: 10, max: 50, default: ROAMING_DISTANCE,
                format: outOfTen(10, 50),
            },
            { key: 'stir', label: 'Stir with volume', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 0 },
            { key: 'swerve', label: 'Swerve', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 0 },
            {
                key: 'swerveVariation', label: 'Swerve variation', type: 'slider', tab: 'Motion', visible: () => this.profile.swerve > 0,
                min: 0, max: 100, step: 5, default: 0,
            },
            {
                key: 'turnTime', label: 'Turn time', type: 'slider', tab: 'Motion', min: 0.1, max: 1, step: 0.05, default: TURN_SECONDS,
                format: seconds => `${seconds} s`,
            },
            { key: 'bassWave', label: 'Bass wave', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 0 },
            // How fast they beat isn't a setting, as it follows each bird's speed
            {
                key: 'movement', label: 'Tail and wing movement', type: 'slider', tab: 'Motion', visible: () => this.profile.shape !== 'dart',
                min: 0, max: 100, step: 5, default: 50,
            },
            { key: 'orbit', label: 'Camera drift', type: 'slider', tab: 'Motion', min: -10, max: 10, default: 2 },
            {
                key: 'baseColour', label: 'Base colour', type: 'choice', tab: 'Colour', default: 'gradient',
                options: [{ value: 'hue', label: 'Hue' }, { value: 'gradient', label: 'Gradient' }],
            },
            // visible() is only called later, by the panel, so it can use this.profile
            { key: 'hue', label: 'Hue', type: 'hue', tab: 'Colour', visible: () => this.fromHue, default: 20 },
            ...gradientSettings(this, () => !this.fromHue),
            {
                key: 'hueShift', label: 'Ripple hue shift', type: 'slider', tab: 'Colour', min: -360, max: 360, step: 5, default: 0,
                format: degrees => degrees === 0 ? 'Off' : `${degrees}°`,
            },
            // Towards white, or towards black below 0
            {
                key: 'lightnessShift', label: 'Ripple lightness shift', type: 'slider', tab: 'Colour', min: -100, max: 100, step: 5, default: 0,
                format: amount => amount === 0 ? 'Off' : percent(amount),
            },
            {
                key: 'rippleTime', label: 'Ripple time', type: 'slider', tab: 'Colour', visible: () => this.rippling,
                min: 0.3, max: 3, step: 0.1, default: 1, format: seconds => `${seconds} s`,
            },
            {
                key: 'reach', label: 'Ripple reach', type: 'slider', tab: 'Colour', visible: () => this.rippling,
                min: 10, max: 100, step: 5, default: 100, format: share => share === 100 ? 'Full' : percent(share),
            },
            {
                key: 'fade', label: 'Ripple fade', type: 'slider', tab: 'Colour', visible: () => this.rippling,
                min: 0.1, max: 2, step: 0.05, default: 0.4, format: seconds => `${seconds} s`,
            },
            { key: 'backgroundHue', label: 'Background hue', type: 'hue', tab: 'Colour', default: 220 },
            {
                key: 'backgroundSaturation', label: 'Background saturation', type: 'slider', tab: 'Colour', min: 0, max: 100, step: 5, default: 60,
                format: percent, background: () => this.backgroundRange([0, 50], [100, 50]),
            },
            // Black by default. The hue and saturation still colour the reflections
            {
                key: 'backgroundLightness', label: 'Background lightness', type: 'slider', tab: 'Colour', min: 0, max: 100, default: 0,
                format: percent, background: () => this.backgroundRange([null, 0], [null, 50], [null, 100]),
            },
            { key: 'variation', label: 'Lightness variation', type: 'slider', tab: 'Material', min: 0, max: 100, step: 5, default: 0 },
            { key: 'roughness', label: 'Roughness', type: 'slider', tab: 'Material', min: 0, max: 100, step: 5, default: 100 },
            { key: 'metalness', label: 'Metalness', type: 'slider', tab: 'Material', min: 0, max: 100, step: 5, default: 0 },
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
            { key: 'reflections', label: 'Reflections', type: 'slider', tab: 'Lights', min: 0, max: 100, step: 5, default: 0 },
            { key: 'distanceFade', label: 'Distance fade', type: 'slider', tab: 'Lights', min: 0, max: 100, step: 5, default: 100 },
        ];
    }

    get background() {
        const { backgroundHue, backgroundSaturation, backgroundLightness } = this.profile;
        return `hsl(${backgroundHue}, ${backgroundSaturation}%, ${backgroundLightness}%)`;
    }

    // How a slider's bar is coloured: the background's hue going through these [saturation, lightness] pairs. A null saturation
    // is the current one
    backgroundRange(...stops) {
        const { backgroundHue, backgroundSaturation } = this.profile;
        const colours = stops.map(([saturation, lightness]) => `hsl(${backgroundHue}, ${saturation ?? backgroundSaturation}%, ${lightness}%)`);
        return `linear-gradient(to right, ${colours.join(', ')})`;
    }

    // A ripple that changes neither wouldn't show, so having both at 0 turns it off
    get rippling() {
        return this.profile.hueShift !== 0 || this.profile.lightnessShift !== 0;
    }

    // Whether the birds' resting colour is the Hue setting, not the gradient
    get fromHue() {
        return this.profile.baseColour === 'hue';
    }

    // Otherwise every profile would carry on with the same winds. Not in updateControls, as that also runs for each change to a setting
    selectProfile(index) {
        if (index !== this.profileIndex) {
            this.flock.pickWinds();
        }
        super.selectProfile(index);
    }

    updateControls() {
        this.gradientArray = gradientOf(this.profile);
        this.darts.setLights(this.profile.softness / 100, this.profile.evenLight / 100, name => this.profile[LIGHT_KEYS[name]]);
        this.darts.setMaterial(this.profile.roughness / 100, this.profile.metalness / 100);
        const { backgroundHue, backgroundSaturation, backgroundLightness, reflections } = this.profile;
        this.darts.setBackground(backgroundHue, backgroundSaturation / 100, backgroundLightness / 100, reflections / 100);
        this.darts.setMovement(this.profile.movement / 100);
        const { shape, birds } = this.profile;
        if (this.flock.count !== birds || this.shape !== shape) {
            this.shape = shape;
            this.flock.resize(birds);
            this.darts.setBirds(shape, birds);
        }
    }

    getProfileHue(index = this.profileIndex) {
        const profile = this.profiles[index];
        if (profile.baseColour === 'hue') {
            return profile.hue;
        }
        return new iro.Color(gradientOf(this.profiles[index])[GRADIENT_STEPS / 2]).hue;
    }

    draw() {
        const { elapsed, bass, fullness } = this.microphone;
        const { flock, profile } = this;
        this.swell.update(elapsed, bass.level, this.microphone.getVolume());
        const rippleSeconds = this.rippling ? profile.rippleTime : 0;
        flock.update(elapsed, { ...profile, rippleSeconds }, { bass: bass.level, fullness: fullness.level, swell: this.swell.level });

        // Only when it changes, as there are 500 colours to convert
        if (this.coloursFrom !== this.gradientArray) {
            this.coloursFrom = this.gradientArray;
            this.colours = this.gradientArray.map(toRgb);
            this.gradientHsl = this.gradientArray.map(toHsl);
        }
        this.darts.place(flock, profile.birdSize, elapsed, bird => this.colourOf(bird), profile.variation / 100);

        const catchUp = 1 - Math.exp(-elapsed / FOLLOW_SECONDS);
        this.lookingAt = this.lookingAt.map((value, axis) => value + (flock.centre[axis] - value) * catchUp);
        this.cameraAngle += profile.orbit * 0.02 * elapsed;
        const { view } = this;
        view.update(elapsed);
        this.darts.render(this.lookingAt, view.distance, this.cameraAngle + view.turn, CAMERA_TILT + view.tilt, profile.distanceFade / 100);
    }

    // Its resting colour, with the hue and lightness shifted as the ripple reaches it and easing back over the fade time.
    // Each bird is [red, green, blue], and only good until the next one is worked out
    colourOf(bird) {
        const { hue, fade } = this.profile;
        const glow = this.rippling ? this.flock.glowOf(bird, fade) : 0;
        if (this.fromHue) {
            return this.rippled(hue, SATURATION, LIGHTNESSES[bird % LIGHTNESSES.length], glow);
        }
        // From one end of the gradient in the middle of the flock to the other at the edges
        const index = Math.min(Math.floor(this.placeOf(bird) * this.colours.length), this.colours.length - 1);
        if (glow === 0) {
            return this.colours[index]; // Already worked out
        }
        const [restingHue, saturation, lightness] = this.gradientHsl[index];
        return this.rippled(restingHue, saturation, lightness, glow);
    }

    // A colour as the ripple changes it. glow: how lit up the bird is, 0 to 1
    rippled(hue, saturation, lightness, glow) {
        const { hueShift, lightnessShift } = this.profile;
        // Part of the way to white or black, not a fixed amount, so light and dark colours both reach it at 100%
        const end = lightnessShift > 0 ? 1 : 0;
        const shifted = lightness + (end - lightness) * glow * Math.abs(lightnessShift) / 100;
        return hslToRgb(hue + glow * hueShift, saturation, shifted, this.rgb);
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
