// The sound lab (lab.html): shows what the visualisers' sound analysis is doing, next to the proposed version.
// It listens through the same Microphone class as the visualisers, so includes the volume normalising.

const { Microphone } = require('./microphone');
const FlowVisualiser = require('./flowVisualiser');
const synthAudio = require('./synthAudio');
const utils = require('./utils');
const CircleVisualiser = require('./circleVisualiser');
const { BANDS } = require('./soundSignals');
const circleProfiles = require('./circleDefaultProfiles.json');
const flowProfiles = require('./flowDefaultProfiles.json');

const HISTORY_SECONDS = 12;
const SETTLE_SECONDS = 2; // Left out of the comparison after changing between quiet and heavy
const DOT_HZ = { low: 70, mid: 800, high: 5000 }; // The slice each band's example dot follows
const GRADIENT_STEPS = 500;
const MIN_DB = -100; // What the browser counts as silent and as full, for frequency levels
const MAX_DB = -30;
const COLOURS = { blue: '#338ced', orange: '#e76624', aqua: '#00a888' };
const INK = { text: '#9c9c9c', grid: '#303030', band: 'rgba(255, 255, 255, 0.05)' };

const find = id => document.getElementById(id);
const percent = value => Math.round(value * 100) + '%';

let microphone;
let levels; // The latest volume of each slice, 0 to 1
let band = 'low';
let profile = circleProfiles[0];
let passage = null; // 'quiet' or 'heavy': from the test beat, or the buttons for real music
let usingTestBeat = false;
let frozen = false;
let previousTime;
let passageStarted = 0;
let totals;
const history = [];
const pointers = {}; // How far across each chart the pointer is, 0 to 1
const flowState = { maxV: 0, profile: flowProfiles[0] };
const dots = Object.fromEntries(Object.keys(BANDS).map(name => [name, { size: 0, gradientIndex: 0 }]));

// ---- The calculations ----

function binHz() {
	return microphone.audioContext.sampleRate / microphone.analyser.fftSize;
}

// The sample value at which a dot is at its biggest, as in CircleVisualiser.draw()
function circlesLimit() {
	return utils.map(profile.sensitivity, 0, 10, 1, 0.1, true);
}

// The same steps as CircleVisualiser.draw() for a single dot, without the boost from the overall volume
function updateDot(dot, sample) {
	const limit = circlesLimit();
	let size = Math.round(utils.map(sample, 0, limit, profile.dotMin, profile.dotGrowth, true));
	let gradientIndex = Math.round(utils.map(sample, 0, limit, 0, GRADIENT_STEPS - 1, true));
	if (size < dot.size) {
		size = Math.max(dot.size * 0.98, profile.dotMin);
	}
	if (gradientIndex < dot.gradientIndex) {
		gradientIndex = Math.max(dot.gradientIndex - 1, 0);
	}
	dot.size = size;
	dot.gradientIndex = gradientIndex;
	return {
		sound: Math.min(sample / limit, 1),
		size: (size - profile.dotMin) / (profile.dotGrowth - profile.dotMin),
		colour: gradientIndex / (GRADIENT_STEPS - 1),
	};
}

function measure(now) {
	microphone.update();
	const samples = microphone.getSamples();
	levels = samples.map(sample => sample * 512 / 255); // getSamples() only goes up to about a half
	// The visualiser's own method, with just the two fields it needs
	const flow = FlowVisualiser.prototype.getNormalisedVolume.call(flowState, microphone);

	const newFlow = FlowVisualiser.respond(microphone.signals.bands);
	const entry = { time: now, passage, newBend: newFlow.bend, newSpeed: newFlow.speed, flow: Math.min(flow / (flowState.profile.volume / 12), 1) };
	Object.keys(BANDS).forEach(name => {
		const sample = samples[Math.round(DOT_HZ[name] / binHz())];
		const { intensity, hit } = microphone.signals.bands[name];
		const old = updateDot(dots[name], sample);
		const target = CircleVisualiser.respond(old.sound, { intensity, hit });
		const before = history.at(-1)?.[name] || { newSize: 0, newColour: 0 };
		entry[name] = {
			...old, intensity, hit,
			newSize: CircleVisualiser.fall(before.newSize, target.size, 0.3, microphone.elapsed),
			newColour: CircleVisualiser.fall(before.newColour, target.colour, 0.5, microphone.elapsed),
		};
	});
	return entry;
}

// ---- Quiet against heavy ----

const COMPARED = [
	{ key: 'size', label: 'Circles: size, old', value: (entry, name) => entry[name].size },
	{ key: 'newSize', label: 'Circles: size, new', value: (entry, name) => entry[name].newSize },
	{ key: 'colour', label: 'Circles: colour, old', value: (entry, name) => entry[name].colour },
	{ key: 'newColour', label: 'Circles: colour, new', value: (entry, name) => entry[name].newColour },
	{ key: 'flow', label: 'Flow Field: volume, old', value: entry => entry.flow },
	{ key: 'newBend', label: 'Flow Field: bend, new', value: entry => entry.newBend },
	{ key: 'newSpeed', label: 'Flow Field: speed, new', value: entry => entry.newSpeed },
];

function newTotals() {
	const zeros = () => Object.fromEntries(COMPARED.map(({ key }) => [key, 0]));
	const empty = () => ({ seconds: 0, moved: zeros(), sum: zeros() });
	return { quiet: empty(), heavy: empty() };
}

function addToTotals(entry, previous, elapsed) {
	if (!entry.passage || !previous || entry.time - passageStarted < SETTLE_SECONDS * 1000) {
		return;
	}
	const total = totals[entry.passage];
	const names = Object.keys(BANDS);
	total.seconds += elapsed;
	COMPARED.forEach(({ key, value }) => names.forEach(name => {
		total.moved[key] += Math.abs(value(entry, name) - value(previous, name)) / names.length;
		total.sum[key] += value(entry, name) * elapsed / names.length;
	}));
}

function showComparison() {
	const show = (passageName, field, key, format) => {
		const total = totals[passageName];
		return total.seconds > 1 ? format(total[field][key] / total.seconds) : '–';
	};
	const decimal = value => value.toFixed(2);
	find('comparison').innerHTML = COMPARED.map(({ key, label }) => `<tr><td>${label}</td>
		<td>${show('quiet', 'moved', key, decimal)}</td><td>${show('heavy', 'moved', key, decimal)}</td>
		<td>${show('quiet', 'sum', key, percent)}</td><td>${show('heavy', 'sum', key, percent)}</td></tr>`).join('');
}

function setPassage(name) {
	if (name !== passage) {
		passage = name;
		passageStarted = performance.now();
	}
	document.querySelectorAll('[data-passage]').forEach(button => button.setAttribute('aria-pressed', button.dataset.passage === passage));
}

// ---- Charts ----

// Sizes the canvas for the screen's pixel density and returns a context that draws in CSS pixels
function prepare(id) {
	const canvas = find(id);
	const ratio = window.devicePixelRatio || 1;
	const width = canvas.clientWidth;
	const height = Number(canvas.dataset.height ||= canvas.getAttribute('height'));
	canvas.style.height = height + 'px';
	canvas.width = width * ratio;
	canvas.height = height * ratio;
	const ctx = canvas.getContext('2d');
	ctx.scale(ratio, ratio);
	ctx.font = '12px Roboto, system-ui, sans-serif';
	ctx.lineJoin = ctx.lineCap = 'round';
	return { ctx, left: 56, right: width - 8, top: 18, bottom: height - 22 };
}

function line(ctx, points, colour, width = 2) {
	ctx.beginPath();
	points.forEach(([x, y]) => ctx.lineTo(x, y));
	ctx.strokeStyle = colour;
	ctx.lineWidth = width;
	ctx.stroke();
}

function text(ctx, words, x, y, align = 'left') {
	ctx.fillStyle = INK.text;
	ctx.textAlign = align;
	ctx.fillText(words, x, y);
}

function drawTimeChart(id, series) {
	const { ctx, left, right, top, bottom } = prepare(id);
	const end = history.at(-1).time;
	const xOf = time => right - (end - time) / 1000 / HISTORY_SECONDS * (right - left);
	const yOf = value => bottom - value * (bottom - top);

	// Shade the heavy passages
	let start = 0;
	history.forEach((entry, index) => {
		if (index === history.length - 1 || history[index + 1].passage !== entry.passage) {
			const from = xOf(history[start].time);
			if (entry.passage === 'heavy') {
				ctx.fillStyle = INK.band;
				ctx.fillRect(from, top, xOf(entry.time) - from, bottom - top);
			}
			if (entry.passage && xOf(entry.time) - from > 50) {
				text(ctx, entry.passage, from + 4, top - 5);
			}
			start = index + 1;
		}
	});

	[0, 0.5, 1].forEach(value => {
		line(ctx, [[left, yOf(value)], [right, yOf(value)]], INK.grid, 1);
		text(ctx, percent(value), left - 8, yOf(value) + 4, 'right');
	});
	[0, 4, 8, 12].forEach(seconds => {
		const x = xOf(end - seconds * 1000);
		text(ctx, seconds === 0 ? 'now' : `${seconds} s ago`, x, bottom + 16, seconds === 0 ? 'right' : seconds === 12 ? 'left' : 'center');
	});
	series.forEach(({ value, colour }) => line(ctx, history.map(entry => [xOf(entry.time), yOf(value(entry))]), colour));

	const readout = find(id + 'Readout');
	if (pointers[id] === undefined) {
		readout.textContent = '';
		return;
	}
	const x = pointers[id];
	const entry = history.reduce((closest, other) => Math.abs(xOf(other.time) - x) < Math.abs(xOf(closest.time) - x) ? other : closest);
	line(ctx, [[xOf(entry.time), top], [xOf(entry.time), bottom]], INK.text, 1);
	readout.textContent = `${((end - entry.time) / 1000).toFixed(1)} s ago: ` + series.map(({ label, value }) => `${label} ${percent(value(entry))}`).join(', ');
}

function drawSpectrum() {
	const { ctx, left, right, top, bottom } = prepare('spectrum');
	const [minHz, maxHz] = [20, 20000];
	const xOf = hz => left + Math.log(hz / minHz) / Math.log(maxHz / minHz) * (right - left);
	const yOf = level => bottom - level * (bottom - top);
	const dbOf = level => MIN_DB + level * (MAX_DB - MIN_DB);
	const formatHz = hz => hz >= 1000 ? `${Number((hz / 1000).toFixed(1))} kHz` : `${Math.round(hz)} Hz`;

	const [from, to] = BANDS[band];
	ctx.fillStyle = INK.band;
	ctx.fillRect(xOf(from), top, xOf(to) - xOf(from), bottom - top);
	text(ctx, `${band} band`, xOf(from) + 4, top - 5);
	[-100, -80, -60, -40].forEach(db => {
		const y = yOf((db - MIN_DB) / (MAX_DB - MIN_DB));
		line(ctx, [[left, y], [right, y]], INK.grid, 1);
		text(ctx, `${db} dB`, left - 4, y + 4, 'right');
	});
	[50, 200, 1000, 5000, 20000].forEach(hz => text(ctx, formatHz(hz), xOf(hz), bottom + 16, hz === 20000 ? 'right' : 'center'));

	const points = levels.map((level, bin) => [xOf(Math.max(bin, 1) * binHz()), yOf(level)]).slice(1).filter(([x]) => x >= left && x <= right);
	ctx.beginPath();
	ctx.moveTo(points[0][0], bottom);
	points.forEach(([x, y]) => ctx.lineTo(x, y));
	ctx.lineTo(points.at(-1)[0], bottom);
	ctx.fillStyle = 'rgba(51, 140, 237, 0.1)';
	ctx.fill();
	line(ctx, points, COLOURS.blue);

	const limit = circlesLimit() * 512 / 255;
	const dotCount = profile.dotModifier * profile.ringCount * (profile.ringCount + 1) / 2;
	const lastHz = Math.min(dotCount, 1024) * binHz();
	ctx.setLineDash([6, 4]);
	if (limit <= 1) {
		line(ctx, [[left, yOf(limit)], [right, yOf(limit)]], INK.text, 1.5);
	}
	if (lastHz < maxHz) {
		line(ctx, [[xOf(lastHz), top], [xOf(lastHz), bottom]], INK.text, 1.5);
	}
	ctx.setLineDash([]);
	if (limit <= 1) {
		text(ctx, `dots are full size above ${Math.round(dbOf(limit))} dB`, right, yOf(limit) - 6, 'right');
	}
	if (lastHz < maxHz) {
		text(ctx, 'last dot', xOf(lastHz) - 6, top + 36, 'right');
	}
	find('spectrumNote').textContent = `This profile has ${dotCount} dots, so it reacts to sounds up to ${formatHz(lastHz)}.`;

	const x = pointers.spectrum;
	if (x === undefined) {
		find('spectrumReadout').textContent = '';
		return;
	}
	const bin = Math.min(Math.max(Math.round(minHz * Math.pow(maxHz / minHz, (x - left) / (right - left)) / binHz()), 1), levels.length - 1);
	line(ctx, [[xOf(bin * binHz()), top], [xOf(bin * binHz()), bottom]], INK.text, 1);
	find('spectrumReadout').textContent = `Slice ${bin}, ${formatHz(bin * binHz())}: ${Math.round(dbOf(levels[bin]))} dB`;
}

function draw() {
	drawSpectrum();
	drawTimeChart('circles', [
		{ label: 'sound', colour: COLOURS.blue, value: entry => entry[band].sound },
		{ label: 'colour', colour: COLOURS.aqua, value: entry => entry[band].colour },
		{ label: 'size', colour: COLOURS.orange, value: entry => entry[band].size },
	]);
	drawTimeChart('flow', [{ label: 'volume', colour: COLOURS.blue, value: entry => entry.flow }]);
	drawTimeChart('proposed', [
		{ label: 'hits', colour: COLOURS.orange, value: entry => entry[band].hit },
		{ label: 'intensity', colour: COLOURS.blue, value: entry => entry[band].intensity },
	]);
	find('dotNote').textContent = `This one follows ${DOT_HZ[band]} Hz.`;
	showComparison();
}

// ---- Running it ----

function frame(now) {
	requestAnimationFrame(frame);
	if (!microphone.initialised) {
		return;
	}
	totals ||= newTotals();
	if (!frozen) {
		if (usingTestBeat) {
			setPassage(synthAudio.currentSection());
			find('now').textContent = `Playing: ${passage || 'starting'}`;
		}
		// Capped, so a pause in another tab isn't treated as one long frame
		const elapsed = Math.min((now - (previousTime ?? now)) / 1000, 0.1);
		const entry = measure(now);
		addToTotals(entry, history.at(-1), elapsed);
		history.push(entry);
		while (history[0].time < now - HISTORY_SECONDS * 1000) {
			history.shift();
		}
	}
	previousTime = now;
	draw();
}

function start(streamPromise) {
	find('sources').hidden = true;
	streamPromise.then(() => {
		microphone = new Microphone(streamPromise);
		find('lab').hidden = false;
		find('passages').hidden = usingTestBeat;
		find('passageNote').textContent = usingTestBeat
			? 'Give it about 20 seconds to fill in.'
			: 'Press Quiet or Heavy at the top as the music changes, to fill in each side.';
		requestAnimationFrame(frame);
	}).catch(error => {
		find('sources').hidden = false;
		find('error').textContent = `Could not listen to that: ${error.message}`;
	});
}

function listenToFile(file) {
	const player = find('player');
	player.src = URL.createObjectURL(file);
	player.hidden = false;
	const context = new AudioContext();
	const source = context.createMediaElementSource(player);
	const destination = context.createMediaStreamDestination();
	source.connect(destination);
	source.connect(context.destination); // So you can hear it too
	return player.play().then(() => destination.stream);
}

find('generated').addEventListener('click', () => {
	usingTestBeat = true;
	start(Promise.resolve(synthAudio.startBeat({ sections: true, audible: true })));
});
find('file').addEventListener('click', () => find('fileInput').click());
find('fileInput').addEventListener('change', event => start(listenToFile(event.target.files[0])));
find('input').addEventListener('click', () => start(navigator.mediaDevices.getUserMedia({
	audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } }
})));

function selectBand(name) {
	band = name;
	document.querySelectorAll('[data-band]').forEach(button => button.setAttribute('aria-pressed', button.dataset.band === name));
}
document.querySelectorAll('[data-band]').forEach(button => button.addEventListener('click', () => selectBand(button.dataset.band)));
selectBand(band);

document.querySelectorAll('[data-passage]').forEach(button => button.addEventListener('click', () => setPassage(button.dataset.passage)));
find('freeze').addEventListener('click', event => {
	frozen = !frozen;
	event.target.textContent = frozen ? 'Carry on' : 'Freeze';
});
circleProfiles.forEach((_, index) => find('profile').add(new Option(index + 1, index)));
find('profile').addEventListener('change', event => {
	profile = circleProfiles[event.target.value];
	totals = newTotals(); // The old figures were for a different profile
});
['spectrum', 'circles', 'flow', 'proposed'].forEach(id => {
	find(id).addEventListener('pointermove', event => { pointers[id] = event.offsetX; });
	find(id).addEventListener('pointerleave', () => { delete pointers[id]; });
});
