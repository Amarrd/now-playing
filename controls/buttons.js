const Control = require('./control');

// Several actions on one row. Settings: buttons, as a list of { label, run }, and optionally startOn, the index of the
// one highlighted to begin with (default 0)
class Buttons extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        this.buttons = setting.buttons.map((button, index) =>
            this.addButton(this.element, 'buttons-button', button.label, () => {
                this.select(index);
                button.run();
            }));
        this.select(setting.startOn || 0);
    }

    select(index) {
        this.selected = index;
        this.buttons.forEach((button, i) => button.classList.toggle('selected', i === index));
    }

    adjust(direction) {
        this.select(Math.min(Math.max(this.selected + direction, 0), this.buttons.length - 1));
    }

    activate() {
        this.setting.buttons[this.selected].run();
    }
}

module.exports = Buttons;
