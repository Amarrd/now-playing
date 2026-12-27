// One row in the panel. Each type of control extends this, and the panel treats them all the same.
// To add a type, create a subclass and add it to the list in controls/index.js.
class Control {
    // setting: the entry from a settings list. onChange: call it with the new value when the user changes it
    constructor(setting, onChange) {
        this.setting = setting;
        this.onChange = onChange;
        this.element = document.createElement('div');
        this.element.className = `control control-${setting.type}`;
        if (setting.label) {
            this.label = this.add(this.element, 'span', 'control-label');
            this.label.textContent = setting.label;
        }
    }

    add(parent, tag, className) {
        const child = document.createElement(tag);
        child.className = className;
        parent.appendChild(child);
        return child;
    }

    // The panel handles the keyboard, so buttons are left out of the browser's own Tab order
    addButton(parent, className, text, onClick) {
        const button = this.add(parent, 'button', className);
        button.type = 'button';
        button.tabIndex = -1;
        button.textContent = text;
        button.addEventListener('click', onClick);
        return button;
    }

    // Adds the small dot after the label, which can be pressed while it's hollow. The panel shows and hides it
    addMark(onReset) {
        if (!this.label) {
            return;
        }
        const mark = this.addButton(this.label, 'control-mark', '', event => {
            event.stopPropagation(); // Pressing some rows changes them
            onReset();
        });
        mark.title = 'Back to the saved value';
    }

    // Show a value, without calling onChange
    setValue() { }

    // Left (-1) or right (1). steps is more than 1 when the key is held down
    adjust() { }

    // Enter
    activate() { }
}

module.exports = Control;
