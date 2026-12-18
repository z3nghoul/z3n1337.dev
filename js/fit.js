// desktop: the whole page scales down with the window instead of its parts running into each other.
// At 1.1 it needs about FIT_W x FIT_H; a smaller window shrinks the zoom in proportion
const FIT_W = 1280, FIT_H = 900, ZOOM = 1.1;
const desktop = matchMedia('(min-width: 901px)');
const fit = () => {
  const z = desktop.matches ? ZOOM * Math.min(1, innerWidth / FIT_W, innerHeight / FIT_H) : ZOOM;
  document.documentElement.style.setProperty('--zoom', z.toFixed(3));
};
fit();
addEventListener('resize', fit);
