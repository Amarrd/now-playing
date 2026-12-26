// Where profiles are kept in this browser. Each one is made of up to three layers, and the last one that has it wins:
//   1. defaultProfiles.json, which comes with the app
//   2. shared: a copy of what was last fetched from the data repo (see profileSync.js)
//   3. saved: saved in this browser, and not sent yet
//
// Next to each saved profile is its base: the shared one it was made from. If the shared one is no longer the same,
// another device has sent a change since. Everything here is JSON text, so profiles can be compared with ===.
const SHARED_KEY = 'sharedProfiles';

const shared = JSON.parse(localStorage.getItem(SHARED_KEY)) || {}; // { 'Flow Field': { 1: {...}, 3: {...} } }, numbered from 1
const olderBases = {}; // For profiles being edited when a new shared one arrived. Only matters until they're saved

const savedKey = (name, number) => `${name}_profile_${number}`;
const baseKey = (name, number) => `${name}_profileBase_${number}`;

// null if there isn't one, like the rest of these
function getShared(name, number) {
	const profile = shared[name]?.[number];
	return profile ? JSON.stringify(profile) : null;
}

// Every shared profile of a visualiser, by number. A copy, so it can be changed
function allShared(name) {
	return structuredClone(shared[name] || {});
}

function setShared(name, profiles) {
	shared[name] = profiles;
	localStorage.setItem(SHARED_KEY, JSON.stringify(shared));
}

function getSaved(name, number) {
	return localStorage.getItem(savedKey(name, number));
}

function getBase(name, number) {
	return localStorage.getItem(baseKey(name, number));
}

function setBase(name, number, base) {
	if (base === null) {
		localStorage.removeItem(baseKey(name, number)); // setItem would store the text "null"
	} else {
		localStorage.setItem(baseKey(name, number), base);
	}
}

function save(name, number, profile) {
	// Saving again before sending is still based on the same shared one
	if (getSaved(name, number) === null) {
		const key = baseKey(name, number);
		// Not ??, as an older base of null means there wasn't a shared one then
		setBase(name, number, key in olderBases ? olderBases[key] : getShared(name, number));
	}
	delete olderBases[baseKey(name, number)];
	localStorage.setItem(savedKey(name, number), profile);
}

function removeSaved(name, number) {
	localStorage.removeItem(savedKey(name, number));
	localStorage.removeItem(baseKey(name, number));
	delete olderBases[baseKey(name, number)];
}

// Call for a profile with unsaved changes, before replacing the shared one it came from
function keepBase(name, number) {
	const key = baseKey(name, number);
	if (!(key in olderBases)) {
		olderBases[key] = getShared(name, number);
	}
}

// The numbers of the profiles waiting to be sent
function savedNumbers(name) {
	const prefix = savedKey(name, '');
	return Object.keys(localStorage)
		.filter(key => key.startsWith(prefix))
		.map(key => Number(key.slice(prefix.length)))
		.sort((a, b) => a - b);
}

module.exports = { getShared, allShared, setShared, getSaved, getBase, setBase, save, removeSaved, keepBase, savedNumbers };
