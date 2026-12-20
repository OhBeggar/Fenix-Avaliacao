const test = require('node:test');
const assert = require('node:assert/strict');
const { eventCountdown, formatEventPrice, monthlyBallForecast, nextBallDate, schoolAge } = require('../src/utils/event-calendar.mjs');
const { createEventCalendar } = require('../src/utils/site-event-ics');

test('a agenda vira o dia e o mês pelo calendário de Rio Branco', () => {
  assert.equal(eventCountdown('2026-11-28', new Date('2026-11-28T04:59:59Z')), 'É amanhã');
  assert.equal(eventCountdown('2026-11-28', new Date('2026-11-28T05:00:00Z')), 'É hoje');
  assert.equal(nextBallDate(new Date('2026-11-29T04:59:59Z')), '2026-11-28');
  assert.equal(nextBallDate(new Date('2026-11-29T05:00:00Z')), '2026-12-26');
  const forecast = monthlyBallForecast(new Date('2026-11-29T05:00:00Z'));
  assert.equal(forecast.date, '2026-12-26');
  assert.equal(forecast.dateLabel, '26 de dezembro');
  assert.equal(forecast.status, 'Aguardando confirmação');
  assert.equal(schoolAge(new Date('2026-09-28T04:59:59Z')), 27);
  assert.equal(schoolAge(new Date('2026-09-28T05:00:00Z')), 28);
});

test('a entrada exibe valores numéricos em reais e preserva condições escritas', () => {
  for (const [input, expected] of [
    ['30', 'R$ 30,00'], ['30,5', 'R$ 30,50'], ['30.50', 'R$ 30,50'],
    ['R$ 1.234,56', 'R$ 1.234,56'], ['0', 'R$ 0,00'],
    ['Gratuito', 'Gratuito'], ['R$ 30,00 antecipado', 'R$ 30,00 antecipado'], ['', ''],
  ]) assert.equal(formatEventPrice(input), expected);
});

test('o calendário mantém o horário do Acre e o texto do evento', () => {
  const event = {
    id: 4,
    revision: 2,
    title: 'Baile, música e dança',
    description: 'Apresentações à noite. '.repeat(7).trim(),
    note: '',
    date: '2026-11-28',
    time: '21:00',
    venue: 'Livraria Paim\nRio Branco, AC',
  };
  const file = createEventCalendar(event, 'https://ohbeggar.us.kg/eventos/4', new Date('2026-11-19T20:00:00Z'));
  const unfolded = file.replace(/\r\n /g, '');
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  assert.match(unfolded, /DTSTART:20261129T020000Z/);
  assert.ok(unfolded.includes('LOCATION:Livraria Paim\\nRio Branco\\, AC'));
  assert.ok(unfolded.includes('DESCRIPTION:' + event.description));
  assert.match(unfolded, /SEQUENCE:2/);
});
