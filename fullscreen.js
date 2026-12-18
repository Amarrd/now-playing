// When running as an installed app, go fullscreen on the first click or key press.
// Browsers only allow fullscreen in response to user input, so it can't happen on load.
(function () {
	const installed = ['standalone', 'fullscreen', 'minimal-ui']
		.some(mode => window.matchMedia(`(display-mode: ${mode})`).matches);
	if (!installed) return;

	function goFullscreen() {
		document.removeEventListener('pointerdown', goFullscreen);
		document.removeEventListener('keydown', goFullscreen);
		if (!document.fullscreenElement) {
			document.documentElement.requestFullscreen().catch(() => { });
		}
	}

	document.addEventListener('pointerdown', goFullscreen);
	document.addEventListener('keydown', goFullscreen);
})();
