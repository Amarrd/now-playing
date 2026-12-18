const BaseVisualiser = require('./baseVisualiser');
const utils = require('./utils');
const Gradient = require('javascript-color-gradient');
const iro = require('@jaames/iro');
const colourPicker = require('./colourPicker')
const { comparison } = require('./soundSignals');

const SIZE_FALL_SECONDS = 0.3;
const COLOUR_FALL_SECONDS = 0.5;

class CircleVisualiser extends BaseVisualiser {
    static title = 'Circles';

    constructor(audioPromise) {
        super(require('./circleDefaultProfiles.json'), audioPromise);
        this.directionModifier = 1;
        this.totalDots = 0;
        this.dotSizes = [];
        this.gradientIndexes = [];
        this.gradientPositions = [];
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

                if (comparison.useNew) {
                    const level = Math.min(samples[currDot] / sensitivity, 1);
                    const target = CircleVisualiser.respond(level, this.microphone.signals.bandAt(currDot));
                    const biggest = this.profile.dotGrowth * dotCountAdjustment;
                    dotSize = utils.map(target.size, 0, 1, this.profile.dotMin, biggest, true) * volume;
                    dotSize = CircleVisualiser.fall(currentDotSize, dotSize, SIZE_FALL_SECONDS, this.microphone.elapsed);
                    // Kept unrounded between frames, or small falls would be lost
                    this.gradientPositions[currDot] = CircleVisualiser.fall(this.gradientPositions[currDot] || 0, target.colour, COLOUR_FALL_SECONDS, this.microphone.elapsed);
                    gradientIndex = Math.round(this.gradientPositions[currDot] * (this.gradientArray.length - 1)) || 0;
                } else if (dotSize < currentDotSize) {
                    dotSize = Math.max(currentDotSize * 0.98, this.profile.dotMin);
                }

                if (!comparison.useNew && gradientIndex < currentGradientIndex) {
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

    // How big and how far along the gradient a dot should be, 0 to 1, for the level of its own slice of sound.
    // Steady sound only goes part of the way, and further when the music is fuller. Hits use the rest
    static respond(level, { intensity, hit }) {
        return {
            size: level * (0.35 + 0.25 * intensity + 0.4 * hit),
            colour: level * (0.4 + 0.3 * intensity + 0.3 * hit),
        };
    }

    // Up straight away, down gradually, at the same speed whatever the frame rate
    static fall(current, target, seconds, elapsed) {
        return target >= current ? target : target + (current - target) * Math.exp(-elapsed / seconds);
    }

    get settings() {
        return [
            { key: 'ringCount', label: 'Ring count', type: 'slider', tab: 'Shape', min: 1, max: 30, default: 10 },
            { key: 'ringDistance', label: 'Ring distance', type: 'slider', tab: 'Shape', min: 0, max: 100, default: 50 },
            { key: 'dotModifier', label: 'Dot multiplier', type: 'slider', tab: 'Shape', min: 1, max: 30, default: 2 },
            { key: 'dotMin', label: 'Dot minimum', type: 'slider', tab: 'Shape', min: 0, max: 100, default: 5 },
            { key: 'dotGrowth', label: 'Dot growth', type: 'slider', tab: 'Shape', min: 0, max: 100, default: 40 },
            { key: 'rotationSpeed', label: 'Rotation speed', type: 'slider', tab: 'Motion', min: -20, max: 20, default: 1 },
            { key: 'alternateRings', label: 'Alternate rings', type: 'toggle', tab: 'Motion', default: true },
            { key: 'sensitivity', label: 'Sensitivity', type: 'slider', tab: 'Motion', min: 0, max: 10, step: 0.5, default: 6 },
            { key: 'gradient', label: 'Configure gradient', type: 'action', tab: 'Colour', run: () => colourPicker.createColourGradientPicker(this) },
        ];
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