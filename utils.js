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

function profileStorageKey(visualiser, index = visualiser.profileIndex) {
  return `${visualiser.name}_profile_${index + 1}`;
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

// The saved copy of each profile on top of its defaults, which fill in settings added since it was saved
function loadProfiles(visualiser) {
  return visualiser.defaultProfiles.map((defaults, index) => {
    const saved = localStorage.getItem(profileStorageKey(visualiser, index));
    return { ...structuredClone(defaults), ...(saved ? textToNumbers(JSON.parse(saved)) : {}) };
  });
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
  localStorage.setItem(profileStorageKey(visualiser), profile);
  console.log('Saved profile ' + profileNumber(visualiser));
  console.log(profile);
  showToast('Profile ' + profileNumber(visualiser) + ' saved');
}

// As it's stored, or null if it hasn't been saved
function savedProfile(visualiser) {
  return localStorage.getItem(profileStorageKey(visualiser));
}

function restoreSavedProfile(visualiser, saved) {
  localStorage.setItem(profileStorageKey(visualiser), saved);
}

function resetProfile(visualiser) {
  visualiser.profiles[visualiser.profileIndex] = structuredClone(visualiser.defaultProfiles[visualiser.profileIndex]);
  localStorage.removeItem(profileStorageKey(visualiser));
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

function showToast(text) {
  show('snackbar', text, 3000);
}

function showTitle(text) {
  show('snackbarTop', text, 4000);
}

module.exports = { map, profileNumber, loadProfiles, hasUnsavedChanges, updateTheme, savedProfile, restoreSavedProfile, saveProfile, resetProfile, showToast, showTitle }
