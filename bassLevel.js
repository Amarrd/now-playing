// How loud the bass is right now, 0 to 1 compared with its recent peak. Follows notes as they swell and fade,
// where a hit in soundSignals.js only marks them starting.
// It measures the sound wave directly: splitting it into frequencies needs a longer stretch of sound, so reacts later.

const BASS_HZ = 150;
const PEAK_SECONDS = 6; // How long a loud moment is compared against
const QUIETEST_PEAK = 0.01; // Stops hiss counting as bass
const RISE_SECONDS = 0.015;
const FALL_SECONDS = 0.06;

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
    }
}

module.exports = BassLevel;
