let activeThemeTransition;

export function transitionLandingTheme(theme, update) {
  const root = document.documentElement;
  const pending = activeThemeTransition;
  if (pending) {
    activeThemeTransition = undefined;
    pending.skipTransition();
    delete root.dataset.landingThemeTransition;
  }

  if (pending || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }

  root.dataset.landingThemeTransition = theme;
  const transition = document.startViewTransition(() => {
    if (activeThemeTransition === transition) return update();
  });
  activeThemeTransition = transition;
  // Uma segunda alternância pode cancelar a captura antes de ela ficar pronta.
  transition.ready.catch(() => {});

  const clear = () => {
    if (activeThemeTransition !== transition) return;
    activeThemeTransition = undefined;
    delete root.dataset.landingThemeTransition;
  };
  transition.finished.then(clear, clear);
}

export function setupLandingMotion(hero) {
  const motion = window.matchMedia('(min-width: 1021px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)');
  const segmented = window.matchMedia('(horizontal-viewport-segments: 2), (vertical-viewport-segments: 2)');
  let frame;
  let enabled;

  function syncPhoto() {
    frame = undefined;
    const bounds = hero.getBoundingClientRect();
    const distance = Math.min(bounds.height, Math.max(0, -bounds.top));
    hero.style.setProperty('--hero-photo-offset', `${distance * .06}px`);
  }

  function onScroll() {
    if (enabled && frame === undefined) frame = requestAnimationFrame(syncPhoto);
  }

  function syncMotion() {
    enabled = motion.matches && !segmented.matches;
    if (enabled) {
      onScroll();
      return;
    }

    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    hero.style.removeProperty('--hero-photo-offset');
  }

  syncMotion();
  motion.addEventListener('change', syncMotion);
  segmented.addEventListener('change', syncMotion);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  return () => {
    motion.removeEventListener('change', syncMotion);
    segmented.removeEventListener('change', syncMotion);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
