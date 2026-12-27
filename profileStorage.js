// Where profiles are kept in this browser. Each one is made of up to three layers, and the last one that has it wins:
//   1. defaultProfiles.json, which comes with the app
//   2. shared: a copy of what was last fetched from the data repo (see profileSync.js)
//   3. saved: saved in this browser, and not pushed yet
//
// Next to each saved profile is its base: the shared one it was made from. If the shared one is no longer the same,
// another device has pushed a change since. Everything here is JSON text, so profiles can be compared with ===.
//
// Profiles are known by id. Those in defaultProfiles.json are 1, 2, 3 and so on, and copies get the time they were made.
// Deleting one stores null in its place, or its default would come back and other devices wouldn't know it had gone.
const SHARED_KEY = 'sharedProfiles';

const shared = JSON.parse(localStorage.getItem(SHARED_KEY)) || {}; // { 'Flow Field': { 1: {...}, 3: null } }, by id
const DELETED = 'null'; // As JSON text
const olderBases = {}; // For profiles being edited when a new shared one arrived. Only matters until they're saved

const savedKey = (name, id) => `${name}_profile_${id}`;
const baseKey = (name, id) => `${name}_profileBase_${id}`;

// null if there isn't one, like the rest of these. That's not the same as DELETED, which is text
function getShared(name, id) {
	const profile = shared[name]?.[id];
	return profile === undefined ? null : JSON.stringify(profile);
}

// Every shared profile of a visualiser, by id. A copy, so it can be changed
function allShared(name) {
	return structuredClone(shared[name] || {});
}

function setShared(name, profiles) {
	shared[name] = profiles;
	localStorage.setItem(SHARED_KEY, JSON.stringify(shared));
}

function getSaved(name, id) {
	return localStorage.getItem(savedKey(name, id));
}

function getBase(name, id) {
	return localStorage.getItem(baseKey(name, id));
}

function setBase(name, id, base) {
	if (base === null) {
		localStorage.removeItem(baseKey(name, id)); // setItem would store the text "null"
	} else {
		localStorage.setItem(baseKey(name, id), base);
	}
}

function save(name, id, profile) {
	// Saving again before pushing is still based on the same shared one
	if (getSaved(name, id) === null) {
		const key = baseKey(name, id);
		// Not ??, as an older base of null means there wasn't a shared one then
		setBase(name, id, key in olderBases ? olderBases[key] : getShared(name, id));
	}
	delete olderBases[baseKey(name, id)];
	localStorage.setItem(savedKey(name, id), profile);
}

function removeSaved(name, id) {
	localStorage.removeItem(savedKey(name, id));
	localStorage.removeItem(baseKey(name, id));
	delete olderBases[baseKey(name, id)];
}

// Call for a profile with unsaved changes, before replacing the shared one it came from
function keepBase(name, id) {
	const key = baseKey(name, id);
	if (!(key in olderBases)) {
		olderBases[key] = getShared(name, id);
	}
}

// Only a profile that would otherwise still be there needs the null, not a copy that was never pushed
function markDeleted(name, id, defaultCount) {
	if (id <= defaultCount || getShared(name, id) !== null) {
		save(name, id, DELETED);
	} else {
		removeSaved(name, id);
	}
}

// Every profile that hasn't been deleted, in the order they're shown
function profileIds(name, defaultCount) {
	const defaults = Array.from({ length: defaultCount }, (_, index) => index + 1);
	const ids = [...new Set([...defaults, ...Object.keys(shared[name] || {}).map(Number), ...savedIds(name)])]
		.filter(id => (getSaved(name, id) ?? getShared(name, id)) !== DELETED)
		.sort((a, b) => a - b);
	// Two devices could each delete what the other kept. There has to be something to show, so the first default comes back
	return ids.length > 0 ? ids : [1];
}

// The ids of the profiles waiting to be pushed, including deleted ones
function savedIds(name) {
	const prefix = savedKey(name, '');
	return Object.keys(localStorage)
		.filter(key => key.startsWith(prefix))
		.map(key => Number(key.slice(prefix.length)))
		.sort((a, b) => a - b);
}

module.exports = { DELETED, markDeleted, profileIds, getShared, allShared, setShared, getSaved, getBase, setBase, save, removeSaved, keepBase, savedIds };
