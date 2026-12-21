const Control = require('./control');

// Settings: min, max, step (default 1), and optionally format(value) for the text on the right,
// and background() for the CSS background of the bar, when it shows a range of colours
class Slider extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        this.step = setting.step || 1;
        this.track = this.add(this.element, 'div', 'slider-track');
        const bar = this.add(this.track, 'div', 'slider-bar');
        this.fill = this.add(bar, 'div', 'slider-fill');
        this.thumb = this.add(bar, 'div', 'slider-thumb');
        this.bar = bar;
        this.readout = this.add(this.element, 'span', 'control-value');
        this.element.classList.toggle('slider-coloured', 'background' in setting);

        this.track.addEventListener('pointerdown', event => {
            // Keeps the drag going when the pointer leaves the track
            this.track.setPointerCapture(event.pointerId);
            this.dragTo(event.clientX);
        });
        this.track.addEventListener('pointermove', event => {
            if (this.track.hasPointerCapture(event.pointerId)) {
                this.dragTo(event.clientX);
            }
        });
    }

    setValue(value) {
        this.show(value);
        if (this.setting.background) {
            this.bar.style.background = this.setting.background();
        }
    }

    // Separate from setValue so that subclasses can change either one
    show(value) {
        this.value = value;
        const position = this.positionOf(value);
        // Fill from zero, so settings that go negative fill left or right from there
        const zero = this.positionOf(0);
        this.fill.style.left = Math.min(position, zero) + '%';
        this.fill.style.width = Math.abs(position - zero) + '%';
        this.thumb.style.left = position + '%';
        this.readout.textContent = this.setting.format ? this.setting.format(value) : value;
    }

    adjust(direction, steps = 1) {
        this.change(this.value + direction * steps * this.step);
    }

    dragTo(x) {
        const { left, width } = this.bar.getBoundingClientRect();
        const { min, max } = this.setting;
        this.change(min + (x - left) / width * (max - min));
    }

    change(target) {
        const { min, max } = this.setting;
        // toFixed clears up results like 0.1 * 3 = 0.30000000000000004
        const stepped = Number((Math.round(target / this.step) * this.step).toFixed(4));
        const value = Math.min(Math.max(stepped, min), max);
        if (value !== this.value) {
            this.show(value);
            this.onChange(value);
        }
    }

    // Along the bar, as a percentage
    positionOf(value) {
        const { min, max } = this.setting;
        return Math.min(Math.max((value - min) / (max - min), 0), 1) * 100;
    }
}

module.exports = Slider;
