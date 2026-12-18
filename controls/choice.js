const Control = require('./control');

// Settings: options, as a list of { value, label }. Cycles through them in place
class Choice extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        const picker = this.add(this.element, 'div', 'choice-picker');
        this.addButton(picker, 'choice-arrow', '‹', () => this.adjust(-1));
        this.readout = this.add(picker, 'span', 'choice-value');
        this.addButton(picker, 'choice-arrow', '›', () => this.adjust(1));
    }

    setValue(value) {
        this.value = value;
        const option = this.setting.options.find(option => option.value === value);
        this.readout.textContent = option ? option.label : value;
    }

    adjust(direction) {
        const { options } = this.setting;
        const index = options.findIndex(option => option.value === this.value);
        const { value } = options[(index + direction + options.length) % options.length];
        this.setValue(value);
        this.onChange(value);
    }

    activate() {
        this.adjust(1);
    }
}

module.exports = Choice;
