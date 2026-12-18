const Control = require('./control');

// Settings: run, the function to call
class Action extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        this.element.addEventListener('click', () => this.activate());
    }

    activate() {
        this.setting.run();
    }
}

module.exports = Action;
