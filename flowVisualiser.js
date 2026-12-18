const Microphone = require("./microphone");
const Effect = require("./flowEffect");
const utils = require('./utils')
const colourPicker = require('./colourPicker')

class Visualiser {

    constructor(audioPromise) {
        this.name = 'Flow Field';
        this.profiles = require("./flowDefaultProfiles.json")
        this.defaultProfiles = JSON.parse(JSON.stringify(this.profiles));
        this.canvas = document.querySelector('#myCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
        this.profileIndex = Number(localStorage.getItem(`${this.name}-profileIndex`)) || 0;
        this.microphone = new Microphone.Microphone(audioPromise);
        this.active = true;
        this.sliderPicker;
        this.themeHue;

        this.setupControls();
        utils.setupProfiles(this);
        utils.setOptions(this);
        utils.updateColours(this);

        this.maxV = 0;
        this.ctx.lineWidth = 1;
        this.transitionInterval = 0;
        this.intervalFunction;
        this.effect = new Effect.FlowEffect(this.canvas, this.profiles[this.profileIndex]);
        this.effect.render(this.ctx, 1);
        this.animate();
        utils.toggleProfileTransition(this, document.querySelector('#profileTransition').value);
    }

    animate() {
        if (this.microphone.initialised) {
            this.ctx.lineCap = "round";
            this.ctx.lineJoin = "round";
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            let normVolume = this.getNormalisedVolume(this.microphone);
            this.effect.updateEffect(false, normVolume, this.profiles[this.profileIndex]);
            this.effect.render(this.ctx, normVolume);
        }
        if (this.active) {
            requestAnimationFrame(this.animate.bind(this));
        }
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
        let adjVolume = Math.floor(volume * this.profiles[this.profileIndex].volume) / 10;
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
        //no op
    }

    getProfileHue(index) {
        let i = index >= 0 ? index : this.profileIndex;
        return Number(this.profiles[i].hue) + Number(this.profiles[i].hueShift) / 2;
    }
}

module.exports = { Visualiser };