const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
	{ ignores: ['bundle.js', 'lab-bundle.js', 'now-playing-notes/', 'testing/', '_site/'] },
	js.configs.recommended,
	{
		// App code: runs in the browser, with require/module handled by esbuild
		files: ['**/*.js'],
		languageOptions: {
			sourceType: 'commonjs',
			globals: globals.browser,
		},
	},
	{
		// Uses import and export
		files: ['**/*.mjs'],
		languageOptions: { globals: globals.browser },
	},
	{
		// This file runs in Node
		files: ['eslint.config.js'],
		languageOptions: { globals: globals.node },
	},
];
