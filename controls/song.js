const Control = require('./control');

// One song in the listening history. Nothing to change, but it can be highlighted, which scrolls the list.
// Settings: song, as saved by sessions.js
class Song extends Control {
    constructor(setting, onChange) {
        super(setting, onChange);
        const { time, title, artist, album, year } = setting.song;
        this.add(this.element, 'span', 'song-time').textContent =
            new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const details = this.add(this.element, 'div', 'song-details');
        this.add(details, 'div', 'song-title').textContent = title;
        this.add(details, 'div', 'song-artist').textContent = artist;
        this.add(details, 'div', 'song-album').textContent = [album, year].filter(Boolean).join(', ');
    }
}

module.exports = Song;
