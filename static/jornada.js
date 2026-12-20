const journey = document.querySelector('.journey');
const header = journey.querySelector('.journey-header');
const nav = journey.querySelector('.journey-section-nav');
const links = [...nav.querySelectorAll('a[href^="#"]')];
const sections = links.map(link => document.getElementById(link.hash.slice(1)));

journey.classList.add('journey-enhanced');

let pendingFrame;
let activeIndex = -1;

function updateActiveSection() {
  pendingFrame = undefined;
  const navBottom = nav.getBoundingClientRect().bottom;
  const marker = Math.max(navBottom + 24, window.innerHeight * 0.38);
  let nextIndex = -1;

  if (sections[0].getBoundingClientRect().top <= marker) {
    nextIndex = sections.findLastIndex(section => section.getBoundingClientRect().top <= marker);
    const pageBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    if (pageBottom) nextIndex = sections.length - 1;
  }

  if (nextIndex === activeIndex) return;
  links[activeIndex]?.removeAttribute('aria-current');
  links[nextIndex]?.setAttribute('aria-current', 'location');
  activeIndex = nextIndex;
}

function scheduleUpdate() {
  if (pendingFrame === undefined) pendingFrame = requestAnimationFrame(updateActiveSection);
}

function syncLayout() {
  journey.style.setProperty('--journey-header-actual', `${header.offsetHeight}px`);
  journey.style.setProperty('--journey-nav-height', `${nav.offsetHeight}px`);
  scheduleUpdate();
}

window.addEventListener('scroll', scheduleUpdate, { passive: true });
window.addEventListener('resize', syncLayout);
window.addEventListener('pageshow', syncLayout);
if ('ResizeObserver' in window) {
  const observer = new ResizeObserver(syncLayout);
  observer.observe(header);
  observer.observe(nav);
}
syncLayout();

const simulatorTrigger = document.getElementById('journey-open-simulator');
const simulatorDialog = document.getElementById('journey-simulator');
const simulatorStatus = simulatorDialog.querySelector('.journey-simulator-loading');
const simulatorRetry = simulatorDialog.querySelector('.journey-simulator-retry');
let simulatorLoad;

function openSimulator() {
  if (!simulatorDialog.open) simulatorDialog.showModal();
  if (simulatorLoad) return;

  simulatorRetry.hidden = true;
  simulatorStatus.hidden = false;
  simulatorStatus.textContent = 'Carregando o simulador…';
  simulatorLoad = import('/app-svelte/journey-simulator.js?v=2')
    .then(() => {
      simulatorStatus.hidden = true;
    })
    .catch(() => {
      simulatorLoad = undefined;
      simulatorStatus.textContent = 'O simulador não carregou. Tente novamente.';
      simulatorRetry.hidden = false;
    });
}

if (typeof simulatorDialog.showModal === 'function') {
  simulatorTrigger.parentElement.hidden = false;
  simulatorTrigger.addEventListener('click', openSimulator);
  simulatorRetry.addEventListener('click', openSimulator);
  simulatorDialog.addEventListener('close', () => simulatorTrigger.focus({ preventScroll: true }));
}
