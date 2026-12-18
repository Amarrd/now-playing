const BaseVisualiser = require('./baseVisualiser');
const utils = require('./utils');
const Gradient = require('javascript-color-gradient');
const iro = require('@jaames/iro');
const colourPicker = require('./colourPicker')

class CircleVisualiser extends BaseVisualiser {
    constructor(audioPromise) {
        super('Circles', require('./circleDefaultProfiles.json'), audioPromise);
        this.directionModifier = 1;
        this.totalDots = 0;
        this.dotSizes = [];
        this.gradientIndexes = [];
        this.frameCount = 0;
        this.currentColour = 0;

        this.recalcTotal();
        this.centreOrigin();
        this.start();
    }

    // Dots are positioned relative to the middle of the canvas. Setting the canvas size undoes this.
    centreOrigin() {
        this.ctx.translate(window.innerWidth / 2, window.innerHeight / 2);
    }

    resize() {
        super.resize();
        this.centreOrigin();
    }

    draw() {
        this.ctx.save();
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.restore();

        this.frameCount++
        let samples = this.microphone.getSamplesFor(this.totalDots);
        let volume = utils.map(this.microphone.getVolume(), 0, 0.5, 1, 2);
        let sensitivity = utils.map(this.profile.sensitivity, 0, 10, 1, 0.1, true);
        let currDot = 0;

        for (let ringNumber = 1; ringNumber <= this.profile.ringCount; ringNumber++) {
            let dotsForRing = ringNumber * this.profile.dotModifier;
            let ringRadius = ringNumber * this.profile.ringDistance;

            for (let angleIncrement = 0; angleIncrement < dotsForRing; angleIncrement++) {
                this.directionModifier = this.profile.alternateRings ? (-2 * (ringNumber % 2) + 1) : 1;
                let angle = (this.frameCount / (Math.max(angleIncrement, 0.001) * 750)) * this.directionModifier * -this.profile.rotationSpeed - 2 * Math.PI / dotsForRing;
                let x = ringRadius * Math.sin(angle * Math.max(angleIncrement, 0.001));
                let y = ringRadius * Math.cos(angle * Math.max(angleIncrement, 0.001));

                let currentDotSize = this.dotSizes[currDot] || 0;
                let currentGradientIndex = this.gradientIndexes[currDot] || 0;
                let dotCountAdjustment = utils.map(ringNumber, 1, this.profile.ringCount, 1, this.profile.ringCount/4, true);
                let dotSize = Math.round(utils.map(samples[currDot], 0, sensitivity, this.profile.dotMin, this.profile.dotGrowth * dotCountAdjustment, true) * volume)
                let gradientIndex = Math.round(utils.map(samples[currDot], 0, sensitivity, 0, this.gradientArray.length - 1, true))

                if (dotSize < currentDotSize) {
                    dotSize = Math.max(currentDotSize * 0.98, this.profile.dotMin);
                }

                if (gradientIndex < currentGradientIndex) {
                    gradientIndex = Math.max(currentGradientIndex - 1, 0);
                }

                this.ctx.beginPath();
                this.ctx.arc(x, y, dotSize / 2, 0, 2 * Math.PI, false);

                this.ctx.fillStyle = this.gradientArray[gradientIndex];
                this.ctx.fill();
                this.ctx.lineWidth = 2;
                this.ctx.strokeStyle = `hsl(0, 100%, 0%)`;
                this.ctx.stroke();

                this.dotSizes[currDot] = dotSize;
                this.gradientIndexes[currDot] = gradientIndex;
                currDot++;
            }
        }
    }

    setupControls() {
        let controls = document.querySelector('#controls');
        let openColour = document.createElement('button');
        openColour.id = 'addColours'
        openColour.innerHTML = 'Configure Gradient'
        openColour.className = 'controlButtons';
        openColour.addEventListener('click', () => colourPicker.createColourGradientPicker(this));
        controls.appendChild(openColour);

        utils.createNumberInput(this, 'Ring Count', 'ringCount', 1, 30)
        utils.createNumberInput(this, 'Ring Distance', 'ringDistance', 0, 100)
        utils.createNumberInput(this, 'Dot Multiplier', 'dotModifier', 1, 30)
        utils.createNumberInput(this, 'Dot Minimum', 'dotMin', 0, 100)
        utils.createNumberInput(this, 'Dot Growth', 'dotGrowth', 0, 100)
        utils.createNumberInput(this, 'Sensitivity', 'sensitivity', 0, 10);
        utils.createNumberInput(this, 'Rotation Speed', 'rotationSpeed', -20, 20)

        let alternateLabel = document.createElement('label');
        alternateLabel.innerHTML = 'Alternate Rings ';
        alternateLabel.htmlFor = 'alternateRings';

        let alternateInput = document.createElement('input');
        alternateInput.setAttribute('type', 'checkbox');
        alternateInput.id = 'alternateRings';
        alternateInput.setAttribute('name', 'alternateRings');
        alternateInput.addEventListener('change', () => utils.changeOption(this, alternateInput));

        alternateLabel.appendChild(alternateInput);
        controls.appendChild(alternateLabel);
    }

    updateControls() {
        this.gradientArray = new Gradient()
            .setColorGradient(...this.profile.gradientColours)
            .setMidpoint(500)
            .getColors();
    }

    getProfileHue(index) {
        const i = index >= 0 ? index : this.profileIndex;
        const gradientArray = new Gradient()
            .setColorGradient(...this.profiles[i].gradientColours)
            .setMidpoint(500)
            .getColors();
        return new iro.Color(gradientArray[250]).hue;
    }

    recalcTotal() {
        this.totalDots = 0;
        for (let i = 1; i <= this.profile.ringCount; i++) {
            this.totalDots += i * this.profile.dotModifier;
        }
    }
}

module.exports = CircleVisualiser;