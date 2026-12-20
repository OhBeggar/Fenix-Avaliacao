import { seasonalTheme } from './seasonal-calendar.mjs';

const root = document.documentElement;
const hero = document.querySelector('.journey-hero');
const note = document.querySelector('[data-season-note]');
const labels = {
  carnaval: 'Temporada de Carnaval',
  'sao-joao': 'Temporada de São João',
  natal: 'Boas festas',
  'ano-novo': 'Um novo ano de dança',
  'dia-da-mulher': 'Dia Internacional da Mulher',
  'dia-internacional-da-danca': 'Dia Internacional da Dança',
  'dia-das-maes': 'Dia das Mães',
  pascoa: 'Páscoa',
  'dia-dos-namorados': 'Dia dos Namorados',
  'dia-dos-pais': 'Dia dos Pais',
  'aniversario-fenix': 'Aniversário da Fênix',
  'dia-da-musica': 'Dia Internacional da Música',
  'dia-dos-professores': 'Dia dos Professores',
  'dia-das-bruxas': 'Halloween · Dia do Saci',
  'consciencia-negra': 'Dia da Consciência Negra',
  'dia-do-samba': 'Dia Nacional do Samba',
  'dia-do-tango': 'Dia do Tango',
  'dia-do-forro': 'Dia Nacional do Forró',
};

const localPreview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  ? new URLSearchParams(location.search).get('preview-tema')
  : null;

function applySeason() {
  const season = localPreview || seasonalTheme();
  if (season) {
    root.dataset.estacao = season;
    hero?.setAttribute('data-season', season);
    if (note && labels[season]) {
      note.textContent = labels[season];
      note.hidden = false;
    }
  } else {
    delete root.dataset.estacao;
    hero?.removeAttribute('data-season');
    if (note) note.hidden = true;
  }
}

applySeason();
const refresh = () => { if (!document.hidden && !localPreview) applySeason(); };
window.setInterval(refresh, 60_000);
document.addEventListener('visibilitychange', refresh);

