const BaseVisualiser = require("../baseVisualiser");
const Effect = require("./effect");

const BIGGEST_SWELL = 12; // How many line widths the loudest bass adds, with Bass thickness at 100

class FlowVisualiser extends BaseVisualiser {
    static title = 'Flow Field';
    static label = 'Flow';
    static defaultProfiles = require('./defaultProfiles.json');

    constructor(audioPromise, pickProfile) {
        super(audioPromise, pickProfile);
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
        let normVolume = this.getNormalisedVolume(this.microphone);
        const bassLevel = this.microphone.bass.level;
        this.effect.updateEffect(this.getBend(normVolume, bassLevel), this.profile);
        this.effect.render(this.ctx, normVolume, bassLevel, this.profile.bassThickness / 100 * BIGGEST_SWELL);
    }

    // What bends the field: the volume, the bass, or a mix, depending on Bass curve
    getBend(normVolume, bassLevel) {
        const share = this.profile.bassCurve / 100;
        // getNormalisedVolume goes from 0 to about this, so full bass bends as far as full volume
        const fullVolume = this.profile.volume / 12;
        return normVolume * (1 - share) + bassLevel * fullVolume * share;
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
            { key: 'bassCurve', label: 'Bass curve', type: 'slider', tab: 'Shape', min: 0, max: 100, step: 5, default: 0 },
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