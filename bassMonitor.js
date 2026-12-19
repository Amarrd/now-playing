// Overlay comparing the bass in the music with the signals from bassLevel.js: the level, which Flow Field uses for
// Bass thickness and Bass curve and Flock for Bass wave, and hits, which nothing uses at the moment.
// Toggled with B. It only listens: nothing here affects the visualisers.

const HISTORY_SECONDS = 4;
const TRACES = [
    { key: 'raw', label: 'Bass in the music', colour: 'rgba(255, 255, 255, 0.35)', filled: true },
    { key: 'hit', label: 'New notes', colour: '#e76624' },
    { key: 'level', label: 'Bass level', colour: '#00a888' },
];

let monitor = null; // Set while it's showing

function createOverlay() {
    const element = document.createElement('div');
    element.className = 'bassMonitor';
    element.innerHTML = `
        <div class="bassMonitor-legend">${TRACES.map(({ label, colour }) =>
            `<span><i style="background: ${colour}"></i>${label}</span>`).join('')}</div>
        <canvas width="1200" height="320"></canvas>
        <div class="bassMonitor-frames"></div>`;
    document.body.appendChild(element);
    return element;
}

function drawTraces(canvas, history, now) {
    const ctx = canvas.getContext('2d');
    const xOf = time => canvas.width * (1 - (now - time) / 1000 / HISTORY_SECONDS);
    const yOf = value => canvas.height - 4 - value * (canvas.height - 8);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // A line every half second, to judge timing by
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    for (let seconds = 0.5; seconds < HISTORY_SECONDS; seconds += 0.5) {
        ctx.fillRect(canvas.width * seconds / HISTORY_SECONDS, 0, 2, canvas.height);
    }

    TRACES.forEach(({ key, colour, filled }) => {
        ctx.beginPath();
        history.forEach(entry => ctx.lineTo(xOf(entry.time), yOf(entry[key])));
        if (filled) {
            ctx.lineTo(xOf(history.at(-1).time), canvas.height);
            ctx.lineTo(xOf(history[0].time), canvas.height);
            ctx.fillStyle = colour;
            ctx.fill();
        } else {
            ctx.strokeStyle = colour;
            ctx.lineWidth = 4;
            ctx.stroke();
        }
    });
}

// Uneven frames look jerky however good the tracking is
function frameText(history) {
    const recent = history.filter(entry => entry.time > history.at(-1).time - 1000);
    const gaps = recent.slice(1).map((entry, index) => entry.time - recent[index].time);
    return gaps.length === 0 ? '' : `${gaps.length} frames a second, longest gap ${Math.round(Math.max(...gaps))} ms`;
}

function update(current) {
    if (monitor !== current) {
        return;
    }
    requestAnimationFrame(() => update(current));
    const microphone = current.getVisualiser().microphone;
    if (!microphone.initialised || !microphone.elapsed) {
        return;
    }
    // Each visualiser has its own audio connection, so start again after switching
    if (current.microphone !== microphone) {
        current.microphone = microphone;
        current.history = [];
    }

    const now = performance.now();
    const { history } = current;
    const { bass } = microphone;
    history.push({ time: now, raw: bass.raw, level: bass.level, hit: bass.hit });
    while (history[0].time < now - HISTORY_SECONDS * 1000) {
        history.shift();
    }
    drawTraces(current.element.querySelector('canvas'), history, now);
    current.element.querySelector('.bassMonitor-frames').textContent = frameText(history);
}

// getVisualiser: returns the one showing, as it can change while the monitor is open
function toggle(getVisualiser) {
    if (monitor) {
        monitor.element.remove();
        monitor = null;
    } else {
        monitor = { element: createOverlay(), getVisualiser };
        update(monitor);
    }
}

module.exports = { toggle };
