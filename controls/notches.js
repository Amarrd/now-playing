const Slider = require('./slider');

// A slider that only stops at certain values, evenly spaced whatever the values are.
// Settings: stops, the list of values, and optionally format(value)
class Notches extends Slider {
    constructor(setting, onChange) {
        const { stops, format = value => value } = setting;
        // Underneath it's a slider over positions in the list
        super({ ...setting, min: 0, max: stops.length - 1, step: 1, format: index => format(stops[index]) },
            index => onChange(stops[index]));
        this.stops = stops;
        stops.forEach((stop, index) => {
            const notch = this.add(this.bar, 'div', 'slider-notch');
            notch.style.left = this.positionOf(index) + '%';
        });
        this.bar.appendChild(this.thumb); // Back on top of the notches
    }

    setValue(value) {
        this.show(this.stops.indexOf(value));
    }
}

module.exports = Notches;
