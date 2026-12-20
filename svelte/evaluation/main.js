import { mount } from 'svelte';
import EvaluationApp from './EvaluationApp.svelte';
import { offlineEvaluation } from './offline-scores.js';
import './base.css';

const target = document.getElementById('evaluation-app');
const dataElement = document.getElementById('evaluation-data');

async function start() {
  if (!target) return;
  const data = dataElement ? JSON.parse(dataElement.textContent) : await offlineEvaluation().catch(() => null);
  if (data) {
    mount(EvaluationApp, { target, props: { data } });
  } else {
    const message = document.createElement('p');
    message.textContent = 'Abra esta ficha com conexão antes de usar durante uma queda.';
    message.setAttribute('role', 'status');
    target.append(message);
  }
}

void start();
