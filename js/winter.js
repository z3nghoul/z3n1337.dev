// seasonal theme layer. The season follows the date unless ?season=winter|none forces it; the ?debug panel has toggles
// for both. To add a season (spring): return its name from seasonByDate, give it a class on <html>, a css file and modules.
// css/winter.css is linked in index.html (all its rules need html.winter / html.santa, so it does nothing otherwise):
// a late-added stylesheet would race the sky, which reads the palette variables at start. js/snow.js and js/breath.js load only in winter.
import { debugToggle } from './debug.js';

// month-based, so leap years need no care: 'winter' is Dec, Jan and Feb (wraps over the new year), else 'none'
const seasonByDate = d => (d.getMonth() === 11 || d.getMonth() <= 1 ? 'winter' : 'none');
// the Santa hat is shorter than the winter: Dec 1 - Jan 15
const hatByDate = d => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 15);

const q = new URLSearchParams(location.search);
const now = new Date();
export const SEASON = q.get('season') ?? seasonByDate(now);
export const WINTER = SEASON === 'winter';
const SANTA = WINTER && (q.has('hat') ? q.get('hat') === '1' : hatByDate(now));

// the palette and shaders are chosen at load, so a toggle reloads the page with the new parameter
const reload = (key, value) => {
  const u = new URL(location.href);
  u.searchParams.set(key, value);
  location.href = u;
};
debugToggle('winter', 'season: winter', WINTER, on => reload('season', on ? 'winter' : 'none'));
if (WINTER) debugToggle('santa', 'santa hat', SANTA, on => reload('hat', on ? '1' : '0'));

if (WINTER) {
  document.documentElement.classList.add('winter');
  document.documentElement.classList.toggle('santa', SANTA);
}
