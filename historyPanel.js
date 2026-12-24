const Panel = require('./panel');
const sessions = require('./sessions');

// Shows the songs in each listening session, newest first. Separate from the controls, and only one of the two is open at a time.
// What's saved is kept apart from this, in sessions.js, so the look can change without affecting it
class HistoryPanel {
	constructor(element) {
		this.panel = new Panel(element);
		this.index = 0;
	}

	get isOpen() {
		return this.panel.isOpen;
	}

	// Opens at the latest session
	toggle(open = !this.isOpen) {
		if (open) {
			this.index = Math.max(sessions.all().length - 1, 0);
			this.show();
		}
		this.panel.toggle(open);
	}

	// Call when a song has been added. Stays on an older session if that's what is being looked at
	songAdded() {
		if (!this.isOpen) {
			return;
		}
		const atLatest = this.index >= this.count - 1;
		if (!atLatest) {
			this.show();
			return;
		}
		// Keeps the highlight on the newest song if it was there already
		const latestSong = this.panel.rows.find(row => row.area === 'tabs');
		if (!latestSong || this.panel.focused === latestSong) {
			this.select(sessions.all().length - 1);
		} else {
			this.index = sessions.all().length - 1;
			this.show();
		}
	}

	show() {
		const all = sessions.all();
		this.count = all.length;
		const songs = all.length > 0 ? [...all[this.index].songs].reverse() : [];
		this.panel.show({
			header: {
				settings: [{
					key: 'session', type: 'choice',
					options: all.length > 0
						? all.map((session, index) => ({ value: index, label: describe(session) }))
						: [{ value: 0, label: 'No songs yet' }],
				}],
				get: () => this.index,
				set: (key, index) => this.select(index),
			},
			tabs: [{
				settings: songs.map(song => ({ key: 'song' + song.time, type: 'song', tab: 'Songs', song })),
				get: () => null,
			}],
			footer: { settings: [] },
		});
	}

	select(index) {
		this.index = index;
		this.panel.lastFocused = {}; // Starts at the top of the list
		this.panel.focusedKey = null;
		this.show();
	}

	// Older (-1) or newer (1). Stops at the ends
	changeSession(direction) {
		const index = this.index + direction;
		if (index >= 0 && index < sessions.all().length) {
			this.select(index);
		}
	}

	move(direction) {
		this.panel.move(direction);
	}
}

function describe({ songs }) {
	const start = new Date(songs[0].time);
	const time = start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	return `${describeDay(start)} ${time} · ${songs.length} ${songs.length === 1 ? 'song' : 'songs'}`;
}

function describeDay(date) {
	const midnight = day => new Date(day.getFullYear(), day.getMonth(), day.getDate());
	const daysAgo = Math.round((midnight(new Date()) - midnight(date)) / (24 * 60 * 60 * 1000)); // Rounded, as clock changes make some days 23 or 25 hours
	if (daysAgo === 0) {
		return 'Today';
	}
	if (daysAgo === 1) {
		return 'Yesterday';
	}
	return date.toLocaleDateString([], daysAgo < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

module.exports = HistoryPanel;
