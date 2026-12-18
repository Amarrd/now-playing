const BaseVisualiser = require("./baseVisualiser");
const Effect = require("./flowEffect");
const { comparison } = require('./soundSignals');

class FlowVisualiser extends BaseVisualiser {
    static title = 'Flow Field';

    constructor(audioPromise) {
        super(require("./flowDefaultProfiles.json"), audioPromise);
        this.maxV = 0;
        this.effect = new Effect.FlowEffect(this.canvas, this.profile);
        this.effect.render(this.ctx, 1);
        this.start();
    }

    resize() {
        super.resize();
        this.effect.resize(this.canvas.width, this.canvas.height);
    }

    draw() {
        this.ctx.lineCap = "round";
        this.ctx.lineJoin = "round";
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        if (comparison.useNew) {
            const response = FlowVisualiser.respond(this.microphone.signals.bands);
            // The old volume went from 0 to about this, and the effect is tuned to expect it
            const scale = this.profile.volume / 12;
            this.effect.updateEffect(response.bend * scale, this.profile);
            this.effect.render(this.ctx, response.speed * scale, response.colour * scale);
        } else {
            let normVolume = this.getNormalisedVolume(this.microphone);
            this.effect.updateEffect(normVolume, this.profile);
            this.effect.render(this.ctx, normVolume);
        }
    }

    // Lows bend the field, mids move the particles and highs colour the new ones, each from 0 to 1.
    // A steady part gives the field some shape in quiet music and more in full music, with hits on top
    static respond({ low, mid, high }) {
        return {
            bend: 0.1 + 0.2 * low.intensity + 0.7 * low.hit,
            speed: 0.05 + 0.2 * mid.intensity + 0.75 * mid.hit,
            colour: 0.5 * high.intensity + 0.5 * high.hit,
        };
    }

    getNormalisedVolume(microphone) {
        var volume = microphone.getVolume();
        let minV = 0;
        if (this.maxV < volume) {
            this.maxV = volume;
        }
        if (volume < this.maxV * 0.2) {
            this.maxV = volume;
        }
        let adjVolume = Math.floor(volume * this.profile.volume) / 10;
        let adjMaxV = this.maxV * 1.2
        let normVolume = (adjVolume - minV) / (adjMaxV - minV);
        return normVolume || 0;
    }

    get settings() {
        return [
            { key: 'particles', label: 'Particles', type: 'slider', tab: 'Shape', min: 1, max: 3000, step: 50, default: 2000 },
            { key: 'lineWidth', label: 'Line width', type: 'slider', tab: 'Shape', min: 1, max: 10, default: 1 },
            { key: 'zoom', label: 'Zoom', type: 'slider', tab: 'Shape', min: 0, max: 100, default: 10 },
            { key: 'curve', label: 'Curve', type: 'slider', tab: 'Shape', min: 0, max: 100, default: 10 },
            {
                key: 'direction', label: 'Direction', type: 'choice', tab: 'Motion', default: 'right',
                options: [
                    { value: 'up', label: 'Up' },
                    { value: 'down', label: 'Down' },
                    { value: 'left', label: 'Left' },
                    { value: 'right', label: 'Right' },
                ],
            },
            { key: 'xAdjustment', label: 'Horizontal scroll', type: 'slider', tab: 'Motion', min: -10, max: 10, default: 0 },
            { key: 'yAdjustment', label: 'Vertical scroll', type: 'slider', tab: 'Motion', min: -10, max: 10, default: 0 },
            { key: 'volume', label: 'Sensitivity', type: 'slider', tab: 'Motion', min: 1, max: 200, default: 80 },
            { key: 'hue', label: 'Hue', type: 'hue', tab: 'Colour', default: 180 },
            { key: 'hueShift', label: 'Hue shift', type: 'slider', tab: 'Colour', min: -360, max: 360, step: 5, default: 40 },
        ];
    }

    updateControls() {
        this.effect.updateParticleCount(this.profile);
    }

    getProfileHue(index) {
        let i = index >= 0 ? index : this.profileIndex;
        return Number(this.profiles[i].hue) + Number(this.profiles[i].hueShift) / 2;
    }
}

module.exports = FlowVisualiser;