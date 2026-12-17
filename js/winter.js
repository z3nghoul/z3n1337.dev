// winter theme (ice, frost, snow, blue palette): on from Dec 1 to Jan 14.
// ?winter=1 or ?winter=0 in the url forces it on or off, for testing
const flag = new URLSearchParams(location.search).get('winter');
const now = new Date();
const inSeason = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 14);
export const WINTER = flag === '1' || (flag !== '0' && inSeason);
if (WINTER) document.documentElement.classList.add('winter');
