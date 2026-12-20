import { mount } from 'svelte';
import AdminLoginPage from './AdminLoginPage.svelte';
import '../evaluation/base.css';

const target = document.getElementById('admin-login-app');
const dataElement = document.getElementById('admin-login-data');
if (target && dataElement) {
  mount(AdminLoginPage, { target, props: { data: JSON.parse(dataElement.textContent || '{}') } });
}
