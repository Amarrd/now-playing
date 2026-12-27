const iro = require('@jaames/iro');
const utils = require('../utils');

const FEWEST = 2;
const MOST = 8; // Any more and the markers get hard to tell apart

function toHex({ h, s, l }) {
    return new iro.Color({ h, s, l }).hexString;
}

function toHsl(hex) {
    return new iro.Color(hex).hsl;
}

function halfway(hex1, hex2) {
    const a = new iro.Color(hex1).rgb;
    const b = new iro.Color(hex2).rgb;
    return new iro.Color({ r: (a.r + b.r) / 2, g: (a.g + b.g) / 2, b: (a.b + b.b) / 2 }).hexString;
}

// The rows for editing a profile's gradientColours, a list of hex colours. Add them to a visualiser's settings with
// ...gradientSettings(this). Only the gradient itself shows until it's pressed. Then it picks a colour, and the rows below
// change it.
// visible: optional, as for any setting
function gradientSettings(visualiser, visible = () => true) {
    let open = false;
    let lastPicked = 0;
    // Hex colours can't hold everything the sliders say: grey has no hue, and black has no saturation either. So this keeps
    // what they were last set to, or dragging Lightness to 0 and back would leave a grey
    let edited = {};
    let shifted = {}; // The last use of Shift all hues: where the colours started, what they are now, and how far that is

    const colours = () => visualiser.profile.gradientColours;
    const picked = () => Math.min(lastPicked, colours().length - 1); // Another profile may have fewer

    // Always a new list, never a change to the old one. So if it's still the same list, nothing else has changed it
    function change(key, newColours) {
        visualiser.rememberForUndo(key);
        visualiser.profile.gradientColours = newColours;
        visualiser.updateControls();
        utils.updateTheme(visualiser);
    }

    function pickedHsl() {
        const upToDate = edited.colours === colours() && edited.index === picked();
        return upToDate ? edited.hsl : toHsl(colours()[picked()]);
    }

    // part: h, s or l
    function setPart(key, part, value) {
        const index = picked();
        const hsl = { ...pickedHsl(), [part]: value };
        change(key, colours().map((colour, i) => i === index ? toHex(hsl) : colour));
        edited = { colours: colours(), index, hsl };
    }

    function add() {
        if (colours().length >= MOST) {
            utils.showToast(`A gradient can have up to ${MOST} colours`);
            return;
        }
        const index = picked();
        const colour = colours()[index];
        const next = colours()[index + 1] || colour; // After the last one, starts as a copy of it
        change('gradient', colours().toSpliced(index + 1, 0, halfway(colour, next)));
        lastPicked = index + 1;
    }

    function remove() {
        if (colours().length <= FEWEST) {
            utils.showToast(`A gradient needs at least ${FEWEST} colours`);
            return;
        }
        change('gradient', colours().toSpliced(picked(), 1));
    }

    function move(direction) {
        const from = picked();
        const to = from + direction;
        if (to < 0 || to >= colours().length) {
            return;
        }
        const moved = [...colours()];
        [moved[from], moved[to]] = [moved[to], moved[from]];
        change('gradient', moved);
        lastPicked = to;
    }

    // Always worked out from where the colours started, so going back to 0 gives exactly those
    function shiftAll(degrees) {
        const start = shifted.colours === colours() ? shifted.start : colours();
        const turn = hex => {
            const { h, s, l } = toHsl(hex);
            return toHex({ h: (h + degrees + 360) % 360, s, l });
        };
        change('gradientShift', degrees === 0 ? start : start.map(turn));
        shifted = { start, colours: colours(), degrees };
    }

    // How a slider's bar is coloured: the picked colour, with one part of it going through these values
    function range(part, values) {
        return `linear-gradient(to right, ${values.map(value => toHex({ ...pickedHsl(), [part]: value })).join(', ')})`;
    }

    const percent = value => `${value}%`;
    // They all change the same colours, so resetting any of them resets the whole gradient
    const row = setting => ({ tab: 'Colour', partOf: 'gradient', visible: () => open && visible(), ...setting });
    return [
        row({
            key: 'gradient', label: 'Gradient', type: 'gradient', profileKey: 'gradientColours', visible, run: () => { open = !open; },
            get: () => ({ colours: colours(), picked: picked(), open }), set: index => { lastPicked = index; },
        }),
        row({ key: 'gradientHue', label: 'Hue', type: 'hue', get: () => pickedHsl().h, set: value => setPart('gradientHue', 'h', value) }),
        row({
            key: 'gradientSaturation', label: 'Saturation', type: 'slider', min: 0, max: 100, step: 5, format: percent, background: () => range('s', [0, 100]),
            get: () => pickedHsl().s, set: value => setPart('gradientSaturation', 's', value),
        }),
        row({
            key: 'gradientLightness', label: 'Lightness', type: 'slider', min: 0, max: 100, step: 5, format: percent, background: () => range('l', [0, 50, 100]),
            get: () => pickedHsl().l, set: value => setPart('gradientLightness', 'l', value),
        }),
        row({
            key: 'gradientActions', type: 'buttons',
            buttons: [
                { label: 'Add', run: add },
                { label: 'Remove', run: remove },
                { label: '← Move', run: () => move(-1) },
                { label: 'Move →', run: () => move(1) },
            ],
        }),
        row({
            key: 'gradientShift', label: 'Shift all hues', type: 'slider', min: -180, max: 180, step: 5, format: degrees => `${degrees}°`,
            get: () => shifted.colours === colours() ? shifted.degrees : 0, set: shiftAll,
        }),
    ];
}

module.exports = gradientSettings;
