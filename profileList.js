const storage = require('./profileStorage');

const SAME_CHANGE_MS = 1000; // Changes to one setting closer together than this are undone as one, e.g. dragging a slider
const MOST_UNDO_STEPS = 50;
const RESET = 'reset';
const DELETE = 'delete';

// Profiles used to be saved with numbers as text, which breaks addition: 5 + "5" is "55"
function textToNumbers(profile) {
	for (const [key, value] of Object.entries(profile)) {
		if (typeof value === 'string' && value.trim() !== '' && !isNaN(value)) {
			profile[key] = Number(value);
		}
	}
	return profile;
}

// One visualiser's profiles, including unsaved changes, and which one is showing.
//
// Each profile has an id that never changes. The number shown is only its position, so it can go down when another is
// deleted. ids, profiles and undoSteps are in the same order.
class ProfileList {
	// settingDefaults fills in any settings a profile doesn't have
	constructor(name, defaultProfiles, settingDefaults) {
		this.name = name;
		this.defaultProfiles = defaultProfiles;
		this.settingDefaults = settingDefaults;
		this.ids = this.storedIds();
		this.profiles = this.ids.map(id => this.load(id));
		this.undoSteps = this.ids.map(() => []); // Oldest first
		this.lastDeleted = null; // For undo. Forgotten at the next change
		this.index = Number(localStorage.getItem(`${name}-profileIndex`)) || 0;
		if (!this.profiles[this.index]) {
			this.index = 0; // The one showing last time has been removed
		}
	}

	get id() {
		return this.ids[this.index];
	}

	get current() {
		return this.profiles[this.index];
	}

	// Indexed from 0 in code, but shown and logged numbered from 1
	get number() {
		return this.index + 1;
	}

	select(index) {
		this.index = index;
		localStorage.setItem(`${this.name}-profileIndex`, index);
	}

	storedIds() {
		return storage.profileIds(this.name, this.defaultProfiles.length);
	}

	// As it would be if the page was opened again
	load(id) {
		return this.fillIn(id, storage.getSaved(this.name, id) ?? storage.getShared(this.name, id));
	}

	// stored: JSON text, or null for just the defaults
	fillIn(id, stored) {
		return { ...this.settingDefaults, ...structuredClone(this.defaultProfiles[id - 1]), ...textToNumbers(JSON.parse(stored) || {}) };
	}

	// Whether the current profile has a different value from the shared one, or from the default if it's never been pushed.
	// Includes unsaved changes. Never for a copy that hasn't been pushed, as there's nothing to compare it with
	differsFromShared(key) {
		const shared = storage.getShared(this.name, this.id);
		if (shared === storage.DELETED || (shared === null && !this.defaultProfiles[this.id - 1])) {
			return false;
		}
		return JSON.stringify(this.current[key]) !== JSON.stringify(this.fillIn(this.id, shared)[key]);
	}

	// Whether the current profile's value has been changed since it was saved
	isUnsaved(key) {
		return JSON.stringify(this.current[key]) !== JSON.stringify(this.load(this.id)[key]);
	}

	// Puts one value back to how it was last saved. Call rememberForUndo first
	putBack(key) {
		this.current[key] = this.load(this.id)[key];
	}

	hasUnsaved(index) {
		return JSON.stringify(this.profiles[index]) !== JSON.stringify(this.load(this.ids[index]));
	}

	// The ids of those with unsaved changes
	changedIds() {
		return this.ids.filter((id, index) => this.hasUnsaved(index));
	}

	// Loads everything again after a change to what's stored, apart from the ids to keep, which stay as they are
	reload(keep) {
		const { id: currentId, ids, profiles, undoSteps } = this;
		this.ids = [...new Set([...this.storedIds(), ...keep])].sort((a, b) => a - b);
		this.profiles = this.ids.map(id => keep.includes(id) ? profiles[ids.indexOf(id)] : this.load(id));
		this.undoSteps = this.ids.map(id => undoSteps[ids.indexOf(id)] || []);
		const index = this.ids.indexOf(currentId);
		this.select(index >= 0 ? index : Math.min(this.index, this.ids.length - 1));
	}

	save() {
		storage.save(this.name, this.id, JSON.stringify(this.current));
	}

	// Adds a copy of the current profile at the end, including any unsaved changes, and shows it.
	// It's saved straight away, and the original is left as it was
	copy() {
		this.lastDeleted = null;
		const keep = this.changedIds();
		// The time, so that copies made on two devices don't get the same id
		const id = Math.max(Date.now(), this.ids.at(-1) + 1);
		storage.save(this.name, id, JSON.stringify(this.current));
		this.reload(keep);
		this.select(this.ids.indexOf(id));
	}

	// Returns false for the only one left, as there has to be something to show
	delete() {
		if (this.ids.length === 1) {
			return false;
		}
		const { id, current: profile } = this;
		this.lastDeleted = { id, profile, undoSteps: this.undoSteps[this.index], saved: this.savedCopy() };
		const keep = this.changedIds().filter(changed => changed !== id);
		storage.markDeleted(this.name, id, this.defaultProfiles.length);
		this.reload(keep);
		return true;
	}

	undoDelete() {
		const { id, profile, undoSteps, saved } = this.lastDeleted;
		this.lastDeleted = null;
		const keep = this.changedIds();
		storage.removeSaved(this.name, id);
		if (storage.getShared(this.name, id) === storage.DELETED) {
			storage.save(this.name, id, saved ? saved.profile : JSON.stringify(profile)); // The delete has been pushed, so this has to be pushed as well
		} else if (saved) {
			this.restoreSavedCopy(id, saved);
		} else if (!this.storedIds().includes(id)) {
			storage.save(this.name, id, JSON.stringify(profile));
		}
		this.reload(keep);
		this.select(this.ids.indexOf(id));
		this.profiles[this.index] = profile; // With any unsaved changes it had
		this.undoSteps[this.index] = undoSteps;
	}

	// Back to the shared one, or the default if it's never been pushed. A copy that hasn't been pushed has neither,
	// so that goes back to how it was last saved
	reset() {
		this.rememberForUndo(RESET);
		const keep = this.changedIds().filter(changed => changed !== this.id);
		if (this.defaultProfiles[this.id - 1] || storage.getShared(this.name, this.id) !== null) {
			storage.removeSaved(this.name, this.id);
		}
		this.reload(keep); // Not just this one, as it goes if another device has deleted it
	}

	// What restoreSavedCopy needs to put it back, or null if there isn't one waiting to be pushed
	savedCopy() {
		const profile = storage.getSaved(this.name, this.id);
		return profile && { profile, base: storage.getBase(this.name, this.id) };
	}

	restoreSavedCopy(id, { profile, base }) {
		storage.save(this.name, id, profile);
		storage.setBase(this.name, id, base);
	}

	// Call before changing the current profile, with the key of the setting. Keeps a copy to go back to
	rememberForUndo(key) {
		this.lastDeleted = null;
		const steps = this.undoSteps[this.index];
		const last = steps.at(-1);
		const now = performance.now();
		if (last && last.key === key && now - last.time < SAME_CHANGE_MS) {
			last.time = now;
			return;
		}
		steps.push({ key, time: now, profile: structuredClone(this.current), saved: this.savedCopy() });
		if (steps.length > MOST_UNDO_STEPS) {
			steps.shift();
		}
	}

	// Puts back the copy from before the last change. Returns the key of what was undone, or null if there's nothing left
	undo() {
		if (this.lastDeleted) {
			this.undoDelete();
			return DELETE;
		}
		const step = this.undoSteps[this.index].pop();
		if (!step) {
			return null;
		}
		// Resetting deletes the saved copy, so that needs to come back too
		const restoreSaved = step.key === RESET && step.saved !== null;
		// Skip steps where nothing changed in the end, such as moving a slider and putting it back
		if (!restoreSaved && JSON.stringify(step.profile) === JSON.stringify(this.current)) {
			return this.undo();
		}
		if (restoreSaved) {
			this.restoreSavedCopy(this.id, step.saved);
		}
		this.profiles[this.index] = step.profile;
		return step.key;
	}
}

module.exports = ProfileList;
