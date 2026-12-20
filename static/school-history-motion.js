import { setupHistoria } from './historia-motion.js';

const clampProgress = (value) => Math.max(0, Math.min(1, value));

function startHistory(container, onActive) {
  const historyPage = container.querySelector('.school-history');
  const progressBar = container.querySelector('.school-history-progress');
  const portrait = historyPage.querySelector('.story-portrait-frame');
  const chapters = historyPage.querySelector('.school-history-chapters');
  const panel = historyPage.querySelector('.historia-cena');
  const timelineProgress = panel.querySelector('.trilho-preenchimento');
  const milestones = [...historyPage.querySelectorAll('.tl-item')];
  const chaptersToReveal = [...historyPage.querySelectorAll('[data-history-reveal]')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stackedTimeline = window.matchMedia('(max-width: 900px)');
  const portraitMotion = window.matchMedia('(min-width: 901px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const listeners = new AbortController();
  const { signal } = listeners;
  let frame = null;
  let revealObserver;
  let readingLine = 0;
  let layoutChanged = true;

  function observeReveals() {
    revealObserver?.disconnect();
    for (const block of chaptersToReveal) block.classList.remove('history-awaiting');
    if (reducedMotion.matches || !('IntersectionObserver' in window)) return;

    revealObserver = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.remove('history-awaiting');
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -20px' });

    for (const block of chaptersToReveal) {
      if (block.getBoundingClientRect().top < window.innerHeight) continue;
      block.classList.add('history-awaiting');
      revealObserver.observe(block);
    }
  }

  function updateAnchorOffset() {
    const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const panelStyle = getComputedStyle(panel);
    const offset = stackedTimeline.matches && panelStyle.position === 'sticky'
      ? Math.max(0, parseFloat(panelStyle.top) + panel.offsetHeight - inset) + 12
      : 0;
    historyPage.style.setProperty('--history-panel-offset', `${offset}px`);
    const margin = parseFloat(getComputedStyle(milestones[0]).scrollMarginTop) || 0;
    readingLine = inset + margin + 20;
  }

  function renderScroll() {
    frame = null;
    if (layoutChanged) {
      updateAnchorOffset();
      layoutChanged = false;
    }

    const root = document.scrollingElement;
    const pageProgress = clampProgress(root.scrollTop / Math.max(1, root.scrollHeight - root.clientHeight));
    const chapterBounds = chapters.getBoundingClientRect();
    const chapterProgress = clampProgress((root.clientHeight * 0.72 - chapterBounds.top) / chapterBounds.height);
    const portraitProgress = portraitMotion.matches
      ? clampProgress(-portrait.getBoundingClientRect().top / portrait.offsetHeight + 0.2)
      : 0;

    progressBar.style.setProperty('--history-progress', pageProgress);
    chapters.style.setProperty('--history-chapter-progress', chapterProgress);
    portrait.style.setProperty('--history-portrait-shift', `${portraitProgress * 2.5}%`);
  }

  function scheduleScroll() {
    if (frame === null) frame = requestAnimationFrame(renderScroll);
  }

  function scheduleLayout() {
    layoutChanged = true;
    scheduleScroll();
  }

  historyPage.classList.add('is-scroll-ready');
  renderScroll();
  observeReveals();
  window.addEventListener('scroll', scheduleScroll, { passive: true, signal });
  window.addEventListener('resize', scheduleLayout, { signal });

  const timeline = setupHistoria(milestones, {
    linhaDeAtivacao: () => readingLine,
    aoMudar: onActive,
    aoAndamento(value) {
      timelineProgress.style.transform = `scaleX(${value})`;
    },
  });

  const layoutObserver = new ResizeObserver(scheduleLayout);
  layoutObserver.observe(historyPage);
  layoutObserver.observe(panel);
  reducedMotion.addEventListener('change', observeReveals, { signal });
  portraitMotion.addEventListener('change', scheduleScroll, { signal });
  return () => {
    listeners.abort();
    revealObserver?.disconnect();
    layoutObserver.disconnect();
    timeline.destruir();
    if (frame !== null) cancelAnimationFrame(frame);
  };
}

export function enhanceSchoolHistory(container, onActive) {
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  let stop = startHistory(container, onActive);
  window.addEventListener('pagehide', () => {
    stop?.();
    stop = undefined;
  }, { signal });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && !stop) stop = startHistory(container, onActive);
  }, { signal });

  return () => {
    lifecycle.abort();
    stop?.();
  };
}
