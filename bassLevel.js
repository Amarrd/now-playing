// Follows the bass, with two signals from 0 to 1:
//   level: how loud it is right now, compared with its recent peak. Follows notes as they swell and fade
//   hit: jumps when a new note starts, then fades quickly, however long the note goes on
// It measures the sound wave directly: splitting it into frequencies (as soundSignals.js does) needs a longer
// stretch of sound, so reacts later, and is too coarse for low notes.

const BASS_HZ = 150;
// How long loud bass is remembered. Too short, and clicks in a passage without bass soon look loud next to what's left.
// Too long, and soft bass after a loud section hardly shows
const PEAK_SECONDS = 20;
const QUIETEST_PEAK = 0.01; // Stops hiss counting as bass
// Bass has to be at least this share of the whole sound to reach a full level. Without it, a passage with no bass
// would be compared with less and less, until the little that gets through the filter from higher notes counted as loud
const FULL_SHARE = 0.4;
const OVERALL_FALL_SECONDS = 1; // Follows the whole sound up straight away, so a click is judged against its own loudness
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
        this.bassAnalyser = context.createAnalyser();
        this.overallAnalyser = context.createAnalyser();
        [this.bassAnalyser, this.overallAnalyser].forEach(analyser => {
            analyser.fftSize = 1024; // About 20 ms: one cycle of a low bass note
        });
        this.samples = new Float32Array(this.bassAnalyser.fftSize);
        // Several in a row cut off more sharply, to keep out vocals, guitars and synths
        const filters = [1, 2, 3, 4].map(() => {
            const filter = context.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = BASS_HZ;
            return filter;
        });
        // source -> filter -> filter -> ... -> bassAnalyser
        [...filters, this.bassAnalyser].reduce((previous, next) => previous.connect(next), source);
        source.connect(this.overallAnalyser);
        this.peak = QUIETEST_PEAK;
        this.overall = 0;
        this.raw = 0; // Straight from the sound
        this.level = 0; // Smoothed, for drawing with
        this.before = 0; // Where the level has just been
        this.hit = 0;
    }

    // Call once per frame
    update(elapsed) {
        const volume = this.measure(this.bassAnalyser);
        const overall = this.measure(this.overallAnalyser);
        this.overall = Math.max(overall, overall + (this.overall - overall) * Math.exp(-elapsed / OVERALL_FALL_SECONDS));
        this.peak = Math.max(volume, this.peak * Math.exp(-elapsed / PEAK_SECONDS), QUIETEST_PEAK);
        this.raw = volume / Math.max(this.peak, this.overall * FULL_SHARE);
        const seconds = this.raw > this.level ? RISE_SECONDS : FALL_SECONDS;
        this.level += (this.raw - this.level) * (1 - Math.exp(-elapsed / seconds));
        this.updateHit(elapsed);
    }

    measure(analyser) {
        analyser.getFloatTimeDomainData(this.samples);
        const power = this.samples.reduce((sum, sample) => sum + sample * sample, 0) / this.samples.length;
        return Math.sqrt(power);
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
