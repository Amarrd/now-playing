// How far the viewer has moved the camera from where the profile puts it. Never saved, and gone when the visualiser changes.
// A 3D visualiser creates one as this.view, and adds it to its own camera position (see flock/index.js)

const TURN_SPEED = 1.5; // Radians a second with the stick all the way over
const ZOOM_SPEED = 1; // How quickly a trigger held all the way down zooms. It's by proportion, so it feels the same near and far
const MOST_TILT = 1.4; // Radians above or below. Stops just short of straight up and down, where the view would flip over
const NEAREST = 5;
const FURTHEST = 200;
const RESET_SECONDS = 0.25; // Glides back, being most of the way there after twice this
const FULL_TURN = Math.PI * 2;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

class CameraView {
    // startTilt: how far above the flock the camera already is, in radians. getDistance() gives how far away the profile puts it
    constructor(startTilt, getDistance) {
        this.startTilt = startTilt;
        this.getDistance = getDistance;
        this.turn = 0;
        this.tilt = 0;
        this.zoom = 0; // As a power of e, so 0 is no change and -1 undoes 1
        this.resetting = false;
        this.waitForRelease = false;
    }

    // Whether there's anything to reset
    get moved() {
        return !this.resetting && (this.turn !== 0 || this.tilt !== 0 || this.zoom !== 0);
    }

    get distance() {
        // The profile can change while zoomed in or out, so this can still be out of range
        return clamp(this.getDistance() * Math.exp(this.zoom), NEAREST, FURTHEST);
    }

    // x, y and zoom: -1 to 1. Positive goes right, up and closer
    move({ x, y, zoom }, seconds) {
        const still = x === 0 && y === 0 && zoom === 0;
        if (still || this.waitForRelease) {
            this.waitForRelease &&= !still;
            return;
        }
        this.resetting = false;
        this.turn += x * TURN_SPEED * seconds;
        this.tilt = clamp(this.tilt + y * TURN_SPEED * seconds, -MOST_TILT - this.startTilt, MOST_TILT - this.startTilt);
        if (zoom !== 0) {
            const distance = clamp(this.distance * Math.exp(-zoom * ZOOM_SPEED * seconds), NEAREST, FURTHEST);
            this.zoom = Math.log(distance / this.getDistance());
        }
    }

    reset() {
        if (!this.moved) {
            return;
        }
        this.resetting = true;
        this.waitForRelease = true; // Clicking the stick usually nudges it too, which would move the camera again
        this.turn -= Math.round(this.turn / FULL_TURN) * FULL_TURN; // The short way back, however many times it's been round
    }

    // Call every frame
    update(elapsed) {
        if (!this.resetting) {
            return;
        }
        const left = Math.exp(-elapsed / RESET_SECONDS);
        this.turn *= left;
        this.tilt *= left;
        this.zoom *= left;
        if (Math.abs(this.turn) + Math.abs(this.tilt) + Math.abs(this.zoom) < 0.0005) {
            this.turn = this.tilt = this.zoom = 0;
            this.resetting = false;
        }
    }
}

module.exports = CameraView;
