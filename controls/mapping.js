const Control = require('./control');

// A controller button and what it does. Nothing to change, but it can be highlighted, which scrolls the list.
// Settings: button, does
class Mapping extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        this.add(this.element, 'span', 'mapping-button').textContent = setting.button;
        this.add(this.element, 'span', 'mapping-does').textContent = setting.does;
    }
}

module.exports = Mapping;
