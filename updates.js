// Notices when a newer version of the site has been deployed, and offers to refresh.
// The deploy writes its commit id into index.html (data-version) and version.txt (see .github/workflows/deploy.yml).

const CHECK_EVERY_MS = 60 * 1000;

let prompt = null; // Set while it's showing
let warningTimer;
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
			show(hasUnsavedChanges);
		}
	} catch (error) {
		console.warn('Could not check for a new version:', error); // Probably offline: try again next time
	}
}

function addButton(text, onClick) {
	const button = document.createElement('button');
	button.type = 'button';
	button.tabIndex = -1;
	button.textContent = text;
	button.addEventListener('click', onClick);
	prompt.querySelector('.updatePrompt-buttons').appendChild(button);
}

function show(hasUnsavedChanges) {
	dismiss(); // In case an earlier version is still being offered
	prompt = document.createElement('div');
	prompt.className = 'updatePrompt';
	prompt.innerHTML = `
		<div class="updatePrompt-title">New version ready</div>
		<div class="updatePrompt-warning">Unsaved changes to your profiles will be lost</div>
		<div class="updatePrompt-buttons"></div>`;
	addButton('Refresh (A)', refresh);
	addButton('Dismiss (B)', dismiss);
	// Keeps the browser's focus off the buttons, or Enter would press them as well
	prompt.addEventListener('mousedown', event => event.preventDefault());
	document.body.appendChild(prompt);

	// Kept up to date, as changes can be made or saved while it's showing
	const warning = prompt.querySelector('.updatePrompt-warning');
	const updateWarning = () => { warning.hidden = !hasUnsavedChanges(); };
	updateWarning();
	warningTimer = setInterval(updateWarning, 500);
}

function isShowing() {
	return prompt !== null;
}

function refresh() {
	location.reload();
}

function dismiss() {
	clearInterval(warningTimer);
	prompt?.remove();
	prompt = null;
}

// hasUnsavedChanges: a function, called while the prompt is showing
function start(hasUnsavedChanges) {
	if (runningVersion() === 'dev') {
		return; // Not deployed: the dev server reloads by itself
	}
	setInterval(() => check(hasUnsavedChanges), CHECK_EVERY_MS);
}

module.exports = { start, isShowing, refresh, dismiss };
