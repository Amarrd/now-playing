// Uses the sound from a browser tab, or the whole computer, in place of the microphone: ?audio=share.
// For trying things out on a laptop. The music still plays through the speakers, and the volume keys don't affect it
const utils = require('./utils');

const PROMPT = "Click to share a tab's sound";

let shared; // Kept, as the browser stops sharing if nothing's using it

// Resolves once something with sound has been shared. Browsers only allow asking after a click, and ask again on every visit
function sharedStream() {
	return new Promise(resolve => {
		window.addEventListener('load', () => {
			const prompt = document.createElement('div');
			prompt.className = 'sharePrompt';
			prompt.textContent = PROMPT;
			prompt.addEventListener('click', async () => {
				const audio = await share();
				if (audio) {
					prompt.remove();
					resolve(audio);
				}
			});
			document.body.appendChild(prompt);
		});
	});
}

// null if it was cancelled, or shared without sound, so it can be tried again
async function share() {
	try {
		shared = await navigator.mediaDevices.getDisplayMedia({
			video: { frameRate: 1 }, // Has to be asked for, but isn't used
			audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
			systemAudio: 'include', // Offers the whole computer's sound, where the browser can
			selfBrowserSurface: 'exclude', // This tab doesn't make any sound
		});
	} catch (error) {
		console.warn('Sound not shared:', error);
		utils.showToast(error.name === 'NotAllowedError' ? 'Sharing was cancelled or blocked' : "This browser can't share sound");
		return null;
	}
	const tracks = shared.getAudioTracks();
	if (tracks.length === 0) {
		shared.getTracks().forEach(track => track.stop());
		utils.showToast('That was shared without sound: pick a tab and turn on its audio');
		return null;
	}
	tracks[0].addEventListener('ended', () => utils.showToast('Sharing stopped: reload to share again'));
	return new MediaStream(tracks); // Without the video, or song lookups would record that too
}

module.exports = { sharedStream };
