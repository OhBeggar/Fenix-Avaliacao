import { mount } from 'svelte';
import LoginPage from './LoginPage.svelte';

const target = document.getElementById('login-app');
const dataElement = document.getElementById('login-data');
const fallback = target?.querySelector('form');
const portrait = document.querySelector('.professor-portrait');

function mostrarRetrato(source) {
  if (source) portrait?.setAttribute('src', source);
  else portrait?.removeAttribute('src');
}

if (fallback && dataElement) {
  try {
    const data = JSON.parse(dataElement.textContent);
    const fields = new FormData(fallback);
    const initial = {
      name: fields.get('name'),
      password: fields.get('password'),
      focus: fallback.contains(document.activeElement) ? document.activeElement.name : '',
    };
    fallback.remove();
    mount(LoginPage, { target, props: { data, initial, mostrarRetrato } });
  } catch {
    target.replaceChildren(fallback);
  }
}
