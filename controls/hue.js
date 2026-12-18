const Slider = require('./slider');

// A slider from 0 to 360 with the colours along it (see .control-hue in style.css)
class Hue extends Slider {
    constructor(setting, onChange) {
        super({ min: 0, max: 360, step: 5, ...setting }, onChange);
    }

    show(value) {
        super.show(value);
        this.thumb.style.backgroundColor = `hsl(${value}, 100%, 50%)`;
    }
}

module.exports = Hue;
