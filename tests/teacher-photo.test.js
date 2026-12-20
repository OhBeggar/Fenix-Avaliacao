const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-photo-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.ADMIN_COOKIE_SECRET = 'test-cookie-secret';

const app = require('../app');
const { conteudoEfetivo } = require('./helpers/view-content');
const service = require('../src/services/evaluation-service');

// JPEG mínimo: marcadores de início (FFD8FF) e fim (FFD9). O servidor só confere a integridade básica.
const TINY_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9]);

function jpegDataUrl(buffer) {
    return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

function send(server, method, pathname, { headers = {}, body = null } = {}) {
    const { port } = server.address();

    return new Promise((resolve, reject) => {
        const req = http.request({
            port,
            path: pathname,
            method,
            headers: body ? { 'Content-Length': Buffer.byteLength(body), ...headers } : headers,
        }, (res) => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => {
                const buffer = Buffer.concat(chunks);
                resolve({ res, buffer, text: buffer.toString('utf8') });
            });
        });

        req.on('error', reject);
        req.end(body);
    });
}

async function loginTeacher(server, name, password) {
    const body = new URLSearchParams({ name, password }).toString();
    const login = await send(server, 'POST', '/login', {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
    });
    assert.equal(login.res.statusCode, 302);
    const rawCookie = login.res.headers['set-cookie']?.find(cookie => cookie.startsWith('teacher_access='));
    assert.ok(rawCookie, 'teacher_access cookie should be set after teacher login');
    return rawCookie.split(';')[0];
}

async function getTurmasPage(server, name, cookie) {
    const page = await send(server, 'GET', `/turmas/${encodeURIComponent(name)}`, { headers: { Cookie: cookie } });
    assert.equal(page.res.statusCode, 200);
    return page.text;
}

function extractCsrf(html) {
    const match = html.match(/"csrfToken":\s*"([^"]+)"/)
    || html.match(/name="_csrf" value="([^"]+)"/);
    assert.ok(match, 'page should include a CSRF token');
    return match[1];
}

function postPhoto(server, cookie, csrf, image) {
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    return send(server, 'POST', '/teacher/foto', { headers, body: JSON.stringify({ image }) });
}

async function checkLoginName(server, name, cookie) {
    const response = await send(server, 'POST', '/api/check-teacher', {
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        body: JSON.stringify({ name }),
    });
    assert.equal(response.res.statusCode, 200);
    assert.equal(response.res.headers['cache-control'], 'no-store');
    return JSON.parse(response.text);
}

test('professor adiciona, vê, troca e remove a própria foto de perfil', async () => {
    service.addTeacher('Professora Foto', 'senha');
    service.addTeacher('Outro Professor Foto', 'senha');
    const teacher = service.getTeacherByName('Professora Foto');
    const other = service.getTeacherByName('Outro Professor Foto');
    service.setTeacherPhoto(other.id, TINY_JPEG);
    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professora Foto', 'senha');
        const before = await getTurmasPage(server, 'Professora Foto', cookie);
        const csrf = extractCsrf(before);

        assert.match(conteudoEfetivo(before), /Adicionar foto/);
        assert.doesNotMatch(conteudoEfetivo(before), /\/teacher\/foto\/\d+\?v=/);

        const saved = await postPhoto(server, cookie, csrf, jpegDataUrl(TINY_JPEG));
        assert.equal(saved.res.statusCode, 200);
        const savedBody = JSON.parse(saved.text);
        assert.equal(savedBody.success, true);
        assert.ok(savedBody.version);

        const photo = await send(server, 'GET', `/teacher/foto/${teacher.id}`, { headers: { Cookie: cookie } });
        assert.equal(photo.res.statusCode, 200);
        assert.equal(photo.res.headers['content-type'], 'image/jpeg');
        assert.equal(photo.res.headers['x-content-type-options'], 'nosniff');
        assert.deepEqual(photo.buffer, TINY_JPEG);

        const loginPortal = await send(server, 'GET', '/avaliacao', { headers: { Cookie: cookie } });
        const visitWithoutSession = await send(server, 'GET', '/avaliacao?name=Professora%20Foto');
        assert.equal(loginPortal.res.headers['cache-control'], 'no-store');
        assert.match(loginPortal.text, /value="Professora Foto"/);
        assert.doesNotMatch(visitWithoutSession.text, /data:image\/jpeg;base64,|Professora Foto/);
        const withPortrait = { exists: true, portrait: jpegDataUrl(TINY_JPEG) };
        assert.deepEqual(await checkLoginName(server, teacher.name, cookie), withPortrait);
        assert.deepEqual(await checkLoginName(server, teacher.name), { exists: true });

        const after = await getTurmasPage(server, 'Professora Foto', cookie);
        const afterConteudo = conteudoEfetivo(after);
        assert.match(afterConteudo, /Trocar foto/);
        // O EJS entrega a URL pronta; no Svelte ela e montada com o id do
        // professor e a versao da foto que o servidor manda no JSON.
        assert.ok(
            new RegExp(`/teacher/foto/${teacher.id}\\?v=`).test(afterConteudo)
            || /\/teacher\/foto\/\$\{data\.evaluatorId\}\?v=/.test(afterConteudo),
            'a foto do professor deve apontar para o arquivo com versao'
        );

        const anonymous = await send(server, 'GET', `/teacher/foto/${teacher.id}`);
        assert.equal(anonymous.res.statusCode, 302, 'visitante sem login é encaminhado para autenticação');
        assert.equal(anonymous.res.headers.location, '/avaliacao');
        assert.notDeepEqual(anonymous.buffer, TINY_JPEG);

        const logout = await send(server, 'POST', '/teacher/logout', {
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, Cookie: cookie },
            body: '{}',
        });
        assert.equal(logout.res.headers.location, '/avaliacao');
        const rememberHeader = logout.res.headers['set-cookie'].find(item => item.startsWith('teacher_login_portrait='));
        assert.match(rememberHeader, /Path=\/api\/check-teacher/);
        assert.match(rememberHeader, /HttpOnly/);
        const remembered = rememberHeader.split(';')[0];
        assert.deepEqual(await checkLoginName(server, teacher.name, remembered), withPortrait);
        assert.deepEqual(await checkLoginName(server, other.name, remembered), { exists: true });
        assert.deepEqual(await checkLoginName(server, teacher.name, `${remembered}invalid`), { exists: true });
        const unauthenticated = await send(server, 'GET', `/turmas/${encodeURIComponent(teacher.name)}`, {
            headers: { Cookie: remembered },
        });
        assert.equal(unauthenticated.res.statusCode, 302);

        const removed = await send(server, 'POST', '/teacher/foto/remover', {
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, Cookie: cookie },
            body: '{}',
        });
        assert.equal(removed.res.statusCode, 200);
        assert.equal(JSON.parse(removed.text).success, true);

        const gone = await send(server, 'GET', `/teacher/foto/${teacher.id}`, { headers: { Cookie: cookie } });
        assert.equal(gone.res.statusCode, 404);
        const portalAfterRemoval = await send(server, 'GET', '/avaliacao', { headers: { Cookie: cookie } });
        assert.doesNotMatch(portalAfterRemoval.text, /value="Professora Foto"/);
        assert.deepEqual(await checkLoginName(server, teacher.name, remembered), { exists: true });
        assert.match(conteudoEfetivo(await getTurmasPage(server, 'Professora Foto', cookie)), /Adicionar foto/);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('upload de foto rejeita CSRF ausente, não-JPEG, JPEG corrompido e imagem grande', async () => {
    service.addTeacher('Professor Upload Seguro', 'senha');
    const teacher = service.getTeacherByName('Professor Upload Seguro');
    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professor Upload Seguro', 'senha');
        const csrf = extractCsrf(await getTurmasPage(server, 'Professor Upload Seguro', cookie));

        const noCsrf = await postPhoto(server, cookie, null, jpegDataUrl(TINY_JPEG));
        assert.equal(noCsrf.res.statusCode, 403);

        const png = await postPhoto(server, cookie, csrf, `data:image/png;base64,${TINY_JPEG.toString('base64')}`);
        assert.equal(png.res.statusCode, 400);

        const notAJpeg = await postPhoto(server, cookie, csrf, jpegDataUrl(Buffer.from('isto nao e uma imagem')));
        assert.equal(notAJpeg.res.statusCode, 400);

        const truncated = await postPhoto(server, cookie, csrf, jpegDataUrl(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04])));
        assert.equal(truncated.res.statusCode, 400);

        const huge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(70 * 1024), Buffer.from([0xff, 0xd9])]);
        const tooBig = await postPhoto(server, cookie, csrf, jpegDataUrl(huge));
        assert.ok([400, 413].includes(tooBig.res.statusCode), `esperava 400 ou 413, veio ${tooBig.res.statusCode}`);

        assert.equal(service.getTeacherPhoto(teacher.id), null, 'nenhuma foto inválida pode ter sido gravada');
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('serviço de foto só aceita JPEG íntegro e cada professor tem a sua foto', () => {
    service.addTeacher('Professor A Foto', 'senha-a');
    service.addTeacher('Professor B Foto', 'senha-b');
    const a = service.getTeacherByName('Professor A Foto');
    const b = service.getTeacherByName('Professor B Foto');

    assert.throws(() => service.setTeacherPhoto(a.id, Buffer.from('texto')), /Imagem inválida/);
    assert.throws(() => service.setTeacherPhoto(999999, TINY_JPEG), /Professor não encontrado/);

    service.setTeacherPhoto(a.id, TINY_JPEG);
    assert.deepEqual(service.getTeacherPhoto(a.id).data, TINY_JPEG);
    assert.equal(service.getTeacherPhoto(b.id), null);
    assert.ok(service.getTeacherList().find(item => item.id === a.id).photo_updated_at);
    assert.equal(service.getTeacherList().find(item => item.id === b.id).photo_updated_at, null);

    service.clearTeacherPhoto(a.id);
    assert.equal(service.getTeacherPhoto(a.id), null);
    assert.equal(service.getTeacherPhotoVersion(a.id), null);
});
