const audioEncoder = require('audio-encoder');
const acrCloud = require('./acrCloud')
const albumFinder = require('./albumFinder');
const MusicWatcher = require('./musicWatcher');
const visualisers = require('./visualisers');
const BaseVisualiser = require('./visualisers/baseVisualiser');
const utils = require('./utils');
const synthAudio = require('./synthAudio');
const sharedAudio = require('./sharedAudio');
const levelMeter = require('./levelMeter');
const bassMonitor = require('./bassMonitor');
const performanceBar = require('./performanceBar');
const normaliser = require('./normaliser');
const Panel = require('./panel');
const HistoryPanel = require('./historyPanel');
const ControllerPanel = require('./controllerPanel');
const sessions = require('./sessions');
const gamepad = require('./gamepad');
const updates = require('./updates');
const profileSync = require('./profileSync');
const confirmDialogue = require('./confirmDialogue');

const testResponse = false //'{"cost_time":0.70500016212463,"status":{"msg":"Success","version":"1.0","code":0},"metadata":{"timestamp_utc":"2023-03-08 23:04:46","music":[{"artists":[{"name":"Young Fathers"}],"db_begin_time_offset_ms":113240,"db_end_time_offset_ms":117220,"sample_begin_time_offset_ms":0,"acrid":"8f9a903f10da4955f56e60762a456aa4","external_ids":{"isrc":"GBCFB1700586","upc":"5054429132328"},"external_metadata":{"spotify":{"artists":[{"name":"Young Fathers"}],"album":{"name":"In My View"},"track":{"name":"In My View","id":"7DuqRin3gs4XTeZ4SwpSVM"}},"deezer":{"artists":[{"name":"Young Fathers"}],"album":{"name":"In My View"},"track":{"name":"In My View","id":"450956802"}}},"result_from":3,"album":{"name":"In My View"},"sample_end_time_offset_ms":4660,"score":88,"title":"In My View","label":"Ninja Tune","play_offset_ms":117220,"release_date":"2018-01-18","duration_ms":195220}]},"result_type":0}'
const debugRecording = false;

// ?audio=synth uses a generated beat in place of the microphone (see synthAudio.js). Add &sweep to turn it slowly down and up,
// or &sections to swap between quiet and heavy passages.
// ?audio=share uses the sound from another tab (see sharedAudio.js)
// &song shows made-up song details, to see how they look without identifying anything
const urlOptions = new URLSearchParams(location.search);
var audioPromise = urlOptions.get('audio') === 'synth'
	? synthAudio.synthStream({ sweep: urlOptions.has('sweep'), sections: urlOptions.has('sections') })
	: urlOptions.get('audio') === 'share' ? sharedAudio.sharedStream()
	: navigator.mediaDevices.getUserMedia({
		// The browser's voice processing is made for calls: it strips parts of music and changes the level
		audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } }
	});
var currentVisualiser;
var identifyFunction;
var hideSongTimer; // Hides the song details when the song should have ended
let latestLookup = 0; // Goes up with each lookup, so the result of an abandoned one can be ignored
let lookingUp = false;
var visualiserIndex = Number(localStorage.getItem('currentVisualiser')) || 0;
if (!visualisers[visualiserIndex]) {
	visualiserIndex = 0; // The one showing last time has been removed
}
var panel;
var historyPanel;
var controllerPanel;
var controlsFor; // What the controls were last built for (see refreshControls)
var transitionTimer;
var profileLocked = false; // Stops the timed profile changes for now. Not saved, so it's off again next time

function startVisualiser(showName = true, pickProfile) {
	currentVisualiser = new visualisers[visualiserIndex](audioPromise, pickProfile);
	showControls();
	// The panel's header already shows the name
	if (showName && !panel.isOpen) {
		utils.showTitle(currentVisualiser.constructor.label);
	}
	restartTransition();
}

function showControls() {
	controlsFor = controlsKey();
	panel.show({
		header: visualiserPicker(),
		tabs: [profileSettings(), appSettings],
		footer: profilePicker(currentVisualiser),
	});
}

// The small dot next to a profile or setting: hollow if it needs saving, solid if it's saved but needs pushing.
// Hollow if both, as saving comes first. Only on a device that shares profiles
function markFor(isUnsaved, isUnpushed) {
	if (!profileSync.isConnected()) {
		return null;
	}
	if (isUnsaved) {
		return 'hollow';
	}
	return isUnpushed ? 'solid' : null;
}

function profileSettings() {
	const source = currentVisualiser.settingsSource;
	return {
		...source,
		marked: key => markFor(source.isUnsaved(key), source.differsFromShared(key)),
		reset: key => {
			const { label, partOf } = source.settings.find(setting => setting.key === key);
			const name = partOf ? source.settings.find(setting => setting.key === partOf).label : label;
			utils.showToast(source.reset(key) ? `${name} back to the saved value` : `${name} has no unsaved changes`);
		},
	};
}

// The number of profiles, and the buttons for pushing them, are fixed when the controls are built
function controlsKey() {
	return JSON.stringify([currentVisualiser.profileList.ids, profileSync.isConnected()]);
}

// Builds them again only if needed, as that moves the highlight back to the first button in a row
function refreshControls() {
	if (controlsKey() === controlsFor) {
		panel.refresh();
	} else {
		showControls();
	}
}

function visualiserPicker() {
	return {
		settings: [{
			key: 'visualiser', type: 'choice',
			options: visualisers.map((visualiser, index) => ({ value: index, label: visualiser.label })),
		}],
		get: () => visualiserIndex,
		set: (key, index) => selectVisualiser(index),
	};
}

function profilePicker(visualiser) {
	return {
		settings: [
			{
				key: 'profile', type: 'dots', label: 'Profile', count: visualiser.profiles.length,
				hue: index => visualiser.getProfileHue(index),
				marked: index => markFor(visualiser.profileList.hasUnsaved(index), profileSync.isUnpushed(visualiser.name, visualiser.profileList.ids[index])),
			},
			{
				key: 'profileActions', type: 'buttons', startOn: 1, // Save, so a stray press doesn't reset
				buttons: [
					{ label: 'Reset', run: resetProfile },
					{ label: 'Save', run: saveProfile },
					// Left out for anyone just visiting the site
					...(profileSync.isConnected() ? [{ label: 'Push', run: () => syncProfiles(() => profileSync.pushProfile(visualiser.profileList)) }] : []),
				],
			},
			{
				key: 'profileList', type: 'buttons',
				buttons: [
					{ label: 'Copy', run: copyProfile },
					{ label: 'Delete', run: deleteProfile },
				],
			},
		],
		get: () => visualiser.profileIndex,
		set: (key, index) => selectProfile(index),
	};
}

// Settings that stay the same whichever visualiser is showing. Saved whenever one changes, and kept between visits
const appValues = {
	autoIdentify: true,
	transition: 1, // Minutes
	shuffle: false,
	brightness: Number(localStorage.getItem('brightness')) || 100, // It used to be saved on its own
	miniMenu: false,
	...JSON.parse(localStorage.getItem('appSettings')), // Replaces the defaults above. Adds nothing if none are saved yet
};
const appSettings = {
	settings: [
		{ key: 'credentials', label: 'Enter ACR credentials', type: 'action', tab: 'Song', visible: () => acrCloud.credentialsRequired(), run: enterCredentials },
		{ key: 'identify', label: 'Identify song', type: 'action', tab: 'Song', visible: () => !acrCloud.credentialsRequired(), run: updateSong },
		{ key: 'autoIdentify', label: 'Auto identify', type: 'toggle', tab: 'Song', visible: () => !acrCloud.credentialsRequired() },
		{
			key: 'transition', label: 'Change profile', type: 'notches', tab: 'General', stops: [0, 0.5, 1, 2, 5],
			format: minutes => profileLocked ? 'Locked' : minutes === 0 ? 'Off' : `${minutes} min`,
		},
		{ key: 'shuffle', label: 'Shuffle visualisers', type: 'toggle', tab: 'General', visible: () => appValues.transition > 0 },
		// Stops short of 0, which would look like the app had stopped working
		{ key: 'brightness', label: 'Brightness', type: 'slider', tab: 'General', min: 10, max: 100, step: 5, format: percent => `${percent}%` },
		{ key: 'miniMenu', label: 'Mini menu', type: 'toggle', tab: 'General' },
		{ key: 'fullscreen', label: 'Fullscreen on / off', type: 'action', tab: 'General', run: toggleFullscreen },
		{ key: 'connect', label: 'Share profiles between devices', type: 'action', tab: 'General', visible: () => !profileSync.isConnected(), run: connectToGitHub },
		{ key: 'controller', label: 'Controller buttons', type: 'action', tab: 'General', run: openControllerPanel },
		// Left out for anyone just visiting the site. Opens a new tab, so unsaved changes aren't lost
		{ key: 'devPages', label: 'Dev pages', type: 'action', tab: 'General', visible: showDevPages, run: () => window.open('dev.html') },
	],
	get: key => appValues[key],
	set: (key, value) => {
		appValues[key] = value;
		localStorage.setItem('appSettings', JSON.stringify(appValues));
		if (key === 'autoIdentify') {
			misses = 0;
			if (value) {
				acrCloud.forgetLimitReached(); // So turning it off and on again tries again sooner
			}
			clearTimeout(identifyFunction); // Or turning it off would still leave one more lookup to come
			startAutoIdentify();
		}
		if (key === 'transition') {
			profileLocked = false; // Choosing a time means it should change again
			restartTransition();
		}
		if (key === 'brightness') {
			applyBrightness();
		}
		if (key === 'miniMenu') {
			applyMiniMenu();
		}
	},
};

// For evening viewing. Scales red, green and blue equally, so the colours keep their hue (see --dimmer in style.css)
function applyBrightness() {
	const { brightness } = appValues;
	// No filter at all at full brightness, so there's nothing extra to draw
	document.documentElement.style.setProperty('--dimmer', brightness < 100 ? `brightness(${brightness}%)` : 'none');
}

// For small screens, such as a laptop (see .panel.mini in style.css)
function applyMiniMenu() {
	document.querySelectorAll('.panel').forEach(element => element.classList.toggle('mini', appValues.miniMenu));
}

function toggleFullscreen() {
	if (document.fullscreenElement) {
		document.exitFullscreen();
		return;
	}
	document.documentElement.requestFullscreen().catch(error => {
		// Browsers only allow this just after user input, and may not count a controller button
		console.warn('Could not go fullscreen:', error);
		utils.showToast('The browser needs a click or key press to go fullscreen');
	});
}

function connectToGitHub() {
	profileSync.createTokenDialogue(() => {
		showCurrentProfile();
	});
}

// Fetches or pushes, then shows the current profile again in case it was replaced
async function syncProfiles(sync) {
	await sync();
	showCurrentProfile();
}

// After anything that can replace the current profile, or change how many there are
function showCurrentProfile() {
	currentVisualiser.showProfile();
	refreshControls();
}

function enterCredentials() {
	acrCloud.createCredentialsDialogue(() => {
		acrCloud.forgetLimitReached(); // Might be a different account
		panel.refresh();
		startAutoIdentify();
	});
}

// The first lookup. Each one then sets up the next (see processResponse).
// Not for the generated beat, which would use up lookups on something that's never going to be found
function startAutoIdentify() {
	if (appValues.autoIdentify && !acrCloud.credentialsRequired() && urlOptions.get('audio') !== 'synth') {
		identifyWhenPlaying();
	}
}

const CHECK_AGAIN_MS = 5000;

// Only looks up a song while music is playing, so that silence doesn't use up the ACRCloud allowance.
// Once the allowance has gone, waits for the next day, which also works if the app is left open overnight
function identifyWhenPlaying() {
	clearTimeout(identifyFunction);
	if (!musicWatcher.playing) {
		return; // musicStarted will carry on from here
	}
	// It may also be silent just now, but not for long enough to count as stopped
	if (acrCloud.limitReachedToday() || isSilent()) {
		identifyFunction = setTimeout(identifyWhenPlaying, CHECK_AGAIN_MS);
		return;
	}
	updateSong();
}

const musicWatcher = new MusicWatcher({ isSilent, onStart: musicStarted, onStop: musicStopped });

// null if there's no recent measurement: the audio isn't ready, or the tab is hidden so nothing's being drawn
function isSilent() {
	const { initialised, normaliser } = currentVisualiser.microphone;
	if (!initialised || performance.now() - normaliser.lastUpdate > 1000) {
		return null;
	}
	return normaliser.quickSilent;
}

function musicStarted() {
	console.log('Music started');
	sessions.stillPlaying();
	// It might have just been identified by hand
	if (!lookingUp) {
		startAutoIdentify();
	}
}

// Whatever comes next is probably different music, so forget about this song
function musicStopped() {
	console.log('Music stopped');
	sessions.stillPlaying();
	misses = 0;
	latestLookup++;
	lookingUp = false;
	clearTimeout(identifyFunction);
	clearTimeout(hideSongTimer);
	clearSong();
}

function selectVisualiser(index, showName, pickProfile) {
	visualiserIndex = index;
	localStorage.setItem('currentVisualiser', index);
	currentVisualiser.teardown();
	startVisualiser(showName, pickProfile);
}

function selectProfile(index) {
	currentVisualiser.selectProfile(index);
	console.log('Changed to profile ' + currentVisualiser.profileList.number);
	panel.refresh();
	restartTransition();
}

// The next one along in either direction, going round at the ends
function step(index, direction, length) {
	return (index + direction + length) % length;
}

function saveProfile() {
	const { profileList } = currentVisualiser;
	profileList.save();
	console.log(`Saved profile ${profileList.number}`, profileList.current);
	panel.refresh(); // Marks it as not pushed
	utils.showToast(`Profile ${profileList.number} saved`);
}

function resetProfile() {
	const { profileList } = currentVisualiser;
	const { number } = profileList;
	profileList.reset();
	showCurrentProfile();
	utils.showToast(`Profile ${number} reset`);
}

// Just the highlighted setting
function resetSetting() {
	if (!panel.resetFocused()) {
		utils.showToast('Highlight a setting to reset it');
	}
}

function copyProfile() {
	const { profileList } = currentVisualiser;
	const { number } = profileList;
	profileList.copy();
	showCurrentProfile();
	restartTransition();
	utils.showToast(`Profile ${number} copied to ${profileList.number}`);
}

function deleteProfile() {
	const { profileList } = currentVisualiser;
	const { id, number } = profileList;
	if (profileList.ids.length === 1) {
		utils.showToast("The only profile can't be deleted");
		return;
	}
	if (!profileSync.isOnOtherDevices(profileList)) {
		deleteHere(profileList, id, number);
		return;
	}
	confirmDialogue.ask(`Delete profile ${number}?`, 'Push the delete to your other devices now?', [
		{ label: 'Delete and push', run: () => deleteEverywhere(profileList, id, number) },
		{ label: 'Only delete here', run: () => deleteHere(profileList, id, number) },
	]);
}

function deleteHere(profileList, id, number) {
	profileList.select(profileList.ids.indexOf(id)); // It may have moved on to the next one while the question was showing
	profileList.delete();
	showCurrentProfile();
	restartTransition();
	utils.showToast(`Profile ${number} deleted. Undo brings it back`);
}

async function deleteEverywhere(profileList, id, number) {
	deleteHere(profileList, id, number);
	const worked = await profileSync.pushDelete(profileList.name, id, number);
	// Or it would be gone here with no way to push that later. Not if something else has been changed since, as undo forgets it
	if (!worked && profileList.lastDeleted?.id === id) {
		profileList.undoDelete();
	}
	showCurrentProfile();
}

function undo() {
	const key = currentVisualiser.profileList.undo();
	showCurrentProfile();
	if (key === null) {
		utils.showToast('Nothing to undo');
		return;
	}
	const setting = currentVisualiser.settings.find(setting => setting.key === key);
	utils.showToast('Undone: ' + (setting ? setting.label : key));
}

function nextVisualiser(direction) {
	selectVisualiser(step(visualiserIndex, direction, visualisers.length));
}

function nextProfile(direction) {
	selectProfile(step(currentVisualiser.profileIndex, direction, currentVisualiser.profiles.length));
}

// A different one from the current one, picked at random. Stays put if it's the only one
function randomOther(index, length) {
	return length > 1 ? step(index, 1 + Math.floor(Math.random() * (length - 1)), length) : index;
}

// Always a different visualiser, then one of its profiles other than the one it last showed.
// Doesn't show the name, which would be distracting every time
function shuffle() {
	selectVisualiser(randomOther(visualiserIndex, visualisers.length), false, ({ index, profiles }) => randomOther(index, profiles.length));
	console.log('Changed to profile ' + currentVisualiser.profileList.number);
}

// Starts counting from now, so a profile always gets its full time
function restartTransition() {
	clearTimeout(transitionTimer);
	if (appValues.transition > 0 && !profileLocked) {
		transitionTimer = setTimeout(() => {
			// Don't change profile while its settings are being edited
			if (panel.isOpen) {
				restartTransition();
			} else if (appValues.shuffle) {
				shuffle();
			} else {
				nextProfile(1);
			}
		}, appValues.transition * 60 * 1000);
	}
}

// For trying things out on one profile. It can still be changed by hand, and the lock stays on
function toggleProfileLock() {
	if (appValues.transition === 0) {
		utils.showToast('Change profile is off, so the profile is already staying put');
		return;
	}
	profileLocked = !profileLocked;
	restartTransition();
	panel.refresh();
	utils.showToast(profileLocked ? 'Profile locked' : 'Profile unlocked');
}

function updateSong() {
	if (testResponse) {
		console.log('Using test response');
		processResponse(testResponse);
		return;
	}

	if (acrCloud.credentialsRequired()) {
		enterCredentials();
		return;
	}

	clearTimeout(identifyFunction);
	const lookup = ++latestLookup;
	lookingUp = true;
	// False if the music has stopped or another lookup has started since
	const finish = () => {
		if (lookup !== latestLookup) {
			console.log('Ignoring the result of an abandoned lookup');
			return false;
		}
		lookingUp = false;
		return true;
	};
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
					const mono = toMono(audioContext, audioBuffer);
					audioContext.close(); // Or they build up, one for each lookup
					audioEncoder(mono, 'WAV',
						function () { },
						function (encodedAudio) {
							if (debugRecording) {
								saveToFile(encodedAudio, 'afterEncoding', '.wav')
							}
							console.log('Identifying recording')
							acrCloud.identify(encodedAudio, function (body, err) {
								if (err) {
									console.error('Error identifying recording:', err);
									if (finish()) {
										songNotIdentified('Lookup failed');
									}
									return;
								}
								acrCloud.logResponse(body);
								if (finish()) {
									processResponse(body);
								}

							});
							fadeOut('#mic-icon')
						});
				}, error => {
					console.error('Error decoding recording:', error);
					audioContext.close();
					fadeOut('#mic-icon');
					if (finish()) {
						songNotIdentified('Recording failed');
					}
				});
			}
			fileReader.readAsArrayBuffer(audioBlob)
		});
	}).catch(error => {
		finish();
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

// The line below the title: Artist - Album, year
const artistLine = document.createElement('p');
artistLine.className = 'artistLine';
const artistName = document.createElement('span');
const albumYear = document.createElement('span'); // Includes the dash, so that fades in with the album
albumYear.id = 'albumYear';
artistLine.append(artistName, albumYear);

let songKnown = false; // Whether the song details are for what's playing now. They're still there after fading out

function setSong(artist, title) {
	songKnown = true;
	const currentSong = document.getElementById('current-song');
	currentSong.textContent = title;
	artistName.textContent = artist;
	currentSong.appendChild(artistLine);
}

// The song has ended, or what's playing now couldn't be identified
function clearSong() {
	songKnown = false;
	fadeOut('#current-song');
}

function toggleSongDetails() {
	if (!songKnown) {
		utils.showToast('No song identified');
		return;
	}
	fade('#current-song');
}

function setAlbum(title, year) {
	const text = [title, year].filter(Boolean).join(', ');
	const album = document.createElement('em');
	album.textContent = text;
	albumYear.replaceChildren(...(text ? [' - ', album] : []));
	return text;
}

let albumRequest = 0;

// Leaves a gap until the album has been chosen, then fades it in, so it never changes while it's on screen.
// The same album is saved in the listening history, so the two always match
async function showAlbum(song, [artist, title, acrAlbum], acrYear) {
	const time = Date.now();
	const request = ++albumRequest;
	albumYear.style.transition = 'none';
	albumYear.style.opacity = 0;
	setAlbum();
	const found = await albumFinder.findAlbum(song.external_ids?.isrc);
	const album = found || { title: acrAlbum, year: acrYear };
	const added = sessions.addSong({
		time, title, artist, album: album.title, year: album.year,
		isrc: song.external_ids?.isrc,
		spotify: song.external_metadata?.spotify?.track?.id,
		deezer: song.external_metadata?.deezer?.track?.id,
	});
	if (added) {
		historyPanel.songAdded();
	}
	if (request !== albumRequest) {
		return; // Another song has been identified since
	}
	const shown = setAlbum(album.title, album.year);
	console.log(`Showing: ${shown} (from ${found ? 'MusicBrainz' : 'ACRCloud'})`);
	fadeIn('#albumYear');
}

// Doesn't look anything up, or add to the listening history
function showExampleSong() {
	setSong('Example Artist', 'Example Song');
	setAlbum('Example Album', '2026');
	fadeIn('#current-song');
}

function processResponse(response) {
	var jsonObject = JSON.parse(response);
	var delay;
	if (jsonObject.status.code === 0 || jsonObject.status.code === acrCloud.NOT_FOUND) {
		acrCloud.forgetLimitReached(); // Identify song still works by hand, so this is how we know there's some allowance again
	}
	if (jsonObject.status.code === 0) {
		misses = 0;
		let details = getDetails(jsonObject);
		var releaseDate = jsonObject.metadata.music[0].release_date.split('-')[0];
		setSong(details[0], details[1]);
		showAlbum(jsonObject.metadata.music[0], details, releaseDate);
		fadeIn('#current-song')
		delay = jsonObject.metadata.music[0].duration_ms - jsonObject.metadata.music[0].play_offset_ms;
		clearTimeout(hideSongTimer); // Or the last song's would hide this one early
		hideSongTimer = setTimeout(() => clearSong(), delay);
		if (appValues.autoIdentify) {
			delay = delay + 15000;
			console.log('Setting detection delay to ' + delay + 'ms');
			identifyFunction = setTimeout(identifyWhenPlaying, delay);
		}
	} else if (jsonObject.status.code === acrCloud.LIMIT_REACHED) {
		lookupLimitReached();
	} else {
		songNotIdentified('Not found');
	}
}

const FIRST_RETRY_MS = 60 * 1000;
const LONGEST_RETRY_MS = 10 * 60 * 1000;
let misses = 0; // In a row

// Waits twice as long after each miss, so that music ACRCloud doesn't know can't use up the allowance
function songNotIdentified(reason) {
	clearSong()
	if (appValues.autoIdentify) {
		const delay = Math.min(FIRST_RETRY_MS * 2 ** misses, LONGEST_RETRY_MS);
		misses++;
		console.log(reason + ', setting detection delay to ' + delay + 'ms');
		identifyFunction = setTimeout(identifyWhenPlaying, delay);
	}
}

const LIMIT_MESSAGE = 'Song lookup limit reached: auto identify is paused until tomorrow';

function lookupLimitReached() {
	clearSong()
	acrCloud.rememberLimitReached();
	clearTimeout(identifyFunction);
	if (appValues.autoIdentify) {
		identifyWhenPlaying();
	}
	utils.showToast(LIMIT_MESSAGE);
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

// Keys and controller buttons both turn into these actions, so they always do the same thing.
// The README lists them too, so change that as well
const keyActions = {
	ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
	Enter: 'select', Escape: 'back', '[': 'previous', ']': 'next', m: 'menu', M: 'menu', h: 'history', H: 'history', f: 'fullscreen', F: 'fullscreen',
	0: 'resetView',
};
const buttonActions = {
	up: 'up', down: 'down', left: 'left', right: 'right',
	a: 'select', b: 'back', leftBumper: 'previous', rightBumper: 'next', menu: 'menu',
	leftTrigger: 'previousProfile', rightTrigger: 'nextProfile', x: 'songDetails', y: 'identify', view: 'fullscreen', leftStickClick: 'leftStick', rightStickClick: 'rightStick',
};

// Only one of the panels is open at a time, so it's always clear which one the buttons control
function togglePanel() {
	if (controllerPanel.isOpen) {
		controllerPanel.toggle(false); // It's part of the controls, so this closes them
		return;
	}
	historyPanel.toggle(false);
	panel.toggle();
}

function toggleHistory() {
	controllerPanel.toggle(false);
	panel.toggle(false);
	historyPanel.toggle();
}

function showDevPages() {
	return ['127.0.0.1', 'localhost'].includes(location.hostname) || profileSync.isConnected();
}

function openControllerPanel() {
	panel.toggle(false);
	controllerPanel.toggle(true);
}

// Back to the controls, which are still where they were
function closeControllerPanel() {
	controllerPanel.toggle(false);
	panel.toggle(true);
}

// What each action does, and the function that does it. The controller panel shows the descriptions,
// and puts buttons with the same one on a single row
const always = {
	menu: { does: 'Open or close the menu', run: togglePanel },
	history: { does: 'Open or close the listening history', run: toggleHistory },
	songDetails: { does: 'Show or hide song details', run: () => toggleSongDetails() },
	identify: { does: 'Identify song', run: () => updateSong() },
	fullscreen: { does: 'Fullscreen on / off', run: toggleFullscreen },
};
const whenClosed = {
	...always,
	left: { does: 'Switch visualiser', run: () => nextVisualiser(-1) },
	right: { does: 'Switch visualiser', run: () => nextVisualiser(1) },
	// Like changing channel. The bumpers are left free for performance controls
	up: { does: 'Switch profile', run: () => nextProfile(1) },
	down: { does: 'Switch profile', run: () => nextProfile(-1) },
	select: { does: 'Lock or unlock the profile', run: toggleProfileLock },
	leftStick: always.history, // It opens on the left
	rightStick: { does: 'Reset the camera (Flock)', run: resetView },
	resetView: { run: resetView },
};
// The right stick and triggers don't have actions, as they move the camera gradually (see moveView)
const movementsWhenClosed = [
	{ button: 'Right stick', does: 'Rotate the camera (Flock)' },
	{ button: 'LT / RT', does: 'Zoom out or in (Flock)' },
];
const undoAction = { does: 'Undo the last change', run: undo };
const whenOpen = {
	...always,
	up: { does: 'Move the highlight', run: () => panel.move(-1) },
	down: { does: 'Move the highlight', run: () => panel.move(1) },
	left: { does: 'Adjust (hold to go faster)', run: steps => panel.adjust(-1, steps) },
	right: { does: 'Adjust (hold to go faster)', run: steps => panel.adjust(1, steps) },
	select: { does: 'Select', run: () => panel.activate() },
	back: { does: 'Close the menu', run: () => panel.toggle(false) },
	previous: { does: 'Switch tab', run: () => panel.nextTab(-1) },
	next: { does: 'Switch tab', run: () => panel.nextTab(1) },
	previousProfile: { does: 'Switch profile', run: () => nextProfile(-1) },
	nextProfile: { does: 'Switch profile', run: () => nextProfile(1) },
	rightStick: { does: 'Save the profile', run: saveProfile },
	songDetails: { does: 'Reset the highlighted setting', run: resetSetting }, // X. Song details can be shown with the menu closed
	undo: undoAction,
	leftStick: undoAction,
};
const whenHistoryOpen = {
	...always,
	up: { does: 'Move through the songs', run: () => historyPanel.move(-1) },
	down: { does: 'Move through the songs', run: () => historyPanel.move(1) },
	left: { does: 'Older or newer session', run: () => historyPanel.changeSession(-1) },
	right: { does: 'Older or newer session', run: () => historyPanel.changeSession(1) },
	back: { does: 'Close the history', run: toggleHistory },
	leftStick: { does: 'Close the history', run: toggleHistory },
};

// The rest aren't listed in the controller panel, so they don't need descriptions
const whenControllerPanelOpen = {
	...always,
	up: { run: () => controllerPanel.move(-1) },
	down: { run: () => controllerPanel.move(1) },
	select: { run: () => controllerPanel.activate() },
	back: { run: closeControllerPanel },
	previous: { run: () => controllerPanel.nextTab(-1) },
	next: { run: () => controllerPanel.nextTab(1) },
};
const whenDialogOpen = {
	back: { run: () => document.querySelector('#cancelCredentials').click() },
};

const whenConfirming = {
	...whenDialogOpen,
	left: { run: () => confirmDialogue.move(-1) },
	right: { run: () => confirmDialogue.move(1) },
	select: { run: () => confirmDialogue.activate() },
};

// Comes before anything else that's open, but leaves the other buttons working
const whenUpdateOffered = {
	select: { run: () => updates.acceptOffer() },
	back: { run: () => updates.dismiss() },
};

const REPEATABLE = ['up', 'down', 'left', 'right'];
const FAST_AFTER_REPEATS = 15; // Holding a button down speeds up after this many repeats
const FAST_STEPS = 5;
let repeats = 0;

function dialogOpen() {
	return document.querySelector('#blockingDiv') !== null;
}

function anythingOpen() {
	return panel.isOpen || controllerPanel.isOpen || historyPanel.isOpen || dialogOpen();
}

// Which way each key moves the camera while it's held, like the right stick and triggers. The arrows need Shift
const viewKeys = {
	ArrowUp: { y: 1 }, ArrowDown: { y: -1 }, ArrowLeft: { x: -1 }, ArrowRight: { x: 1 },
	'+': { zoom: 1 }, '=': { zoom: 1 }, '-': { zoom: -1 }, _: { zoom: -1 },
};
// The movement for each one held. By event.code, the physical key, as event.key changes if Shift is let go first
const heldViewKeys = new Map();

function keyMovement() {
	const total = { x: 0, y: 0, zoom: 0 };
	heldViewKeys.forEach(({ x = 0, y = 0, zoom = 0 }) => {
		total.x += x;
		total.y += y;
		total.zoom += zoom;
	});
	const pushed = Math.max(Math.hypot(total.x, total.y), 1); // Or diagonals would be faster
	return { x: total.x / pushed, y: total.y / pushed, zoom: Math.sign(total.zoom) };
}

function isMoving({ x, y, zoom }) {
	return x !== 0 || y !== 0 || zoom !== 0;
}

// Runs every frame, with how far the controller's right stick and triggers are pushed. Moves the camera, for visualisers that
// have one, and shows the reset icon while it's been moved
function moveView(controllerMovement, seconds) {
	const { view } = currentVisualiser;
	const usingController = isMoving(controllerMovement);
	const movement = usingController ? controllerMovement : keyMovement();
	if (isMoving(movement)) {
		// How to reset it with whichever is being used
		document.querySelector('#reset-view span').textContent = usingController ? 'RS' : '0';
	}
	const available = view !== null && !anythingOpen();
	if (available) {
		view.move(movement, seconds);
	}
	document.querySelector('#reset-view').classList.toggle('show', available && view.moved);
}

function resetView() {
	currentVisualiser.view?.reset();
}

// Returns whether the action does anything at the moment
function perform(name, isRepeat) {
	const action = (updates.isShowing() && whenUpdateOffered[name])
		|| (confirmDialogue.isOpen() ? whenConfirming : dialogOpen() ? whenDialogOpen : panel.isOpen ? whenOpen : controllerPanel.isOpen ? whenControllerPanelOpen
			: historyPanel.isOpen ? whenHistoryOpen : whenClosed)[name];
	if (!action) {
		return false;
	}
	repeats = isRepeat ? repeats + 1 : 0;
	// Only moving and adjusting in the panel repeat: holding a button shouldn't race through visualisers or save repeatedly
	const repeatable = panel.isOpen ? REPEATABLE.includes(name) && panel.focusedKey !== 'visualiser'
		: (historyPanel.isOpen || controllerPanel.isOpen) && (name === 'up' || name === 'down');
	if (!isRepeat || repeatable) {
		action.run(repeats > FAST_AFTER_REPEATS ? FAST_STEPS : 1);
	}
	return true;
}

const CURSOR_IDLE_MS = 3000;
let cursorTimer;

// Hidden while using the controller or when the mouse is left alone, until it moves
function showCursor(visible) {
	document.documentElement.classList.toggle('cursor-hidden', !visible);
	clearTimeout(cursorTimer);
	if (visible) {
		cursorTimer = setTimeout(() => showCursor(false), CURSOR_IDLE_MS);
	}
}

function keyPressed(event) {
	const typing = event.target.matches('input') && event.key !== 'Escape';
	if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
		event.preventDefault();
		perform('undo', event.repeat);
		return;
	}
	if (typing || event.ctrlKey || event.metaKey || event.altKey) {
		heldViewKeys.clear(); // Macs don't say when a key is let go while Cmd is down
		return;
	}
	const viewKey = viewKeys[event.key];
	const isArrow = event.key.startsWith('Arrow');
	// Shift makes no difference to the arrows when there's no camera to move
	if (viewKey && (!isArrow || (event.shiftKey && currentVisualiser.view !== null && !anythingOpen()))) {
		event.preventDefault();
		heldViewKeys.set(event.code, viewKey);
		return;
	}
	if (perform(keyActions[event.key], event.repeat)) {
		event.preventDefault();
	}
}

function keyReleased(event) {
	heldViewKeys.delete(event.code);
	if (event.key === 'Shift') {
		['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].forEach(code => heldViewKeys.delete(code));
	}
	if (event.target.matches('input') || dialogOpen()) {
		return;
	}
	if (event.key === 's') {
		toggleSongDetails();
	}
	if (event.key.toLowerCase() === 'l') {
		levelMeter.toggle(audioPromise);
	}
	if (event.key.toLowerCase() === 'b') {
		bassMonitor.toggle(() => currentVisualiser);
	}
	if (event.key.toLowerCase() === 'p') {
		performanceBar.toggle(() => currentVisualiser);
	}
	if (event.key.toLowerCase() === 'n') {
		utils.showToast('Volume normalising ' + (normaliser.toggle() ? 'on' : 'off'));
	}
	if (event.shiftKey && event.key === 'S') {
		const blob = new Blob([JSON.stringify(currentVisualiser.profiles)], { type: 'application/json' });
		saveToFile(blob, currentVisualiser.constructor.label + ' profiles', '.json')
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

window.addEventListener('load', () => {
	panel = new Panel(document.querySelector('#panel'));
	historyPanel = new HistoryPanel(document.querySelector('#history'));
	controllerPanel = new ControllerPanel(document.querySelector('#controller'), {
		buttonActions,
		tabs: { 'Menu closed': whenClosed, 'Menu open': whenOpen, 'History open': whenHistoryOpen },
		movements: { 'Menu closed': movementsWhenClosed },
		onBack: closeControllerPanel,
	});
	// Each visualiser brings its own canvas, so this can't be added to the canvas itself
	document.addEventListener('click', event => {
		if (event.target.id === 'myCanvas') {
			if (historyPanel.isOpen) {
				historyPanel.toggle(false);
			} else if (controllerPanel.isOpen) {
				controllerPanel.toggle(false);
			} else {
				panel.toggle();
			}
		}
	});
	document.addEventListener('keydown', keyPressed);
	document.addEventListener('keyup', keyReleased);
	window.addEventListener('blur', () => heldViewKeys.clear()); // Nor when another window is in front
	document.querySelector('#reset-view').addEventListener('click', resetView);
	document.addEventListener('mousemove', event => {
		// Browsers also send this when the page changes under a still mouse
		if (event.movementX !== 0 || event.movementY !== 0) {
			showCursor(true);
		}
	});
	// Browsers only reveal a controller once one of its buttons is pressed
	window.addEventListener('gamepadconnected', () => {
		showCursor(false);
		utils.showToast('Controller connected: press Menu for controls');
	});
	window.addEventListener('gamepaddisconnected', () => showCursor(true));
	showCursor(true); // Starts the idle timer
	applyBrightness();
	applyMiniMenu();
	startVisualiser();
	// After the first visualiser, as it moves that one's camera
	gamepad.start((button, isRepeat) => {
		showCursor(false);
		perform(buttonActions[button], isRepeat);
	}, moveView);
	if (urlOptions.has('song')) {
		showExampleSong();
	}
	musicWatcher.start();
	setInterval(() => {
		if (musicWatcher.playing) {
			sessions.stillPlaying();
		}
	}, 60 * 1000);
	acrCloud.loadCredentials().then(() => {
		panel.refresh(); // The Song tab depends on whether there are any
		startAutoIdentify();
	});
	syncProfiles(() => profileSync.fetchProfiles());
	profileSync.watchForChanges(() => syncProfiles(() => profileSync.fetchProfiles('Profiles synced')));
	updates.start(() => BaseVisualiser.hasUnsavedChanges());
	utils.showToast(acrCloud.limitReachedToday() ? LIMIT_MESSAGE : 'Click or press M for controls');
});
