// Automatic volume control for the visualisers: evens out the input level so they look similar at any amp volume.
// On by default, toggled with N. Song recognition and the level meter don't use it.

const TARGET_DB = -15; // Where the music is brought to: about the level at the loudest listening volume
const START_DB = -30; // Assumed level until there's music to measure: about the normal listening volume
const STRENGTH = 0.75; // How much of the difference to even out: 1 is all of it, lower lets the amp volume show through
const GATE_DB = -55; // Anything quieter counts as silence (measured with the music paused: average below -60)
const MAX_GAIN_DB = 30;
const SMOOTHING_SECONDS = 0.4; // Evens out individual beats before comparing levels
const QUICK_SMOOTHING_SECONDS = 0.1; // For noticing silence: at 0.4, loud music takes about 4 seconds to fade below the gate
const RISE_SECONDS = 1; // How quickly it reacts to the music getting louder...
const FALL_SECONDS = 12; // ...and quieter. Too fast would make quiet passages look as busy as loud ones

// Shared, so switching visualiser doesn't start again from scratch
let enabled = true;
let referenceDb = START_DB; // The recent level of the music

function toggle() {
    enabled = !enabled;
    return enabled;
}

function isEnabled() {
    return enabled;
}

// How far to move towards a new value after this much time, whatever the frame rate
function step(elapsedSeconds, timeConstant) {
    return 1 - Math.exp(-elapsedSeconds / timeConstant);
}

class Normaliser {
    constructor(context, source) {
        this.context = context;
        this.input = context.createAnalyser();
        this.input.fftSize = 2048;
        this.samples = new Float32Array(this.input.fftSize);
        this.output = context.createGain();
        source.connect(this.input);
        source.connect(this.output);

        this.power = null;
        this.quickPower = 0;
        this.quickSilent = true; // Notices silence sooner. Used to tell when the music stops and starts (musicWatcher.js)
        this.silent = true; // Until something's been heard
        this.lastUpdate = performance.now();
    }

    // Call once per frame
    update() {
        const now = performance.now();
        const elapsed = Math.min((now - this.lastUpdate) / 1000, 1);
        this.lastUpdate = now;

        const levelDb = this.measure(elapsed);
        this.levelDb = levelDb; // Before evening out
        this.silent = levelDb < GATE_DB;
        if (!this.silent) {
            this.updateReference(levelDb, elapsed);
        }

        let gainDb = 0;
        if (enabled) {
            gainDb = Math.min((TARGET_DB - referenceDb) * STRENGTH, MAX_GAIN_DB);
            // Don't boost hiss between tracks. The reference is kept for when the music comes back
            if (this.silent) {
                gainDb = Math.min(gainDb, 0);
            }
        }
        this.output.gain.setTargetAtTime(Math.pow(10, gainDb / 20), this.context.currentTime, 0.05);
    }

    measure(elapsed) {
        this.input.getFloatTimeDomainData(this.samples);
        let sum = 0;
        for (const sample of this.samples) {
            sum += sample * sample;
        }
        const power = sum / this.samples.length;
        this.power = this.power === null ? power : this.power + (power - this.power) * step(elapsed, SMOOTHING_SECONDS);
        this.quickPower += (power - this.quickPower) * step(elapsed, QUICK_SMOOTHING_SECONDS);
        this.quickSilent = 10 * Math.log10(this.quickPower) < GATE_DB;
        return 10 * Math.log10(this.power);
    }

    updateReference(levelDb, elapsed) {
        const timeConstant = levelDb > referenceDb ? RISE_SECONDS : FALL_SECONDS;
        referenceDb += (levelDb - referenceDb) * step(elapsed, timeConstant);
    }
}

module.exports = { Normaliser, toggle, isEnabled };
