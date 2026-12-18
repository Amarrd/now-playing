// Overlay showing the raw input level, for setting the gain of the line output converter (LOC).
// Toggled with L. It only listens: nothing here affects what the visualisers see.

const MIN_DB = -60;
const TARGET_MIN_DB = -9;
const TARGET_MAX_DB = -3;
const CLIP_LEVEL = 0.99; // Full scale is 1.0
const CLIP_HOLD_MS = 2000;
const HISTORY_MS = 10000; // How far back the highest peak and average look
const BALANCED_DB = 0.5;

let meter = null; // Set while the meter is showing

function toDb(level) {
    return 20 * Math.log10(level);
}

function formatDb(db) {
    return db < MIN_DB ? 'silent' : db.toFixed(1) + ' dB';
}

// Position along the bar, as a percentage
function barPosition(db) {
    return Math.min(Math.max((db - MIN_DB) / -MIN_DB, 0), 1) * 100;
}

function createOverlay() {
    const element = document.createElement('div');
    element.id = 'levelMeter';
    element.className = 'levelMeter';
    element.innerHTML = `
        <div class="levelMeter-title">Input level</div>
        <div class="levelMeter-channels"></div>
        <div class="levelMeter-balance">Waiting for audio</div>
        <div class="levelMeter-warning"></div>`;
    document.body.appendChild(element);
    return element;
}

function createChannel(name, analyser, container) {
    const element = document.createElement('div');
    element.className = 'levelMeter-channel';
    element.innerHTML = `
        <div class="levelMeter-row">
            <span class="levelMeter-name">${name}</span>
            <div class="levelMeter-bar">
                <div class="levelMeter-target"></div>
                <div class="levelMeter-rms"></div>
                <div class="levelMeter-peak"></div>
                <div class="levelMeter-held"></div>
            </div>
            <span class="levelMeter-clip">CLIP</span>
        </div>
        <div class="levelMeter-status"></div>
        <div class="levelMeter-values"></div>`;

    const target = element.querySelector('.levelMeter-target');
    target.style.left = barPosition(TARGET_MIN_DB) + '%';
    target.style.width = barPosition(TARGET_MAX_DB) - barPosition(TARGET_MIN_DB) + '%';
    container.appendChild(element);
    return { name, analyser, element, history: [], lastClip: -Infinity };
}

// Each channel has its own analyser: a single one would mix them together
function createChannels(context, stream, container) {
    const source = context.createMediaStreamSource(stream);
    const splitter = context.createChannelSplitter(2);
    source.connect(splitter);
    const names = isMono(stream) ? ['Mono'] : ['Left', 'Right'];
    return names.map((name, index) => {
        const analyser = context.createAnalyser();
        // Long enough (~170ms) that no samples are missed between frames
        analyser.fftSize = 8192;
        splitter.connect(analyser, index);
        return createChannel(name, analyser, container);
    });
}

function isMono(stream) {
    return stream.getAudioTracks()[0].getSettings().channelCount === 1;
}

function warningsFor(stream) {
    const settings = stream.getAudioTracks()[0].getSettings();
    const warnings = [];
    // We ask for this to be off (see script.js), but the browser doesn't have to agree
    if (settings.autoGainControl || settings.noiseSuppression || settings.echoCancellation) {
        warnings.push('Browser voice processing is on, so these levels are not accurate.');
    }
    if (isMono(stream)) {
        warnings.push('The input is mono, so left and right can\'t be shown separately.');
    }
    return warnings.join(' ');
}

function measure(analyser, samples) {
    analyser.getFloatTimeDomainData(samples);
    let peak = 0;
    let sum = 0;
    for (const sample of samples) {
        peak = Math.max(peak, Math.abs(sample));
        sum += sample * sample;
    }
    return { peak, power: sum / samples.length };
}

function statusFor(heldPeak) {
    const db = toDb(heldPeak);
    if (heldPeak >= CLIP_LEVEL) return 'Clipping: turn the gain down';
    if (db > TARGET_MAX_DB) return 'Close to clipping: turn the gain down a little';
    if (db >= TARGET_MIN_DB) return 'Good level';
    if (db >= MIN_DB) return 'Room to turn the gain up';
    return 'No signal';
}

function updateChannel(channel, samples, now) {
    const { peak, power } = measure(channel.analyser, samples);
    const history = channel.history;
    history.push({ time: now, peak, power });
    while (history[0].time < now - HISTORY_MS) {
        history.shift();
    }
    const heldPeak = history.reduce((highest, entry) => Math.max(highest, entry.peak), 0);
    const averagePower = history.reduce((total, entry) => total + entry.power, 0) / history.length;
    channel.averageDb = toDb(Math.sqrt(averagePower));

    if (peak >= CLIP_LEVEL) {
        channel.lastClip = now;
    }

    const find = name => channel.element.querySelector('.levelMeter-' + name);
    find('rms').style.width = barPosition(toDb(Math.sqrt(power))) + '%';
    find('peak').style.left = barPosition(toDb(peak)) + '%';
    find('held').style.left = barPosition(toDb(heldPeak)) + '%';
    find('clip').classList.toggle('lit', now - channel.lastClip < CLIP_HOLD_MS);
    find('status').textContent = statusFor(heldPeak);
    find('values').textContent = `Highest peak: ${formatDb(toDb(heldPeak))}   Average: ${formatDb(channel.averageDb)}`;
}

// Compares averages rather than peaks, as a single loud moment on one side would skew the peaks
function balanceText(channels) {
    if (channels.length < 2) {
        return '';
    }
    const [left, right] = channels.map(channel => channel.averageDb);
    if (left < MIN_DB && right < MIN_DB) {
        return 'Balance: no signal';
    }
    if (left < MIN_DB || right < MIN_DB) {
        return `Balance: nothing on the ${left < MIN_DB ? 'left' : 'right'}`;
    }
    const difference = left - right;
    if (Math.abs(difference) <= BALANCED_DB) {
        return 'Balance: matched';
    }
    return `Balance: ${difference > 0 ? 'left' : 'right'} is ${Math.abs(difference).toFixed(1)} dB louder`;
}

function update(current) {
    if (meter !== current) {
        return;
    }
    const now = performance.now();
    current.channels.forEach(channel => updateChannel(channel, current.samples, now));
    current.element.querySelector('.levelMeter-balance').textContent = balanceText(current.channels);
    requestAnimationFrame(() => update(current));
}

function open(audioPromise) {
    const current = { element: createOverlay() };
    meter = current;
    audioPromise.then(stream => {
        if (meter !== current) {
            return; // Closed again before the audio was ready
        }
        current.context = new AudioContext();
        current.channels = createChannels(current.context, stream, current.element.querySelector('.levelMeter-channels'));
        current.samples = new Float32Array(current.channels[0].analyser.fftSize);
        current.element.querySelector('.levelMeter-warning').textContent = warningsFor(stream);
        update(current);
    }).catch(error => {
        console.error('Error starting level meter:', error);
        current.element.querySelector('.levelMeter-balance').textContent = 'No audio input';
    });
}

function close() {
    meter.element.remove();
    if (meter.context) {
        meter.context.close();
    }
    meter = null;
}

function toggle(audioPromise) {
    if (meter) {
        close();
    } else {
        open(audioPromise);
    }
}

module.exports = { toggle };
