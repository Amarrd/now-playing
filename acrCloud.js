const options = require('./acrConfig.json');
const utils = require('./utils');

const clearLocal = false;
const NOT_FOUND = 1001; // Status code when the lookup worked, but nothing matched
const LIMIT_REACHED = 3003; // Status code when the account has used up its lookups

let fileCredentials = null; // From environment.json, if there is one

// For development: reads the credentials from environment.json, which git ignores, so they don't have to be typed in.
// Fetched while running rather than with require, which would copy them into bundle.js and fail to build without the file
async function loadCredentials() {
	if (!['127.0.0.1', 'localhost'].includes(location.hostname)) {
		return; // The live site doesn't have the file
	}
	try {
		const response = await fetch('environment.json', { cache: 'no-store' });
		if (!response.ok) {
			return; // No file, so they're entered in the app as usual
		}
		const { accessKey, accessSecret } = await response.json();
		if (accessKey && accessSecret) {
			fileCredentials = { accessKey, accessSecret };
			console.log('Using the ACRCloud credentials in environment.json');
		}
	} catch (error) {
		console.warn('Could not read environment.json:', error);
	}
}

// The file's come before any entered in the app
function getCredentials() {
	return fileCredentials || {
		accessKey: localStorage.getItem('accessKey'),
		accessSecret: localStorage.getItem('accessSecret'),
	};
}

function credentialsRequired() {
	if (clearLocal) {
		localStorage.removeItem('accessKey');
		localStorage.removeItem('accessSecret');
		return true;
	}

	const { accessKey, accessSecret } = getCredentials();
	return !accessKey || !accessSecret;
}

// onSaved is called once the credentials have been checked and stored
function createCredentialsDialogue(onSaved) {
	let prompt = document.createElement('div');
	let keyInput = document.createElement('input');
	let secretInput = document.createElement('input');
	let buttons = document.createElement('div');
	let submit = document.createElement('button');
	let cancel = document.createElement('button');
	let blockingDiv = document.createElement('div');
	let title = document.createElement('h4');

	blockingDiv.id = 'blockingDiv';
	blockingDiv.className = 'blockingDiv';
	document.body.appendChild(blockingDiv);

	prompt.className = 'credentialsPrompt';
	prompt.id = 'credentialsPrompt';
	prompt.style.opacity = 1
	title.innerHTML = 'Enter ACRCloud Credentials';
	title.style.textAlign = 'center';
	keyInput.id = 'keyInput';
	keyInput.placeholder = 'Access Key';
	secretInput.id = 'secretInput';
	secretInput.placeholder = 'Access Secret';
	buttons.className = 'credentialsButtons'
	submit.innerHTML = 'Submit';
	submit.id = 'submitCredentials';
	submit.addEventListener('click', () => submitCredentials(onSaved));
	cancel.innerHTML = 'Cancel';
	cancel.id = 'cancelCredentials';
	cancel.addEventListener('click', () => cancelCredentials());

	buttons.appendChild(submit);
	buttons.appendChild(cancel);
	prompt.appendChild(title);
	prompt.appendChild(document.createElement('br'));
	prompt.appendChild(keyInput);
	prompt.appendChild(secretInput);
	prompt.appendChild(buttons);
	document.body.appendChild(prompt);

	let height = (window.innerHeight - prompt.offsetHeight) / 2;
	let width = (window.innerWidth - prompt.offsetWidth) / 2;
	prompt.style.top = height + 'px';
	prompt.style.left = width + 'px';
	return;
}

function submitCredentials(onSaved) {
	let accessKey = document.querySelector('#keyInput').value;
	let accessSecret = document.querySelector('#secretInput').value;
	localStorage.setItem('accessKey', accessKey);
	localStorage.setItem('accessSecret', accessSecret);
	const audio = new Audio("test.wav")

	identify(audio, function (body, err) {
		if (err) {
			console.error('Error checking credentials:', err);
			localStorage.removeItem('accessKey', accessKey);
			localStorage.removeItem('accessSecret', accessSecret);
			utils.showToast('Error checking credentials');
			return;
		}
		console.log('Credentials check response:', body);
		// 3001: invalid access key, 3014: invalid signature (wrong secret)
		if ([3001, 3014].includes(JSON.parse(body).status.code)) {
			localStorage.removeItem('accessKey', accessKey);
			localStorage.removeItem('accessSecret', accessSecret);
			utils.showToast('Invalid credentials');
		} else {
			document.body.removeChild(document.querySelector('#credentialsPrompt'));
			document.body.removeChild(document.querySelector('#blockingDiv'));
			onSaved();
			utils.showToast('Credentials saved');
		}

	});
}

// The allowance seems to be daily. When it resets isn't documented, so this goes by the date in UTC, which ACRCloud's timestamps use
function today() {
	return new Date().toISOString().slice(0, 10);
}

// Saved, so that reopening the app doesn't forget it
function rememberLimitReached() {
	localStorage.setItem('lookupLimitReached', today());
}

function forgetLimitReached() {
	localStorage.removeItem('lookupLimitReached');
}

function limitReachedToday() {
	return localStorage.getItem('lookupLimitReached') === today();
}

async function identify(data, cb) {
	try {
		const { accessKey, accessSecret } = getCredentials();
		const timestamp = new Date().getTime() / 1000;

		const stringToSign = buildStringToSign('POST',
			options.endpoint,
			accessKey,
			options.data_type,
			options.signature_version,
			timestamp);

		const signature = await sign(stringToSign, accessSecret);

		const form = new FormData();
		form.append('sample', data);
		form.append('sample_bytes', data.length);
		form.append('access_key', accessKey);
		form.append('data_type', options.data_type);
		form.append('signature_version', options.signature_version);
		form.append('signature', signature);
		form.append('timestamp', timestamp);

		const res = await fetch("https://" + options.host + options.endpoint, { method: 'POST', body: form });
		cb(await res.text(), null);
	} catch (err) {
		cb(null, err);
	}
}

function cancelCredentials() {
	document.body.removeChild(document.querySelector('#credentialsPrompt'));
	document.body.removeChild(document.querySelector('#blockingDiv'));
}

function buildStringToSign(method, uri, accessKey, dataType, signatureVersion, timestamp) {
	return [method, uri, accessKey, dataType, signatureVersion, timestamp].join('\n');
}

// HMAC-SHA1 of signString, base64 encoded, using the browser's Web Crypto API.
async function sign(signString, accessSecret) {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey('raw', encoder.encode(accessSecret),
		{ name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
	const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(signString));
	return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

// The full reply, then the useful parts of it: a row for each match, best first
function logResponse(body) {
	const response = JSON.parse(body);
	console.log('ACRCloud full response:', response);
	const matches = response.metadata?.music || [];
	if (matches.length === 0) {
		console.log(`ACRCloud found nothing: ${response.status.msg} (${response.status.code})`);
		return;
	}
	console.log('ACRCloud found:');
	console.table(matches.map(match => ({
		title: match.title,
		artist: match.artists?.map(artist => artist.name).join(', '),
		album: match.album?.name,
		'Spotify album': match.external_metadata?.spotify?.album?.name,
		'Deezer album': match.external_metadata?.deezer?.album?.name,
		released: match.release_date,
		isrc: match.external_ids?.isrc,
		score: match.score,
	})));
}

module.exports = { logResponse, LIMIT_REACHED, NOT_FOUND, rememberLimitReached, forgetLimitReached, limitReachedToday, identify, loadCredentials, credentialsRequired, createCredentialsDialogue }