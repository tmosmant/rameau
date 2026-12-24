// A little Christmas in the application: a garland under the top bar and a fir tree in the logo.
// It comes back each year on 1 December and leaves by itself on 7 January, on the clock of the device.

const key = 'rameau-christmas';

export const christmasSeason = (date = new Date()) => date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() < 7);

export function christmasWanted() {
  try { return localStorage.getItem(key) !== 'off'; } catch { return true; }
}

export function wantChristmas(wanted) {
  try {
    if (wanted) localStorage.removeItem(key);
    else localStorage.setItem(key, 'off');
  } catch { /* Browser storage is optional. */ }
}
