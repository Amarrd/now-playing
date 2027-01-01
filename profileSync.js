const dataRepo = require('./dataRepo');
const storage = require('./profileStorage');
const BaseVisualiser = require('./visualisers/baseVisualiser');
const visualisers = require('./visualisers');
const utils = require('./utils');
const updates = require('./updates');

// Shares profiles between devices, through the data repo. Each visualiser has a file there, with only the profiles that
// have been pushed: any others still come from its defaultProfiles.json.
//
// Fetching never replaces a profile that's been saved here but not pushed, or that has unsaved changes.
const LONG_TOAST_MS = 7000;
const CHECK_EVERY_MS = 60 * 1000;

let busy = false; // One fetch or push at a time
let agreedTo = null; // The conflicts last warned about. Pushing again with the same ones replaces them
let fetched = {}; // The sha of each visualiser's file when it was last fetched or pushed, by name. null if there wasn't one
let offered = null; // The files last offered, so dismissing it stops it coming back until there's another change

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
	fetched = Object.fromEntries(names.map((name, index) => [name, files[index].sha]));
	updates.withdraw('profiles'); // Nothing newer to offer now
	return { shas: fetched, revived };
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

// Commits what's saved here for one profile, which is null if it was deleted. Returns false if there's nothing to push
async function pushSaved(name, id, sha) {
	const profile = storage.getSaved(name, id);
	if (profile === null) {
		return false;
	}
	// Starts from everything already in the file, which may have profiles this version of the app doesn't
	const content = { ...storage.allShared(name), [id]: JSON.parse(profile) };
	const description = list([{ name, id }]);
	fetched[name] = await dataRepo.write(pathFor(name), content, sha, `Update ${description}`);
	console.log(`Pushed ${description}`);
	storage.setShared(name, content);
	if (storage.getSaved(name, id) === profile) {
		storage.removeSaved(name, id);
	} else if (storage.getSaved(name, id) !== null) {
		storage.setBase(name, id, profile); // Saved again while this was pushing
	}
	return true;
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

// Runs one fetch or push, and shows the message it returns, if any. Returns whether it worked.
// ifFailed is added to the end of the message when it doesn't
async function run(task, ifFailed = '') {
	if (busy) {
		utils.showToast('Still syncing profiles' + ifFailed);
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
		utils.showToast(explain(error) + ifFailed, LONG_TOAST_MS);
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

// Pushes the selected profile. Asks for a second press before replacing another device's changes
async function pushProfile(profileList) {
	const { name, id } = profileList; // The one selected now, even if another is picked while this is running
	return run(async () => {
		const { shas, revived } = await fetchShared();
		const conflicts = findConflicts().filter(conflict => conflict.name === name && conflict.id === id);
		const toAgree = JSON.stringify(conflicts);
		if (conflicts.length > 0 && toAgree !== agreedTo) {
			agreedTo = toAgree;
			return `Also changed on another device: ${list(conflicts)}. Push again to replace, or Reset to use theirs`;
		}
		agreedTo = null;
		const pushed = await pushSaved(name, id, shas[name]);
		if (revived.length > 0) {
			return describeRevived(revived);
		}
		const isUnsaved = profileList.changedIds().includes(id);
		if (!pushed) {
			return isUnsaved ? 'Nothing to push: save the profile first' : 'Nothing to push';
		}
		return `Profile ${profileList.ids.indexOf(id) + 1} pushed${isUnsaved ? ', but not your unsaved changes' : ''}`;
	});
}

// Whether other devices would still have this profile if it was only deleted here
function isOnOtherDevices({ name, id, defaultProfiles }) {
	const shared = storage.getShared(name, id);
	return dataRepo.hasToken() && (shared === null ? id <= defaultProfiles.length : shared !== storage.DELETED);
}

// Pushes a delete that's already been made here. number is what the profile was shown as. Returns whether it worked
async function pushDelete(name, id, number) {
	return run(async () => {
		const { shas, revived } = await fetchShared();
		await pushSaved(name, id, shas[name]);
		return revived.length > 0 ? describeRevived(revived) : `Profile ${number} deleted and pushed. Undo brings it back`;
	}, `. Profile ${number} wasn't deleted`);
}

// Offers to sync if another device has pushed since the last fetch. sync is the function to call if that's accepted
async function checkForChanges(sync) {
	if (!dataRepo.hasToken() || busy) {
		return;
	}
	const before = JSON.stringify(fetched);
	try {
		const shas = await dataRepo.shasIn('profiles');
		if (busy || JSON.stringify(fetched) !== before) {
			return; // Something was fetched or pushed while this was waiting, so its answer could be out of date
		}
		const latest = JSON.stringify(names.map(name => shas[pathFor(name)] ?? null));
		const current = JSON.stringify(names.map(name => fetched[name] ?? null));
		if (latest !== current && latest !== offered && updates.offer('profiles', () => 'Profiles changed on another device, sync?', sync)) {
			offered = latest;
		}
	} catch (error) {
		console.warn('Could not check for changed profiles:', error); // Probably offline: try again next time
	}
}

function watchForChanges(sync) {
	setInterval(() => checkForChanges(sync), CHECK_EVERY_MS);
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

module.exports = { isConnected: dataRepo.hasToken, isUnpushed, isOnOtherDevices, fetchProfiles, pushProfile, pushDelete, watchForChanges, createTokenDialogue };
