import { mount } from 'svelte';
import ComingSoonPage from './ComingSoonPage.svelte';
import '../evaluation/base.css';

const target = document.getElementById('coming-soon-app');
const dataElement = document.getElementById('coming-soon-data');
if (target && dataElement) {
  mount(ComingSoonPage, { target, props: { data: JSON.parse(dataElement.textContent || '{}') } });
}
