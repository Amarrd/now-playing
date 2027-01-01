// Reads and writes JSON files in a private GitHub repo, through GitHub's API.
// Needs a fine-grained token that can only reach that repo, with Contents set to read and write. It's entered in the app.
const API = 'https://api.github.com/repos/Amarrd/now-playing-data';
const TOKEN_KEY = 'githubToken';

const CHANGED = 'changed'; // The file has changed since it was read
const BAD_TOKEN = 'badToken'; // Expired, revoked or mistyped
const NO_ACCESS = 'noAccess'; // The token works, but isn't allowed to do this

class DataRepoError extends Error {
	constructor(reason, status) {
		super(`GitHub answered ${status}`);
		this.reason = reason;
	}
}

function hasToken() {
	return localStorage.getItem(TOKEN_KEY) !== null;
}

function setToken(token) {
	localStorage.setItem(TOKEN_KEY, token);
}

function forgetToken() {
	localStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
	const response = await fetch(API + path, {
		...options,
		cache: 'no-store', // Or the browser could give back an old copy for up to a minute
		headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY)}` },
	});
	if (response.status === 401) {
		throw new DataRepoError(BAD_TOKEN, 401);
	}
	return response;
}

// btoa and atob only handle single bytes, so these go through UTF-8, like getBytes(UTF_8) in Java
function toBase64(text) {
	return btoa(Array.from(new TextEncoder().encode(text), byte => String.fromCharCode(byte)).join(''));
}

function fromBase64(base64) {
	return new TextDecoder().decode(Uint8Array.from(atob(base64), character => character.charCodeAt(0)));
}

// GitHub answers 404 for a repo the token can't see, just as it does for a missing file
async function checkAccess() {
	const response = await request('');
	if (!response.ok) {
		throw new DataRepoError(response.status === 404 ? NO_ACCESS : null, response.status);
	}
}

// Returns { content, sha }, both null if there's no such file yet. The sha identifies this version of it, for write()
async function read(path) {
	const response = await request(`/contents/${path}`);
	if (response.status === 404) {
		await checkAccess();
		return { content: null, sha: null };
	}
	if (!response.ok) {
		throw new DataRepoError(response.status === 403 ? NO_ACCESS : null, response.status);
	}
	const file = await response.json();
	return { content: JSON.parse(fromBase64(file.content)), sha: file.sha };
}

// The sha of each file in a folder, by path. Much less to download than reading them all
async function shasIn(folder) {
	const response = await request(`/contents/${folder}`);
	if (!response.ok) {
		throw new DataRepoError(null, response.status);
	}
	return Object.fromEntries((await response.json()).map(({ path, sha }) => [path, sha]));
}

// Commits the file, and returns its new sha. GitHub refuses if sha isn't its latest version, so this can't overwrite a change it hasn't seen
async function write(path, content, sha, message) {
	const response = await request(`/contents/${path}`, {
		method: 'PUT',
		body: JSON.stringify({
			message,
			content: toBase64(JSON.stringify(content, null, 2) + '\n'),
			...(sha && { sha }), // Left out for a new file
		}),
	});
	if (!response.ok) {
		// 422 is for a file that's been created since. 403 or 404 when the token can read but not write
		const reason = [409, 422].includes(response.status) ? CHANGED : [403, 404].includes(response.status) ? NO_ACCESS : null;
		throw new DataRepoError(reason, response.status);
	}
	return (await response.json()).content.sha;
}

module.exports = { CHANGED, BAD_TOKEN, NO_ACCESS, hasToken, setToken, forgetToken, read, shasIn, write };
