import { flushSync, mount } from 'svelte';
import SchoolHistoryPage from './SchoolHistoryPage.svelte';

const initial = document.getElementById('school-history-initial');
const target = document.getElementById('school-history-app');

if (target && initial) {
  const appOrigin = document.querySelector('meta[name="app-origin"]')?.content || '';
  flushSync(() => mount(SchoolHistoryPage, { target, props: { appOrigin } }));
  initial.remove();

  const anchor = window.location.hash;
  const navigation = performance.getEntriesByType('navigation')[0];
  if (anchor && navigation?.type === 'navigate') {
    const alignAnchor = () => requestAnimationFrame(() => {
      if (window.location.hash === anchor) {
        document.getElementById(anchor.slice(1))?.scrollIntoView({ behavior: 'instant' });
      }
    });
    if (document.readyState === 'complete') alignAnchor();
    else window.addEventListener('pageshow', alignAnchor, { once: true });
  }
}
