// Plays the map of the home page: the years go by, and each life is drawn as it is lived.

const duration = 9000;
const [firstYear, thisYear] = [1926, new Date().getFullYear()];

/** wrap: the .home-map-wrap element; at: the x of a year. Returns { show, stop }, for when the home page opens and closes. */
export function createHomeMap(wrap, at) {
  const scroller = wrap.querySelector('.home-map');
  const drawing = wrap.querySelector('svg');
  const curtain = wrap.querySelector('#map-time rect');
  const cursor = wrap.querySelector('.map-now');
  const year = cursor.querySelector('text');
  const replay = wrap.querySelector('.home-map-play');
  const full = drawing.viewBox.baseVal.width;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let follow = true;

  const draw = x => curtain.setAttribute('width', x);

  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    draw(full);
    cursor.classList.remove('is-shown');
  }

  function play() {
    cancelAnimationFrame(frame);
    follow = true;
    const from = at(firstYear), to = at(thisYear);
    let start;
    cursor.classList.add('is-shown');
    const step = now => {
      start ??= now;
      const progress = Math.min(1, (now - start) / duration);
      const x = from + (to - from) * progress;
      draw(x);
      cursor.setAttribute('transform', `translate(${x} 0)`);
      const text = String(Math.floor(firstYear + (thisYear - firstYear) * progress));
      if (year.textContent !== text) year.textContent = text;
      // On a narrow screen the view goes along, until the person moves it.
      if (follow) scroller.scrollLeft = x * drawing.clientWidth / full - scroller.clientWidth * 0.62;
      if (progress < 1) frame = requestAnimationFrame(step);
      else finish();
    };
    frame = requestAnimationFrame(step);
  }

  for (const type of ['pointerdown', 'wheel', 'keydown']) scroller.addEventListener(type, () => { follow = false; }, { passive: true });
  replay.addEventListener('click', play);

  const seen = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.45)) return;
    seen.disconnect();
    play();
  }, { threshold: 0.5 });

  return {
    show() {
      finish();
      seen.disconnect();
      if (calm.matches) return;
      draw(0);
      scroller.scrollLeft = 0;
      seen.observe(scroller);
    },
    stop() {
      seen.disconnect();
      finish();
    },
  };
}
