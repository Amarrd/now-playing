// Overlay showing how smoothly the visualiser is running. Toggled with P.
// If the frame rate is low but the code time is too, it's the graphics card that can't keep up: try a smaller window.
// If the code time is high, it's the processor: try fewer birds or particles.

const HISTORY_SECONDS = 4;
const TEXT_EVERY_MS = 500; // Any faster and the numbers are hard to read
const SMOOTH_MS = 1000 / 60;
const LATE_MS = SMOOTH_MS * 1.5; // Halfway to missing a frame at 60 a second
const GRAPH_MS = 50; // The height of the graph

let bar = null; // Set while it's showing

function createOverlay() {
    const element = document.createElement('div');
    element.className = 'performanceBar';
    element.innerHTML = `
        <span class="performanceBar-fps"></span>
        <canvas width="480" height="64"></canvas>
        <span class="performanceBar-slowest"></span>
        <span class="performanceBar-code"></span>
        <span class="performanceBar-size"></span>`;
    document.body.appendChild(element);
    return element;
}

// A bar for each frame: taller is slower, and orange is late
function drawGraph(canvas, history, now) {
    const ctx = canvas.getContext('2d');
    const width = time => time / 1000 / HISTORY_SECONDS * canvas.width;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    history.forEach(({ time, gap }) => {
        const height = Math.min(gap / GRAPH_MS, 1) * canvas.height;
        ctx.fillStyle = gap > LATE_MS ? '#e76624' : '#00a888';
        ctx.fillRect(canvas.width - width(now - time + gap), canvas.height - height, Math.max(width(gap), 1), height);
    });
    // Where a frame would be at 60 a second
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.fillRect(0, canvas.height * (1 - SMOOTH_MS / GRAPH_MS), canvas.width, 1);
}

function average(values) {
    return values.reduce((total, value) => total + value, 0) / values.length;
}

function showText(element, history, now, canvas) {
    const lastSecond = history.filter(entry => entry.time > now - 1000);
    // After a long pause, only the latest frame is left
    const recent = lastSecond.length > 0 ? lastSecond : history.slice(-1);
    const show = (name, text) => { element.querySelector(`.performanceBar-${name}`).textContent = text; };
    show('fps', `${Math.round(1000 / average(recent.map(entry => entry.gap)))} fps`);
    show('slowest', `slowest ${Math.round(Math.max(...history.map(entry => entry.gap)))} ms`);
    show('code', `code ${average(recent.map(entry => entry.code)).toFixed(1)} ms`);
    show('size', `${canvas.width} × ${canvas.height}`);
}

// now: when this frame started, which the browser passes in
function update(current, now) {
    if (bar !== current) {
        return;
    }
    requestAnimationFrame(next => update(current, next));
    const { element, history, lastFrame } = current;
    current.lastFrame = now;
    if (lastFrame === undefined || now <= lastFrame) {
        return;
    }
    const visualiser = current.getVisualiser();
    history.push({ time: now, gap: now - lastFrame, code: visualiser.frameMs });
    while (history[0].time < now - HISTORY_SECONDS * 1000) {
        history.shift();
    }
    drawGraph(element.querySelector('canvas'), history, now);
    if (!(now - current.textShown < TEXT_EVERY_MS)) {
        current.textShown = now;
        showText(element, history, now, visualiser.canvas);
    }
}

// getVisualiser: returns the one showing, as it can change while the bar is open
function toggle(getVisualiser) {
    if (bar) {
        bar.element.remove();
        bar = null;
    } else {
        const current = { element: createOverlay(), getVisualiser, history: [] };
        bar = current;
        requestAnimationFrame(now => update(current, now));
    }
}

module.exports = { toggle };
