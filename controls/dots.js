const Control = require('./control');

// Picks one of a row of coloured dots; the value is its index. Settings: count, hue(index) for each dot's colour,
// and optionally marked(index) for a small dot in its corner: 'solid', 'hollow' or null
class Dots extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        const list = this.add(this.element, 'div', 'dots-list');
        this.dots = Array.from({ length: setting.count }, (_, index) =>
            this.addButton(list, 'dots-dot', index + 1, () => this.change(index)));
    }

    setValue(value) {
        this.value = value;
        this.dots.forEach((dot, index) => {
            dot.style.setProperty('--dot-hue', this.setting.hue(index));
            dot.classList.toggle('selected', index === value);
            const mark = this.setting.marked?.(index);
            dot.classList.toggle('marked', Boolean(mark));
            dot.classList.toggle('hollow', mark === 'hollow');
        });
    }

    adjust(direction) {
        this.change(Math.min(Math.max(this.value + direction, 0), this.dots.length - 1));
    }

    change(value) {
        if (value !== this.value) {
            this.setValue(value);
            this.onChange(value);
        }
    }
}

module.exports = Dots;
