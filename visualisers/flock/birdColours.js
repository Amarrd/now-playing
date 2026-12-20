// Each bird's own colour, for Colour by swell and ripple. Its resting colour is either the profile's hue, in one of a few
// lightnesses, or the gradient's colour for where it is in the flock. The music then shifts the hue from there.
//
// Colour by swell follows the swell (see swell.js), the same rises in the sound that Swerve follows: each new note moves
// a bird towards hue + hue shift, then it fades back. If every bird changed together, the whole flock would blink. So each bird has its own small differences, picked once:
// it reacts a little late, shifts a little more or less, and sits slightly off the hue at rest. A note then spreads
// through the flock, scattered rather than from one side. Variation sets how big the differences are. Nothing here
// depends on where a bird is.

const { hslToRgb } = require('./darts.mjs');

const STEP_SECONDS = 1 / 60; // How finely the swell's history is kept
const LATEST = 0.5; // With Variation at 100: the most seconds a bird can be late
const AMOUNT_SPREAD = 1.2; // With Variation at 100: how much birds' shifts differ, from 0.4 to 1.6 times the hue shift
const HUE_SPREAD = 40; // With Variation at 100: how far apart birds are at rest, in degrees
const LIGHTNESSES = [0.45, 0.55, 0.65]; // Each bird has one, for texture, like the particles in Flow Field
const SATURATION = 0.9;

class BirdColours {
    constructor() {
        this.history = new Float32Array(Math.ceil(LATEST / STEP_SECONDS) + 1); // The latest swell first
        this.unused = 0; // Time that hasn't been enough to move the history on a step yet
        this.count = 0;
        this.rgb = [0, 0, 0];
        this.variation = -1;
        this.resize(0);
    }

    // Each bird's own random numbers, from 0 to 1. Kept for the life of the bird, and only added to for new ones
    resize(count) {
        const grow = old => {
            const grown = new Float32Array(count);
            grown.set(old.subarray(0, count));
            for (let bird = old.length; bird < count; bird++) {
                grown[bird] = Math.random();
            }
            return grown;
        };
        const empty = new Float32Array(0);
        this.lateness = grow(this.lateness || empty);
        this.amounts = grow(this.amounts || empty);
        this.offsets = grow(this.offsets || empty);
        this.shades = grow(this.shades || empty);
        this.count = count;
    }

    // Call once per frame, before colourOf. swell: 0 to 1. variation: 0 to 1
    update(elapsed, swell, count, variation) {
        if (count !== this.count) {
            this.resize(count);
        }
        this.variation = variation;
        this.unused += elapsed;
        const steps = Math.floor(this.unused / STEP_SECONDS);
        this.unused -= steps * STEP_SECONDS;
        this.history.copyWithin(steps, 0); // Moves everything back by this many places
        this.history.fill(swell, 0, Math.min(steps, this.history.length));
    }

    // [red, green, blue] for one bird, for Colour by swell. The same array is reused, so copy it to keep it.
    // gradient: the gradient as [hue, saturation, lightness] colours, or null to start from hue. place: where the bird
    // is along the gradient, 0 to 1
    swellColourOf(bird, hue, hueShift, gradient, place) {
        const v = this.variation;
        const late = Math.round(this.lateness[bird] * v * LATEST / STEP_SECONDS);
        const swell = this.history[Math.min(late, this.history.length - 1)];
        const amount = 1 + (this.amounts[bird] - 0.5) * AMOUNT_SPREAD * v;
        const offset = (this.offsets[bird] - 0.5) * HUE_SPREAD * v;
        return this.paint(bird, offset + swell * amount * hueShift, hue, gradient, place);
    }

    // [red, green, blue] for one bird: its resting colour with the hue moved round by shift degrees. The same array is
    // reused, like swellColourOf. hue, gradient and place: as for swellColourOf
    paint(bird, shift, hue, gradient, place) {
        if (gradient) {
            const [restingHue, saturation, lightness] = gradient[Math.min(Math.floor(place * gradient.length), gradient.length - 1)];
            return hslToRgb(restingHue + shift, saturation, lightness, this.rgb);
        }
        const lightness = LIGHTNESSES[Math.floor(this.shades[bird] * LIGHTNESSES.length)];
        return hslToRgb(hue + shift, SATURATION, lightness, this.rgb);
    }
}

module.exports = BirdColours;
