import { mount } from 'svelte';
import LandingPage from './LandingPage.svelte';
import { seasonalHeroes } from './seasonal-hero.js';

const target = document.getElementById('landing-app');
if (target) {
  const appOrigin = document.querySelector('meta[name="app-origin"]')?.content || '';
  const { hostname, search } = window.location;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  const params = new URLSearchParams(search);
  const eventPreview = local && params.get('preview-evento') === 'baile-das-bruxas';
  const requestedSeason = params.get('preview-tema');
  const seasonPreview = local && Object.hasOwn(seasonalHeroes, requestedSeason) ? requestedSeason : null;
  const eventData = document.getElementById('site-event-data');
  const siteEvent = eventData ? JSON.parse(eventData.textContent) : null;
  const heroData = document.getElementById('hero-event-data');
  const heroEvents = heroData ? JSON.parse(heroData.textContent) : [];
  const metricsData = document.getElementById('social-metrics-data');
  const socialMetrics = metricsData ? JSON.parse(metricsData.textContent) : {};
  const scheduleData = document.getElementById('public-schedule-data');
  const schoolSchedule = scheduleData ? JSON.parse(scheduleData.textContent) : undefined;
  mount(LandingPage, { target, props: { appOrigin, eventPreview, siteEvent, heroEvents, seasonPreview, socialMetrics, schoolSchedule } });
  document.getElementById('landing-initial')?.remove();

  const anchor = window.location.hash.slice(1);
  if (anchor && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
    requestAnimationFrame(() => {
      if (window.location.hash.slice(1) === anchor) {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'instant' });
      }
    });
  }
}
