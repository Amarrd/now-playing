// A generated beat that stands in for the microphone, for developing without music playing.
// Enabled with ?audio=synth in the URL (see script.js).
//
// 120 BPM loop over 4 bars: kick on every beat, snare on 2 and 4, hi-hats on off-beats,
// a bassline and a chord stab per bar, so the visualisers get lows, mids and highs.
// It is silent: the sound goes only to the visualisers, not to the speakers.
//
// With &sweep it fades down and back up to imitate changing the amp volume. That one is audible,
// and shows its current level on screen.
//
// With &sections it swaps every 8 seconds between a quiet, sparse passage and a heavy, dense one,
// for checking that the visualisers have room to react in both. The sound lab (lab.html) uses this too.

const normaliser = require('./normaliser');

const BPM = 120;
const STEPS_PER_BEAT = 4; // 16th notes
const STEP_SECONDS = 60 / BPM / STEPS_PER_BEAT;
const LOOKAHEAD_SECONDS = 0.1;
const SCHEDULE_EVERY_MS = 25;
const SWEEP_SECONDS = 60; // Full volume to quiet and back
const SWEEP_DB = -30;
const SPEAKER_GAIN = 0.4; // Keeps the sweep from being too loud to listen to

// One bar = 16 steps. 'x' plays on that step.
const PATTERNS = {
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...x.',
    bass: 'x..x..x...x..x..',
};

// Am - F - C - G, as MIDI note numbers
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];

function midiToFrequency(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
}

function createNoiseBuffer(ctx) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
    }
    return buffer;
}

function envelope(ctx, output, time, peak, decay) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay);
    gain.connect(output);
    return gain;
}

function kick(ctx, output, time) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.15);
    osc.connect(envelope(ctx, output, time, 1, 0.4));
    osc.start(time);
    osc.stop(time + 0.4);
}

function snare(ctx, output, noise, time) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    source.connect(filter);
    filter.connect(envelope(ctx, output, time, 0.6, 0.2));
    source.start(time);
    source.stop(time + 0.2);
}

function hat(ctx, output, noise, time) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    source.connect(filter);
    filter.connect(envelope(ctx, output, time, 0.3, 0.05));
    source.start(time);
    source.stop(time + 0.05);
}

function tone(ctx, output, type, note, time, peak, decay, cutoff) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = midiToFrequency(note);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    osc.connect(filter);
    filter.connect(envelope(ctx, output, time, peak, decay));
    osc.start(time);
    osc.stop(time + decay);
}

const STEPS_PER_SECTION = 64; // 4 bars
let section = null; // 'quiet' or 'heavy', when playing sections

function currentSection() {
    return section;
}

// A soft bass note each bar and a few notes of melody, with gaps in between
function playQuietStep(ctx, output, step, time) {
    const position = step % 16;
    const chord = CHORDS[Math.floor(step / 16) % CHORDS.length];
    if (position === 0) {
        tone(ctx, output, 'triangle', chord[0] - 12, time, 0.12, STEP_SECONDS * 8, 800);
    }
    const melody = { 2: 2, 5: 1, 10: 0 }[position];
    if (melody !== undefined) {
        tone(ctx, output, 'sawtooth', chord[melody] + 12, time, 0.12, STEP_SECONDS * 3, 2500);
    }
}

// Added to the normal beat: a wall of held chords, constant hats and noise, like loud guitars and cymbals
function playHeavyStep(ctx, output, noise, step, time) {
    const chord = CHORDS[Math.floor(step / 16) % CHORDS.length];
    hat(ctx, output, noise, time);
    if (step % 16 !== 0) {
        return;
    }
    const end = time + STEP_SECONDS * 16;
    const wall = ctx.createGain();
    wall.gain.value = 0.12;
    wall.connect(output);
    chord.flatMap(note => [note - 12, note, note + 12]).forEach(note => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = midiToFrequency(note);
        osc.connect(wall);
        osc.start(time);
        osc.stop(end);
    });
    const wash = ctx.createBufferSource();
    wash.buffer = noise;
    wash.loop = true;
    wash.connect(wall);
    wash.start(time);
    wash.stop(end);
}

function playSectionStep(ctx, output, noise, step, time) {
    section = Math.floor(step / STEPS_PER_SECTION) % 2 === 0 ? 'quiet' : 'heavy';
    if (section === 'quiet') {
        playQuietStep(ctx, output, step, time);
    } else {
        playStep(ctx, output, noise, step, time);
        playHeavyStep(ctx, output, noise, step, time);
    }
}

function playStep(ctx, output, noise, step, time) {
    const position = step % 16;
    const chord = CHORDS[Math.floor(step / 16) % CHORDS.length];

    if (PATTERNS.kick[position] === 'x') kick(ctx, output, time);
    if (PATTERNS.snare[position] === 'x') snare(ctx, output, noise, time);
    if (PATTERNS.hat[position] === 'x') hat(ctx, output, noise, time);
    if (PATTERNS.bass[position] === 'x') {
        tone(ctx, output, 'sawtooth', chord[0] - 24, time, 0.5, STEP_SECONDS * 2, 400);
    }
    if (position === 0 || position === 8) {
        chord.forEach(note => tone(ctx, output, 'triangle', note, time, 0.15, STEP_SECONDS * 6, 3000));
    }
}

// Where the volume should be at a given time: full, down to SWEEP_DB halfway through, and back
function sweepAt(seconds) {
    const position = (seconds % SWEEP_SECONDS) / SWEEP_SECONDS;
    const depth = 1 - Math.abs(position * 2 - 1);
    return { db: SWEEP_DB * depth, fallingNow: position < 0.5 };
}

function createReadout() {
    const readout = document.createElement('div');
    readout.className = 'sweepReadout';
    document.body.appendChild(readout);
    return readout;
}

function connectSpeakers(ctx, output) {
    const speakers = ctx.createGain();
    speakers.gain.value = SPEAKER_GAIN;
    output.connect(speakers);
    speakers.connect(ctx.destination);
}

function updateSweep(ctx, output, readout) {
    const { db, fallingNow } = sweepAt(ctx.currentTime);
    output.gain.setTargetAtTime(Math.pow(10, db / 20), ctx.currentTime, 0.05);
    readout.textContent = `Beat volume ${Math.round(db)} dB ${fallingNow ? '↓' : '↑'}   Normalising ${normaliser.isEnabled() ? 'on' : 'off'}`;
}

function startBeat({ sweep = false, sections = false, audible = sweep } = {}) {
    const ctx = new AudioContext();
    const destination = ctx.createMediaStreamDestination();
    const output = ctx.createGain();
    if (sections) {
        // Squashes the loud parts together, as most released music is
        const compressor = ctx.createDynamicsCompressor();
        output.connect(compressor);
        compressor.connect(destination);
    } else {
        output.connect(destination);
    }
    const readout = sweep ? createReadout() : null;
    if (audible) {
        connectSpeakers(ctx, output);
    }
    const noise = createNoiseBuffer(ctx);
    let step = 0;
    let nextStepTime = ctx.currentTime + 0.05;

    // Schedule slightly ahead of time so timing doesn't depend on setInterval accuracy
    setInterval(() => {
        if (sweep) {
            updateSweep(ctx, output, readout);
        }
        while (nextStepTime < ctx.currentTime + LOOKAHEAD_SECONDS) {
            (sections ? playSectionStep : playStep)(ctx, output, noise, step, nextStepTime);
            nextStepTime += STEP_SECONDS;
            step++;
        }
    }, SCHEDULE_EVERY_MS);

    return destination.stream;
}

// Resolves with a MediaStream of the beat, like getUserMedia does with the microphone.
// Browsers only allow audio to start after a click or key press, so the beat
// (and the visualisers' reaction to it) begins on the first one.
function synthStream(options) {
    return new Promise(resolve => {
        function start() {
            document.removeEventListener('pointerdown', start);
            document.removeEventListener('keydown', start);
            console.log('Using generated beat in place of the microphone');
            resolve(startBeat(options));
        }
        document.addEventListener('pointerdown', start);
        document.addEventListener('keydown', start);
    });
}

module.exports = { synthStream, startBeat, currentSection };
