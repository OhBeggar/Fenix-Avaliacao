const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

process.env.EVALUATIONS_DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.ADMIN_COOKIE_SECRET = 'test-admin-cookie-secret';
process.env.PUBLIC_BASE_URL = 'https://fenix.example.org';
process.env.SMTP_USER = ' ';
process.env.SMTP_PASS = ' ';

const app = require('../app');
const { db } = require('../src/db');
const students = require('../src/services/evaluation-service');
const recruitment = require('../src/services/recruitment-service');
const { selectionEvent, RESULT_WINDOW_DAYS } = require('../src/services/recruitment-event');

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Rio_Branco', dateStyle: 'short', timeStyle: 'short',
});
const local = (minutes) => clock.format(new Date(Date.now() + minutes * 60_000)).replace(' ', 'T');

const schedule = [
  { kind: 'required', start: '19:00', end: '21:00' },
  { kind: 'extra', start: '18:00', end: '21:00' },
  { kind: 'extra', start: '18:00', end: '21:00' },
  { kind: 'extra', start: '18:00', end: '21:00' },
  { kind: 'extra', start: '18:00', end: '21:00' },
  { kind: 'extra', start: '18:00', end: '21:00' },
  { kind: 'extra', start: '18:00', end: '21:00' },
];

test('a selecao de bolsistas entra na agenda e acompanha o ciclo: inscricao, divulgacao e resultado', async (t) => {
  students.addTeacher('Professor Teste', 'senha-teste');
  const teacher = students.getTeacherList().find((row) => row.name === 'Professor Teste');
  students.createTurma('Turma de selecao', teacher.id, 'codigo-teste');
  const turma = students.getTurmas().find((row) => row.name === 'Turma de selecao');

  const dates = {
    opensAt: local(-60), closesAt: local(60), auditionAt: local(120), resultsAt: local(2880),
  };
  const instant = (value) => Date.parse(`${value}:00-05:00`);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;

  const clockAnchor = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now: clockAnchor });

  const edition = recruitment.saveEdition({
    title: 'Seleção de Bolsistas 2027.1', turmaId: turma.id, venue: 'Livraria Paim, 2º piso',
    ...dates, minAge: 17, maxAge: 35, minExtra: 2, vacancies: 60, schedule,
  });
  recruitment.advance(edition.id, 'draft');
  const setPhase = (phase) => db.prepare('UPDATE recruitment_editions SET phase = ? WHERE id = ?').run(phase, edition.id);
  const agenda = async () => (await fetch(origin + '/eventos')).text();

  // 1. Inscricoes abertas: o evento anuncia a inscricao.
  let event = selectionEvent();
  assert.equal(event.stage, 'open');
  assert.equal(event.kicker, 'Inscrições abertas');
  assert.equal(event.action, 'Fazer inscrição');
  assert.equal(event.href, '/seja-bolsista');
  assert.equal(event.date, dates.auditionAt.slice(0, 10));
  assert.match(event.note, /Inscrições até/);

  let page = await agenda();
  assert.match(page, /Seleção de Bolsistas 2027\.1/);
  assert.match(page, /Inscrições abertas/);
  assert.match(page, /href="\/seja-bolsista"/);

  const landing = await (await fetch(origin + '/')).text();
  assert.match(landing, /Inscrições abertas/);

  const calendar = await fetch(origin + '/eventos/bolsistas/calendario.ics');
  assert.equal(calendar.status, 200);
  assert.match(await calendar.text(), /SUMMARY:Seleção de Bolsistas 2027\.1/);

  // 2. Divulgacao: o evento passa a apontar para o resultado.
  setPhase('selection');
  t.mock.timers.setTime(instant(dates.closesAt) + 60_000);
  event = selectionEvent();
  assert.equal(event.stage, 'awaiting');
  assert.equal(event.kicker, 'Resultado previsto');
  assert.equal(event.action, 'Ver quando sai');
  assert.equal(event.href, `/seja-bolsista?edicao=${edition.id}#resultado`);
  assert.equal(event.date, dates.resultsAt.slice(0, 10));

  page = await agenda();
  assert.match(page, /Resultado previsto/);
  assert.match(page, /href="\/seja-bolsista\?edicao=\d+#resultado"/);

  // 3. Resultado publicado: o evento vira "Resultado disponivel".
  setPhase('closed');
  t.mock.timers.setTime(instant(dates.resultsAt) + 60_000);
  event = selectionEvent();
  assert.equal(event.stage, 'completed');
  assert.equal(event.kicker, 'Resultado disponível');
  assert.equal(event.action, 'Ver resultado');
  assert.equal(event.calendar, undefined);

  page = await agenda();
  assert.match(page, /Resultado disponível/);
  assert.match(page, /href="\/seja-bolsista\?edicao=\d+#resultado"/);

  // 4. O resultado fica em destaque ate o inicio das aulas internas (7 dias).
  assert.equal(RESULT_WINDOW_DAYS, 7);
  t.mock.timers.setTime(instant(dates.resultsAt) + 6 * 86_400_000 + 23 * 3_600_000);
  assert.equal(selectionEvent()?.kicker, 'Resultado disponível');
  t.mock.timers.setTime(instant(dates.resultsAt) + 7 * 86_400_000);
  assert.equal(selectionEvent(), null);
  page = await agenda();
  assert.doesNotMatch(page, /Seleção de Bolsistas 2027\.1/);
  assert.equal((await fetch(origin + '/eventos/bolsistas/calendario.ics')).status, 404);

  // A consulta publica do resultado se encerra na mesma hora.
  const encerrada = await (await fetch(origin + '/seja-bolsista?edicao=' + edition.id)).text();
  assert.match(encerrada, /Consulta encerrada/);
  assert.match(encerrada, /data-selection-state="results-closed"/);

  // E a chave privada deixa de responder.
  assert.throws(
    () => recruitment.lookupPrivateResult(edition.id, 'RESULTADO-' + 'a'.repeat(24)),
    /A consulta do resultado desta edição foi encerrada/,
  );
});
