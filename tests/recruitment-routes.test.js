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
const config = require('../src/config');
const { db } = require('../src/db');
const { signAdminPayload } = require('../src/utils/admin-auth');
const students = require('../src/services/evaluation-service');
const recruitment = require('../src/services/recruitment-service');

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Rio_Branco', dateStyle: 'short', timeStyle: 'short',
});
const local = (minutes) => clock.format(new Date(Date.now() + minutes * 60_000)).replace(' ', 'T');

test('Seleção de bolsistas: inscrição, recepção, matrícula idempotente e resultado sem dados pessoais', async (t) => {
  students.addTeacher('Professor Teste', 'senha-teste');
  const teacher = students.getTeacherList().find((row) => row.name === 'Professor Teste');
  students.createTurma('Turma de seleção', teacher.id, 'codigo-teste');
  const turma = students.getTurmas().find((row) => row.name === 'Turma de seleção');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const publicPage = '/seja-bolsista';
  const api = '/admin/bolsistas/api';
  const send = (path, options = {}) => fetch(origin + path, { redirect: 'manual', ...options });
  async function adminSession() {
    const cookie = `${config.adminCookieName}=${signAdminPayload({
      type: 'admin', iat: Date.now(), exp: Date.now() + 3_600_000,
    })}`;
    const dashboard = await send('/admin', { headers: { Cookie: cookie } });
    assert.match(dashboard.headers.get('permissions-policy'), /camera=\(self\)/);
    const adminHtml = await dashboard.text();
    const csrf = adminHtml.match(/"csrfToken":\s*"([^"]+)"/)?.[1] || adminHtml.match(/input\.value = "([^"]+)"/)?.[1];
    assert.ok(csrf);
    return (path, body, token = csrf) => send(path, { method: 'POST', body: JSON.stringify(body), headers: {
      Cookie: cookie, Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': token,
    } });
  }
  const post = await adminSession();
  const setup = {
    title: 'Seleção de teste', turmaId: turma.id, venue: 'Salão de teste',
    opensAt: local(-60), closesAt: local(60), auditionAt: local(120), resultsAt: local(2880),
    minAge: 17, maxAge: 32, minExtra: 2, vacancies: 1,
    schedule: [
      { kind: 'required', start: '19:00', end: '21:00' },
      { kind: 'extra', start: '18:00', end: '21:00' },
      { kind: 'extra', start: '18:00', end: '21:00' },
    ],
  };
  assert.equal((await send('/em-breve')).headers.get('location'), publicPage);
  assert.equal((await send(api)).status, 302);
  assert.match(await (await send(publicPage)).text(), /data-selection-state="no-edition"/);
  const created = await post(api, setup);
  assert.equal(created.status, 200);
  const { edition: { id } } = await created.json();
  assert.equal((await send(`${publicPage}?edicao=${id}`)).status, 404);
  assert.match(await (await send(publicPage)).text(), /data-selection-state="no-edition"/);
  const editionApi = `${api}/${id}`;
  const advance = async (phase) => {
    const response = await post(editionApi + '/etapa', { phase });
    assert.equal(response.status, 200);
  };
  await advance('draft');
  const clockAnchor = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now: clockAnchor });
  const instant = (value) => Date.parse(value + ':00-05:00');
  const pageAt = async (timestamp) => {
    t.mock.timers.setTime(timestamp);
    const response = await send(publicPage);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.text();
  };
  const opening = instant(setup.opensAt);
  const closing = instant(setup.closesAt);
  const audition = instant(setup.auditionAt);
  const publication = instant(setup.resultsAt);
  assert.match(await pageAt(opening - 1), /data-selection-state="upcoming"/);
  assert.doesNotMatch(await pageAt(opening - 1), /id="inscricao"/);
  assert.match(await pageAt(opening), /data-selection-state="open"/);
  assert.match(await pageAt(closing - 1), /id="inscricao"/);
  assert.match(await pageAt(closing), /data-selection-state="registration-closed"/);
  assert.doesNotMatch(await pageAt(closing), /id="inscricao"/);
  assert.match(await pageAt(audition), /data-selection-state="audition"/);
  assert.match(await pageAt(publication), /data-selection-state="awaiting"/);
  assert.doesNotMatch(await pageAt(publication), /Nomes autorizados para divulgação/);
  t.mock.timers.setTime(clockAnchor);
  const form = await send(publicPage);
  const html = await form.text();
  assert.match(html, /Inscrições abertas/);
  assert.match(html, /Segunda-feira \*/);
  const formCookie = form.headers.get('set-cookie').split(';')[0];
  const publicToken = html.match(/name="_csrf" value="([^"]+)"/)[1];
  const birthday = Number(local(0).slice(0, 4)) - 22 + '-01-01';
  const submit = (name, selection, token = publicToken, email = '', birthDate = birthday) => {
    const params = new URLSearchParams({ name, birthDate, sex: 'female', phone: '(68) 99999-0000', _csrf: token, email });
    selection.forEach((day) => params.append('days', day));
    return send(`${publicPage}/${id}/inscricao`, { method: 'POST', body: params, headers: { Cookie: formCookie } });
  };
  assert.equal((await submit('Ana de Teste', [0, 1, 2], 'inválido')).status, 403);
  const ageError = await submit('Ana de Teste', [0, 1, 2], publicToken, '', local(0).slice(0, 10));
  assert.equal(ageError.status, 400);
  assert.match(await ageError.text(), /a idade na seleção será de 0 anos\. Esta edição aceita pessoas de 17 a 32 anos/);
  assert.equal((await submit('Ana de Teste', [1, 2])).status, 400);
  assert.equal((await submit('Ana de Teste', [0, 1])).status, 400);
  const pair = await Promise.all([submit('Ana de Teste', [0, 1, 2], publicToken, 'ana@example.test'), submit('ANA DE TÉSTE', [0, 1, 2], publicToken, 'ana@example.test')]);
  assert.deepEqual(pair.map(({ status }) => status).sort(), [201, 409]);
  const receipt = await pair.find(({ status }) => status === 201).text();
  assert.match(receipt, /data:image\/png;base64,/);
  assert.match(receipt, /envio por e-mail ficou indisponível/);
  const privateKey = receipt.match(/<code class="result-key">(RESULTADO-[A-Za-z0-9_-]{24})<\/code>/)?.[1];
  assert.ok(privateKey);
  assert.equal((await submit('Bea de Teste', [0, 1, 2])).status, 201);
  assert.equal(students.getCandidatesByTurma(turma.id).length, 0);
  const application = db.prepare("SELECT * FROM recruitment_applications WHERE nameKey = 'ana de teste'").get();
  const absent = db.prepare("SELECT id FROM recruitment_applications WHERE nameKey = 'bea de teste'").get();
  for (const previousPhase of ['conversation', 'presentation']) {
    db.prepare('UPDATE recruitment_editions SET phase = ? WHERE id = ?').run(previousPhase, id);
    recruitment.initDb();
    assert.equal(recruitment.panel(id).edition.phase, 'published');
  }
  assert.match(receipt, new RegExp(application.protocol));
  const match = await post(editionApi + '/qr', { token: application.qrToken });
  assert.equal(match.status, 200);
  assert.equal((await match.json()).id, application.id);
  const candidateApi = `${editionApi}/inscricoes/${application.id}`;
  assert.equal((await post(candidateApi, { action: 'arrival' })).status, 200);
  assert.equal((await post(candidateApi, { action: 'arrival' })).status, 200);

  assert.equal((await post(candidateApi, { action: 'approve', role: 'female', revision: 2 })).status, 409);
  await advance('published');
  assert.equal(recruitment.panel(id).edition.phase, 'selection');
  assert.match(await (await send(publicPage)).text(), /data-selection-state="awaiting"/);
  assert.equal((await submit('Outra Pessoa', [0, 1, 2])).status, 409);
  assert.equal((await post(editionApi + '/qr', { token: application.qrToken })).status, 404);
  const absentApi = `${editionApi}/inscricoes/${absent.id}`;
  assert.equal((await post(absentApi, { action: 'arrival' })).status, 409);
  assert.equal((await post(absentApi, { action: 'approve', role: 'female', revision: 1 })).status, 409);
  assert.equal((await post(candidateApi, { action: 'edit', revision: 1 })).status, 409);
  const approved = await Promise.all([
    post(candidateApi, { action: 'approve', role: 'female', revision: 2 }),
    post(candidateApi, { action: 'approve', role: 'female', revision: 2 }),
  ]);
  assert.ok(approved.every(({ status }) => status === 200));
  const enrolled = students.getCandidatesByTurma(turma.id);
  assert.equal(enrolled.length, 1);
  assert.equal(enrolled[0].gender, 'female');
  assert.equal(enrolled[0].status, 'Bolsista');
  const consent = candidateApi + '/autorizacao';
  const privateResult = `${publicPage}/${id}/resultado`;
  const art = privateResult + '/arte';
  const adminMaterials = editionApi + '/materiais';
  const adminExport = adminMaterials + '/exportar';
  const exportOptions = { kind: 'results', fileType: 'png' };
  const consult = (key, token = publicToken) => send(privateResult, {
    method: 'POST', headers: { Cookie: formCookie }, body: new URLSearchParams({ key, _csrf: token }),
  });
  assert.equal((await post(consent, { authorize: true })).status, 400);
  const authorized = { authorize: true, evidenceReference: 'termo-exemplo', consentVerified: true };
  const minorBirthday = (Number(local(0).slice(0, 4)) - 17) + '-01-01';
  db.prepare('UPDATE recruitment_applications SET birthDate = ? WHERE id = ?').run(minorBirthday, application.id);
  assert.equal((await post(consent, authorized)).status, 400);
  assert.equal((await post(consent, { ...authorized, guardianVerified: true })).status, 400);
  assert.equal((await post(consent, { ...authorized, guardianVerified: true, bestInterestVerified: true })).status, 200);
  assert.equal((await post(consent, { authorize: false })).status, 200);
  db.prepare('UPDATE recruitment_applications SET birthDate = ? WHERE id = ?').run(birthday, application.id);
  assert.equal((await post(consent, authorized)).status, 200);
  assert.equal((await post(consent, authorized)).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM recruitment_name_permissions WHERE applicationId = ? AND revokedAt IS NULL').get(application.id).total, 1);
  assert.equal((await post(absentApi + '/autorizacao', authorized)).status, 404);
  assert.equal((await send(adminMaterials)).status, 302);
  assert.equal((await send(art)).status, 404);
  assert.equal((await consult(privateKey)).status, 409);
  assert.equal((await post(adminExport, exportOptions)).status, 409);
  const preview = await post(adminMaterials + '/previa', { kind: 'results' });
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).released, false);
  const guidance = 'Aviso de teste para o início das atividades';
  assert.equal((await post(adminMaterials + '/configuracao', { guidance, theme: 'noir' })).status, 200);
  assert.equal((await post(editionApi + '/encerrar', { pending: 0 })).status, 409);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recruitment_applications').get().n, 2);
  assert.equal((await post(editionApi + '/encerrar', { pending: 1 })).status, 200);
  assert.equal((await post(editionApi + '/encerrar', { pending: 1 })).status, 409);
  const archived = recruitment.panel(id);
  assert.equal(archived.edition.registrationCount, 2);
  assert.equal(archived.edition.attendanceCount, 1);
  assert.equal(db.prepare('SELECT qrToken FROM recruitment_applications WHERE id = ?').get(application.id).qrToken, null);
  assert.equal((await post(editionApi + '/qr', { token: application.qrToken })).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recruitment_applications').get().n, 1);
  const beforeResults = await pageAt(publication - 1);
  assert.match(beforeResults, /Edição finalizada/);
  assert.match(beforeResults, /data-selection-state="awaiting"/);
  assert.doesNotMatch(beforeResults, new RegExp(application.protocol));
  assert.doesNotMatch(beforeResults, /Ana de Teste/i);
  assert.doesNotMatch(beforeResults, new RegExp(guidance));
  assert.equal((await send(art)).status, 404);
  const results = await pageAt(publication);
  assert.match(results, /data-selection-state="results"/);
  assert.match(results, /<h1 id="result-title">/);
  assert.match(results, /<h2 id="authorized-heading">Lista dos aprovados/);
  assert.match(results, /1 nome disponível para consulta pública/);
  assert.ok(results.indexOf('id="resultado"') < results.indexOf('id="cronograma"'));
  assert.doesNotMatch(results, /id="selection-heading"/);
  assert.match(results, /<li>Ana de Teste<\/li>/);
  assert.match(results, new RegExp(guidance));
  assert.match(results, /id="public-result-share"/);
  assert.doesNotMatch(results, /Baixar arte oficial|resultado\/arte/);
  assert.doesNotMatch(results, /(?:bea de teste|68999990000|ana@example\.test|termo-exemplo)/i);
  assert.ok(!results.includes(application.protocol));
  assert.ok(!results.includes(birthday));
  assert.ok(!results.includes(application.qrToken));
  assert.ok(!results.includes(privateKey));
  assert.equal((await consult(application.protocol)).status, 400);
  assert.equal((await consult(privateKey, 'invalid')).status, 403);
  const matched = await consult(privateKey);
  assert.equal(matched.status, 200);
  const matchedHtml = await matched.text();
  assert.match(matchedHtml, /Sua seleção está confirmada/);
  assert.ok(!matchedHtml.includes(privateKey));
  const publicArt = await send(art);
  assert.equal(publicArt.status, 404);
  assert.equal(publicArt.headers.get('content-disposition'), null);
  assert.equal((await send(adminExport, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(exportOptions),
  })).status, 302);
  const postAfterRelease = await adminSession();
  assert.equal((await postAfterRelease(adminExport, exportOptions, '')).status, 403);
  const releasedPreview = await postAfterRelease(adminMaterials + '/previa', { kind: 'results', thumbnails: true });
  const releasedBody = await releasedPreview.json();
  assert.equal(releasedBody.url, 'https://fenix.example.org/seja-bolsista?edicao=' + id + '#resultado');
  const exported = await postAfterRelease(adminExport, exportOptions);
  assert.equal(exported.status, 200);
  assert.equal(exported.headers.get('cache-control'), 'no-store');
  assert.equal(exported.headers.get('content-type'), 'image/png');
  assert.match(exported.headers.get('content-disposition'), /^attachment;/);
  t.mock.timers.setTime(clockAnchor);
  assert.equal((await post(consent, { authorize: false })).status, 200);
  assert.doesNotMatch(await pageAt(publication), /Ana de Teste/i);
  assert.match(await (await consult(privateKey)).text(), /Sua seleção está confirmada/);
  t.mock.timers.setTime(clockAnchor);
  const next = await post(api, { ...setup, title: 'Nova edição de teste' });
  const newId = (await next.json()).edition.id;
  assert.equal((await post(`${api}/${newId}/etapa`, { phase: 'draft' })).status, 200);
  assert.equal((await submit('Bea de Teste', [0, 1, 2])).status, 409);
  const renewed = new URLSearchParams({ name: 'Bea de Teste', birthDate: birthday, sex: 'female', phone: '68999990000', _csrf: publicToken });
  [0, 1, 2].forEach((day) => renewed.append('days', day));
  assert.equal((await send(`${publicPage}/${newId}/inscricao`, { method: 'POST', body: renewed, headers: { Cookie: formCookie } })).status, 201);
  assert.equal((await post(`${api}/${newId}/etapa`, { phase: 'published' })).status, 200);
  assert.equal((await post(`${api}/${newId}/encerrar`, { pending: 1 })).status, 200);
  const emptyResult = await pageAt(publication);
  assert.match(emptyResult, /data-selection-state="completed"/);
  assert.match(emptyResult, /sem inscrições selecionadas/);
});
