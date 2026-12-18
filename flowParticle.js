const WAVELENGTH = 50; // Pixels along the line for one wobble
const FEWEST_POINTS = 14; // In each wobble, to keep it smooth. Fast lines have their points further apart, so get longer wobbles

class FlowParticle {

    constructor(effect) {
        this.effect = effect;
        this.x = Math.floor(Math.random() * this.effect.width);
        this.y = Math.floor(Math.random() * this.effect.height);
        this.speedX;
        this.speedY;
        this.speedModifier = 2;
        this.history = [{ x: this.x, y: this.y, bass: 0 }];
        this.maxLength = Math.floor(Math.random() * 70 + 50);
        this.angle = 0;
        this.wobblePosition = Math.random();
        this.timer = this.maxLength;
        this.hue = this.effect.options.hue;
        this.colours;
        this.colour;
        this.lineWidth = this.effect.options.lineWidth;
    }

    draw(context, swell) {
        if (swell > 0 && this.history.length > 1) {
            this.drawSwelling(context, swell);
            return;
        }
        context.lineWidth = this.lineWidth;
        context.strokeStyle = this.colour;
        context.beginPath();
        context.moveTo(this.history[0].x, this.history[0].y)
        for (let i = 0; i < this.history.length; i++) {
            context.lineTo(this.history[i].x, this.history[i].y);
        }
        context.stroke();

    }

    // Each part of the line keeps the thickness it had when it was drawn, so bass notes leave bulges along it.
    // A canvas line can only have one width, so this fills in a shape instead: up one side and back down the other
    drawSwelling(context, swell) {
        const points = this.history;
        const last = points.length - 1;
        const otherSide = [];
        let acrossX = 0; // Points sideways from the line, one pixel long
        let acrossY = 1;
        let tail; // The angle and size of the oldest end

        context.fillStyle = this.colour;
        context.beginPath();
        for (let i = 0; i <= last; i++) {
            const before = points[Math.max(i - 1, 0)];
            const after = points[Math.min(i + 1, last)];
            const length = Math.hypot(after.x - before.x, after.y - before.y);
            if (length > 0) {
                acrossX = -(after.y - before.y) / length;
                acrossY = (after.x - before.x) / length;
            }
            const radius = this.lineWidth * (1 + this.smoothBass(i) * swell) / 2;
            const { x, y } = points[i];
            const angle = Math.atan2(acrossY, acrossX);
            if (i === 0) {
                tail = { angle, radius };
            }
            context.lineTo(x + acrossX * radius, y + acrossY * radius);
            otherSide.push(x - acrossX * radius, y - acrossY * radius);
            if (i === last) {
                // Round off the growing tip
                context.arc(x, y, radius, angle, angle - Math.PI, true);
            }
        }
        for (let i = otherSide.length - 2; i >= 0; i -= 2) {
            context.lineTo(otherSide[i], otherSide[i + 1]);
        }
        context.arc(points[0].x, points[0].y, tail.radius, tail.angle - Math.PI, tail.angle - 2 * Math.PI, true);
        context.fill();
    }

    // Averaged with the points either side, so the bulges are rounded
    smoothBass(index) {
        let total = 0;
        let count = 0;
        for (let i = Math.max(index - 2, 0); i <= Math.min(index + 2, this.history.length - 1); i++) {
            total += this.history[i].bass;
            count++;
        }
        return total / count;
    }

    updateParticle(volume, options, bass) {
        this.options = options
        this.timer--;
        if (this.timer >= 1) {
            let x = Math.floor(this.x / this.effect.cellSize);
            let y = Math.floor(this.y / this.effect.cellSize);
            let index = y * this.effect.cols + x;
            this.angle = this.effect.flowField[index];

            switch (options.direction) {
                case 'up':
                    this.speedX = Math.sin(this.angle);
                    this.speedY = -Math.cos(this.angle);
                    break;
                case 'down':
                    this.speedX = Math.sin(this.angle);
                    this.speedY = Math.cos(this.angle);
                    break;
                case 'left':
                    this.speedX = -Math.cos(this.angle);
                    this.speedY = Math.sin(this.angle);
                    break;
                case 'right':
                    this.speedX = Math.cos(this.angle);
                    this.speedY = Math.sin(this.angle);
                    break;
            }

            let randomSpeed = Math.floor(Math.random() * 2 + 1);
            this.x += this.speedX * (volume * randomSpeed + 0.5)
            this.y += this.speedY * (volume * randomSpeed + 0.5)

            const side = this.wobble(bass);
            this.history.push({ x: this.x - this.speedY * side, y: this.y + this.speedX * side, bass: bass.level });

            if (this.history.length > this.maxLength) {
                this.history.shift();
            }

        } else if (this.history.length > 1) {
            this.history.shift();

        } else {
            this.reset(volume, options);
        }

    }

    // How far to the side of its path to draw the tip. Only what's drawn moves: the particle keeps to its path,
    // so the line carries on where it would have gone when the bass stops
    wobble(bass) {
        const last = this.lastDrawn || this;
        const distance = Math.hypot(this.x - last.x, this.y - last.y);
        this.lastDrawn = { x: this.x, y: this.y };
        this.wobblePosition += Math.min(distance / WAVELENGTH, 1 / FEWEST_POINTS);
        return Math.sin(this.wobblePosition * 2 * Math.PI) * bass.wobble;
    }

    reset(volume, options) {
        this.x = Math.floor(Math.random() * this.effect.width);
        this.y = Math.floor(Math.random() * this.effect.height);
        this.hue = volume /4.5 * Number(this.effect.options.hueShift) + Number(this.effect.options.hue)
        this.colours = [`hsl( ${this.hue}, 100%, 30%, 0.9)`, `hsl( ${this.hue},100%,40%, 0.9)`, `hsl( ${this.hue},100%, 50%, 0.9)`];
        this.colour = this.colours[Math.floor(Math.random() * this.colours.length)]
        this.history = [{ x: this.x, y: this.y, bass: 0 }];
        this.lastDrawn = null;
        this.wobblePosition = Math.random(); // So that neighbouring lines don't all move together
        this.timer = this.maxLength;
        this.lineWidth = options.lineWidth;
    }

}

module.exports = { FlowParticle }