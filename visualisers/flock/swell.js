// Spots the sound rising, in the bass or overall, from 0 to 1. Jumps up with a new note, then fades as it becomes usual.
// Uses whichever has risen more. A heavy track stays loud throughout, so only its bass notes stand out. A quiet one
// may have no bass, but its volume changes with every note.

const USUAL_SECONDS = 1.5; // How long it takes to get used to a new level
const PEAK_SECONDS = 10; // How long loud sounds are remembered, to compare the volume with
const QUIETEST_PEAK = 0.02; // Stops hiss counting as notes
const FULL_RISE = 0.5; // How far above the usual counts as 1

function step(elapsed, seconds) {
    return 1 - Math.exp(-elapsed / seconds);
}

class Swell {
    constructor() {
        this.level = 0;
        this.usualBass = 0;
        this.usualVolume = 0;
        this.peak = QUIETEST_PEAK;
    }

    // Call once per frame. bass: 0 to 1. volume: on any scale, as it's compared with its recent peak
    update(elapsed, bass, volume) {
        this.peak = Math.max(volume, this.peak * Math.exp(-elapsed / PEAK_SECONDS), QUIETEST_PEAK);
        const relative = volume / this.peak;
        this.usualBass += (bass - this.usualBass) * step(elapsed, USUAL_SECONDS);
        this.usualVolume += (relative - this.usualVolume) * step(elapsed, USUAL_SECONDS);
        const rise = Math.max(bass - this.usualBass, relative - this.usualVolume, 0);
        this.level = Math.min(rise / FULL_RISE, 1);
    }
}

module.exports = Swell;
