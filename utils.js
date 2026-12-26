const storage = require('./profileStorage');

function map(n, start1, stop1, start2, stop2, withinBounds) {
  const newval = (n - start1) / (stop1 - start1) * (stop2 - start2) + start2;
  if (!withinBounds) {
    return newval;
  }
  if (start2 < stop2) {
    return Math.max(Math.min(newval, stop2), start2);
  } else {
    return Math.max(Math.min(newval, start2), stop2);
  }
}

// Profiles are indexed from 0 in code, but shown, logged and saved numbered from 1
function profileNumber(visualiser) {
  return visualiser.profileIndex + 1;
}

// Profiles used to be saved with numbers as text, which breaks addition: 5 + "5" is "55"
function textToNumbers(profile) {
  for (const [key, value] of Object.entries(profile)) {
    if (typeof value === 'string' && value.trim() !== '' && !isNaN(value)) {
      profile[key] = Number(value);
    }
  }
  return profile;
}

// The saved or shared copy of each profile (see profileStorage.js) on top of its defaults, which fill in settings added since
function loadProfiles(visualiser) {
  return visualiser.defaultProfiles.map((defaults, index) => {
    const saved = storage.getSaved(visualiser.name, index + 1) ?? storage.getShared(visualiser.name, index + 1);
    return { ...structuredClone(defaults), ...(saved ? textToNumbers(JSON.parse(saved)) : {}) };
  });
}

function hasProfileChanged(visualiser, index) {
  return JSON.stringify(visualiser.profiles[index]) !== JSON.stringify(loadProfiles(visualiser)[index]);
}

// Compares with what would be loaded if the page was opened again
function hasUnsavedChanges(visualiser) {
  return JSON.stringify(visualiser.profiles) !== JSON.stringify(loadProfiles(visualiser));
}

// Everything on screen takes its colour from this (see the variables at the top of style.css)
function updateTheme(visualiser) {
  document.documentElement.style.setProperty('--hue', visualiser.getProfileHue());
}

function saveProfile(visualiser) {
  let profile = JSON.stringify(visualiser.profile);
  storage.save(visualiser.name, profileNumber(visualiser), profile);
  console.log('Saved profile ' + profileNumber(visualiser));
  console.log(profile);
  showToast('Profile ' + profileNumber(visualiser) + ' saved');
}

// What restoreSavedProfile needs to put it back, or null if there isn't one waiting to be sent
function savedProfile(visualiser) {
  const profile = storage.getSaved(visualiser.name, profileNumber(visualiser));
  return profile && { profile, base: storage.getBase(visualiser.name, profileNumber(visualiser)) };
}

function restoreSavedProfile(visualiser, { profile, base }) {
  storage.save(visualiser.name, profileNumber(visualiser), profile);
  storage.setBase(visualiser.name, profileNumber(visualiser), base);
}

// Back to the shared one, or the default if it's never been sent
function resetProfile(visualiser) {
  storage.removeSaved(visualiser.name, profileNumber(visualiser));
  visualiser.profiles[visualiser.profileIndex] = loadProfiles(visualiser)[visualiser.profileIndex];
  visualiser.selectProfile(visualiser.profileIndex);
  console.log('Reset profile ' + profileNumber(visualiser));
  showToast('Profile ' + profileNumber(visualiser) + ' reset');
}

const toastTimers = {};

function show(id, text, milliseconds) {
  const toast = document.getElementById(id);
  toast.textContent = text;
  // Restarts the animation if it's already showing: reading offsetWidth makes the browser apply the removal first
  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');
  clearTimeout(toastTimers[id]);
  toastTimers[id] = setTimeout(() => toast.classList.remove('show'), milliseconds);
}

function showToast(text, milliseconds = 3000) {
  // Fades in straight away, and out over the last half second (see #snackbar.show in style.css)
  document.getElementById('snackbar').style.animationDelay = `0s, ${milliseconds - 500}ms`;
  show('snackbar', text, milliseconds);
}

function showTitle(text) {
  show('snackbarTop', text, 4000);
}

module.exports = { map, profileNumber, loadProfiles, hasProfileChanged, hasUnsavedChanges, updateTheme, savedProfile, restoreSavedProfile, saveProfile, resetProfile, showToast, showTitle }
