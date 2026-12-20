const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHash } = require('node:crypto');

process.env.EVALUATIONS_DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'teste-secretaria-offline';
process.env.ADMIN_COOKIE_SECRET = 'teste-segredo-offline';
const app = require('../app');
const evaluations = require('../src/services/evaluation-service');
const recruitment = require('../src/services/recruitment-service');
const { db } = require('../src/db');

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Rio_Branco', dateStyle: 'short', timeStyle: 'short',
});
const local = minutes => clock.format(new Date(Date.now() + minutes * 60_000)).replace(' ', 'T');

test('audition offline preserves authorization, score conflicts and one arrival per registration', async t => {
  const teacherName = 'Avaliadora Offline';
  const teacherPassword = 'senha-teste-offline';
  evaluations.addTeacher(teacherName, teacherPassword);
  const teacher = evaluations.getTeacherList().find(row => row.name === teacherName);
  evaluations.createTurma('Turma beta offline', teacher.id);
  const turma = evaluations.getTurmas().find(row => row.name === 'Turma beta offline');
  evaluations.createCandidate({ name: 'Candidata de Teste', gender: 'female', status: 'Bolsista', turma_id: turma.id });
  const candidate = evaluations.getCandidatesByTurma(turma.id)[0];
  const pin = evaluations.generateSessionCode(turma.id);
  const { id: edition } = recruitment.saveEdition({
    title: 'Seleção offline', turmaId: turma.id, venue: 'Salão de teste',
    opensAt: local(-60), closesAt: local(60), auditionAt: local(120), resultsAt: local(2880),
    minExtra: 1, schedule: [{ kind: 'required', start: '19:00', end: '21:00' }, { kind: 'extra', start: '18:00', end: '21:00' }],
  });
  recruitment.advance(edition, 'draft');
  const registration = recruitment.register(edition, {
    name: 'Inscrita de Teste', birthDate: '2000-01-01', sex: 'female', phone: '68999990000', days: ['0', '1'],
  });
  const { id: personId } = recruitment.panel(edition).applications[0];
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const notes = '/api/audicao-offline/notas/' + turma.id;
  const reception = '/api/audicao-offline/recepcao/' + edition;
  const client = () => {
    const cookies = new Map();
    return async (path, body, csrf) => {
      const response = await fetch(origin + path, {
        redirect: 'manual', method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
        headers: {
          Cookie: [...cookies.values()].join('; '), Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf || '' } : {}),
        },
      });
      for (const part of response.headers.getSetCookie()) {
        const cookie = part.split(';', 1)[0];
        cookies.set(cookie.split('=', 1)[0], cookie);
      }
      return response;
    };
  };
  const shell = await fetch(origin + '/evaluation-offline-shell');
  assert.equal(shell.status, 200);
  const shellHtml = await shell.text();
  assert.doesNotMatch(shellHtml, /evaluation-data|Avaliadora Offline|Candidata de Teste/);
  assert.match(shellHtml, /evaluation-svelte\/evaluation\.js\?v=audicao4/);

  const professor = client();
  const secretary = client();
  assert.equal((await professor(notes)).status, 401);
  assert.equal((await secretary(reception)).status, 401);
  assert.equal((await professor('/login', { name: teacherName, password: teacherPassword })).status, 200);
  assert.equal((await professor(notes)).status, 409);
  const room = await (await professor('/turmas/' + encodeURIComponent(teacherName))).text();
  const csrf = room.match(/"csrfToken"\s*:\s*"([^"]+)"/)?.[1] || room.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(csrf);
  const pinAccess = await professor('/turmas/evaluate-access', { turmaId: turma.id, code: pin }, csrf);
  const access = await pinAccess.json();
  assert.equal(access.success, true);
  const sheet = await professor(access.redirectUrl);
  assert.equal(sheet.status, 200);
  assert.equal(sheet.headers.get('cache-control'), 'no-store');
  const sheetHtml = await sheet.text();
  if (sheetHtml.includes('id="evaluation-data"')) {
    const data = JSON.parse(sheetHtml.match(/<script id="evaluation-data" type="application\/json">([\s\S]+?)<\/script>/)[1]);
    assert.equal(data.offline.owner, teacher.id);
    assert.equal(data.offline.session, evaluations.getOpenEvaluationSessionForTurma(turma.id).id);
  }
  const preparedResponse = await professor(notes);
  assert.equal(preparedResponse.headers.get('cache-control'), 'no-store');
  const prepared = await preparedResponse.json();
  assert.deepEqual(prepared.workspace.candidates.map(row => row.name), ['Candidata de']);
  const body = {
    owner: teacher.id, session: prepared.workspace.session,
    changes: [{ id: candidate.id, criterion: 'passos', base: '', value: '8' }],
  };
  assert.equal((await professor(notes, body)).status, 403);
  assert.equal((await professor(notes, { ...body, owner: teacher.id + 1 }, prepared.csrf)).status, 409);
  assert.equal((await professor(notes, { ...body, changes: [{ ...body.changes[0], criterion: 'inexistente' }] }, prepared.csrf)).status, 400);
  assert.deepEqual(await (await professor(notes, body, prepared.csrf)).json(), { conflicts: [] });
  assert.deepEqual(await (await professor(notes, body, prepared.csrf)).json(), { conflicts: [] });
  const conflict = { ...body, changes: [{ ...body.changes[0], value: '6' }] };
  assert.deepEqual((await (await professor(notes, conflict, prepared.csrf)).json()).conflicts,
    [{ id: candidate.id, criterion: 'passos', current: '8' }]);
  assert.equal(evaluations.getEvaluatorScores(teacher.id, turma.id)[candidate.id].passos, '8');
  evaluations.endSessionByTurma(turma.id);
  assert.equal((await professor(notes, body, prepared.csrf)).status, 409);

  await secretary('/admin/login', { password: process.env.ADMIN_PASSWORD });
  assert.equal((await professor(reception)).status, 401);
  const admin = await (await secretary(reception)).json();
  const [person] = admin.workspace.candidates;
  assert.deepEqual(Object.keys(person).sort(), ['arrivalAt', 'codeHash', 'id', 'name', 'protocol']);
  assert.equal(person.codeHash, createHash('sha256').update(registration.qrToken).digest('hex'));
  const before = recruitment.panel(edition).applications[0];
  const arrival = { arrivals: [{ id: personId, capturedAt: Date.now() - 10 * 60_000 }] };
  assert.deepEqual(await (await secretary(reception, arrival, admin.csrf)).json(), { rejected: [] });
  assert.deepEqual(await (await secretary(reception, arrival, admin.csrf)).json(), { rejected: [] });
  const stored = db.prepare('SELECT arrivalAt, revision FROM recruitment_applications WHERE id = ?').get(personId);
  assert.equal(stored.arrivalAt, local(-10));
  assert.equal(stored.revision, before.revision + 1);
  recruitment.advance(edition, 'published');
  assert.equal((await secretary(reception)).status, 409);
  assert.deepEqual(await (await secretary(reception, arrival, admin.csrf)).json(), { rejected: [] });
});

