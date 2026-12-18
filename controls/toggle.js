const Control = require('./control');

class Toggle extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        this.add(this.element, 'span', 'toggle-switch');
        this.element.addEventListener('click', () => this.activate());
    }

    setValue(value) {
        this.value = value;
        this.element.classList.toggle('on', Boolean(value));
    }

    // Left is off and right is on, so holding the key down doesn't flicker
    adjust(direction) {
        this.change(direction > 0);
    }

    activate() {
        this.change(!this.value);
    }

    change(value) {
        if (value !== this.value) {
            this.setValue(value);
            this.onChange(value);
        }
    }
}

module.exports = Toggle;
