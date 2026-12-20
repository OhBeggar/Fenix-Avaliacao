import { mount } from 'svelte';
import AdminTurmaPage from './AdminTurmaPage.svelte';
import '../evaluation/base.css';

const target = document.getElementById('admin-turma-app');
const dataElement = document.getElementById('admin-turma-data');
if (target && dataElement) {
  mount(AdminTurmaPage, { target, props: { data: JSON.parse(dataElement.textContent || '{}') } });
}
