const audioEncoder = require('audio-encoder');
const acrCloud = require('./acrCloud')
const FlowVisualiser = require('./flowVisualiser')
const CircleVisualiser = require('./circleVisualiser')
const utils = require('./utils');
const synthAudio = require('./synthAudio');
const levelMeter = require('./levelMeter');
const normaliser = require('./normaliser');

const testResponse = false //'{"cost_time":0.70500016212463,"status":{"msg":"Success","version":"1.0","code":0},"metadata":{"timestamp_utc":"2023-03-08 23:04:46","music":[{"artists":[{"name":"Young Fathers"}],"db_begin_time_offset_ms":113240,"db_end_time_offset_ms":117220,"sample_begin_time_offset_ms":0,"acrid":"8f9a903f10da4955f56e60762a456aa4","external_ids":{"isrc":"GBCFB1700586","upc":"5054429132328"},"external_metadata":{"spotify":{"artists":[{"name":"Young Fathers"}],"album":{"name":"In My View"},"track":{"name":"In My View","id":"7DuqRin3gs4XTeZ4SwpSVM"}},"deezer":{"artists":[{"name":"Young Fathers"}],"album":{"name":"In My View"},"track":{"name":"In My View","id":"450956802"}}},"result_from":3,"album":{"name":"In My View"},"sample_end_time_offset_ms":4660,"score":88,"title":"In My View","label":"Ninja Tune","play_offset_ms":117220,"release_date":"2018-01-18","duration_ms":195220}]},"result_type":0}'
const debugRecording = false;

var autoMode = false;
// ?audio=synth uses a generated beat in place of the microphone (see synthAudio.js). Add &sweep to turn it slowly down and up
var audioPromise = new URLSearchParams(location.search).get('audio') === 'synth'
	? synthAudio.synthStream(new URLSearchParams(location.search).has('sweep'))
	: navigator.mediaDevices.getUserMedia({
		// The browser's voice processing is made for calls: it strips parts of music and changes the level
		audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } }
	});
var currentVisualiser;
var identifyFunction;
var visualisers = [FlowVisualiser, CircleVisualiser];
var visualiserIndex = Number(localStorage.getItem('currentVisualiser')) || 0;
var initialised = false;

function startVisualiser() {
	utils.createProfileTitle();
	currentVisualiser = new visualisers[visualiserIndex](audioPromise);
	utils.createVisualiserTitle(currentVisualiser)
	if (!initialised) {
		addSwitchButtons();
		initialised = true;
	}
	let container = document.querySelector('#controls-container');
	container.style.opacity = 1;
	let height = (window.innerHeight - container.offsetHeight) / 2;
	container.style.top = height + 'px';

	if (acrCloud.credentialsRequired()) {
		document.querySelector('#autoToggle').style.display = 'none';
		document.querySelector('#autoToggleLabel').style.display = 'none';
		document.querySelector('#updateButton').innerHTML = 'Input ACR Credentials';
	}
}

function updateSong() {
	if (testResponse) {
		console.log('Using test response');
		processResponse(testResponse);
		return;
	}

	if (acrCloud.credentialsRequired()) {
		acrCloud.createCredentialsDialogue();
		return;
	}

	clearTimeout(identifyFunction);
	fadeIn('#mic-icon');
	console.log('Request access to microphone');
	audioPromise.then(stream => {

		const mediaRecorder = new MediaRecorder(stream);
		const chunks = [];
		console.log('Started recording')
		mediaRecorder.start();
		setTimeout(() => mediaRecorder.stop(), 7100);

		mediaRecorder.addEventListener('dataavailable', event => {
			chunks.push(event.data);
		});

		mediaRecorder.addEventListener('stop', () => {
			console.log('Stopped recording')
			const audioBlob = new Blob(chunks, { type: 'audio/webm' });
			if (debugRecording) {
				saveToFile(audioBlob, 'beforeEncoding', '.wav')
			}

			let fileReader = new FileReader();
			let arrayBuffer;
			fileReader.onloadend = () => {
				arrayBuffer = fileReader.result;
				let audioContext = new AudioContext();
				audioContext.decodeAudioData(arrayBuffer, (audioBuffer) => {
					audioEncoder(toMono(audioContext, audioBuffer), 'WAV',
						function () { },
						function (encodedAudio) {
							if (debugRecording) {
								saveToFile(encodedAudio, 'afterEncoding', '.wav')
							}
							console.log('Identifying recording')
							acrCloud.identify(encodedAudio, function (body, err) {
								if (err) {
									console.error('Error identifying recording:', err);
									songNotIdentified('Lookup failed');
									return;
								}
								console.log('Response:', body);
								processResponse(body)

							});
							fadeOut('#mic-icon')
						});
				});
			}
			fileReader.readAsArrayBuffer(audioBlob)
		});
	}).catch(error => {
		alert(error);
	});
}

// Recognition doesn't need stereo, and mono halves the upload
function toMono(audioContext, audioBuffer) {
	if (audioBuffer.numberOfChannels === 1) {
		return audioBuffer;
	}
	const left = audioBuffer.getChannelData(0);
	const right = audioBuffer.getChannelData(1);
	const mono = audioContext.createBuffer(1, audioBuffer.length, audioBuffer.sampleRate);
	mono.copyToChannel(left.map((sample, i) => (sample + right[i]) / 2), 0);
	return mono;
}

function processResponse(response) {
	var jsonObject = JSON.parse(response);
	var currentSong = document.getElementById('current-song');
	var albumYear = document.querySelector('#albumYear');
	var delay;
	if (jsonObject.status.code === 0) {
		let details = getDetails(jsonObject);
		var releaseDate = jsonObject.metadata.music[0].release_date.split('-')[0];
		currentSong.textContent = details[0] + ' - ' + details[1];
		albumYear.textContent = details[2] + ', ' + releaseDate;
		albumYear.style.fontStyle = 'italic';
		albumYear.style.fontSize = '28px';
		currentSong.appendChild(albumYear);
		fadeIn('#current-song')
		delay = jsonObject.metadata.music[0].duration_ms - jsonObject.metadata.music[0].play_offset_ms;
		setTimeout(() => fadeOut('#current-song'), delay)
		if (autoMode) {
			delay = delay + 15000;
			console.log('Setting detection delay to ' + delay + 'ms');
			identifyFunction = setTimeout(() => updateSong(), delay);
		}
	} else {
		songNotIdentified('Not found');
	}
}

function songNotIdentified(reason) {
	fadeOut('#current-song')
	if (autoMode) {
		const delay = 60000
		console.log(reason + ', setting detection delay to ' + delay + 'ms');
		identifyFunction = setTimeout(() => updateSong(), delay);
	}
}


function getDetails(jsonObject) {
	if (jsonObject.metadata.music[0].external_metadata.spotify) {
		let artist = jsonObject.metadata.music[0].external_metadata.spotify.artists[0].name
		let track = jsonObject.metadata.music[0].external_metadata.spotify.track.name
		let album = jsonObject.metadata.music[0].external_metadata.spotify.album.name
		return [artist, track, album];
	}
	if (jsonObject.metadata.music[0].external_metadata.deezer) {
		let artist = jsonObject.metadata.music[0].external_metadata.deezer.artists[0].name
		let track = jsonObject.metadata.music[0].external_metadata.deezer.track.name
		let album = jsonObject.metadata.music[0].external_metadata.deezer.album.name
		return [artist, track, album];
	}
	let artist = jsonObject.metadata.music[0].artists[0].name;
	let track =  jsonObject.metadata.music[0].title;
	let album = jsonObject.metadata.music[0].album.name;
	return [artist, track, album];
}


function saveToFile(toDownload, name, extension) {
	var url = URL.createObjectURL(toDownload);
	var download = document.createElement("a");
	download.href = url;
	download.download = name + extension;
	download.click();
	// Revoke after the download has started; revoking immediately can cancel it
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toggleAuto() {
	const autoToggle = document.querySelector('#autoToggle');
	if (autoToggle.checked == true) {
		updateSong();
		autoMode = true;
	} else {
		autoMode = false;
	}
}

function toggleTransition() {
	utils.toggleProfileTransition(currentVisualiser, document.querySelector('#profileTransition').value);
}

function canvasClicked() {
	fade('#controls-container');
	fade('#profiles');
	fade('#credentialsPrompt')
	fade('#leftSwitch')
	fade('#rightSwitch')
}

document.onkeyup = function (e) {
	if (e.key === "s") {
		fade('#current-song');
	}
	// Not while typing, e.g. in the credentials dialog
	if (!e.target.matches('input')) {
		if (e.key.toLowerCase() === 'l') {
			levelMeter.toggle(audioPromise);
		}
		if (e.key.toLowerCase() === 'n') {
			utils.createErrorSnackBar('Volume normalising ' + (normaliser.toggle() ? 'on' : 'off'));
		}
	}
	if (e.shiftKey && e.key === 'S') {
		var blob = new Blob([JSON.stringify(currentVisualiser.profiles)], { type: 'application/json' });
		saveToFile(blob, currentVisualiser.name + ' profiles', '.json')
	}

}

function fadeIn(elementId) {
	let element = document.querySelector(elementId);
	element.style.transition = 'opacity 0.2s linear 0s';
	element.style.opacity = 1
}

function fadeOut(elementId) {
	let element = document.querySelector(elementId);
	element.style.transition = 'opacity 0.2s linear 0s';
	element.style.opacity = 0
}

function fade(elementId) {
	let element = document.querySelector(elementId);
	if (element) {
		element.style.transition = 'opacity 0.2s linear 0s';
		element.style.opacity = element.style.opacity === '1' ? '0' : '1'
	}
}

function addSwitchButtons() {
	addSwitchButton('left');
	addSwitchButton('right');
}

function addSwitchButton(direction) {
	var button = document.createElement('button');
	button.id = direction + 'Switch';
	button.setAttribute('type', 'button');
	button.setAttribute('value', 'left');
	button.addEventListener('click', () => switchVisualiser(button.id));
	button.innerHTML = direction === 'left' ? '&#8592;' : '&#8594;';
	button.style.fontSize = '22px'
	button.style.backgroundColor = 'rgba(0, 0, 0, 0.5)'
	button.style.color = `hsl(${currentVisualiser.getProfileHue()}, 100%, 80%)`

	document.body.appendChild(button);

	button.style.position = 'fixed';
	button.style.top = '10px';
	button.style.setProperty(direction, '20px');
	button.style.opacity = 1;
	button.style.display = 'block';
}

function switchVisualiser(id) {
	currentVisualiser.teardown();
	if (id.includes('left')) {
		visualiserIndex = visualiserIndex === 0 ? visualisers.length - 1 : visualiserIndex - 1;
	} else {
		visualiserIndex = visualiserIndex === visualisers.length - 1 ? visualiserIndex = 0 : visualiserIndex + 1;
	}
	startVisualiser();
	utils.createVisualiserTitle(currentVisualiser);
	localStorage.setItem('currentVisualiser', visualiserIndex);
}

// Attached once: these elements are in index.html, so they outlive visualiser switches
function addPageListeners() {
	document.querySelector('#myCanvas').addEventListener('click', canvasClicked);
	document.querySelector('#profileTransition').addEventListener('change', toggleTransition);
	document.querySelector('#autoToggle').addEventListener('click', toggleAuto);
	document.querySelector('#updateButton').addEventListener('click', updateSong);
}

window.addEventListener('load', () => {
	addPageListeners();
	startVisualiser();
});
