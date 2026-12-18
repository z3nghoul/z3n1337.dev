// seasonal theme layer. Without a flag the winter theme (ice, frost, snow, blue palette) is on from Dec 1 to Jan 15.
// ?season=winter or ?season=none forces it on or off; the ?debug panel has a toggle that does the same.
// The winter-only code (css/winter.css, js/snow.js, js/breath.js) is loaded only when it is on.
import { debugToggle } from './debug.js';

const flag = new URLSearchParams(location.search).get('season');
const now = new Date();
const inSeason = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 15);
export const WINTER = flag === 'winter' || (flag !== 'none' && inSeason);

debugToggle('winter', 'season: winter', WINTER, on => {
  const u = new URL(location.href);
  u.searchParams.set('season', on ? 'winter' : 'none');
  location.href = u;  // the palette and shaders are chosen at load, so reload
});

if (WINTER) {
  document.documentElement.classList.add('winter');
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'css/winter.css' }));
}
