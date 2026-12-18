const BaseVisualiser = require("./baseVisualiser");
const Effect = require("./flowEffect");

const BIGGEST_SWELL = 4; // How many line widths a full bass hit adds, with Bass thickness at 100
const SWELL_RISE_SECONDS = 0.04; // Short, but enough to swell rather than snap
const SWELL_FALL_SECONDS = 0.12;
const BIGGEST_KINK = 2; // Added to the bend by a full bass hit, with Bass kink at 100

class FlowVisualiser extends BaseVisualiser {
    static title = 'Flow Field';

    constructor(audioPromise) {
        super(require("./flowDefaultProfiles.json"), audioPromise);
        this.maxV = 0;
        this.swell = 0;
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
        let normVolume = this.getNormalisedVolume(this.microphone);
        // On top of the normal bend, and separate from Curve so that gently curved profiles can use it too
        const kink = this.microphone.signals.bands.low.hit * this.profile.bassKink / 100 * BIGGEST_KINK;
        this.effect.updateEffect(normVolume, this.profile, kink);
        this.effect.render(this.ctx, normVolume, 1 + this.updateSwell() * this.profile.bassThickness / 100 * BIGGEST_SWELL);
    }

    // Follows the bass hits from 0 to 1, rounding off their sharp edges
    updateSwell() {
        const { signals, elapsed } = this.microphone;
        const target = signals.bands.low.hit;
        const seconds = target > this.swell ? SWELL_RISE_SECONDS : SWELL_FALL_SECONDS;
        this.swell += (target - this.swell) * (1 - Math.exp(-elapsed / seconds));
        return this.swell;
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
            { key: 'bassThickness', label: 'Bass thickness', type: 'slider', tab: 'Shape', min: 0, max: 100, step: 5, default: 0 },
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
            { key: 'bassKink', label: 'Bass kink', type: 'slider', tab: 'Motion', min: 0, max: 100, step: 5, default: 0 },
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