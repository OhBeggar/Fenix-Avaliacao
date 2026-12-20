const test = require('node:test');
const assert = require('node:assert/strict');
const { seasonalTheme } = require('../src/utils/seasonal-calendar.mjs');

test('o Carnaval começa na sexta e termina na Quarta-feira de Cinzas em Rio Branco', () => {
  // Em 2027, a Quarta-feira de Cinzas cai em 10 de fevereiro.
  assert.equal(seasonalTheme(new Date('2027-02-05T04:59:59Z')), null);
  assert.equal(seasonalTheme(new Date('2027-02-05T05:00:00Z')), 'carnaval');
  assert.equal(seasonalTheme(new Date('2027-02-11T04:59:59Z')), 'carnaval');
  assert.equal(seasonalTheme(new Date('2027-02-11T05:00:00Z')), null);
});

test('o tema acompanha o Carnaval quando cai em março', () => {
  assert.equal(seasonalTheme(new Date('2030-02-28T12:00:00Z')), null);
  assert.equal(seasonalTheme(new Date('2030-03-01T12:00:00Z')), 'carnaval');
  assert.equal(seasonalTheme(new Date('2030-03-06T12:00:00Z')), 'carnaval');
  assert.equal(seasonalTheme(new Date('2030-03-07T12:00:00Z')), null);
});

test('São João cobre a segunda quinzena de junho no horário de Rio Branco', () => {
  assert.equal(seasonalTheme(new Date('2027-06-16T04:59:59Z')), null);
  assert.equal(seasonalTheme(new Date('2027-06-16T05:00:00Z')), 'sao-joao');
  assert.equal(seasonalTheme(new Date('2027-07-01T04:59:59Z')), 'sao-joao');
  assert.equal(seasonalTheme(new Date('2027-07-01T05:00:00Z')), null);
});

test('o Natal acende de 15 a 25 de dezembro no horário de Rio Branco', () => {
  assert.equal(seasonalTheme(new Date('2026-12-15T04:59:59Z')), null);
  assert.equal(seasonalTheme(new Date('2026-12-15T05:00:00Z')), 'natal');
  assert.equal(seasonalTheme(new Date('2026-12-26T04:59:59Z')), 'natal');
  assert.equal(seasonalTheme(new Date('2026-12-26T05:00:00Z')), null);
});

test('o Ano-Novo atravessa a virada e termina no fim de 1º de janeiro', () => {
  assert.equal(seasonalTheme(new Date('2026-12-31T04:59:59Z')), null);
  assert.equal(seasonalTheme(new Date('2026-12-31T05:00:00Z')), 'ano-novo');
  assert.equal(seasonalTheme(new Date('2027-01-01T05:00:00Z')), 'ano-novo');
  assert.equal(seasonalTheme(new Date('2027-01-02T04:59:59Z')), 'ano-novo');
  assert.equal(seasonalTheme(new Date('2027-01-02T05:00:00Z')), null);
});

test('as homenagens e o Dia dos Namorados se repetem pela data em Rio Branco', () => {
  for (const [day, theme] of [['03-08', 'dia-da-mulher'], ['06-12', 'dia-dos-namorados'], ['11-20', 'consciencia-negra']]) {
    for (const year of [2026, 2027]) {
      assert.equal(seasonalTheme(new Date(`${year}-${day}T04:59:59Z`)), null);
      assert.equal(seasonalTheme(new Date(`${year}-${day}T05:00:00Z`)), theme);
    }
  }
});

test('Páscoa acompanha o domingo móvel e Dia dos Pais o segundo domingo de agosto', () => {
  assert.equal(seasonalTheme(new Date('2026-04-03T12:00:00Z')), null);
  assert.equal(seasonalTheme(new Date('2026-04-05T12:00:00Z')), 'pascoa');
  assert.equal(seasonalTheme(new Date('2027-03-28T12:00:00Z')), 'pascoa');
  assert.equal(seasonalTheme(new Date('2026-08-02T12:00:00Z')), null);
  assert.equal(seasonalTheme(new Date('2026-08-09T12:00:00Z')), 'dia-dos-pais');
  assert.equal(seasonalTheme(new Date('2027-08-08T12:00:00Z')), 'dia-dos-pais');
  assert.equal(seasonalTheme(new Date('2027-08-15T12:00:00Z')), null);
});

test('a homenagem do dia tem prioridade quando coincide com o Carnaval', () => {
  assert.equal(seasonalTheme(new Date('2038-03-07T12:00:00Z')), 'carnaval');
  assert.equal(seasonalTheme(new Date('2038-03-08T12:00:00Z')), 'dia-da-mulher');
  assert.equal(seasonalTheme(new Date('2038-03-09T12:00:00Z')), 'carnaval');
});
