const { Normaliser } = require('./normaliser');
const { SoundSignals } = require('./soundSignals');
const BassLevel = require('./bassLevel');
const Fullness = require('./fullness');

class Microphone {
    constructor(audioPromise) {
        this.initialised = false;
        this.closed = false;
        audioPromise.then(function (stream) {
            // The visualiser was switched before the audio was ready
            if (this.closed) {
                return;
            }
            this.audioContext = new AudioContext();
            this.microphone = this.audioContext.createMediaStreamSource(stream);
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 2048;
            const bufferLength = this.analyser.frequencyBinCount;
            this.dataArray = new Uint8Array(bufferLength);
            this.normaliser = new Normaliser(this.audioContext, this.microphone);
            this.normaliser.output.connect(this.analyser);
            this.signals = new SoundSignals(this.audioContext, this.normaliser.output);
            this.bass = new BassLevel(this.audioContext, this.normaliser.output);
            this.fullness = new Fullness();
            this.lastUpdate = performance.now();
            this.initialised = true;
            this.lastVolume = 0;
        }.bind(this)).catch(error => {
            console.error('Error accessing microphone:', error);
            alert(error);
        });
    }

    // Call once per frame, before reading the volume or samples
    update() {
        const now = performance.now();
        // Seconds since the last frame. Capped, so a pause in another tab isn't treated as one long frame
        this.elapsed = Math.min((now - this.lastUpdate) / 1000, 0.1);
        this.lastUpdate = now;
        this.normaliser.update();
        this.signals.update(this.elapsed);
        this.bass.update(this.elapsed);
        this.fullness.update(this.elapsed, this.normaliser);
    }

    getVolume() {
        this.analyser.getByteTimeDomainData(this.dataArray);
        let conversion = this.analyser.frequencyBinCount / 4;
        let normSamples = [...this.dataArray].map(e => e / conversion - 0.5);
        let sum = 0;
        for (let i = 0; i < normSamples.length; i++) {
            sum += normSamples[i] * normSamples[i]
        }
        let volume = Math.sqrt(sum / normSamples.length);
        let volumeDiff = volume - this.lastVolume;
        let smoothVolume = this.lastVolume + volumeDiff / 2;
        this.lastVolume = smoothVolume;
        return smoothVolume;
    }

    getSamples() {
        this.analyser.getByteFrequencyData(this.dataArray);
        let conversion = this.analyser.frequencyBinCount / 2;
        let normSamples = [...this.dataArray].map(e => 1 - Math.abs(e / conversion - 1));
        return normSamples;
    }

    getSamplesFor(targetArrayLength) {
        let normSamples = this.getSamples();
        if (normSamples.length >= targetArrayLength) {
            return normSamples;
        } else {
            return this.interpolateSamples(normSamples, targetArrayLength);
        }
    }

    // Repeats samples until there are enough. When they don't divide evenly, the extra repeats go to the lowest frequencies
    interpolateSamples(samples, targetArrayLength) {
        const repeats = Math.floor(targetArrayLength / samples.length);
        const extra = targetArrayLength % samples.length;
        return samples.flatMap((sample, i) => Array(i < extra ? repeats + 1 : repeats).fill(sample));
    }

    // Browsers keep an audio context running until it's closed, even when nothing uses it any more
    close() {
        this.closed = true;
        this.audioContext?.close();
    }
}

module.exports = { Microphone }