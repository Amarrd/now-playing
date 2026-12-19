// Every visualiser the app can show, in the order they're switched through. See "Adding a visualiser" in the README.
// Add new ones at the end: the app remembers which one was showing by its position here.
module.exports = [
    require('./flowField'),
    require('./circles'),
    require('./flock'),
];
