// Finds the album a song belongs to, using MusicBrainz (free, no key). ACRCloud often gives the single or a compilation instead.
const SEARCH_URL = 'https://musicbrainz.org/ws/2/recording?fmt=json&limit=10&query=isrc:';
const GIVE_UP_MS = 4000; // From the first try, so the album isn't added long after the song appears
const TRY_MS = 1500; // For one request, as they sometimes never answer. Usually takes about 0.1 seconds
const RETRY_MS = 1100; // They ask for no more than one request a second. About half are refused as too busy

const COMPILATION = 3;

let lastSong = {}; // The last one looked up: its isrc and the album chosen, which is null if there wasn't one

// Resolves to { id, title, year }, or null if there's nothing better than ACRCloud's own details. Never rejects
async function findAlbum(isrc) {
	if (!isrc) {
		console.log("Using ACRCloud's album, as it didn't give an ISRC to look up");
		lastSong = {};
		return null;
	}
	// The same song again, e.g. identified by hand halfway through: keep what's already been shown and saved
	if (isrc === lastSong.isrc) {
		console.log('Same song as last time, so keeping the album');
		return lastSong.album;
	}
	const recordings = await search(isrc);
	const album = recordings && chooseAlbum(recordings, lastSong.album?.id);
	lastSong = { isrc, album };
	return album;
}

// null if there's no answer in time
async function search(isrc) {
	const giveUpAt = Date.now() + GIVE_UP_MS;
	while (Date.now() < giveUpAt) {
		try {
			const timeout = AbortSignal.timeout(Math.min(TRY_MS, giveUpAt - Date.now()));
			const response = await fetch(SEARCH_URL + encodeURIComponent(isrc), { signal: timeout });
			if (response.ok) {
				const body = await response.json();
				console.log('MusicBrainz full response:', body);
				return body.recordings;
			}
			console.log('MusicBrainz refused, status ' + response.status);
			if (response.status !== 503) {
				return null; // Trying again won't help
			}
		} catch (error) {
			console.log('MusicBrainz failed:', error); // No connection, or no answer
		}
		await new Promise(resolve => setTimeout(resolve, Math.min(RETRY_MS, Math.max(giveUpAt - Date.now(), 0))));
	}
	console.log("Using ACRCloud's album, as MusicBrainz didn't answer in time");
	return null;
}

// Prefers the album the last song was on, then a full album, then an EP, then a single, then whichever came out first.
// If it's only on compilations, the original is probably missing from MusicBrainz, so returns null
function chooseAlbum(recordings, previousId) {
	const albums = groupReleases(recordings);
	console.log('MusicBrainz found (lowest rank is preferred, then the earliest):');
	console.table(albums, ['title', 'type', 'date', 'rank']);
	const previous = albums.find(album => album.id === previousId);
	const best = previous || albums
		.filter(album => album.rank < COMPILATION)
		.sort((a, b) => a.rank - b.rank || compareDates(a.date, b.date))[0];
	return best ? { id: best.id, title: best.title, year: best.date.split('-')[0] } : null;
}

// An album has a release for each country, format and reissue. This makes one entry for each album, with its earliest date
function groupReleases(recordings) {
	const albums = new Map();
	for (const release of recordings.flatMap(recording => recording.releases || [])) {
		// Leaves out bootlegs, and promotional ones such as magazine CDs
		if (release.status !== 'Official') {
			continue;
		}
		const group = release['release-group'];
		const date = release.date || '';
		const album = albums.get(group.id);
		if (!album) {
			albums.set(group.id, { id: group.id, title: group.title || release.title, type: typeOf(group), date, rank: rank(release) });
		} else if (compareDates(date, album.date) < 0) {
			album.date = date;
		}
	}
	return [...albums.values()];
}

// Such as 'Single' or 'Album, Compilation'
function typeOf(group) {
	return [group['primary-type'], ...(group['secondary-types'] || [])].filter(Boolean).join(', ');
}

// Lower is better
function rank(release) {
	const group = release['release-group'];
	const otherTypes = group['secondary-types'] || [];
	const artists = (release['artist-credit'] || []).map(credit => credit.name);
	if (otherTypes.includes('Compilation') || otherTypes.includes('DJ-mix') || artists.includes('Various Artists')) {
		return COMPILATION;
	}
	const position = ['Album', 'EP', 'Single'].indexOf(group['primary-type']);
	return position === -1 ? COMPILATION : position;
}

// Dates are '1977', '1977-10' or '1977-10-14', so they sort as text. Missing ones go last
function compareDates(a, b) {
	return (a || '9999').localeCompare(b || '9999');
}

module.exports = { findAlbum, chooseAlbum };
