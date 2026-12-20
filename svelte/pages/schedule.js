import { mount } from 'svelte';
import SchedulePage from './SchedulePage.svelte';

const target = document.getElementById('schedule-app');
if (target) {
  const scheduleData = document.getElementById('public-schedule-data');
  const schoolSchedule = scheduleData ? JSON.parse(scheduleData.textContent) : undefined;
  mount(SchedulePage, { target, props: { schoolSchedule } });
}
