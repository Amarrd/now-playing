// Reads an Xbox controller. The browser has no "button pressed" events for controllers, only the current state,
// so this checks it every frame and works out what changed.

// Positions in the browser's "standard" layout, which Xbox controllers use.
// Left out: 16, the Xbox button, because Windows uses it, and Share, which doesn't reach Chrome on Windows
const BUTTONS = {
    a: 0, b: 1, x: 2, y: 3,
    leftBumper: 4, rightBumper: 5, leftTrigger: 6, rightTrigger: 7,
    view: 8, menu: 9, leftStickClick: 10, rightStickClick: 11,
    up: 12, down: 13, left: 14, right: 15,
};
// What they're called on the controller, for showing on screen
const BUTTON_NAMES = {
    a: 'A', b: 'B', x: 'X', y: 'Y',
    leftBumper: 'LB', rightBumper: 'RB', leftTrigger: 'LT', rightTrigger: 'RT',
    view: 'View', menu: 'Menu', leftStickClick: 'Left stick click', rightStickClick: 'Right stick click',
    up: '↑', down: '↓', left: '←', right: '→',
};
const PRESS_LEVEL = 0.5; // How far a trigger or stick has to move to count as pressed...
const RELEASE_LEVEL = 0.35; // ...and come back to be let go. The gap stops it flickering between the two
const REPEAT_DELAY_MS = 400;
const REPEAT_EVERY_MS = 80;

const held = {}; // When each held button should next repeat

// The stick counts as a D-pad: whichever direction it's furthest towards
function stickDirection([x = 0, y = 0]) {
    const anyHeld = ['up', 'down', 'left', 'right'].some(name => name in held);
    if (Math.hypot(x, y) < (anyHeld ? RELEASE_LEVEL : PRESS_LEVEL)) {
        return null;
    }
    if (Math.abs(x) > Math.abs(y)) {
        return x < 0 ? 'left' : 'right';
    }
    return y < 0 ? 'up' : 'down';
}

function isDown(pad, name) {
    const level = name in held ? RELEASE_LEVEL : PRESS_LEVEL;
    return pad.buttons[BUTTONS[name]]?.value > level || stickDirection(pad.axes) === name;
}

function check(onPress) {
    // Includes gaps for disconnected controllers, and other devices with layouts we can't know
    const pads = navigator.getGamepads().filter(pad => pad && pad.mapping === 'standard');
    const down = Object.keys(BUTTONS).filter(name => pads.some(pad => isDown(pad, name)));
    const now = performance.now();

    Object.keys(held).filter(name => !down.includes(name)).forEach(name => delete held[name]);
    down.forEach(name => {
        if (!(name in held)) {
            held[name] = now + REPEAT_DELAY_MS;
            onPress(name, false);
        } else if (now >= held[name]) {
            held[name] = now + REPEAT_EVERY_MS;
            onPress(name, true);
        }
    });
}

// Calls onPress(name, isRepeat) with a name from BUTTONS, and again every so often while it's held
function start(onPress) {
    function loop() {
        // First, so that an error in onPress doesn't stop the controller working
        requestAnimationFrame(loop);
        check(onPress);
    }
    loop();
}

module.exports = { start, BUTTON_NAMES };
