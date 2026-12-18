const Particle = require('./flowParticle')

class FlowEffect {

    constructor(canvas, options) {
        this.width = canvas.width;
        this.height = canvas.height;
        this.options = options;
        this.particles = [];
        this.cellSize = 20;
        this.rows;
        this.cols;
        this.flowField = [];
        this.curve = 0.3;
        this.zoom = 0.1
        this.counter = 0;
        this.updateEffect(0, options);
        this.updateParticleCount(options);
    }

    resize(width, height) {
        this.width = width;
        this.height = height;
        this.updateEffect(0, this.options);
    }

    updateEffect(volume, options) {
        this.options = options;
        this.rows = Math.floor(this.height / this.cellSize);
        this.cols = Math.floor(this.width / this.cellSize);
        this.flowField = [];
        for (let y = 0; y < this.rows; y++) {
            for (let x = 0; x < this.cols; x++) {
                let adjustedZoom = this.options.zoom / 100
                let angle = (Math.cos((x + this.counter * -this.options.xAdjustment) * adjustedZoom)
                    + Math.sin((y + this.counter * this.options.yAdjustment) * adjustedZoom)) * (volume * this.options.curve / 100);
                this.flowField.push(angle);
            }
        }
        this.counter += 0.01;
    }

    // bass: its level now, from 0 to 1, and what it does to a line:
    // swell is how many line widths the loudest bass adds, and wobble how many pixels to each side the tip is moving now
    render(context, volume, bass = { level: 0, swell: 0, wobble: 0 }) {
        this.particles.forEach(particle => {
            particle.draw(context, bass.swell);
            particle.updateParticle(volume, this.options, bass);
        })
    }

    // Add or remove particles to match the profile's setting
    updateParticleCount(options) {
        this.options = options;
        const count = Math.max(0, Number(options.particles));
        this.particles.splice(count);
        while (this.particles.length < count) {
            let particle = new Particle.FlowParticle(this);
            particle.reset(0, options);
            this.particles.push(particle);
        }
    }
}

module.exports = { FlowEffect }