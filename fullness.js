// How full the music is, from 0 to 1: how loud it is compared with the loudest it's been lately. Follows passages, not beats.
// Measured before the normaliser evens out the volume, as that hides most of the difference between quiet and full
// passages. Comparing with the loudest means the amp volume still doesn't matter.

const QUIET_DB = 12; // This far below the loudest counts as 0
const START_DB = -24; // The loudest, until there's been some music. Otherwise a quiet intro would count as full
const FORGET_DB = 0.1; // How much the loudest falls each second, so it adjusts to a quieter album or amp volume
const RISE_SECONDS = 0.5; // Reacts quickly when the music comes back...
const FALL_SECONDS = 1.5; // ...and settles down gently

// Shared, so switching visualiser doesn't start again from scratch
let loudestDb = START_DB;

class Fullness {
    constructor() {
        this.level = 0;
    }

    // Call once per frame
    update(elapsed, { levelDb, silent }) {
        let target = 0;
        // The loudest is kept during silence, for when the music comes back
        if (!silent) {
            loudestDb = Math.max(levelDb, loudestDb - FORGET_DB * elapsed);
            target = Math.max(1 - (loudestDb - levelDb) / QUIET_DB, 0);
        }
        const seconds = target > this.level ? RISE_SECONDS : FALL_SECONDS;
        this.level += (target - this.level) * (1 - Math.exp(-elapsed / seconds));
    }
}

module.exports = Fullness;
