const Panel = require('./panel');
const gamepad = require('./gamepad');

// Lists what each controller button does, with a tab for each place they do something different.
// Built from the same lists that make the buttons work (see script.js), so it's always up to date.
// Opened from the General tab, and takes the place of the controls until it's closed
class ControllerPanel extends Panel {
	// buttonActions: the action name for each button. tabs: the actions for each tab, { does, run } by action name.
	// movements: for some of the tabs, a list of { button, does } for the sticks and triggers that move something gradually.
	// onBack is called by the Back button
	constructor(element, { buttonActions, tabs, movements, onBack }) {
		super(element);
		const settings = Object.entries(tabs).flatMap(([tab, actions]) => [
			...[...describeButtons(buttonActions, actions)].map(([does, buttons]) => ({ button: buttons.join(' / '), does })),
			...(movements[tab] || []),
		].map(({ button, does }) => ({ key: `${tab} ${does}`, type: 'mapping', tab, button, does })));
		this.show({
			header: { settings: [] },
			tabs: [{ settings, get: () => null }],
			footer: { settings: [{ key: 'back', label: 'Back to settings', type: 'action', run: onBack }], get: () => null },
		});
	}

	// Opens at the top of the first tab
	toggle(open = !this.isOpen) {
		if (open) {
			this.lastFocused = {};
			this.selectTab(this.tabNames[0]);
		}
		super.toggle(open);
	}
}

// A Map from each description to the names of its buttons. Buttons with the same description share a row, such as left and right.
// Leaves out buttons that do nothing here
function describeButtons(buttonActions, actions) {
	const rows = new Map();
	Object.entries(buttonActions).forEach(([button, name]) => {
		const action = actions[name];
		if (action) {
			rows.set(action.does, [...(rows.get(action.does) || []), gamepad.BUTTON_NAMES[button]]);
		}
	});
	return rows;
}

module.exports = ControllerPanel;
