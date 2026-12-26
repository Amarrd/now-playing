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

// Everything on screen takes its colour from this (see the variables at the top of style.css)
function updateTheme(visualiser) {
  document.documentElement.style.setProperty('--hue', visualiser.getProfileHue());
  document.documentElement.style.setProperty('--background', visualiser.background);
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

module.exports = { map, updateTheme, showToast, showTitle }
