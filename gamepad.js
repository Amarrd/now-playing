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
// For the right stick and triggers, which control how fast something moves. Anything less is ignored, as sticks rarely rest at exactly 0
const STICK_DEAD_ZONE = 0.2;
const TRIGGER_DEAD_ZONE = 0.05;
const LONGEST_FRAME_SECONDS = 0.1; // So nothing jumps after a pause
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

// 0 at the edge of the dead zone up to 1. Squared, so small movements give fine control
function beyond(deadZone, amount) {
    return Math.min(Math.max((amount - deadZone) / (1 - deadZone), 0), 1) ** 2;
}

function connectedPads() {
    // Includes gaps for disconnected controllers, and other devices with layouts we can't know
    return navigator.getGamepads().filter(pad => pad && pad.mapping === 'standard');
}

// How far the right stick and triggers are pushed, -1 to 1: { x, y, zoom }. Positive is right, up, and the right trigger.
// All 0 if they're left alone, or there's no controller
function readMovement() {
    const movement = { x: 0, y: 0, zoom: 0 };
    connectedPads().forEach(({ axes: [, , x = 0, y = 0], buttons }) => {
        const pushed = Math.hypot(x, y);
        const amount = beyond(STICK_DEAD_ZONE, pushed);
        if (amount > 0) {
            movement.x = x / pushed * amount;
            movement.y = -y / pushed * amount; // The browser has down as positive
        }
        const trigger = name => beyond(TRIGGER_DEAD_ZONE, buttons[BUTTONS[name]]?.value ?? 0);
        movement.zoom = trigger('rightTrigger') - trigger('leftTrigger') || movement.zoom;
    });
    return movement;
}

function check(onPress) {
    const pads = connectedPads();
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

// Calls onPress(name, isRepeat) with a name from BUTTONS, and again every so often while it's held.
// Also calls onFrame(movement, seconds) every frame, with what readMovement returns and the time since the last one
function start(onPress, onFrame) {
    let last = performance.now();
    function loop() {
        // First, so that an error in onPress doesn't stop the controller working
        requestAnimationFrame(loop);
        const now = performance.now();
        const seconds = Math.min((now - last) / 1000, LONGEST_FRAME_SECONDS);
        last = now;
        check(onPress);
        onFrame(readMovement(), seconds);
    }
    loop();
}

module.exports = { start, BUTTON_NAMES };
