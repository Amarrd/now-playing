// Follows the bass, with two signals from 0 to 1:
//   level: how loud it is right now, compared with its recent peak. Follows notes as they swell and fade
//   hit: jumps when a new note starts, then fades quickly, however long the note goes on
// It measures the sound wave directly: splitting it into frequencies (as soundSignals.js does) needs a longer
// stretch of sound, so reacts later, and is too coarse for low notes.

const BASS_HZ = 150;
const PEAK_SECONDS = 6; // How long a loud moment is compared against
const QUIETEST_PEAK = 0.01; // Stops hiss counting as bass
const RISE_SECONDS = 0.015;
const FALL_SECONDS = 0.06;

// A hit is how far the level is above where it's just been, as a share of the level. Being a share means a quiet note
// counts as much as a loud one
const CATCH_UP_SECONDS = 0.12; // How long a rise stays new
const DROP_SECONDS = 0.02; // Follows the level down faster, to be ready for the next note
const SMALLEST_RISE = 0.12; // Less than this is the same note wavering...
const FULL_HIT = 0.6; // ...and this much is a full hit
const HIT_FADE_SECONDS = 0.15;

class BassLevel {
    constructor(context, source) {
        this.analyser = context.createAnalyser();
        this.analyser.fftSize = 1024; // About 20 ms: one cycle of a low bass note
        this.samples = new Float32Array(this.analyser.fftSize);
        // Two in a row cut off more sharply, to keep out vocals and guitars
        this.filters = [1, 2].map(() => {
            const filter = context.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = BASS_HZ;
            return filter;
        });
        source.connect(this.filters[0]).connect(this.filters[1]).connect(this.analyser);
        this.peak = QUIETEST_PEAK;
        this.raw = 0; // Straight from the sound
        this.level = 0; // Smoothed, for drawing with
        this.before = 0; // Where the level has just been
        this.hit = 0;
    }

    // Call once per frame
    update(elapsed) {
        this.analyser.getFloatTimeDomainData(this.samples);
        const power = this.samples.reduce((sum, sample) => sum + sample * sample, 0) / this.samples.length;
        const volume = Math.sqrt(power);
        this.peak = Math.max(volume, this.peak * Math.exp(-elapsed / PEAK_SECONDS), QUIETEST_PEAK);
        this.raw = volume / this.peak;
        const seconds = this.raw > this.level ? RISE_SECONDS : FALL_SECONDS;
        this.level += (this.raw - this.level) * (1 - Math.exp(-elapsed / seconds));
        this.updateHit(elapsed);
    }

    updateHit(elapsed) {
        const rise = this.level - this.before;
        this.before += rise * (1 - Math.exp(-elapsed / (rise > 0 ? CATCH_UP_SECONDS : DROP_SECONDS)));
        const share = rise / Math.max(this.level, 0.25); // Or tiny changes in near silence would count as big
        const size = Math.min(Math.max((share - SMALLEST_RISE) / (FULL_HIT - SMALLEST_RISE), 0), 1);
        this.hit = Math.max(size, this.hit * Math.exp(-elapsed / HIT_FADE_SECONDS));
    }
}

module.exports = BassLevel;
