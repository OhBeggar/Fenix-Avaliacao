import { mount } from 'svelte';
import TurmasPage from './TurmasPage.svelte';
import '../evaluation/base.css';

const target = document.getElementById('turmas-app');
const dataElement = document.getElementById('turmas-data');
if (target && dataElement) {
  const data = JSON.parse(dataElement.textContent || '{}');
  window.TURMAS_CONFIG = data;
  mount(TurmasPage, { target, props: { data } });
  requestAnimationFrame(() => {
    const sources = ['/avatar.js?v=2', '/email-prompt.js?v=2'];
    if (data.webauthn?.enabled) sources.push('/webauthn.js?v=2', '/turmas-biometrics.js?v=1');
    sources.forEach((src) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      document.body.append(script);
    });
  });
}
