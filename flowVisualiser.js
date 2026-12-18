const BaseVisualiser = require("./baseVisualiser");
const Effect = require("./flowEffect");
const utils = require('./utils')
const colourPicker = require('./colourPicker')

class FlowVisualiser extends BaseVisualiser {
    constructor(audioPromise) {
        super('Flow Field', require("./flowDefaultProfiles.json"), audioPromise);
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
        this.effect.updateEffect(normVolume, this.profile);
        this.effect.render(this.ctx, normVolume);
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

    setupControls() {
        let controls = document.querySelector('#controls');
        let directions = {
            up: 'Up',
            down: 'Down',
            left: 'Left',
            right: 'Right',
        }

        let openColour = document.createElement('button');
        openColour.id = 'addColours'
        openColour.innerHTML = 'Change Hue'
        openColour.className = 'controlButtons';
        openColour.addEventListener('click', () => colourPicker.createHuePicker(this));
        controls.appendChild(openColour);

        utils.createNumberInput(this, 'Hue Shift', 'hueShift', 1, 360)
        utils.createNumberInput(this, 'Sensitivity', 'volume', 1, 200)
        utils.createNumberInput(this, 'Curve', 'curve', 0, 100)
        utils.createNumberInput(this, 'Zoom', 'zoom', 0, 100)
        utils.createNumberInput(this, 'Particles', 'particles', 1, 3000)
        utils.createNumberInput(this, 'Line Width', 'lineWidth', 1, 10)
        utils.createNumberInput(this, 'Horizontal Scroll', 'xAdjustment', -10, 10)
        utils.createNumberInput(this, 'Vertical scroll', 'yAdjustment', -10, 10)
        utils.createSelectInput(this, 'Direction', 'direction', directions)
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