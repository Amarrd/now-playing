const options = require('./acrConfig.json');

const clearLocal = false;

function credentialsRequired() {
	if (clearLocal) {
		localStorage.removeItem('accessKey');
		localStorage.removeItem('accessSecret');
		return true;
	}

	let accessKey = localStorage.getItem('accessKey');
	let accessSecret = localStorage.getItem('accessSecret');

	return !accessKey || !accessSecret;
}

function createCredentialsDialogue() {
	let prompt = document.createElement('div');
	let keyInput = document.createElement('input');
	let secretInput = document.createElement('input');
	let buttons = document.createElement('div');
	let submit = document.createElement('button');
	let cancel = document.createElement('button');
	let blockingDiv = document.createElement('div');
	let title = document.createElement('h4');
	const colour = document.querySelector('#controls').style.color;

	blockingDiv.id = 'blockingDiv';
	blockingDiv.className = 'blockingDiv';
	document.body.appendChild(blockingDiv);

	prompt.className = 'credentialsPrompt';
	prompt.id = 'credentialsPrompt';
	prompt.style.color = colour;
	prompt.style.opacity = 1
	title.innerHTML = 'Enter ACRCloud Credentials';
	title.style.textAlign = 'center';
	keyInput.id = 'keyInput';
	keyInput.placeholder = 'Access Key';
	keyInput.style.color = colour;
	secretInput.id = 'secretInput';
	secretInput.placeholder = 'Access Secret';
	secretInput.style.color = colour;
	buttons.className = 'credentialsButtons'
	submit.innerHTML = 'Submit';
	submit.id = 'submitCredentials';
	submit.style.color = colour;
	submit.setAttribute('onclick', 'myBundle.submitCredentials()');
	cancel.innerHTML = 'Cancel';
	cancel.id = 'cancelCredentials';
	cancel.style.color = colour;
	cancel.setAttribute('onclick', 'myBundle.cancelCredentials()');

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

function submitCredentials() {
	let accessKey = document.querySelector('#keyInput').value;
	let accessSecret = document.querySelector('#secretInput').value;
	localStorage.setItem('accessKey', accessKey);
	localStorage.setItem('accessSecret', accessSecret);
	const audio = new Audio("test.wav")

	identify(audio, function (body, err) {
		let colour = document.querySelector('#current-song').style.color;
		if (err) {
			console.log("Error:")
			console.log(err);
			localStorage.removeItem('accessKey', accessKey);
			localStorage.removeItem('accessSecret', accessSecret);
			addSnackbar('Error checking credentials', colour);
			return;
		}
		console.log(body);
		// 3001: invalid access key, 3014: invalid signature (wrong secret)
		if ([3001, 3014].includes(JSON.parse(body).status.code)) {
			localStorage.removeItem('accessKey', accessKey);
			localStorage.removeItem('accessSecret', accessSecret);
			addSnackbar('Invalid credentials', colour);
		} else {
			document.body.removeChild(document.querySelector('#credentialsPrompt'));
			document.body.removeChild(document.querySelector('#blockingDiv'));
			document.querySelector('#autoToggle').style.display = 'inline';
			document.querySelector('#autoToggleLabel').style.display = 'inline';
			document.querySelector('#updateButton').innerHTML = 'identify song';
			addSnackbar('Credentials saved', colour);
		}

	});
}

async function identify(data, cb) {
	try {
		const accessKey = localStorage.getItem('accessKey');
		const accessSecret = localStorage.getItem('accessSecret');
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

function addSnackbar(text, colour) {
	var snackbar = document.getElementById("snackbar");
	snackbar.innerHTML = text;
	snackbar.style.color = colour;
	snackbar.className = "show";
	setTimeout(function () { snackbar.className = snackbar.className.replace("show", ""); }, 3000);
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

module.exports = { identify, credentialsRequired, cancelCredentials, createCredentialsDialogue, submitCredentials }