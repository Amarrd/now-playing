// Splits the sound into two signals per band, so visuals have room to react however dense the music is:
//   intensity: how full the band is, changing over several seconds
//   hit: how much louder it has just got, compared with what's usual at the moment, fading quickly
// Both are 0 to 1.

// TEMPORARY: switches the visualisers between their old response and the one using these signals, to compare them.
// Once one is chosen, remove this and the code for the other
const comparison = { useNew: false };

const BANDS = {
    low: [30, 150], // Hz: kick and bass
    mid: [150, 2000], // Vocals, snare, chords
    high: [2000, 12000], // Hats and cymbals
};
const INTENSITY_SECONDS = 3;
const TYPICAL_SECONDS = 1.5; // How long it takes to get used to busier or calmer music
// How far a rise has to be above the typical one, measured in how much they normally vary (like standard deviations)
const IGNORE_BELOW = 1; // Up to here is just the music carrying on...
const FULL_HIT = 3.5; // ...and this is a full hit
const SMALLEST_VARIATION = 0.005; // Stops hiss being blown up into hits
const HIT_FADE_SECONDS = 0.15;

// How far to move towards a new value after this much time, whatever the frame rate
function step(elapsedSeconds, timeConstant) {
    return 1 - Math.exp(-elapsedSeconds / timeConstant);
}

class BandSignal {
    constructor(firstBin, lastBin) {
        this.firstBin = firstBin;
        this.lastBin = lastBin;
        this.intensity = 0;
        this.hit = 0;
        this.typicalRise = 0;
        this.variation = SMALLEST_VARIATION;
    }

    // levels and previous: the volume of each slice now and in the last frame, 0 to 255
    update(levels, previous, elapsed) {
        let total = 0;
        let rise = 0;
        // Only counts slices getting louder. A kick still shows up under a wall of guitars,
        // where the volume of the whole band would hardly change
        for (let bin = this.firstBin; bin <= this.lastBin; bin++) {
            total += levels[bin];
            rise += Math.max(levels[bin] - previous[bin], 0);
        }
        const scale = 255 * (this.lastBin - this.firstBin + 1);
        rise /= scale;

        this.intensity += (total / scale - this.intensity) * step(elapsed, INTENSITY_SECONDS);
        const size = ((rise - this.typicalRise) / this.variation - IGNORE_BELOW) / (FULL_HIT - IGNORE_BELOW);
        this.hit = Math.max(Math.min(size, 1), this.hit * (1 - step(elapsed, HIT_FADE_SECONDS)));

        // Limited, so that one huge rise doesn't hide the hits after it
        const difference = Math.min(rise - this.typicalRise, this.variation * FULL_HIT);
        this.variation += (Math.abs(difference) - this.variation) * step(elapsed, TYPICAL_SECONDS);
        this.variation = Math.max(this.variation, SMALLEST_VARIATION);
        this.typicalRise += difference * step(elapsed, TYPICAL_SECONDS);
    }
}

class SoundSignals {
    constructor(context, source) {
        this.analyser = context.createAnalyser();
        this.analyser.fftSize = 2048;
        // By default the browser blends each reading with the ones before it, which blurs hits
        this.analyser.smoothingTimeConstant = 0;
        source.connect(this.analyser);

        const binCount = this.analyser.frequencyBinCount;
        const binHz = context.sampleRate / this.analyser.fftSize;
        this.levels = new Uint8Array(binCount);
        this.previous = new Uint8Array(binCount);
        this.bands = Object.fromEntries(Object.entries(BANDS).map(([name, [from, to]]) =>
            [name, new BandSignal(Math.max(Math.round(from / binHz), 1), Math.min(Math.round(to / binHz), binCount - 1))]));
    }

    // The band a slice belongs to. The ends stretch to cover the slices below low and above high
    bandAt(bin) {
        if (bin <= this.bands.low.lastBin) {
            return this.bands.low;
        }
        return bin <= this.bands.mid.lastBin ? this.bands.mid : this.bands.high;
    }

    // Call once per frame, then read bands.low, bands.mid and bands.high, each with an intensity and a hit
    update(elapsed) {
        [this.levels, this.previous] = [this.previous, this.levels];
        this.analyser.getByteFrequencyData(this.levels);
        Object.values(this.bands).forEach(band => band.update(this.levels, this.previous, elapsed));
    }
}

module.exports = { SoundSignals, BANDS, comparison };
