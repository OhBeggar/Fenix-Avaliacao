import { mount } from 'svelte';
import AuthFormPage from './AuthFormPage.svelte';
import '../evaluation/base.css';

const target = document.getElementById('auth-form-app');
const dataElement = document.getElementById('auth-form-data');
if (target && dataElement) {
  mount(AuthFormPage, { target, props: { data: JSON.parse(dataElement.textContent || '{}') } });
}
