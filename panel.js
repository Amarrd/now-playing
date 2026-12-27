const { createControl } = require('./controls');

const DEFAULT_TAB = 'Settings';

// Builds controls from lists of settings. It doesn't know what the settings are for or where they're kept:
// each list comes as a source, { settings, get(key), set(key, value) }.
// A source can also have marked(key), for a small dot next to the setting: 'solid', 'hollow' or null,
// and reset(key), for pressing a hollow one.
//
// Every setting has a key and a type (see controls/index.js), and usually a label and a tab.
// visible() is optional, and hides the control when it returns false.
class Panel {
    constructor(element) {
        this.element = element;
        this.isOpen = false;
        this.rows = []; // Every control, top to bottom: { control, source, setting, area, tab }
        this.lastFocused = {}; // The key last focused in each tab
        // Stops clicked buttons taking the browser's focus, or Enter would press them again as well as the highlighted control
        element.addEventListener('mousedown', event => event.preventDefault());
    }

    // header and footer are sources that stay put; the tabs sit between them
    show({ header, tabs, footer }) {
        this.rows = [
            ...this.createRows(header, 'header'),
            ...tabs.flatMap(source => this.createRows(source, 'tabs')),
            ...this.createRows(footer, 'footer'),
        ];
        this.tabNames = [...new Set(this.rows.filter(row => row.area === 'tabs').map(row => row.tab))];
        if (!this.tabNames.includes(this.tab)) {
            this.tab = this.tabNames[0];
        }

        this.tabButtons = this.tabNames.map(name => {
            const button = document.createElement('button');
            button.type = 'button';
            button.tabIndex = -1;
            button.className = 'panel-tab';
            button.textContent = name;
            button.addEventListener('click', () => this.selectTab(name));
            return button;
        });
        const tabBar = this.createArea('panel-tabs', this.tabButtons);
        tabBar.hidden = this.tabNames.length < 2; // Nothing to switch between
        const areas = ['header', 'tabs', 'footer'].map(area => this.createArea(`panel-${area === 'tabs' ? 'body' : area}`,
            this.rows.filter(row => row.area === area).map(row => row.control.element)));
        this.element.replaceChildren(areas[0], tabBar, areas[1], areas[2]);
        this.refresh();
    }

    createRows(source, area) {
        return source.settings.map(setting => {
            const control = createControl(setting, value => {
                source.set(setting.key, value);
                this.refresh(); // A change can show or hide other controls
            });
            if (source.marked) {
                control.addMark(() => {
                    source.reset(setting.key);
                    this.refresh();
                });
            }
            const row = { control, source, setting, area, tab: area === 'tabs' ? setting.tab || DEFAULT_TAB : null };
            control.element.addEventListener('pointerdown', () => this.focus(row));
            control.element.addEventListener('click', () => this.refresh()); // After the control's own, as actions can change other rows
            return row;
        });
    }

    createArea(className, children) {
        const area = document.createElement('div');
        area.className = className;
        area.append(...children);
        return area;
    }

    // Show the current values, and only the controls that apply
    refresh() {
        this.rows.forEach(row => {
            row.control.element.hidden = !this.isVisible(row);
            if (row.setting.key) {
                row.control.setValue(row.source.get(row.setting.key));
                const mark = row.source.marked?.(row.setting.key);
                row.control.element.classList.toggle('marked', Boolean(mark));
                row.control.element.classList.toggle('hollow', mark === 'hollow');
            }
        });
        this.tabButtons.forEach(button => button.classList.toggle('selected', button.textContent === this.tab));

        const visible = this.visibleRows();
        this.focus(visible.find(row => row.setting.key === this.focusedKey) || this.firstInTab());
    }

    isVisible({ setting, area, tab }) {
        return (area !== 'tabs' || tab === this.tab) && (!setting.visible || setting.visible());
    }

    visibleRows() {
        return this.rows.filter(row => this.isVisible(row));
    }

    firstInTab() {
        const rows = this.visibleRows().filter(row => row.area === 'tabs');
        return rows.find(row => row.setting.key === this.lastFocused[this.tab]) || rows[0];
    }

    focus(row) {
        this.focused = row;
        this.focusedKey = row ? row.setting.key : null;
        this.rows.forEach(other => other.control.element.classList.toggle('focused', other === row));
        if (row) {
            row.control.element.scrollIntoView({ block: 'nearest' });
            if (row.area === 'tabs') {
                this.lastFocused[this.tab] = row.setting.key;
            }
        }
    }

    selectTab(name) {
        this.tab = name;
        this.focusedKey = null; // Moves to the tab's own controls
        this.refresh();
    }

    // The rest are what the keyboard calls, and later the controller

    // Up (-1) or down (1). Stops at the ends
    move(direction) {
        const rows = this.visibleRows();
        const index = rows.indexOf(this.focused) + direction;
        this.focus(rows[Math.min(Math.max(index, 0), rows.length - 1)]);
    }

    adjust(direction, steps) {
        this.focused?.control.adjust(direction, steps);
    }

    activate() {
        this.focused?.control.activate();
        this.refresh();
    }

    // Returns false if the highlighted one can't be reset
    resetFocused() {
        if (!this.focused?.source.reset || !this.focused.setting.key) {
            return false;
        }
        this.focused.source.reset(this.focused.setting.key);
        this.refresh();
        return true;
    }

    nextTab(direction) {
        const index = this.tabNames.indexOf(this.tab) + direction;
        this.selectTab(this.tabNames[(index + this.tabNames.length) % this.tabNames.length]);
    }

    toggle(open = !this.isOpen) {
        this.isOpen = open;
        this.element.classList.toggle('open', open);
    }
}

module.exports = Panel;
