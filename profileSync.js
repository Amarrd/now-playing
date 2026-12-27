const dataRepo = require('./dataRepo');
const storage = require('./profileStorage');
const BaseVisualiser = require('./visualisers/baseVisualiser');
const visualisers = require('./visualisers');
const utils = require('./utils');

// Shares profiles between devices, through the data repo. Each visualiser has a file there, with only the profiles that
// have been pushed: any others still come from its defaultProfiles.json.
//
// Fetching never replaces a profile that's been saved here but not pushed, or that has unsaved changes.
const LONG_TOAST_MS = 7000;

let busy = false; // One fetch or push at a time
let agreedTo = null; // The conflicts last warned about. Pushing again with the same ones replaces them

const names = visualisers.map(visualiser => visualiser.title);
const pathFor = name => `profiles/${name.toLowerCase().replaceAll(' ', '-')}.json`; // e.g. profiles/flow-field.json

const isDeleted = ({ name, id }) => storage.getSaved(name, id) === storage.DELETED;

// Gets the shared profiles. Returns the sha of each visualiser's file, by name, and any profiles that were deleted here
// but changed on another device. Those come back, as there'd be no way to see the change before deciding
async function fetchShared() {
	const files = await Promise.all(names.map(name => dataRepo.read(pathFor(name))));
	let revived = [];
	BaseVisualiser.changeSharedProfiles(() => {
		names.forEach((name, index) => {
			storage.setShared(name, files[index].content || {});
			// Nothing left to push if the shared one is now the same
			storage.savedIds(name)
				.filter(id => storage.getSaved(name, id) === storage.getShared(name, id))
				.forEach(id => storage.removeSaved(name, id));
		});
		revived = findConflicts().filter(isDeleted);
		revived.forEach(({ name, id }) => storage.removeSaved(name, id));
	});
	return { shas: Object.fromEntries(names.map((name, index) => [name, files[index].sha])), revived };
}

// Saved here, and also pushed by another device since: { name, id, shared }
function findConflicts() {
	return names.flatMap(name => storage.savedIds(name)
		.filter(id => isConflict(name, id))
		.map(id => ({ name, id, shared: storage.getShared(name, id) })));
}

function isConflict(name, id) {
	const shared = storage.getShared(name, id);
	return shared !== null && shared !== storage.getBase(name, id);
}

// Whether the copy saved here is being used in place of a different shared one, or hasn't been shared yet, for marking it
// in the panel. Never without a token, as there's nothing to compare
function isUnpushed(name, id) {
	const saved = storage.getSaved(name, id);
	return dataRepo.hasToken() && saved !== null && saved !== storage.getShared(name, id);
}

// e.g. "Circles 2, Flock 1"
function list(profiles) {
	return profiles.map(({ name, id }) => {
		const { defaultProfiles, label } = visualisers.find(visualiser => visualiser.title === name);
		const number = storage.profileIds(name, defaultProfiles.length).indexOf(id) + 1;
		return number > 0 ? `${label} ${number}` : `${label} (deleted)`;
	}).join(', ');
}

async function pushFile(name, sha) {
	const pushed = storage.savedIds(name).map(id => ({ name, id, profile: storage.getSaved(name, id) }));
	if (pushed.length === 0) {
		return [];
	}
	// Starts from everything already in the file, which may have profiles this version of the app doesn't
	const content = storage.allShared(name);
	pushed.forEach(({ id, profile }) => {
		content[id] = JSON.parse(profile);
	});
	await dataRepo.write(pathFor(name), content, sha, `Update ${list(pushed)}`);
	storage.setShared(name, content);
	pushed.forEach(({ id, profile }) => {
		if (storage.getSaved(name, id) === profile) {
			storage.removeSaved(name, id);
		} else if (storage.getSaved(name, id) !== null) {
			storage.setBase(name, id, profile); // Saved again while this was pushing
		}
	});
	return pushed;
}

function describeRevived(revived) {
	return `Not deleted, as another device has changed it: ${list(revived)}`;
}

function explain(error) {
	console.error('Could not sync profiles:', error);
	if (error.reason === dataRepo.BAD_TOKEN) {
		dataRepo.forgetToken();
		return 'GitHub token not accepted. Check it was pasted in full, or it may have expired. Enter it in the General tab';
	}
	if (error.reason === dataRepo.NO_ACCESS) {
		return 'The GitHub token needs Contents read and write access to now-playing-data';
	}
	if (error.reason === dataRepo.CHANGED) {
		return 'Another device pushed profiles at the same moment: try again';
	}
	return 'Could not reach GitHub';
}

// Runs one fetch or push, and shows the message it returns, if any. Returns whether it worked
async function run(task) {
	if (busy) {
		utils.showToast('Still syncing profiles');
		return false;
	}
	busy = true;
	try {
		const message = await task();
		if (message) {
			utils.showToast(message, LONG_TOAST_MS);
		}
		return true;
	} catch (error) {
		utils.showToast(explain(error), LONG_TOAST_MS);
		return false;
	} finally {
		busy = false;
	}
}

// Quiet about conflicts, as they're marked in the panel and Push asks about them. Shows allFine if there's nothing else to say. Does nothing without a token
async function fetchProfiles(allFine) {
	if (!dataRepo.hasToken()) {
		return false;
	}
	return run(async () => {
		const { revived } = await fetchShared();
		const conflicts = findConflicts();
		console.log('Fetched the shared profiles' + (conflicts.length > 0 ? `. Also changed here: ${list(conflicts)}` : ''));
		return revived.length > 0 ? describeRevived(revived) : allFine;
	});
}

// Pushes every saved profile, for all the visualisers. Asks for a second press before replacing another device's changes
async function pushProfiles() {
	return run(async () => {
		const { shas, revived } = await fetchShared();
		const conflicts = findConflicts();
		const toAgree = JSON.stringify(conflicts);
		if (conflicts.length > 0 && toAgree !== agreedTo) {
			agreedTo = toAgree;
			return `Also changed on another device: ${list(conflicts)}. Push again to replace, or Reset to use theirs`;
		}
		agreedTo = null;
		const pushed = [];
		for (const name of names) {
			pushed.push(...await pushFile(name, shas[name])); // One by one, as GitHub can refuse commits made at the same time
		}
		if (revived.length > 0) {
			return describeRevived(revived);
		}
		if (pushed.length === 0) {
			return BaseVisualiser.hasUnsavedChanges() ? 'Nothing to push: save the profile first' : 'Nothing to push';
		}
		console.log(`Pushed ${list(pushed)}`);
		return BaseVisualiser.hasUnsavedChanges() ? 'Profiles pushed, but not your unsaved changes' : 'Profiles pushed';
	});
}

// Checks the token by fetching with it. onConnected is called if that works
function createTokenDialogue(onConnected) {
	const add = (parent, tag, properties) => {
		const element = Object.assign(document.createElement(tag), properties);
		parent.appendChild(element);
		return element;
	};
	// The same ids as the ACRCloud dialogue, so Escape and B close this one too
	const blockingDiv = add(document.body, 'div', { id: 'blockingDiv', className: 'blockingDiv' });
	const prompt = add(document.body, 'div', { id: 'credentialsPrompt', className: 'credentialsPrompt tokenPrompt' });
	add(prompt, 'h4', { textContent: 'Enter GitHub token' });
	add(prompt, 'p', { textContent: 'Fine-grained, for now-playing-data only, with Contents read and write' });
	const input = add(prompt, 'input', { type: 'password', placeholder: 'github_pat_...', autocomplete: 'off' });
	const buttons = add(prompt, 'div', { className: 'credentialsButtons' });
	const close = () => {
		prompt.remove();
		blockingDiv.remove();
	};
	const submit = async () => {
		const token = input.value.trim();
		if (!token || busy) {
			return;
		}
		dataRepo.setToken(token);
		if (await fetchProfiles('Connected: profiles are now shared')) {
			close();
			onConnected();
		} else {
			dataRepo.forgetToken();
		}
	};
	add(buttons, 'button', { type: 'button', textContent: 'Submit' }).addEventListener('click', submit);
	add(buttons, 'button', { type: 'button', textContent: 'Cancel', id: 'cancelCredentials' }).addEventListener('click', close);
	input.addEventListener('keydown', event => {
		if (event.key === 'Enter') {
			submit();
		}
	});
	input.focus();
}

module.exports = { isConnected: dataRepo.hasToken, isUnpushed, fetchProfiles, pushProfiles, createTokenDialogue };
