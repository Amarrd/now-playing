// Keeps the songs identified in each listening session, in this browser's local storage.
// A session starts with its first song, and ends once there's been no music for a while.
const STORAGE_KEY = 'listeningSessions';
const SESSION_GAP_MS = 45 * 60 * 1000; // This long without music, and the next song starts a new session

// Oldest first: [{ lastHeard, songs: [{ time, title, artist, album, year, isrc, spotify, deezer }] }]. Times are in milliseconds
let sessions = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];

// null if the last one has ended
function currentSession(now) {
	const last = sessions[sessions.length - 1];
	return last && now - last.lastHeard <= SESSION_GAP_MS ? last : null;
}

// Call now and then while music is playing. Includes music that can't be identified, so it still counts as listening
function stillPlaying(now = Date.now()) {
	const session = currentSession(now);
	if (session) {
		session.lastHeard = now;
		save();
	}
}

// Returns whether it was added: the same song twice in a row is only kept once
function addSong(song) {
	let session = currentSession(song.time);
	if (!session) {
		session = { songs: [] };
		sessions.push(session);
	}
	session.lastHeard = song.time;
	const last = session.songs[session.songs.length - 1];
	const added = !last || !isSameSong(last, song);
	if (added) {
		session.songs.push(song);
	}
	save();
	return added;
}

function isSameSong(a, b) {
	return (a.isrc && a.isrc === b.isrc) || (a.title === b.title && a.artist === b.artist);
}

function save() {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
	} catch (error) {
		console.error('Could not save the listening history:', error); // Probably full. It's still kept until the app closes
	}
}

module.exports = { addSong, stillPlaying, all: () => sessions };
