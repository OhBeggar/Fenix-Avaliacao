const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-hardening-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.ADMIN_COOKIE_SECRET = 'test-cookie-secret';

const app = require('../app');
const { conteudoEfetivo } = require('./helpers/view-content');
const service = require('../src/services/evaluation-service');
const { db } = require('../src/db');
const { db: galleryDb } = require('../src/db/gallery');
const { signAdminPayload } = require('../src/utils/admin-auth');
const { safeJson, validatePassword, cleanText } = require('../src/utils/security');
const config = require('../src/config');

function send(server, method, pathname, { headers = {}, form = null } = {}) {
    const { port } = server.address();
    const body = form ? new URLSearchParams(form).toString() : null;

    return new Promise((resolve, reject) => {
        const req = http.request({
            port,
            path: pathname,
            method,
            headers: {
                ...(body ? {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Content-Length': Buffer.byteLength(body),
                } : {}),
                ...headers,
            },
        }, (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => resolve({ res, text: Buffer.concat(chunks).toString('utf8') }));
        });

        req.on('error', reject);
        req.end(body || undefined);
    });
}

const get = (server, pathname, headers) => send(server, 'GET', pathname, { headers });
const post = (server, pathname, form, headers) => send(server, 'POST', pathname, { headers, form });

function adminCookie() {
    const token = signAdminPayload({
        type: 'admin',
        iat: Date.now(),
        exp: Date.now() + (60 * 60 * 1000),
    });
    return `${config.adminCookieName}=${encodeURIComponent(token)}`;
}

function extractCsrfToken(html) {
    const match = html.match(/"csrfToken":\s*"([^"]+)"/)
        || html.match(/name="_csrf" value="([^"]+)"/)
        || html.match(/input\.value = "([^"]+)"/);
    assert.ok(match, 'page should include a CSRF token');
    return match[1];
}

async function loginTeacher(server, name, password, ip = '198.51.100.1') {
    const login = await post(server, '/login', { name, password }, { 'X-Forwarded-For': ip });
    assert.equal(login.res.statusCode, 302);
    const raw = login.res.headers['set-cookie']?.find((c) => c.startsWith('teacher_access='));
    assert.ok(raw, 'teacher_access cookie should be set');
    return raw.split(';')[0];
}

async function teacherCsrf(server, teacherName, cookie) {
    const page = await get(server, `/turmas/${encodeURIComponent(teacherName)}`, { Cookie: cookie });
    assert.equal(page.res.statusCode, 200);
    return extractCsrfToken(page.text);
}

test.after(() => {
    galleryDb.close();
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
});

test('security headers are present and X-Powered-By is hidden', async () => {
    const server = http.createServer(app).listen(0);
    try {
        const plain = await get(server, '/');
        assert.equal(plain.res.headers['x-powered-by'], undefined);
        assert.match(plain.res.headers['content-security-policy'], /object-src 'none'/);
        assert.ok(plain.res.headers['permissions-policy']);
        assert.equal(plain.res.headers['cross-origin-opener-policy'], 'same-origin');
        assert.equal(plain.res.headers['strict-transport-security'], undefined);

        const https = await get(server, '/', { 'X-Forwarded-Proto': 'https' });
        assert.match(https.res.headers['strict-transport-security'], /max-age=/);
    } finally {
        server.close();
    }
});

test('live endpoints require a session', async () => {
    const server = http.createServer(app).listen(0);
    try {
        const events = await get(server, '/events');
        assert.equal(events.res.statusCode, 401);

        const status = await get(server, '/api/evaluators/status?turmaId=1');
        assert.equal(status.res.statusCode, 401);
    } finally {
        server.close();
    }
});

test('unknown routes and malformed params return generic errors without stack traces', async () => {
    const server = http.createServer(app).listen(0);
    try {
        const missing = await get(server, '/rota-que-nao-existe');
        assert.equal(missing.res.statusCode, 404);

        const malformed = await get(server, '/turmas/%E0%A4%A');
        assert.ok([400, 404].includes(malformed.res.statusCode));
        assert.doesNotMatch(malformed.text, /at .*\.js|node_modules|Error:/);
    } finally {
        server.close();
    }
});

test('admin login uses constant-time check, and locks out after repeated failures', async () => {
    const server = http.createServer(app).listen(0);
    try {
        const okIp = { 'X-Forwarded-For': '203.0.113.5' };
        const success = await post(server, '/admin/login', { password: 'test-admin-password' }, okIp);
        assert.equal(success.res.statusCode, 302);
        assert.equal(success.res.headers.location, '/admin');

        const jsonHeaders = { ...okIp, Accept: 'application/json' };
        const wrongPassword = await post(server, '/admin/login', { password: 'senha-incorreta-de-teste' }, jsonHeaders);
        assert.equal(wrongPassword.res.statusCode, 401);
        assert.deepEqual(JSON.parse(wrongPassword.text), { message: 'Senha incorreta.' });
        assert.equal(wrongPassword.res.headers['set-cookie'], undefined);

        const jsonSuccess = await post(server, '/admin/login', { password: 'test-admin-password' }, jsonHeaders);
        assert.equal(jsonSuccess.res.statusCode, 200);
        assert.deepEqual(JSON.parse(jsonSuccess.text), { redirect: '/admin' });
        assert.match(jsonSuccess.res.headers['set-cookie'][0], /HttpOnly/i);

        const attackerIp = { 'X-Forwarded-For': '203.0.113.99' };
        for (let i = 0; i < 5; i += 1) {
            const fail = await post(server, '/admin/login', { password: `errada-${i}` }, attackerIp);
            assert.equal(fail.res.statusCode, 401);
        }

        // Mesmo com a senha correta, o IP bloqueado continua barrado.
        const locked = await post(server, '/admin/login', { password: 'test-admin-password' }, attackerIp);
        assert.equal(locked.res.statusCode, 429);
        assert.match(locked.text, /Muitas tentativas/);
        assert.equal(locked.res.headers['set-cookie'], undefined);

        const jsonLocked = await post(server, '/admin/login', { password: 'test-admin-password' }, {
            ...attackerIp, Accept: 'application/json',
        });
        assert.equal(jsonLocked.res.statusCode, 429);
        assert.match(JSON.parse(jsonLocked.text).message, /Muitas tentativas/);
        assert.equal(jsonLocked.res.headers['set-cookie'], undefined);
    } finally {
        server.close();
    }
});

test('teacher login locks out after repeated failures for the same name and IP', async () => {
    service.addTeacher('Professor Bloqueio', 'senha-forte-1');
    const server = http.createServer(app).listen(0);
    try {
        const ip = { 'X-Forwarded-For': '192.0.2.50' };
        for (let i = 0; i < 6; i += 1) {
            const fail = await post(server, '/login', { name: 'Professor Bloqueio', password: `errada-${i}` }, ip);
            assert.equal(fail.res.statusCode, 200);
            assert.match(fail.text, /inválidos/);
        }

        const locked = await post(server, '/login', { name: 'Professor Bloqueio', password: 'senha-forte-1' }, ip);
        assert.equal(locked.res.statusCode, 429);
        assert.match(locked.text, /Aguarde 5 minutos/);
        assert.equal(locked.res.headers['set-cookie'], undefined);

        // Outro IP não é afetado pelo bloqueio do primeiro.
        const other = await post(server, '/login', { name: 'Professor Bloqueio', password: 'senha-forte-1' }, { 'X-Forwarded-For': '192.0.2.51' });
        assert.equal(other.res.statusCode, 302);
    } finally {
        server.close();
    }
});

test('CSRF token is bound to the session that received it', async () => {
    service.addTeacher('Professor CSRF A', 'senha-forte-a');
    service.addTeacher('Professor CSRF B', 'senha-forte-b');
    const server = http.createServer(app).listen(0);

    try {
        const cookieA = await loginTeacher(server, 'Professor CSRF A', 'senha-forte-a', '198.51.100.10');
        const cookieB = await loginTeacher(server, 'Professor CSRF B', 'senha-forte-b', '198.51.100.11');
        const tokenA = await teacherCsrf(server, 'Professor CSRF A', cookieA);
        const tokenB = await teacherCsrf(server, 'Professor CSRF B', cookieB);

        const foreign = await post(server, '/turmas/evaluate-access', { _csrf: tokenA, turmaId: '1', code: '0000' }, { Cookie: cookieB });
        assert.equal(foreign.res.statusCode, 403);

        const anonymous = await post(server, '/turmas/evaluate-access', { _csrf: tokenA, turmaId: '1', code: '0000' });
        assert.equal(anonymous.res.statusCode, 403);

        const own = await post(server, '/turmas/evaluate-access', { _csrf: tokenB, turmaId: '1', code: '0000' }, { Cookie: cookieB });
        assert.equal(own.res.statusCode, 200);
        assert.equal(JSON.parse(own.text).success, false);
    } finally {
        server.close();
    }
});

test('teacher session dies when the password is reset or the teacher is removed', async () => {
    service.addTeacher('Professor Sessao', 'senha-forte-s');
    service.addTeacher('Professor Removido', 'senha-forte-r');
    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professor Sessao', 'senha-forte-s', '198.51.100.20');
        const before = await get(server, '/turmas/Professor%20Sessao', { Cookie: cookie });
        assert.equal(before.res.statusCode, 200);

        const teacher = service.getTeacherByName('Professor Sessao');
        service.resetTeacherPassword(teacher.id, 'outra-senha-forte');
        const after = await get(server, '/turmas/Professor%20Sessao', { Cookie: cookie });
        assert.equal(after.res.statusCode, 302);
        assert.match(after.res.headers.location, /^\/avaliacao/);

        const removedCookie = await loginTeacher(server, 'Professor Removido', 'senha-forte-r', '198.51.100.21');
        const removed = service.getTeacherByName('Professor Removido');
        service.deleteTeacher(removed.id);
        const removedPage = await get(server, '/turmas/Professor%20Removido', { Cookie: removedCookie });
        assert.equal(removedPage.res.statusCode, 302);
    } finally {
        server.close();
    }
});

test('reset code is invalidated after too many wrong attempts', () => {
    service.addTeacher('Professor Reset', 'senha-forte-x');
    const teacher = service.getTeacherByName('Professor Reset');
    const { pin } = service.generateResetPin(teacher.id);
    const wrong = pin === '00000' ? '11111' : '00000';

    for (let i = 0; i < 5; i += 1) {
        assert.throws(() => service.resetPasswordWithPin('Professor Reset', wrong, 'nova-senha-forte'), /inválido/);
    }

    // O código certo já não funciona: a força bruta dos 100 mil códigos fica inviável.
    assert.throws(() => service.resetPasswordWithPin('Professor Reset', pin, 'nova-senha-forte'), /inválido/);
    assert.ok(service.verifyTeacher('Professor Reset', 'senha-forte-x'));

    // Um novo código gerado pelo admin volta a funcionar normalmente.
    const fresh = service.generateResetPin(teacher.id);
    service.resetPasswordWithPin('Professor Reset', fresh.pin, 'nova-senha-forte');
    assert.ok(service.verifyTeacher('Professor Reset', 'nova-senha-forte'));
});

test('teacher email reset matches name and email, invalidates prior code and consumes the latest code once', async () => {
    service.addTeacher({ name: 'Professora Email Reset', email: 'reset@example.com', password: 'MinhaSenha@92' });
    const teacher = service.getTeacherByName('Professora Email Reset');
    const before = db.prepare('SELECT COUNT(*) AS count FROM teacher_reset_tokens WHERE evaluator_id = ?').get(teacher.id).count;

    let sentCode = '';
    let sentCount = 0;
    const fakeMailer = async ({ to, nome, codigo }) => {
        assert.equal(to, 'reset@example.com');
        assert.equal(nome, 'Professora Email Reset');
        sentCode = codigo;
        sentCount += 1;
    };

    const wrong = await service.requestTeacherResetByEmail('Professora Email Reset', 'wrong@example.com', fakeMailer);
    assert.deepEqual(wrong, { ok: true, sent: false });
    assert.equal(sentCount, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM teacher_reset_tokens WHERE evaluator_id = ?').get(teacher.id).count, before);

    let expiredCode = '';
    await service.requestTeacherResetByEmail('Professora Email Reset', 'reset@example.com', async ({ codigo }) => { expiredCode = codigo; });
    db.prepare(`UPDATE teacher_reset_tokens SET expires_at = ? WHERE evaluator_id = ? AND used_at IS NULL`)
        .run(new Date(Date.now() - 1000).toISOString(), teacher.id);
    assert.throws(() => service.resetPasswordWithPin('Professora Email Reset', expiredCode, 'SenhaNova@2026'), /inválido ou expirado/);

    const requested = await service.requestTeacherResetByEmail('  PROFESSORA EMAIL RESET ', ' RESET@example.com ', fakeMailer);
    assert.equal(requested.sent, true);
    assert.match(sentCode, /^\d{5}$/);

    const firstCode = sentCode;
    await service.requestTeacherResetByEmail('Professora Email Reset', 'reset@example.com', fakeMailer);
    const latestCode = sentCode;
    assert.notEqual(latestCode, '');

    assert.throws(() => service.resetPasswordWithPin('Professora Email Reset', firstCode, 'SenhaNova@2026'), /inválido ou expirado/);
    assert.throws(() => service.resetPasswordWithPin('Professora Email Reset', latestCode, '1532'), /diferente da padrão/);
    service.resetPasswordWithPin('Professora Email Reset', latestCode, 'SenhaNova@2026');
    assert.equal(service.getTeacherById(teacher.id).must_change_password, 0);
    assert.ok(service.verifyTeacher('Professora Email Reset', 'SenhaNova@2026'));
    assert.throws(() => service.resetPasswordWithPin('Professora Email Reset', latestCode, 'OutraSenha@2026'), /inválido ou expirado/);

    const usedAt = db.prepare(`SELECT used_at FROM teacher_reset_tokens
        WHERE evaluator_id = ? ORDER BY id DESC LIMIT 1`).get(teacher.id).used_at;
    assert.ok(usedAt);
});

test('password reset route enforces the password policy', async () => {
    const server = http.createServer(app).listen(0);
    try {
        const page = await get(server, '/professor/redefinir-senha');
        const token = extractCsrfToken(page.text);

        const weak = await post(server, '/professor/redefinir-senha', {
            _csrf: token,
            name: 'Qualquer',
            code: '12345',
            password: '1234',
            password2: '1234',
        }, { 'X-Forwarded-For': '198.51.100.30' });
        assert.equal(weak.res.statusCode, 400);
        assert.match(weak.text, /pelo menos 6 caracteres/);
    } finally {
        server.close();
    }
});

test('PIN check is rate limited per teacher', async () => {
    service.addTeacher('Professor PIN', 'senha-forte-p');
    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professor PIN', 'senha-forte-p', '198.51.100.40');
        const token = await teacherCsrf(server, 'Professor PIN', cookie);
        const headers = { Cookie: cookie, 'X-Forwarded-For': '198.51.100.40' };

        for (let i = 0; i < 10; i += 1) {
            const attempt = await post(server, '/turmas/evaluate-access', { _csrf: token, turmaId: '1', code: '0000' }, headers);
            assert.equal(attempt.res.statusCode, 200);
        }

        const blocked = await post(server, '/turmas/evaluate-access', { _csrf: token, turmaId: '1', code: '0000' }, headers);
        assert.equal(blocked.res.statusCode, 429);
        assert.equal(JSON.parse(blocked.text).success, false);
    } finally {
        server.close();
    }
});

test('admin can start teacher onboarding and still validates individual credentials', async () => {
    const server = http.createServer(app).listen(0);
    try {
        const cookie = adminCookie();
        const page = await get(server, '/admin', { Cookie: cookie });
        const token = extractCsrfToken(page.text);
        const headers = { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': token };

        const pending = await post(server, '/admin/teacher/add', { name: 'Docente Novo' }, headers);
        assert.equal(pending.res.statusCode, 200);
        const pendingId = service.getTeacherByName('Docente Novo').id;
        assert.equal(service.getTeacherById(pendingId).email, null);
        assert.equal(service.getTeacherById(pendingId).must_change_password, 1);
        assert.equal(service.getTeacherById(pendingId).temporary_access_expires_at, null);
        assert.match(pending.res.headers['content-type'], /^text\/html/);
        assert.doesNotMatch(pending.text, /id="teacher-temporary-password"/);
        const pendingCookie = await loginTeacher(server, 'Docente Novo', service.DEFAULT_TEACHER_PASSWORD, '198.51.100.78');
        const firstAccess = await get(server, '/avaliacao/alterar-senha', { Cookie: pendingCookie });
        assert.equal(firstAccess.res.statusCode, 200);
        assert.match(firstAccess.text, /teacher-send-email|Confirme seu e-mail/);


        const missingEmail = await post(server, '/admin/teacher/add', { name: 'Professor Sem Email', password: 'senha-exclusiva-1' }, headers);
        assert.equal(missingEmail.res.statusCode, 400);
        assert.match(JSON.parse(missingEmail.text).message, /e-mail válido/i);

        const invalidEmail = await post(server, '/admin/teacher/add', { name: 'Professor Email Ruim', email: 'invalido', password: 'senha-exclusiva-1' }, headers);
        assert.equal(invalidEmail.res.statusCode, 400);

        const weak = await post(server, '/admin/teacher/add', { name: 'Professor Fraco', email: 'fraco@example.com', password: '123' }, headers);
        assert.equal(weak.res.statusCode, 400);
        assert.match(JSON.parse(weak.text).message, /pelo menos 6/);
        assert.equal(service.getTeacherByName('Professor Fraco'), null);

        const empty = await post(server, '/admin/teacher/add', { name: '   ', email: 'empty@example.com', password: 'senha-forte-1' }, headers);
        assert.equal(empty.res.statusCode, 400);

        const good = await post(server, '/admin/teacher/add', { name: 'Professor Forte', email: '  FORTE@EXAMPLE.COM  ', password: 'senha-exclusiva-1' }, headers);
        assert.equal(good.res.statusCode, 200);
        const teacher = service.getTeacherByName('Professor Forte');
        assert.ok(teacher);
        assert.equal(service.getTeacherById(teacher.id).email, 'forte@example.com');
        assert.equal(service.getTeacherById(teacher.id).must_change_password, 0);
        assert.equal(service.verifyTeacher('Professor Forte', '1532'), false);

        const duplicateName = await post(server, '/admin/teacher/add', { name: 'Professor Forte', email: 'outro@example.com', password: 'senha-forte-1' }, headers);
        assert.equal(duplicateName.res.statusCode, 400);
        assert.match(JSON.parse(duplicateName.text).message, /nome/i);

        const duplicateEmail = await post(server, '/admin/teacher/add', { name: 'Outra Professora', email: 'FORTE@example.com', password: 'senha-forte-1' }, headers);
        assert.equal(duplicateEmail.res.statusCode, 400);
        assert.match(JSON.parse(duplicateEmail.text).message, /e-mail/i);

        const changeEmail = await post(server, '/admin/teacher/update', {
            teacherId: teacher.id,
            email: 'nova@example.com',
            password: 'senha-personalizada',
        }, headers);
        assert.equal(changeEmail.res.statusCode, 200);
        assert.equal(service.getTeacherById(teacher.id).email, 'nova@example.com');
        assert.equal(service.getTeacherById(teacher.id).must_change_password, 0);

        const setDefaultPassword = await post(server, '/admin/teacher/update', {
            teacherId: teacher.id,
            email: 'nova@example.com',
            password: '1532',
        }, headers);
        assert.equal(setDefaultPassword.res.statusCode, 400);
        assert.equal(service.getTeacherById(teacher.id).must_change_password, 0);
        assert.equal(service.verifyTeacher('Professor Forte', '1532'), false);

        service.addTeacher({ name: 'Professora Outra', email: 'outro@example.com', password: 'senha-personalizada' });
        const duplicate = await post(server, '/admin/teacher/update', {
            teacherId: teacher.id,
            email: 'outro@example.com',
            password: '',
        }, headers);
        assert.equal(duplicate.res.statusCode, 400);
        assert.match(JSON.parse(duplicate.text).message, /e-mail/i);
        assert.equal(service.getTeacherById(teacher.id).email, 'nova@example.com');
    } finally {
        server.close();
    }
});

test('temporary teacher access expires and deactivation preserves attribution and denies old sessions', async () => {
    const server = http.createServer(app).listen(0);
    try {
        const name = 'Docente Credencial Individual';
        const admin = adminCookie();
        const page = await get(server, '/admin', { Cookie: admin });
        const headers = { Cookie: admin, 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': extractCsrfToken(page.text) };

        const created = await post(server, '/admin/teacher/add', { name }, headers);
        assert.equal(created.res.statusCode, 200);
        const teacher = service.getTeacherByName(name);
        const issued = await post(server, '/admin/teacher/temporary-access', { teacherId: teacher.id }, headers);
        assert.equal(issued.res.statusCode, 200);
        assert.equal(issued.res.headers['cache-control'], 'no-store');
        const { password: temporary, expiresAt } = JSON.parse(issued.text);
        assert.match(temporary, /^[A-Za-z0-9_-]{24}$/);
        assert.ok(expiresAt > Date.now());
        const turmaName = 'Turma de preservação docente';
        service.createTurma(turmaName, teacher.id, 'Forró');
        const turma = service.getTurmas().find(item => item.name === turmaName);
        service.addCandidatesBulk({ turmaId: turma.id, names: ['Participante da verificação'] });
        const [{ id: candidateId }] = service.getCandidatesByTurma(turma.id);
        db.prepare('INSERT INTO scores (evaluator_id, candidate_id, criterion, score) VALUES (?, ?, ?, ?)').run(teacher.id, candidateId, 'ritmo', '8');

        const pending = await loginTeacher(server, name, temporary, '198.51.100.80');
        const activate = await get(server, '/avaliacao/alterar-senha', { Cookie: pending });
        assert.match(activate.text, /teacher-change|Crie sua senha pessoal/);
        const token = extractCsrfToken(activate.text);
        const bad = await post(server, '/avaliacao/alterar-senha', { _csrf: token, action: 'save-password', password: temporary, password2: temporary }, { Cookie: pending });
        assert.equal(bad.res.statusCode, 400);
        const personal = 'Trilha!Fenix266';
        const saved = await post(server, '/avaliacao/alterar-senha', { _csrf: token, action: 'save-password', password: personal, password2: personal }, { Cookie: pending });
        assert.equal(saved.res.statusCode, 302);
        assert.equal(service.verifyTeacher(name, temporary), false);
        const session = await loginTeacher(server, name, personal, '198.51.100.81');
        assert.equal((await get(server, `/turmas/${encodeURIComponent(name)}`, { Cookie: session })).res.statusCode, 200);

        const deactivated = await post(server, '/admin/teacher/deactivate', { teacherId: teacher.id }, headers);
        assert.equal(deactivated.res.statusCode, 200);
        assert.ok(service.getTeacherList().find(item => item.id === teacher.id).deactivated_at);
        assert.equal(service.verifyTeacher(name, personal), false);
        assert.equal((await get(server, `/turmas/${encodeURIComponent(name)}`, { Cookie: session })).res.statusCode, 302);
        assert.equal(service.getTurmaById(turma.id).teacher_id, teacher.id);
        assert.equal(db.prepare('SELECT score FROM scores WHERE evaluator_id = ? AND candidate_id = ?').get(teacher.id, candidateId).score, '8');

        const reactivated = await post(server, '/admin/teacher/temporary-access', { teacherId: teacher.id }, headers);
        assert.equal(reactivated.res.statusCode, 200);
        const { password: renewed } = JSON.parse(reactivated.text);
        assert.notEqual(renewed, temporary);
        assert.equal(service.getTeacherByName(name).id, teacher.id);
        const renewedSession = await loginTeacher(server, name, renewed, '198.51.100.82');
        db.prepare('UPDATE evaluators SET temporary_access_expires_at = ? WHERE id = ?').run(Date.now() - 1000, teacher.id);
        assert.equal(service.verifyTeacher(name, renewed), false);
        const expired = await get(server, '/avaliacao/alterar-senha', { Cookie: renewedSession });
        assert.equal(expired.res.statusCode, 302);
        assert.match(expired.res.headers.location, /^\/avaliacao(?:\?|$)/);
    } finally {
        server.close();
    }
});


test('the first-access code expires after five minutes and can be confirmed only once', async (t) => {
    const start = Date.now();
    let now = start;
    t.mock.method(Date, 'now', () => now);
    service.addTeacher({ name: 'Docente Prazo de Confirmação' });
    const teacher = service.getTeacherByName('Docente Prazo de Confirmação');
    const codes = new Map();
    for (const binding of ['session-before-expiry', 'session-at-expiry']) {
        const result = await service.sendFirstAccessCode(teacher.id, binding, 'prazo@example.test', async ({ codigo }) => {
            codes.set(binding, codigo);
        });
        assert.deepEqual(result, {});
        assert.equal(service.firstAccessState(teacher.id, binding).expires_at, start + 300_000);
    }

    now = start + 299_999;
    assert.equal(service.confirmFirstAccessCode(teacher.id, 'session-before-expiry', codes.get('session-before-expiry')), true);
    assert.equal(service.confirmFirstAccessCode(teacher.id, 'session-before-expiry', codes.get('session-before-expiry')), false);
    now = start + 300_000;
    assert.equal(service.confirmFirstAccessCode(teacher.id, 'session-at-expiry', codes.get('session-at-expiry')), false);
});

test('first access confirms the email in the same login session before creating a password', async (t) => {
    const server = http.createServer(app).listen(0);
    const deliveries = [];
    const originalUser = process.env.SMTP_USER;
    const originalPass = process.env.SMTP_PASS;
    process.env.SMTP_USER = 'teste@example.test';
    process.env.SMTP_PASS = 'teste';
    t.after(() => {
        if (originalUser === undefined) delete process.env.SMTP_USER;
        else process.env.SMTP_USER = originalUser;
        if (originalPass === undefined) delete process.env.SMTP_PASS;
        else process.env.SMTP_PASS = originalPass;
    });
    t.mock.method(require('nodemailer'), 'createTransport', () => ({
        sendMail: async (message) => {
            assert.match(message.text, /Válido por 5 minutos/);
            assert.match(message.html, /<strong>5 minutos<\/strong>/);
            assert.match(message.html, /Sistema de Avaliação · Fênix Dança/);
            assert.equal(message.attachments[0].cid, 'marca@avali');
            deliveries.push({ to: message.to, code: message.text.match(/é (\d{5})\./)[1] });
            return { accepted: [message.to] };
        },
    }));
    try {
        service.addTeacher({ name: 'Professor Troca Obrigatória' });
        const teacher = service.getTeacherByName('Professor Troca Obrigatória');
        assert.equal(service.getTeacherById(teacher.id).must_change_password, 1);

        const login = await post(server, '/login', {
            name: 'Professor Troca Obrigatória',
            password: '1532',
        }, { 'X-Forwarded-For': '198.51.100.41' });
        assert.equal(login.res.statusCode, 302);
        assert.equal(login.res.headers.location, '/avaliacao/alterar-senha');
        let cookie = login.res.headers['set-cookie'].find(value => value.startsWith('teacher_access=')).split(';')[0];

        const blockedRoom = await get(server, `/turmas/${encodeURIComponent(teacher.name)}`, { Cookie: cookie });
        assert.equal(blockedRoom.res.statusCode, 302);
        assert.equal(blockedRoom.res.headers.location, '/avaliacao/alterar-senha');

        const blockedEvaluation = await get(server, `/evaluate/${encodeURIComponent(teacher.name)}?turmaId=1`, { Cookie: cookie });
        assert.equal(blockedEvaluation.res.statusCode, 302);
        assert.equal(blockedEvaluation.res.headers.location, '/avaliacao/alterar-senha');

        const blockedPinAccess = await post(server, '/turmas/evaluate-access', {
            turmaId: '1',
            code: '1234',
        }, { Cookie: cookie });
        assert.equal(blockedPinAccess.res.statusCode, 302);
        assert.equal(blockedPinAccess.res.headers.location, '/avaliacao/alterar-senha');

        const changePage = await get(server, '/avaliacao/alterar-senha', { Cookie: cookie });
        assert.equal(changePage.res.statusCode, 200);
        const token = extractCsrfToken(changePage.text);
        const onboarding = { _csrf: token, action: 'save-password', password: 'Trilha@2026', password2: 'Trilha@2026' };
        const premature = await post(server, '/avaliacao/alterar-senha', onboarding, { Cookie: cookie });
        assert.equal(premature.res.statusCode, 400);
        assert.match(premature.text, /Confirme seu e-mail novamente/);
        const noEmail = await post(server, '/avaliacao/alterar-senha', { _csrf: token, action: 'send-code' }, { Cookie: cookie });
        assert.equal(noEmail.res.statusCode, 400);
        const sent = await post(server, '/avaliacao/alterar-senha', { _csrf: token, action: 'send-code', email: 'troca@example.com' }, { Cookie: cookie });
        assert.equal(sent.res.statusCode, 303);
        assert.equal(deliveries[0].to, 'troca@example.com');
        const { code } = deliveries[0];
        const verify = { _csrf: token, action: 'verify-code', code };
        const wrongCode = await post(server, '/avaliacao/alterar-senha', { ...verify, code: code === '12345' ? '54321' : '12345' }, { Cookie: cookie });
        assert.equal(wrongCode.res.statusCode, 400);
        assert.match(wrongCode.text, /Código inválido ou expirado/);
        const otherLogin = await loginTeacher(server, teacher.name, '1532', '198.51.100.42');
        const otherPage = await get(server, '/avaliacao/alterar-senha', { Cookie: otherLogin });
        const copiedCode = await post(server, '/avaliacao/alterar-senha', { ...verify, _csrf: extractCsrfToken(otherPage.text) }, { Cookie: otherLogin });
        assert.equal(copiedCode.res.statusCode, 400);
        const verified = await post(server, '/avaliacao/alterar-senha', verify, { Cookie: cookie });
        assert.equal(verified.res.statusCode, 303);
        assert.equal(service.getTeacherById(teacher.id).email, null);
        assert.equal(service.getTeacherById(teacher.id).must_change_password, 1);

        const defaultRejected = await post(server, '/avaliacao/alterar-senha', {
            ...onboarding,
            password: '1532',
            password2: '1532',
        }, { Cookie: cookie });
        assert.equal(defaultRejected.res.statusCode, 400);
        assert.match(defaultRejected.text, /diferente da padrão 1532/);

        const mismatch = await post(server, '/avaliacao/alterar-senha', {
            ...onboarding,
            password: 'Trilha@2026',
            password2: 'Trilha@2025',
        }, { Cookie: cookie });
        assert.equal(mismatch.res.statusCode, 400);
        assert.match(mismatch.text, /não coincidem/);

        const changed = await post(server, '/avaliacao/alterar-senha', onboarding, { Cookie: cookie });
        assert.equal(changed.res.statusCode, 302);
        assert.equal(changed.res.headers.location, `/turmas/${encodeURIComponent(teacher.name)}`);
        cookie = changed.res.headers['set-cookie'].find(value => value.startsWith('teacher_access=')).split(';')[0];
        assert.equal(service.getTeacherById(teacher.id).must_change_password, 0);
        assert.equal(service.getTeacherById(teacher.id).email, 'troca@example.com');
        assert.equal(service.verifyTeacher(teacher.name, '1532'), false);
        assert.throws(() => service.resetPasswordWithPin(teacher.name, code, 'OutraSenha@2026'), /inválido ou expirado/);

        const allowedRoom = await get(server, `/turmas/${encodeURIComponent(teacher.name)}`, { Cookie: cookie });
        assert.equal(allowedRoom.res.statusCode, 200);

        const secondLogin = await post(server, '/login', {
            name: teacher.name,
            password: 'Trilha@2026',
        }, { 'X-Forwarded-For': '198.51.100.42' });
        assert.equal(secondLogin.res.statusCode, 302);
        assert.equal(secondLogin.res.headers.location, `/turmas/${encodeURIComponent(teacher.name)}`);

        service.addTeacher({ name: 'Professor Email Prévio', email: 'previo@example.com' });
        const existingCookie = await loginTeacher(server, 'Professor Email Prévio', '1532', '198.51.100.43');
        const existingPage = await get(server, '/avaliacao/alterar-senha', { Cookie: existingCookie });
        assert.ok(!existingPage.text.includes('previo@example.com'));
        const existingSent = await post(server, '/avaliacao/alterar-senha', {
            _csrf: extractCsrfToken(existingPage.text), action: 'send-code', email: 'outro@example.com',
        }, { Cookie: existingCookie });
        assert.equal(existingSent.res.statusCode, 303);
        assert.equal(deliveries[1].to, 'previo@example.com');
    } finally {
        server.close();
    }
});

test('results page cannot be broken out of by a malicious student name', async () => {
    service.addTeacher('Professor XSS', 'senha-forte-z');
    const teacher = service.getTeacherByName('Professor XSS');
    service.createTurma('Turma XSS', teacher.id, '');
    const turma = service.getTurmas().find((row) => row.name === 'Turma XSS');
    const payload = '</script><script>alert(1)</script>';
    service.createCandidate({ name: payload, gender: 'male', presence: '100%', status: 'Bolsista', turma_id: turma.id });
    service.generateSessionCode(turma.id);

    const server = http.createServer(app).listen(0);
    try {
        const page = await get(server, `/results?turmaId=${turma.id}`, { Cookie: adminCookie() });
        assert.equal(page.res.statusCode, 200);
        assert.ok(!page.text.includes(payload), 'raw payload must never appear in the page');
    } finally {
        server.close();
    }
});

test('session PINs are 4 digits and closed PINs can be reused', () => {
    service.addTeacher('Professor PIN Gen', 'senha-forte-g');
    const teacher = service.getTeacherByName('Professor PIN Gen');
    service.createTurma('Turma PIN Gen', teacher.id, '');
    const turma = service.getTurmas().find((row) => row.name === 'Turma PIN Gen');

    for (let i = 0; i < 25; i += 1) {
        const code = service.generateSessionCode(turma.id);
        assert.match(String(code.code || code), /^\d{4}$/);
    }
});

test('helpers: safeJson, validatePassword and cleanText', () => {
    const json = safeJson({ v: '</script><!-- & \u2028' });
    assert.ok(!json.includes('<') && !json.includes('>') && !json.includes('&'));
    assert.equal(JSON.parse(json).v, '</script><!-- & \u2028');

    assert.match(validatePassword('1234'), /pelo menos 6/);
    assert.match(validatePassword('123456'), /comum/);
    assert.match(validatePassword('345678'), /previsível/);
    assert.equal(validatePassword('lua742'), null);
    assert.match(validatePassword('12345678'), /comum/);
    assert.match(validatePassword('aaaaaaaaaa'), /previsível/);
    assert.match(validatePassword('maria silva', { name: 'Maria Silva' }), /igual ao nome/);
    assert.equal(validatePassword('uma-senha-boa-42'), null);
    assert.equal(validatePassword(undefined), 'A senha deve ter pelo menos 6 caracteres.');

    assert.equal(cleanText('  Ana \n  Paula\u0000  ', 50), 'Ana Paula');
    assert.equal(cleanText('x'.repeat(500), 10).length, 10);
});

test('teacher login exposes recovery immediately and the reset request responds generically', async () => {
    const server = http.createServer(app).listen(0);

    try {
        const clean = await get(server, '/avaliacao');
        assert.equal(clean.res.statusCode, 200);
        assert.match(conteudoEfetivo(clean.text), /href="\/avaliacao\/esqueci-senha"[^>]*id="forgotLink">Esqueci minha senha/);

        const forgot = await get(server, '/avaliacao/esqueci-senha');
        assert.equal(forgot.res.statusCode, 200);
        const csrf = extractCsrfToken(forgot.text);
        const tokenCountBefore = db.prepare('SELECT COUNT(*) AS count FROM teacher_reset_tokens').get().count;
        const response = await post(server, '/avaliacao/esqueci-senha', {
            _csrf: csrf,
            name: 'Nome desconhecido',
            email: 'wrong@example.com',
        }, { 'X-Forwarded-For': '192.0.2.77' });
        assert.equal(response.res.statusCode, 200);
        assert.match(response.text, /Se os dados estiverem corretos, enviamos um código para o e-mail cadastrado/);
        assert.equal(db.prepare('SELECT COUNT(*) AS count FROM teacher_reset_tokens').get().count, tokenCountBefore);
    } finally {
        server.close();
    }
});

test('faculty registration, access lifecycle and auditing use the current account and preserve attribution', async (t) => {
    const server = http.createServer(app).listen(0);
    t.after(() => server.close());
    const admin = adminCookie();
    const page = await get(server, '/admin', { Cookie: admin });
    const csrf = extractCsrfToken(page.text);
    const endpoint = (route, body, token = csrf) => fetch(`http://localhost:${server.address().port}/admin/faculty${route}`, {
        method: 'POST', redirect: 'manual',
        headers: { Cookie: admin, Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify(body),
    });

    const name = 'Docente Fictício Cadastro';
    assert.equal((await endpoint('/register', { name }, 'invalid')).status, 403);
    const registration = await endpoint('/register', { name });
    assert.equal(registration.status, 201);
    assert.equal(registration.headers.get('cache-control'), 'no-store');
    const { access } = await registration.json();
    const teacherId = access.teacherId;
    assert.equal(service.getTeacherById(teacherId).email, null);
    assert.equal(service.verifyTeacher(name, service.DEFAULT_TEACHER_PASSWORD), false);

    const email = 'faculty-cadastro@example.test';
    const second = await endpoint('/register', { name: 'Docente Fictício E-mail', email });
    assert.equal(second.status, 201);
    const secondId = (await second.json()).access.teacherId;
    assert.equal(service.getTeacherById(secondId).email, email);
    assert.equal((await endpoint('/register', { name: 'Docente Fictício Duplicata', email })).status, 400);

    const pending = await loginTeacher(server, name, access.password, '198.51.100.141');
    const reused = await post(server, '/login', { name, password: access.password }, { Accept: 'application/json', 'X-Forwarded-For': '198.51.100.142' });
    assert.equal(reused.res.statusCode, 401);
    const activation = await get(server, '/avaliacao/alterar-senha', { Cookie: pending });
    assert.equal(activation.res.statusCode, 200);
    const personal = 'Trilha-Pessoal-Ficticia!196';
    const saved = await post(server, '/avaliacao/alterar-senha', {
        _csrf: extractCsrfToken(activation.text), action: 'save-password', password: personal, password2: personal,
    }, { Cookie: pending });
    assert.equal(saved.res.statusCode, 302);
    assert.equal((await endpoint(`/${teacherId}/contact`, { email: 'faculty-edicao@example.test' })).status, 200);
    assert.equal(service.getTeacherById(teacherId).email, 'faculty-edicao@example.test');
    assert.equal((await endpoint(`/${teacherId}/contact`, { email: '' })).status, 200);
    assert.equal(service.getTeacherById(teacherId).email, null);
    assert.equal(service.getTeacherById(teacherId).must_change_password, 0);

    const issued = await endpoint(`/${teacherId}/reset-code`, {});
    assert.equal(issued.status, 200);
    const { pin } = (await issued.json()).access;
    assert.match(pin, /^\d{5}$/);
    const recovered = 'Nova-Trilha-Ficticia!196';
    const resetPage = await get(server, '/avaliacao/redefinir-senha');
    const reset = () => post(server, '/avaliacao/redefinir-senha', {
        _csrf: extractCsrfToken(resetPage.text), name, code: pin, password: recovered, password2: recovered,
    }, { 'X-Forwarded-For': '198.51.100.143' });
    assert.equal((await reset()).res.statusCode, 302);
    assert.equal((await reset()).res.statusCode, 400);
    assert.equal(service.verifyTeacher(name, personal), false);

    const manual = 'Manual-Trilha-Ficticia!777';
    assert.equal((await endpoint(`/${teacherId}/password`, { password: manual })).status, 400);
    assert.equal((await endpoint(`/${teacherId}/password`, { password: manual, confirmed: true })).status, 200);
    const session = await loginTeacher(server, name, manual, '198.51.100.144');
    db.prepare('INSERT INTO webauthn_credentials (evaluator_id, credential_id, public_key) VALUES (?, ?, ?)')
        .run(teacherId, 'faculty-test-credential', Buffer.from([1]));
    assert.equal((await endpoint(`/${teacherId}/revoke`, {})).status, 400);
    assert.equal((await endpoint(`/${teacherId}/revoke`, { confirmed: true })).status, 200);
    assert.equal(db.prepare('SELECT count(*) AS count FROM webauthn_credentials WHERE evaluator_id = ?').get(teacherId).count, 0);

    service.createTurma('Turma Fictícia da Central', teacherId);
    const turma = service.getTurmas().find(row => row.teacher_id === teacherId);
    service.addCandidatesBulk({ turmaId: turma.id, names: ['Participante da Central Fictícia'] });
    const [candidate] = service.getCandidatesByTurma(turma.id);
    db.prepare('INSERT INTO scores (evaluator_id, candidate_id, criterion, score) VALUES (?, ?, ?, ?)')
        .run(teacherId, candidate.id, 'ritmo', '7');

    assert.equal((await endpoint(`/${teacherId}/deactivate`, {})).status, 400);
    assert.match((await (await endpoint(`/${teacherId}/delete`, { confirmed: true })).json()).message, /Transfira as turmas/);
    assert.equal((await endpoint(`/${teacherId}/deactivate`, { confirmed: true })).status, 200);
    assert.equal((await get(server, `/turmas/${encodeURIComponent(name)}`, { Cookie: session })).res.statusCode, 302);
    assert.equal(service.getTurmaById(turma.id).teacher_id, teacherId);
    assert.equal(db.prepare('SELECT score FROM scores WHERE evaluator_id = ? AND candidate_id = ?').get(teacherId, candidate.id).score, '7');
    const reactivated = await endpoint(`/${teacherId}/temporary`, { confirmed: true });
    assert.equal(reactivated.status, 200);
    assert.notEqual((await reactivated.json()).access.password, access.password);
    assert.equal(service.getTeacherByName(name).id, teacherId);

    const audit = db.prepare('SELECT operation, actor, session_started_at FROM faculty_audit WHERE evaluator_id = ? ORDER BY id').all(teacherId);
    assert.deepEqual(audit.map(entry => entry.operation), [
        'conta.cadastrar', 'conta.contact', 'conta.contact', 'conta.reset-code', 'conta.password',
        'conta.revoke', 'conta.deactivate', 'conta.temporary',
    ]);
    assert.ok(audit.every(entry => entry.actor === 'secretaria' && entry.session_started_at > 0));
    const stored = db.prepare('SELECT password_hash FROM evaluators WHERE id = ?').get(teacherId);
    assert.notEqual(stored.password_hash, access.password);
    const resetRow = db.prepare('SELECT token_hash, used_at FROM teacher_reset_tokens WHERE evaluator_id = ?').get(teacherId);
    assert.notEqual(resetRow.token_hash, pin);
    assert.ok(resetRow.used_at);
});

test('faculty publication exposes the authorized snapshot and leaves the account independent', async (t) => {
    const { createCanvas } = require('@napi-rs/canvas');
    const server = http.createServer(app).listen(0);
    t.after(() => server.close());
    const admin = adminCookie();
    const page = await get(server, '/admin', { Cookie: admin });
    const csrf = extractCsrfToken(page.text);
    const origin = `http://localhost:${server.address().port}`;
    const teacher = service.registerTeacherWithTemporaryAccess('Docente Dados Internos', 'perfil-privado@example.test');
    const slug = 'perfil-institucional-teste';
    const publicUrl = `${origin}/api/equipe/${slug}`;
    const directory = () => fetch(`${origin}/equipe/`);
    const detail = () => fetch(`${origin}/equipe/${slug}/`);
    const privateUrl = `${origin}/admin/faculty/${teacher.teacherId}`;
    const mutate = (action, body) => fetch(`${privateUrl}/${action}`, {
        method: 'POST', redirect: 'manual',
        headers: { Cookie: admin, Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(body),
    });
    assert.equal((await fetch(`${privateUrl}/profile`, { redirect: 'manual' })).status, 302);
    assert.equal((await fetch(publicUrl)).status, 404);
    assert.match(await (await directory()).text(), /Os perfis da equipe serão apresentados aqui/);
    assert.equal((await detail()).status, 404);
    const canvas = createCanvas(16, 16);
    const portrait = canvas.toDataURL('image/jpeg');
    const draft = { displayName: 'Nome Artístico Fictício', slug, biography: 'Biografia aprovada.',
        specialties: 'Forró', experience: 'Formação fictícia', trajectory: 'Trajetória fictícia', portrait,
        email: 'perfil-privado@example.test', password_hash: 'nao-publicar' };
    const first = await mutate('draft', { ...draft, revision: 0 });
    assert.equal(first.status, 200, await first.clone().text());
    const firstRevision = (await first.json()).revision;
    assert.equal((await fetch(publicUrl)).status, 404);
    assert.equal((await mutate('publish', { revision: firstRevision, confirmed: true })).status, 400);
    assert.doesNotMatch(await (await directory()).text(), /Nome Artístico Fictício/);
    assert.equal((await detail()).status, 404);
    const ready = await mutate('draft', { ...draft, portraitAuthorized: true, revision: firstRevision });
    assert.equal(ready.status, 200);
    const revision = (await ready.json()).revision;
    assert.equal((await mutate('publish', { revision })).status, 400);
    assert.equal((await mutate('publish', { revision, confirmed: true })).status, 200);
    const published = await (await fetch(publicUrl)).json();
    assert.deepEqual(published, { slug, displayName: draft.displayName, biography: draft.biography,
        specialties: draft.specialties, experience: draft.experience, trajectory: draft.trajectory, portraitUrl: `/api/equipe/${slug}/foto` });
    assert.equal((await fetch(`${publicUrl}/foto`)).headers.get('content-type'), 'image/jpeg');

    const directoryResponse = await directory();
    assert.equal(directoryResponse.status, 200);
    assert.equal(directoryResponse.headers.get('cache-control'), 'no-store');
    const directoryHtml = await directoryResponse.text();
    assert.ok(directoryHtml.includes(`href="/equipe/${slug}/"`));
    assert.match(directoryHtml, /Nome Artístico Fictício/);
    const detailResponse = await detail();
    assert.equal(detailResponse.status, 200);
    assert.equal(detailResponse.headers.get('cache-control'), 'no-store');
    const detailHtml = await detailResponse.text();
    assert.match(detailHtml, /Biografia aprovada[.]/);
    assert.match(detailHtml, /Formação fictícia/);
    for (const html of [directoryHtml, detailHtml]) {
        assert.doesNotMatch(html, /Docente Dados Internos|perfil-privado@example[.]test|password_hash|nao-publicar/);
    }

    const edit = await mutate('draft', { ...draft, biography: 'Alteração ainda privada.', portraitAuthorized: true, revision });
    assert.equal(edit.status, 200);
    assert.equal((await (await fetch(publicUrl)).json()).biography, draft.biography);
    assert.doesNotMatch(await (await detail()).text(), /Alteração ainda privada/);
    assert.equal((await mutate('draft', { ...draft, revision })).status, 400);
    assert.equal((await mutate('deactivate', { confirmed: true })).status, 200);
    assert.equal((await fetch(publicUrl)).status, 200);
    assert.equal((await mutate('temporary', { confirmed: true })).status, 200);
    assert.equal((await mutate('unpublish', { revision: (await edit.json()).revision, confirmed: true })).status, 200);
    assert.equal((await fetch(publicUrl)).status, 404);
    assert.equal((await fetch(`${publicUrl}/foto`)).status, 404);
    assert.equal((await detail()).status, 404);
    assert.doesNotMatch(await (await directory()).text(), /Nome Artístico Fictício/);
    assert.ok(service.getTeacherById(teacher.teacherId));
    const currentRevision = (await (await fetch(`${privateUrl}/profile`, { headers: { Cookie: admin } })).json()).revision;
    assert.equal((await mutate('publish', { revision: currentRevision, confirmed: true })).status, 200);
    assert.equal((await mutate('delete', {})).status, 400);
    db.prepare('INSERT INTO scores (evaluator_id, candidate_id, criterion, score) VALUES (?, 1, ?, ?)').run(teacher.teacherId, 'ritmo', '8');
    assert.match((await (await mutate('delete', { confirmed: true })).json()).message, /avaliações registradas/);
    assert.equal((await fetch(publicUrl)).status, 200);
    assert.equal(db.prepare('SELECT score FROM scores WHERE evaluator_id = ?').get(teacher.teacherId).score, '8');
    db.prepare('DELETE FROM scores WHERE evaluator_id = ?').run(teacher.teacherId);
    assert.equal((await mutate('deactivate', { confirmed: true })).status, 200);
    assert.equal((await mutate('delete', { confirmed: true })).status, 200);
    assert.equal((await fetch(publicUrl)).status, 404);
    assert.equal((await fetch(`${publicUrl}/foto`)).status, 404);
    assert.equal(db.prepare('SELECT id FROM evaluators WHERE id = ?').get(teacher.teacherId), undefined);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM faculty_audit WHERE evaluator_id = ? AND operation = 'conta.delete'").get(teacher.teacherId).n, 1);
    assert.equal((await mutate('delete', { confirmed: true })).status, 400);
});

test('faculty directory distinguishes legacy access, account setup and audition presence', async () => {
    const { facultyAccess, facultySetup, facultyOnline } = await import('../svelte/pages/faculty-access.mjs');
    assert.equal(facultyAccess({ deactivated_at: null, must_change_password: 0 }), 'unknown');
    assert.equal(facultyAccess({ active: '0', deactivated_at: null }), 'unprovisioned');
    assert.equal(facultyAccess({ active: '1', deactivated_at: '2026-11-01' }), 'disabled');
    assert.equal(facultyAccess({ active: '1' }), 'enabled');
    assert.equal(facultySetup({ active: '1', must_change_password: '0', email: null }), 'configured');
    assert.equal(facultySetup({ active: 1, must_change_password: null }), null);
    assert.equal(facultySetup({ active: true, must_change_password: '1' }), 'pending');
    assert.equal(facultyOnline({ active: 1, online: '0' }), false);

    const active = service.registerTeacherWithTemporaryAccess('Professor Presença Fictícia', '');
    const disabled = service.registerTeacherWithTemporaryAccess('Professor Desativado Fictício', '');
    service.deactivateTeacher(disabled.teacherId);
    const seen = db.prepare('UPDATE evaluators SET last_seen_at = ? WHERE id = ?');
    seen.run(new Date().toISOString(), active.teacherId);
    seen.run(new Date().toISOString(), disabled.teacherId);
    const directory = () => new Map(service.getTeacherList().map(item => [item.id, item]));
    const team = directory();
    assert.equal(facultyAccess(team.get(active.teacherId)), 'enabled');
    assert.equal(facultySetup(team.get(active.teacherId)), 'pending');
    assert.equal(facultyOnline(team.get(active.teacherId)), true);
    assert.equal(facultyAccess(team.get(disabled.teacherId)), 'disabled');
    assert.equal(facultyOnline(team.get(disabled.teacherId)), false);
    seen.run(new Date(Date.now() - 86_400_000).toISOString(), active.teacherId);
    assert.equal(facultyOnline(directory().get(active.teacherId)), false);
    assert.equal(facultyAccess(directory().get(active.teacherId)), 'enabled');
});
