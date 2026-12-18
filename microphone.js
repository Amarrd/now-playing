const { Normaliser } = require('./normaliser');
const { SoundSignals } = require('./soundSignals');
const BassLevel = require('./bassLevel');

class Microphone {
    constructor(audioPromise) {
        this.initialised = false;
        audioPromise.then(function (stream) {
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

    interpolateSamples(samples, targetArrayLength) {
        let diff = targetArrayLength - samples.length;
        let interpolatedSamples = [];
        for (let i = 0; i < samples.length; i++) {
            if (i < diff) {
                interpolatedSamples.push(...Array(2).fill(samples[i] || 0));
            } else {
                interpolatedSamples.push(samples[i] || 0);
            }
        }

        return interpolatedSamples;
    }
}

module.exports = { Microphone }