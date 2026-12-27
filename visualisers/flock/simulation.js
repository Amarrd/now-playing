// The flock itself: where every bird is and where it's going. Knows nothing about drawing.
//
// Each bird follows three rules, looking only at the birds near it: don't crowd them, head the same way, and stay close.
// Everything the flock does as a whole comes from those. Two gentle extras keep it interesting: a wandering point that
// everyone drifts towards, so it doesn't leave, and slow winds that pull it into folds and sheets.
//
// The music can change three things. Fuller passages bring faster flight and stronger winds, and quiet ones calm both down.
// Rises in the bass or volume swerve the whole flock left or right, often on a slope.
// Bass notes add a push outwards from the middle, reaching the edges a moment later.
//
// Birds also pass on a ripple, used for colour: with each swerve, a bird somewhere in the flock lights up, and each bird
// lights up a moment after it sees a neighbour do so. Like the dark waves that pass through starling flocks.

const CRUISING_SPEED = 12; // Units a second, with Speed at 50. A bird is about 1 unit long
const MOST_NEIGHBOURS = 24; // Enough to flock well. Looking at every bird nearby would be slow in a tight flock
const SIGHT = 2; // How far birds can see, compared with how far apart they like to be
// With Size variation at 100, birds go from this much smaller than usual to this much bigger. Must stay below SIGHT - 1, or
// big ones couldn't see everyone they want to keep away from
const MOST_SIZE_VARIATION = 0.6;
const PERSONAL_SPACE = 30; // How firmly birds avoid each other
// These three, and TURN_SECONDS below, are where their sliders start. The settings are in index.js
const WIND = 7;
const HOMING = 6; // How firmly birds turn back towards the wandering point
const ROAMING_DISTANCE = 35; // How far from the wandering point they go before turning back in earnest
const WANDER_DISTANCE = 12;
const WANDER_PACE = [0.15, 0.32]; // The slowest and fastest it goes back and forth along each axis
const WIND_WIDTH = [40, 80]; // How far apart the narrowest and widest winds repeat. The flock is about this wide
const WIND_PACE = [0.4, 0.6]; // How quickly they shift
const WIND_SLANT = Math.PI / 6; // The most the direction each one changes in differs from straight along an axis
const LONGEST_STEP = 1 / 30; // After a slow frame, carry on smoothly and don't jump ahead
// With Stir with volume at 100: what speed and wind are multiplied by in the quietest music, and the fullest
const SPEED_RANGE = [0.6, 2];
const WIND_RANGE = [0.5, 4];
const TURN_ANGLE = Math.PI; // How far a swell turns the flock, with Swerve at 100
const MOST_TILT = Math.PI / 6; // The most a turn slopes, so some send birds climbing or diving. 0 keeps every turn level
const MOST_TURN_VARIATION = 0.5; // With Swerve variation at 100, turns go from this much smaller than usual to this much bigger
const TURN_SECONDS = 0.5; // How long a turn takes. Shorter is more of a jolt, longer is more of a sway
const SWELL_STARTS = 0.3; // Smaller ones don't turn the flock
const SWELL_ENDS = 0.1;
const BASS_PUSH = 40; // With Bass wave at 100 and Speed at 50
const WAVE_SECONDS = 0.3; // How long a bass note takes to reach the edge. Much longer and it stops looking in time
const WAVE_STEPS = 30; // How finely the wave is split between the middle and the edge
const USUAL_BASS_SECONDS = 1.5; // How long it takes to get used to steady bass
const EDGE = 1.8; // Where the edge is, compared with the typical distance from the centre
const CELLS = 16384; // Must be a power of 2
const RIPPLE_JITTER = 0.6; // How much birds differ in how quickly they pass the ripple on, so its front isn't a perfect sphere
const RIPPLE_START = 1; // Birds this close to the first one, compared with how far they can see, light up with it
const RIPPLE_BODY = 1.2; // The main body of the flock, compared with the typical distance from the centre

function randomBetween([least, most]) {
    return least + Math.random() * (most - least);
}

// From -1 to 1, always the same for each bird, and averages out over the flock. Multiples of some fractions, such as the golden
// ratio, are spread evenly. A different step gives values that don't go together with the first ones
function varied(bird, step) {
    return bird * step % 1 * 2 - 1;
}

// What to multiply by. amount: how much of the range to use, 0 to 1
function stirred([quietest, fullest], fullness, amount) {
    return 1 + (quietest + (fullest - quietest) * fullness - 1) * amount;
}

class Flock {
    constructor() {
        this.count = 0;
        this.sizeVariation = 0;
        this.pickWinds();
        this.centre = [0, 0, 0];
        this.spread = 10; // Typical distance from the centre
        this.positions = this.velocities = this.pushes = new Float32Array(0);
        this.resize(0);
        this.firstInCell = new Int32Array(CELLS);
        this.usualBass = 0;
        this.swelling = false;
        this.sinceTurn = Infinity; // Seconds since the last turn started
        this.side = 1; // Which way the flock last turned: 1 or -1
        this.leaning = false; // Whether the last turn still has to be evened out by one the other way
        this.turnAxis = [0, 1, 0]; // What the flock turns around. Straight up is a level turn
        this.turnSize = 1; // How big the last turn was, compared with the usual
        this.wave = new Float32Array(WAVE_STEPS + 1); // The swell at each step from the middle to the edge
        this.waveTime = 0; // Time that hasn't been enough to move the wave on a step yet
        this.clock = 0; // Seconds, for the ripple
        this.rippleDue = false;
    }

    // New winds, and a new path for the wandering point, so the flock doesn't fly the same way each time. The birds stay where
    // they are, and change course from there
    pickWinds() {
        this.time = 0;
        // One wind along each axis. Its strength rises and falls across the sky in some direction at right angles to it, which
        // makes birds circle and fold. Along its own direction, it would squash them together instead. Mostly x changes with y, y
        // with z and z with x, or all the other way round. Any other mix can leave a strong wind blowing the flock all one way
        const loop = Math.random() < 0.5 ? 0 : Math.PI / 2;
        this.winds = [0, 1, 2].map(axis => {
            const angle = loop + randomBetween([-WIND_SLANT, WIND_SLANT]) + (Math.random() < 0.5 ? Math.PI : 0);
            const tightness = 2 * Math.PI / randomBetween(WIND_WIDTH);
            const across = [0, 0, 0];
            across[(axis + 1) % 3] = Math.cos(angle) * tightness;
            across[(axis + 2) % 3] = Math.sin(angle) * tightness;
            return { across, pace: randomBetween(WIND_PACE), start: Math.random() * 2 * Math.PI };
        });
        this.wander = [0, 1, 2].map(() => ({ pace: randomBetween(WANDER_PACE), start: Math.random() * 2 * Math.PI }));
    }

    // Each array holds x, y, z for the first bird, then the second, and so on. Much faster than an object for each bird
    resize(count) {
        const grow = old => {
            const grown = new Float32Array(count * 3);
            grown.set(old.subarray(0, count * 3));
            return grown;
        };
        const before = this.count;
        this.positions = grow(this.positions);
        this.velocities = grow(this.velocities);
        this.pushes = grow(this.pushes); // How each bird is accelerating, which also decides how it banks
        const litAt = new Float32Array(count).fill(-Infinity); // When each bird last lit up with a ripple, by this.clock
        litAt.set((this.litAt || litAt).subarray(0, Math.min(before, count)));
        this.litAt = litAt;
        // When the last ripple each bird passed on had started, by this.clock. Also tells one ripple from another
        const carried = new Float32Array(count).fill(-Infinity);
        carried.set((this.carried || carried).subarray(0, Math.min(before, count)));
        this.carried = carried;
        const strengths = new Float32Array(count); // How strongly each bird lit up, 0 to 1
        strengths.set((this.strengths || strengths).subarray(0, Math.min(before, count)));
        this.strengths = strengths;
        const delays = new Float32Array(count); // How slow each bird is to pass the ripple on, compared with the others
        delays.set((this.delays || delays).subarray(0, Math.min(before, count)));
        for (let bird = before; bird < count; bird++) {
            delays[bird] = 1 + (Math.random() - 0.5) * RIPPLE_JITTER;
        }
        this.delays = delays;
        this.nextInCell = new Int32Array(count);
        this.count = count;
        this.setSizes(this.sizeVariation);
        for (let i = before * 3; i < count * 3; i += 3) {
            for (let axis = 0; axis < 3; axis++) {
                this.positions[i + axis] = this.centre[axis] + (Math.random() + Math.random() + Math.random() - 1.5) * 16; // Adding them up makes a soft cloud, not a cube
                this.velocities[i + axis] = (Math.random() - 0.5) * 4;
            }
            this.velocities[i] += CRUISING_SPEED;
        }
    }

    // How big each bird is, compared with the usual size. Never changes with the music. variation: 0 to 100
    setSizes(variation) {
        this.sizeVariation = variation;
        this.sizes = Float32Array.from({ length: this.count }, (_, bird) => 1 + varied(bird, 0.754878) * MOST_SIZE_VARIATION * variation / 100);
    }

    // Sorts birds into a grid of cells as wide as they can see, so each only has to look in the cells around it
    fillCells(size) {
        this.firstInCell.fill(-1);
        for (let bird = 0; bird < this.count; bird++) {
            const i = bird * 3;
            const cell = this.cellAt(Math.floor(this.positions[i] / size), Math.floor(this.positions[i + 1] / size), Math.floor(this.positions[i + 2] / size));
            this.nextInCell[bird] = this.firstInCell[cell];
            this.firstInCell[cell] = bird;
        }
    }

    // Cells far apart can share a number. That only costs a little time, as birds check the distance too
    cellAt(x, y, z) {
        return (x * 73856093 ^ y * 19349663 ^ z * 83492791) & (CELLS - 1);
    }

    // Up to MOST_TILT away from straight up, in any direction. Always 1 long
    pickAxis() {
        const tilt = Math.random() * MOST_TILT;
        const towards = Math.random() * 2 * Math.PI;
        return [Math.sin(tilt) * Math.cos(towards), Math.cos(tilt), Math.sin(tilt) * Math.sin(towards)];
    }

    // Returns how fast the whole flock is turning, in radians a second. A swell starts a turn, which then plays out in full
    // whatever the music does. Swells that come before it has finished are ignored
    // variation: how much the size of each turn differs, 0 to 1
    updateSwerve(seconds, swell, amount, turnSeconds, variation) {
        this.sinceTurn += seconds;
        if (!this.swelling && swell > SWELL_STARTS) {
            this.swelling = true;
            if (this.sinceTurn >= turnSeconds) {
                this.sinceTurn = 0;
                // Either way, then back the other way with the same slope to even it out. Otherwise the flock would keep leaning to
                // one side, or keep climbing or diving
                if (!this.leaning) {
                    this.turnAxis = this.pickAxis();
                }
                this.side = this.leaning || Math.random() < 0.5 ? -this.side : this.side;
                this.leaning = !this.leaning;
                this.turnSize = 1 + (Math.random() * 2 - 1) * MOST_TURN_VARIATION * variation;
                this.rippleDue = true; // A ripple goes with each turn
            }
        } else if (this.swelling && swell < SWELL_ENDS) {
            this.swelling = false;
        }
        if (this.sinceTurn >= turnSeconds) {
            return 0;
        }
        // Starts gently, is fastest half way and ends gently. Adds up to the whole angle
        const ease = 1 - Math.cos(2 * Math.PI * this.sinceTurn / turnSeconds);
        return this.side * this.turnSize * amount * TURN_ANGLE * ease / turnSeconds;
    }

    // Starts the latest bass in the middle, and moves what was already there outwards
    moveWave(elapsed, bass) {
        this.usualBass += (bass - this.usualBass) * (1 - Math.exp(-elapsed / USUAL_BASS_SECONDS));
        // Compared with the usual, so birds go out with a note and come back after it. Otherwise steady bass would
        // keep pushing, and the flock would stay blown up
        const swell = bass - this.usualBass;
        const stepSeconds = WAVE_SECONDS / WAVE_STEPS;
        this.waveTime += elapsed;
        const steps = Math.floor(this.waveTime / stepSeconds);
        this.waveTime -= steps * stepSeconds;
        const before = this.wave[0];
        this.wave.copyWithin(steps, 0); // Moves everything along the array by this many places
        for (let step = 0; step < Math.min(steps, this.wave.length); step++) {
            this.wave[step] = swell + (before - swell) * step / steps; // Fills the gap smoothly, or the wave would have ridges
        }
    }

    // Lights up a bird picked at random, and the birds right beside it. Only from the main body of the flock: a straggler
    // has no one near it to pass the ripple on to
    startRipple(sight) {
        const { positions, centre } = this;
        const body = this.spread * RIPPLE_BODY;
        const candidates = [];
        for (let bird = 0; bird < this.count; bird++) {
            const i = bird * 3;
            if (Math.hypot(positions[i] - centre[0], positions[i + 1] - centre[1], positions[i + 2] - centre[2]) <= body) {
                candidates.push(bird);
            }
        }
        if (candidates.length === 0) {
            return;
        }
        const f = candidates[Math.floor(Math.random() * candidates.length)] * 3;
        const reach = sight * RIPPLE_START;
        for (let bird = 0; bird < this.count; bird++) {
            const i = bird * 3;
            if (Math.hypot(positions[i] - positions[f], positions[i + 1] - positions[f + 1], positions[i + 2] - positions[f + 2]) <= reach) {
                this.litAt[bird] = this.clock;
                this.carried[bird] = this.clock;
                this.strengths[bird] = 1;
            }
        }
    }

    // How lit up a bird is now, from 0 to 1. fade: seconds
    glowOf(bird, fade) {
        const left = Math.max(1 - (this.clock - this.litAt[bird]) / fade, 0);
        return this.strengths[bird] * left * left;
    }

    // How long a bird waits, on average, after seeing a neighbour light up. rippleSeconds: how long a ripple takes to cross
    // the flock. Each wait covers about one bird's sight, as the furthest neighbour it can see sets how far the ripple jumps
    rippleDelay(rippleSeconds, sight) {
        return rippleSeconds * sight / (2 * this.spread * EDGE);
    }

    // spacing: how far apart birds of the usual size like to be. Bigger ones keep more room and smaller ones less.
    // roaming: a distance. turnTime: seconds. rippleSeconds: how long a ripple takes to cross the flock, or 0 for none.
    // reach: how much of the way across it gets, where 100 is no limit. fade: how long a bird stays lit, in seconds.
    // wind and homing: how strong they are. The other settings: 0 to 100. bass, fullness and swell: 0 to 1
    update(elapsed, {
        spacing, speed: usualSpeed, together, follow, wind: usualWind = WIND, homing: usualHoming = HOMING, roaming = ROAMING_DISTANCE,
        stir = 0, swerve = 0, turnTime = TURN_SECONDS, bassWave = 0, rippleSeconds = 0, reach = 100, fade = 0.4,
        sizeVariation = 0, swerveVariation = 0,
    }, { bass = 0, fullness = 0, swell = 0 } = {}) {
        if (sizeVariation !== this.sizeVariation) {
            this.setSizes(sizeVariation);
        }
        const faster = stirred(SPEED_RANGE, fullness, stir / 100);
        const speed = usualSpeed * faster;
        const wind = usualWind * stirred(WIND_RANGE, fullness, stir / 100);
        const homing = usualHoming * faster ** 2; // Turning back at twice the speed takes four times the push. Without it, the flock would spread out of view
        const seconds = Math.min(elapsed, LONGEST_STEP);
        const sight = spacing * SIGHT;
        const cruising = CRUISING_SPEED * speed / 50;
        const strongest = cruising * 2.2; // Limits how sharply they can turn
        this.time += seconds * speed / 50;
        this.fillCells(sight);
        this.moveWave(elapsed, bass);
        const turning = this.updateSwerve(seconds, swell, swerve / 100, turnTime, swerveVariation / 100);
        this.clock += seconds;
        const rippling = rippleSeconds > 0;
        if (this.rippleDue && rippling) {
            this.startRipple(sight);
        }
        this.rippleDue = false;
        const rippleDelay = this.rippleDelay(rippleSeconds, sight);
        // Ripples all travel at the same speed, so how long one has been going says how far it has got
        const longest = reach < 100 ? rippleSeconds * reach / 100 : Infinity;
        const { litAt, carried, strengths, delays, clock, sizes } = this;
        const bassPush = BASS_PUSH * bassWave / 100 * speed / 50; // Less for slow birds, or it would throw them about
        const [centreX, centreY, centreZ] = this.centre;
        const edge = this.spread * EDGE;

        const { positions, velocities, pushes, time } = this;
        const [wanderX, wanderY, wanderZ] = this.wander.map(({ pace, start }) => WANDER_DISTANCE * Math.sin(time * pace + start));
        const targetX = wanderX, targetY = wanderY * 0.5, targetZ = wanderZ;
        // Taken out of their arrays here, as this is much faster than doing it for every bird
        const [windX, windY, windZ] = this.winds;
        const shiftX = time * windX.pace + windX.start, shiftY = time * windY.pace + windY.start, shiftZ = time * windZ.pace + windZ.start;
        const [, xAcrossY, xAcrossZ] = windX.across;
        const [yAcrossX, , yAcrossZ] = windY.across;
        const [zAcrossX, zAcrossY] = windZ.across;

        for (let bird = 0; bird < this.count; bird++) {
            const i = bird * 3;
            const x = positions[i], y = positions[i + 1], z = positions[i + 2];
            const vx = velocities[i], vy = velocities[i + 1], vz = velocities[i + 2];
            const cellX = Math.floor(x / sight), cellY = Math.floor(y / sight), cellZ = Math.floor(z / sight);
            let seen = 0;
            let sumX = 0, sumY = 0, sumZ = 0; // Where the neighbours are, from here
            let headX = 0, headY = 0, headZ = 0; // Where they're going
            let awayX = 0, awayY = 0, awayZ = 0;
            // A bird lights up once a neighbour has been lit for its delay
            const delay = rippleDelay * delays[bird];
            const catchWindow = Math.max(delay, seconds * 2); // At least two frames, so a slow frame can't miss it
            let caught = -Infinity; // When the ripple it catches had started, if any

            // Starts from a random cell. Otherwise, in a crowd, birds would always notice the ones on the same side
            const start = Math.floor(Math.random() * 27);
            let n = 0; // How many cells have been looked in
            for (; n < 27 && seen < MOST_NEIGHBOURS; n++) {
                const c = (start + n) % 27;
                let other = this.firstInCell[this.cellAt(cellX + c % 3 - 1, cellY + Math.floor(c / 3) % 3 - 1, cellZ + Math.floor(c / 9) - 1)];
                for (; other !== -1; other = this.nextInCell[other]) {
                    const o = other * 3;
                    const dx = positions[o] - x, dy = positions[o + 1] - y, dz = positions[o + 2] - z;
                    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    if (other === bird || distance > sight || distance === 0) {
                        continue;
                    }
                    seen++;
                    // Only a newer ripple than its last, so each ripple passes a bird once and can't go on circling the flock
                    if (rippling && carried[other] > carried[bird] && clock - carried[other] < longest) {
                        const lit = clock - litAt[other];
                        // Not too long ago either, or a bird the ripple missed could light up well after it has gone by
                        if (lit >= delay && lit < delay + catchWindow) {
                            caught = Math.max(caught, carried[other]);
                        }
                    }
                    sumX += dx; sumY += dy; sumZ += dz;
                    headX += velocities[o]; headY += velocities[o + 1]; headZ += velocities[o + 2];
                    const gap = spacing * (sizes[bird] + sizes[other]) / 2; // The same for both, so neither pushes harder
                    if (distance < gap) {
                        const crowding = (1 - distance / gap) / distance;
                        awayX -= dx * crowding; awayY -= dy * crowding; awayZ -= dz * crowding;
                    }
                }
            }

            if (caught > -Infinity) {
                // Full strength for the first half of the way, then weaker, so a short ripple has a soft edge. Never less
                // than what's left of the last one, or a weak ripple would make a bright bird suddenly go dim
                const strength = Math.min(2 * (1 - (clock - caught) / longest), 1);
                strengths[bird] = Math.max(strength, this.glowOf(bird, fade));
                litAt[bird] = clock;
                carried[bird] = caught;
            }

            // In a crowd only some cells get looked in, so allow for the birds that weren't seen
            const crowd = PERSONAL_SPACE * 27 / n;

            // Slow winds, different in each part of the sky
            let pushX = wind * Math.sin(y * xAcrossY + z * xAcrossZ + shiftX);
            let pushY = wind * 0.7 * Math.sin(x * yAcrossX + z * yAcrossZ + shiftY);
            let pushZ = wind * Math.sin(x * zAcrossX + y * zAcrossY + shiftZ);
            // Turns back harder the further it has strayed. A steady pull would squash the flock into a ball
            const homeX = targetX - x, homeY = (targetY - y) * 1.5, homeZ = targetZ - z;
            const strayed = Math.hypot(homeX, homeY, homeZ) || 1;
            const home = homing * Math.min(strayed / roaming, 1.5) ** 2 / strayed;
            pushX += homeX * home; pushY += homeY * home; pushZ += homeZ * home;
            if (seen > 0) {
                const pull = together / 100 * 1.6 / seen;
                const match = follow / 100 * 3 / seen;
                pushX += sumX * pull + (headX - vx * seen) * match + awayX * crowd;
                pushY += sumY * pull + (headY - vy * seen) * match + awayY * crowd;
                pushZ += sumZ * pull + (headZ - vz * seen) * match + awayZ * crowd;
            }
            const tooStrong = Math.hypot(pushX, pushY, pushZ) / strongest;
            const scale = tooStrong > 1 ? 1 / tooStrong : 1;
            pushes[i] = pushX * scale; pushes[i + 1] = pushY * scale; pushes[i + 2] = pushZ * scale;
            // Added after the limit, or birds already turning hard would miss it. Swerve comes later still, in move()
            if (bassPush > 0) {
                const outX = x - centreX, outY = y - centreY, outZ = z - centreZ;
                const out = Math.hypot(outX, outY, outZ) / edge; // 0 in the middle, 1 at the edge
                const swell = this.wave[Math.min(Math.round(out * WAVE_STEPS), WAVE_STEPS)];
                // Outwards means little right in the middle, so it builds up over the first quarter of the way
                const push = bassPush * swell / (Math.max(out, 0.25) * edge);
                pushes[i] += outX * push; pushes[i + 1] += outY * push; pushes[i + 2] += outZ * push;
            }
        }
        this.move(seconds, cruising, turning);
    }

    // Separate from working out the pushes, so every bird reacts to the same moment. turning: from updateSwerve
    move(seconds, cruising, turning) {
        const { positions, velocities, pushes } = this;
        const cos = Math.cos(turning * seconds), sin = Math.sin(turning * seconds);
        const [axisX, axisY, axisZ] = this.turnAxis;
        const middle = [0, 0, 0];
        for (let i = 0; i < this.count * 3; i += 3) {
            const beforeX = velocities[i], beforeY = velocities[i + 1], beforeZ = velocities[i + 2];
            // Sideways to both the bird and the axis, which is the way the turn takes it (the cross product)
            const sideX = axisY * beforeZ - axisZ * beforeY;
            const sideY = axisZ * beforeX - axisX * beforeZ;
            const sideZ = axisX * beforeY - axisY * beforeX;
            // How much of its flight is along the axis. The turn leaves that part alone
            const along = (axisX * beforeX + axisY * beforeY + axisZ * beforeZ) * (1 - cos);
            // Swerve turns each bird by the exact angle. As a push, a quick turn would speed birds up, enough to scatter them
            let vx = beforeX * cos + sideX * sin + axisX * along + pushes[i] * seconds;
            let vy = beforeY * cos + sideY * sin + axisY * along + pushes[i + 1] * seconds;
            let vz = beforeZ * cos + sideZ * sin + axisZ * along + pushes[i + 2] * seconds;
            // The push it would have taken. Only used to make birds lean into the turn
            pushes[i] += sideX * turning; pushes[i + 1] += sideY * turning; pushes[i + 2] += sideZ * turning;
            // Birds can't stop or hover, so ease back towards cruising speed
            const now = Math.hypot(vx, vy, vz) || 1;
            const eased = 1 + (cruising / now - 1) * (1 - Math.exp(-seconds * 1.5));
            vx *= eased; vy *= eased; vz *= eased;
            velocities[i] = vx; velocities[i + 1] = vy; velocities[i + 2] = vz;
            middle[0] += positions[i] += vx * seconds;
            middle[1] += positions[i + 1] += vy * seconds;
            middle[2] += positions[i + 2] += vz * seconds;
        }
        if (this.count === 0) {
            return;
        }
        this.centre = middle.map(total => total / this.count);
        let squares = 0;
        for (let i = 0; i < this.count * 3; i++) {
            squares += (positions[i] - this.centre[i % 3]) ** 2;
        }
        this.spread = Math.sqrt(squares / this.count);
    }
}

module.exports = { Flock, varied, CRUISING_SPEED, EDGE, WIND, HOMING, ROAMING_DISTANCE, TURN_SECONDS };
