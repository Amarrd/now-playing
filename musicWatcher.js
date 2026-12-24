// Works out when the music stops and starts, ignoring short gaps and brief noises such as a needle drop.
const STOPPED_MS = 5000; // This much silence in a row means it's stopped
const STARTED_MS = 3000; // This much sound in a row means it's started, so a lookup doesn't begin on the first note
const CHECK_MS = 250;

class MusicWatcher {
	constructor({ isSilent, onStart, onStop }) {
		this.isSilent = isSilent; // Returns null when it can't tell
		this.onStart = onStart;
		this.onStop = onStop;
		this.playing = false;
		this.changingSince = null; // When the sound last stopped matching this.playing
	}

	start() {
		setInterval(() => this.check(performance.now()), CHECK_MS);
	}

	check(now) {
		const silent = this.isSilent();
		if (silent === null || silent !== this.playing) {
			this.changingSince = null; // Nothing's changing
			return;
		}
		this.changingSince ??= now;
		if (now - this.changingSince < (this.playing ? STOPPED_MS : STARTED_MS)) {
			return;
		}
		this.changingSince = null;
		this.playing = !this.playing;
		if (this.playing) {
			this.onStart();
		} else {
			this.onStop();
		}
	}
}

module.exports = MusicWatcher;
