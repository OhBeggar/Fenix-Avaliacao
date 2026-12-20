export function setupRhythmRibbon(ribbon) {
  const viewport = ribbon.querySelector('.ribbon-viewport');
  const track = viewport.querySelector('.ribbon-track');
  const firstList = track.firstElementChild;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const options = { passive: true, signal: listeners.signal };
  let visible = false;
  let frame = 0;
  let lastTime = 0;
  let loopWidth = 0;
  let position = 0;
  let lastWritten = viewport.scrollLeft;
  let resumeAt = 0;
  let pointerDown = false;

  function measure() {
    loopWidth = firstList.getBoundingClientRect().width;
    if (!loopWidth) return;

    // Leave another full viewport after the end of the first cycle.
    const lists = reducedMotion.matches ? 1 : 1 + Math.ceil((viewport.clientWidth + 1) / loopWidth);
    while (track.childElementCount < lists) {
      const copy = firstList.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      track.append(copy);
    }
    while (track.childElementCount > lists) track.lastElementChild.remove();
  }

  function tick(now) {
    const elapsed = Math.min(now - (lastTime || now), 50);
    lastTime = now;
    if (loopWidth && !pointerDown && now >= resumeAt && !viewport.matches(':focus-visible')) {
      position = (position + elapsed * .027) % loopWidth;
      viewport.scrollLeft = position;
      lastWritten = viewport.scrollLeft;
    }
    frame = requestAnimationFrame(tick);
  }

  function updatePlayback() {
    const active = !reducedMotion.matches;
    ribbon.toggleAttribute('data-ribbon-ready', active);
    cancelAnimationFrame(frame);
    lastTime = 0;
    measure();
    position = lastWritten = viewport.scrollLeft;
    if (active && visible) frame = requestAnimationFrame(tick);
  }

  viewport.addEventListener('scroll', () => {
    const offset = viewport.scrollLeft;
    if (Math.abs(offset - lastWritten) < 1) return;
    position = lastWritten = offset;
    resumeAt = performance.now() + 1400;
  }, options);

  viewport.addEventListener('pointerdown', () => { pointerDown = true; }, options);
  function endInteraction() {
    if (!pointerDown) return;
    pointerDown = false;
    resumeAt = performance.now() + 1400;
  }
  for (const type of ['pointerup', 'pointercancel', 'blur']) {
    window.addEventListener(type, endInteraction, options);
  }

  const sizes = new ResizeObserver(measure);
  sizes.observe(firstList);
  sizes.observe(viewport);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updatePlayback();
  });
  visibility.observe(ribbon);
  reducedMotion.addEventListener('change', updatePlayback, options);
  updatePlayback();

  return {
    destroy() {
      cancelAnimationFrame(frame);
      listeners.abort();
      visibility.disconnect();
      sizes.disconnect();
    }
  };
}
