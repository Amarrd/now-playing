const Buttons = require('./controls/buttons');

let buttonRow = null; // Of the one that's open

// Asks a question, with a row of buttons to answer it. options is a list of { label, run }. Cancel is added at the end
function ask(question, details, options) {
	const blockingDiv = document.createElement('div');
	const prompt = document.createElement('div');
	// The same ids as the other dialogues, so Escape and B close this one too
	blockingDiv.id = 'blockingDiv';
	blockingDiv.className = 'blockingDiv';
	prompt.id = 'credentialsPrompt';
	prompt.className = 'credentialsPrompt tokenPrompt';
	// Or a clicked button would take the browser's focus, and Enter would press it as well as the highlighted one
	prompt.addEventListener('mousedown', event => event.preventDefault());

	const close = () => {
		buttonRow = null;
		blockingDiv.remove();
		prompt.remove();
	};
	const buttons = [...options, { label: 'Cancel', run: () => {} }].map(({ label, run }) => ({
		label,
		run: () => {
			close();
			run();
		},
	}));
	buttonRow = new Buttons({ type: 'buttons', buttons });
	buttonRow.element.classList.add('focused');
	buttonRow.element.querySelector('button:last-child').id = 'cancelCredentials';

	const title = document.createElement('h4');
	title.textContent = question;
	const text = document.createElement('p');
	text.textContent = details;
	prompt.append(title, text, buttonRow.element);
	document.body.append(blockingDiv, prompt);
}

module.exports = {
	ask,
	isOpen: () => buttonRow !== null,
	move: direction => buttonRow.adjust(direction),
	activate: () => buttonRow.activate(),
};
