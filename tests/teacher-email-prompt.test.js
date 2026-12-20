const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-email-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.ADMIN_COOKIE_SECRET = 'test-cookie-secret';

const app = require('../app');
const { conteudoEfetivo } = require('./helpers/view-content');
const service = require('../src/services/evaluation-service');
const { db } = require('../src/db');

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
            res.on('end', () => resolve({ res, text: Buffer.concat(chunks).toString('utf8') }));
        });

        req.on('error', reject);
        req.end(body);
    });
}

async function loginTeacher(server, name, password) {
    const login = await send(server, 'POST', '/login', {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ name, password }).toString(),
    });
    assert.equal(login.res.statusCode, 302);
    const rawCookie = login.res.headers['set-cookie']?.find(cookie => cookie.startsWith('teacher_access='));
    assert.ok(rawCookie, 'teacher_access cookie should be set after teacher login');
    return { cookie: rawCookie.split(';')[0], location: login.res.headers.location };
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

function postJson(server, pathname, cookie, csrf, payload) {
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    return send(server, 'POST', pathname, { headers, body: JSON.stringify(payload) });
}

function addTeacherWithoutEmail(name, password) {
    service.addTeacher(name, password);
    const teacher = service.getTeacherByName(name);
    db.prepare('UPDATE evaluators SET email = NULL WHERE id = ?').run(teacher.id);
    return teacher;
}

test('serviço: pergunta pelo e-mail, respeita o "Agora não" e aceita só e-mail válido e livre', () => {
    const a = addTeacherWithoutEmail('Professor Sem Email A', 'senha-a-forte');
    const b = addTeacherWithoutEmail('Professor Sem Email B', 'senha-b-forte');

    assert.equal(service.shouldPromptTeacherEmail(a.id), true);
    assert.equal(service.shouldPromptTeacherEmail(999999), false);

    service.snoozeTeacherEmailPrompt(a.id);
    assert.equal(service.shouldPromptTeacherEmail(a.id), false, 'depois do "Agora não" não pergunta de novo logo em seguida');

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('UPDATE evaluators SET email_prompt_dismissed_at = ? WHERE id = ?').run(eightDaysAgo, a.id);
    assert.equal(service.shouldPromptTeacherEmail(a.id), true, 'passados 7 dias volta a perguntar');

    assert.throws(() => service.setOwnTeacherEmail(a.id, 'isto-nao-e-email'), /e-mail válido/);

    assert.equal(service.setOwnTeacherEmail(a.id, '  Prof.A@Exemplo.com '), 'prof.a@exemplo.com');
    assert.equal(service.getTeacherById(a.id).email, 'prof.a@exemplo.com');
    assert.equal(service.shouldPromptTeacherEmail(a.id), false);

    assert.throws(() => service.setOwnTeacherEmail(b.id, 'PROF.A@exemplo.com'), /não pode ser usado/);
    assert.equal(service.shouldPromptTeacherEmail(b.id), true);
});

test('professor sem e-mail vê o aviso, pode adiar e cadastrar pelo menu depois', async () => {
    addTeacherWithoutEmail('Professora Aviso Email', 'senha-forte-1');
    const teacher = service.getTeacherByName('Professora Aviso Email');
    const server = http.createServer(app).listen(0);

    try {
        const { cookie, location } = await loginTeacher(server, 'Professora Aviso Email', 'senha-forte-1');
        assert.match(location, /^\/turmas\//);

        const first = await getTurmasPage(server, 'Professora Aviso Email', cookie);
        const csrf = extractCsrf(first);
        // No EJS os atributos ja vem prontos; no Svelte eles sao calculados a
        // partir das flags que o servidor entrega no JSON.
        const firstConteudo = conteudoEfetivo(first);
        assert.ok(
            /"needsEmailPrompt":\s*true/.test(firstConteudo) || /data-needs-email="1"/.test(firstConteudo),
            'o professor sem e-mail precisa ver o aviso'
        );
        assert.ok(
            /"hasEmail":\s*false/.test(firstConteudo) || /data-has-email="0"/.test(firstConteudo),
            'o professor ainda nao tem e-mail'
        );
        assert.match(firstConteudo, /id="profileEmail">[^<]*Cadastrar e-mail de recuperação/);

        const noCsrf = await postJson(server, '/teacher/email/depois', cookie, null, {});
        assert.equal(noCsrf.res.statusCode, 403);

        const snoozed = await postJson(server, '/teacher/email/depois', cookie, csrf, {});
        assert.equal(snoozed.res.statusCode, 200);

        const afterSnooze = await getTurmasPage(server, 'Professora Aviso Email', cookie);
        const afterConteudo = conteudoEfetivo(afterSnooze);
        assert.ok(
            /"needsEmailPrompt":\s*false/.test(afterConteudo) || /data-needs-email="0"/.test(afterConteudo),
            'o aviso deixa de aparecer depois de adiar'
        );
        assert.ok(
            /"hasEmail":\s*false/.test(afterConteudo) || /data-has-email="0"/.test(afterConteudo),
            'o professor ainda nao tem e-mail'
        );
        assert.match(afterConteudo, /id="profileEmail">[^<]*Cadastrar e-mail de recuperação/);

        const mismatch = await postJson(server, '/teacher/email', cookie, csrf, { email: 'a@exemplo.com', emailConfirm: 'b@exemplo.com' });
        assert.equal(mismatch.res.statusCode, 400);
        assert.match(JSON.parse(mismatch.text).message, /não coincidem/);

        const invalid = await postJson(server, '/teacher/email', cookie, csrf, { email: 'nope', emailConfirm: 'nope' });
        assert.equal(invalid.res.statusCode, 400);

        const saved = await postJson(server, '/teacher/email', cookie, csrf, { email: 'aviso@exemplo.com', emailConfirm: 'AVISO@exemplo.com' });
        assert.equal(saved.res.statusCode, 200);
        assert.equal(service.getTeacherById(teacher.id).email, 'aviso@exemplo.com');

        const done = await getTurmasPage(server, 'Professora Aviso Email', cookie);
        const doneConteudo = conteudoEfetivo(done);
        assert.ok(
            /"needsEmailPrompt":\s*false/.test(doneConteudo) || /data-needs-email="0"/.test(doneConteudo),
            'o aviso some depois que o e-mail e cadastrado'
        );
        assert.ok(
            /"hasEmail":\s*true/.test(doneConteudo) || /data-has-email="1"/.test(doneConteudo),
            'o professor ja tem e-mail'
        );
        assert.match(doneConteudo, /id="profileEmail">[^<]*Alterar e-mail de recuperação/);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('rotas de e-mail exigem sessão de professor', async () => {
    const server = http.createServer(app).listen(0);

    try {
        const anonymous = await postJson(server, '/teacher/email', '', null, { email: 'x@exemplo.com', emailConfirm: 'x@exemplo.com' });
        assert.ok([401, 403].includes(anonymous.res.statusCode), `esperava 401 ou 403, veio ${anonymous.res.statusCode}`);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('senha padrão 1532 sempre obriga a troca, até em cadastros antigos sem a marcação', async () => {
    service.addTeacher('Professor Senha Padrao', '1532');
    const teacher = service.getTeacherByName('Professor Senha Padrao');

    // Simula um cadastro antigo: senha padrão, mas sem a marcação de troca pendente.
    db.prepare('UPDATE evaluators SET must_change_password = 0 WHERE id = ?').run(teacher.id);

    const verified = service.verifyTeacher('Professor Senha Padrao', '1532');
    assert.ok(verified);
    assert.equal(verified.mustChangePassword, true);
    assert.equal(Number(db.prepare('SELECT must_change_password FROM evaluators WHERE id = ?').get(teacher.id).must_change_password), 1);

    const server = http.createServer(app).listen(0);
    try {
        const { location } = await loginTeacher(server, 'Professor Senha Padrao', '1532');
        assert.equal(location, '/avaliacao/alterar-senha');
    } finally {
        await new Promise(resolve => server.close(resolve));
    }

    assert.ok(service.getTeacherList().find(item => item.id === teacher.id));
    assert.equal(Number(service.getTeacherList().find(item => item.id === teacher.id).must_change_password), 1);
});
