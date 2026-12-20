import { mount } from 'svelte';
import AdminPage from './AdminPage.svelte';
import '../evaluation/base.css';

const target = document.getElementById('admin-app');
const dataElement = document.getElementById('admin-data');
if (target && dataElement) {
  mount(AdminPage, { target, props: { data: JSON.parse(dataElement.textContent || '{}') } });
}
