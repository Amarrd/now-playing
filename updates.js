// Shows offers at the top of the screen, such as to refresh or sync.
//
// Notices when a newer version of the site has been deployed, and offers to refresh.
// The deploy writes its commit id into index.html (data-version) and version.txt (see .github/workflows/deploy.yml).

const CHECK_EVERY_MS = 60 * 1000;
const VERSION = 'version';

let showing = null; // The offer on screen: { name, prompt, accept, textTimer }
let offered = null; // The last version offered, so dismissing it stops it coming back

function runningVersion() {
	return document.documentElement.dataset.version;
}

async function check(hasUnsavedChanges) {
	try {
		// no-store, because the browser would otherwise keep the old answer for 10 minutes
		const response = await fetch('version.txt', { cache: 'no-store' });
		const latest = (await response.text()).trim();
		if (response.ok && latest !== runningVersion() && latest !== offered) {
			offered = latest;
			offer(VERSION, () => 'New version ready, refresh?' + (hasUnsavedChanges() ? ' Unsaved changes will be lost' : ''), () => location.reload());
		}
	} catch (error) {
		console.warn('Could not check for a new version:', error); // Probably offline: try again next time
	}
}

// Shows a question at the top of the screen. getText is called again while it's showing, so it can change.
// name says what it's about: a new version replaces any other, as refreshing fetches the profiles too.
// Returns false if it can't be shown because of that
function offer(name, getText, accept) {
	if (showing?.name === VERSION && name !== VERSION) {
		return false;
	}
	dismiss();
	const prompt = document.createElement('div');
	prompt.className = 'updatePrompt';
	prompt.addEventListener('click', acceptOffer); // A and B, or Enter and Escape, are handled in script.js
	document.getElementById('messages').appendChild(prompt);

	const updateText = () => {
		prompt.textContent = getText();
	};
	updateText();
	showing = { name, prompt, accept, textTimer: setInterval(updateText, 500) };
	return true;
}

function isShowing() {
	return showing !== null;
}

function acceptOffer() {
	const { accept } = showing;
	dismiss();
	accept();
}

function dismiss() {
	clearInterval(showing?.textTimer);
	showing?.prompt.remove();
	showing = null;
}

// Takes an offer back if it's no longer needed
function withdraw(name) {
	if (showing?.name === name) {
		dismiss();
	}
}

// hasUnsavedChanges: a function, called while the prompt is showing
function start(hasUnsavedChanges) {
	if (runningVersion() === 'dev') {
		return; // Not deployed: the dev server reloads by itself
	}
	setInterval(() => check(hasUnsavedChanges), CHECK_EVERY_MS);
}

module.exports = { start, offer, isShowing, acceptOffer, dismiss, withdraw };
