const test = require('node:test');
const assert = require('node:assert/strict');
const { selectionView } = require('../src/utils/recruitment-public');

// publicStage() do servico: 'closed' e 'selection' caem em 'awaiting';
// 'published' vira 'open' enquanto as inscricoes estao abertas.
const edicao = (extra = {}) => ({
  title: 'Seleção de Bolsistas 2027.1',
  opensAt: '2026-11-01T09:00',
  closesAt: '2026-11-30T18:00',
  auditionAt: '2026-12-12T18:00',
  resultsAt: '2026-12-15T07:00',
  now: '2026-12-05T10:00',
  stage: 'awaiting',
  phase: 'closed',
  ...extra,
});

const etapa = (view, label) => view.steps.find((step) => step.label === label);

test('a analise nao aparece concluida antes da selecao presencial', () => {
  const view = selectionView(edicao(), null);
  assert.equal(etapa(view, 'Inscrições').state, 'done');
  assert.equal(etapa(view, 'Seleção presencial').state, 'pending');
  assert.equal(etapa(view, 'Análise').state, 'pending');
  assert.equal(etapa(view, 'Divulgação').state, 'current');
});

test('nenhuma etapa aparece concluida depois de uma etapa pendente', () => {
  for (const now of ['2026-12-05T10:00', '2026-12-13T09:00', '2026-12-16T09:00']) {
    const view = selectionView(edicao({ now, phase: 'closed' }), null);
    const estados = view.steps.map((step) => step.state);
    const primeiraPendente = estados.indexOf('pending');
    if (primeiraPendente < 0) continue;
    assert.ok(
      estados.slice(primeiraPendente).every((estado) => estado !== 'done'),
      `etapa concluida depois de uma pendente (${now}): ${estados.join(', ')}`
    );
  }
});

test('com a selecao ja realizada a analise fica em andamento', () => {
  const view = selectionView(edicao({ phase: 'selection', now: '2026-12-12T19:00' }), null);
  assert.equal(etapa(view, 'Inscrições').state, 'done');
  assert.equal(etapa(view, 'Seleção presencial').state, 'done');
  assert.equal(etapa(view, 'Análise').state, 'current');
  assert.equal(etapa(view, 'Divulgação').state, 'pending');
});

test('com a divulgacao feita a linha do tempo fica inteira em concluido', () => {
  const view = selectionView(edicao({ now: '2026-12-16T09:00', stage: 'completed' }), null);
  assert.equal(etapa(view, 'Inscrições').state, 'done');
  assert.equal(etapa(view, 'Seleção presencial').state, 'done');
  assert.equal(etapa(view, 'Análise').state, 'done');
  assert.equal(etapa(view, 'Divulgação').state, 'done');
});
