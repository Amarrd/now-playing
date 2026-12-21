const Control = require('./control');

// A gradient drawn as a bar, with a marker for each of its colours. Pressing it opens or closes its options, which are
// other rows. While it's open, left and right pick a colour. Settings: run, the function to call to open or close it.
// The value is { colours, picked, open }: the colours as hex, and the index of the picked one. A change gives just the index
class Gradient extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        this.track = this.add(this.element, 'div', 'gradient-track');
        this.bar = this.add(this.track, 'div', 'gradient-bar');
        // Picks the nearest one, so the markers don't have to be hit exactly
        this.track.addEventListener('pointerdown', event => {
            const { left, width } = this.bar.getBoundingClientRect();
            this.pick(Math.round((event.clientX - left) / width * (this.colours.length - 1)));
        });
        this.element.addEventListener('click', event => {
            // Clicking the bar opens it on that colour, but doesn't close it again, as that's for picking another
            if (!this.open || !this.track.contains(event.target)) {
                this.activate();
            }
        });
    }

    setValue({ colours, picked, open }) {
        this.colours = colours;
        this.picked = picked;
        this.open = open;
        this.element.classList.toggle('open', open);
        this.bar.style.background = `linear-gradient(to right, ${colours.join(', ')})`;
        this.bar.replaceChildren();
        colours.forEach((colour, index) => {
            const marker = this.add(this.bar, 'div', 'gradient-marker');
            marker.style.left = index / (colours.length - 1) * 100 + '%';
            marker.style.backgroundColor = colour;
            marker.classList.toggle('selected', open && index === picked);
        });
    }

    adjust(direction) {
        if (this.open) {
            this.pick(this.picked + direction);
        }
    }

    activate() {
        this.setting.run();
    }

    pick(index) {
        const picked = Math.min(Math.max(index, 0), this.colours.length - 1);
        if (picked !== this.picked) {
            this.setValue({ colours: this.colours, picked, open: this.open });
            this.onChange(picked);
        }
    }
}

module.exports = Gradient;
