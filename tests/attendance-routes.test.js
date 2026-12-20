const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-attendance-routes-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.ADMIN_COOKIE_SECRET = 'test-cookie-secret';

const app = require('../app');
const { conteudoEfetivo } = require('./helpers/view-content');
const config = require('../src/config');
const service = require('../src/services/evaluation-service');
const { db } = require('../src/db');
const { db: galleryDb } = require('../src/db/gallery');
const { signAdminPayload } = require('../src/utils/admin-auth');

function postForm(server, pathname, form, cookie = '') {
    const { port } = server.address();
    const body = form.toString();

    return new Promise((resolve, reject) => {
        const req = http.request({
            port,
            path: pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(body),
                Cookie: cookie,
            },
        }, (res) => {
            res.resume();
            res.on('end', () => resolve(res));
        });

        req.on('error', reject);
        req.end(body);
    });
}

function getText(server, pathname, cookie = '') {
    const { port } = server.address();

    return new Promise((resolve, reject) => {
        const req = http.request({ port, path: pathname, method: 'GET', headers: { Cookie: cookie } }, (res) => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => resolve({ res, text: Buffer.concat(chunks).toString('utf8') }));
        });

        req.on('error', reject);
        req.end();
    });
}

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
    || html.match(/input\.value = "([^"]+)"/);
    assert.ok(match, 'admin page should include a CSRF token');
    return match[1];
}

test.after(() => {
    galleryDb.close();
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
});

test('cadastro em lote só grava após confirmação e renova a prévia quando surge duplicidade', async () => {
    service.createTurma('Turma Lote', null);
    const turma = service.getTurmas().find(row => row.name === 'Turma Lote');
    const create = name => service.createCandidate({ name, turma_id: turma.id });
    create('João da Silva');
    service.createCandidate({ name: 'Ana Costa' });
    const server = http.createServer(app).listen(0);

    try {
        const cookie = adminCookie();
        const { text } = await getText(server, '/admin', cookie);
        const form = new URLSearchParams({
            _csrf: extractCsrfToken(text),
            turmaId: String(turma.id),
            status: 'Auxiliar',
            gender: 'female',
            names: 'M JOAO  DA SILVA\r\n\r\nF Ana Costa\r\nAna  Costa\r\nM Pedro Lima',
        });
        const post = pathname => fetch(`http://127.0.0.1:${server.address().port}/admin/candidate/bulk${pathname}`, {
            method: 'POST', headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' }, body: form,
        });

        const response = await post('/preview');
        assert.equal(response.status, 200);
        const { preview } = await response.json();
        assert.deepEqual(preview.rows.map(row => [row.name, row.gender, row.reason]), [
            ['JOAO DA SILVA', 'male', 'Possível duplicidade na turma'],
            ['Ana Costa', 'female', null],
            ['Ana Costa', 'female', 'Nome repetido na lista'],
            ['Pedro Lima', 'male', null],
        ]);
        assert.equal(service.getCandidatesByTurma(turma.id).length, 1);

        create('Pedro Lima');
        form.set('revision', preview.revision);
        const conflict = await post('');
        assert.equal(conflict.status, 409);
        assert.equal(service.getCandidatesByTurma(turma.id).length, 2);
        const { preview: refreshed } = await conflict.json();
        form.set('revision', refreshed.revision);
        const saved = await post('');
        assert.equal(saved.status, 200);
        const result = await saved.json();
        assert.equal(result.created, 1);
        assert.equal(result.skipped.length, 3);
        assert.equal(result.candidates.length, 3);
        const ana = result.candidates.find(row => row.name === 'Ana Costa');
        assert.deepEqual([ana.gender, ana.status], ['female', 'Auxiliar']);
        assert.equal((await post('')).status, 409);
        assert.equal(service.getCandidatesByTurma(turma.id).length, 3);
    } finally {
        server.close();
    }
});

test('exclusão pela lista sem turma revalida o vínculo e preserva o histórico oficial', async (t) => {
    const id = Number(db.prepare('INSERT INTO candidates (name) VALUES (?)').run('Estudante de ensaio').lastInsertRowid);
    const turma = Number(db.prepare('INSERT INTO turmas (name) VALUES (?)').run('Turma de ensaio').lastInsertRowid);
    const event = Number(db.prepare('INSERT INTO evaluation_events (title) VALUES (?)').run('Audição de ensaio').lastInsertRowid);
    db.prepare('INSERT INTO evaluation_snapshots (event_id, candidate_id, candidate_name, payload) VALUES (?, ?, ?, ?)').run(event, id, 'Estudante de ensaio', '{}');
    const server = http.createServer(app).listen(0);
    t.after(() => server.close());
    const cookie = adminCookie();
    const csrf = extractCsrfToken((await getText(server, '/admin', cookie)).text);
    const remove = token => fetch(`http://127.0.0.1:${server.address().port}/admin/candidate/unassigned/delete`, {
        method: 'POST', headers: { Cookie: cookie, Accept: 'application/json' },
        body: new URLSearchParams({ _csrf: token, candidateId: String(id) }),
    });
    assert.equal((await remove('')).status, 403);
    db.prepare('UPDATE candidates SET turma_id = ? WHERE id = ?').run(turma, id);
    assert.match((await (await remove(csrf)).json()).error, /vinculado a uma turma/);
    assert.equal(service.getCandidatesByTurma(turma)[0].id, id);
    service.removeCandidateFromTurma(id, turma);
    assert.equal((await (await remove(csrf)).json()).deleted, true);
    assert.equal(db.prepare('SELECT id FROM candidates WHERE id = ?').get(id), undefined);
    const snapshot = db.prepare('SELECT * FROM evaluation_snapshots WHERE event_id = ?').get(event);
    assert.deepEqual([snapshot.candidate_id, snapshot.candidate_name, snapshot.payload], [null, 'Estudante de ensaio', '{}']);
});

test('rota de admin salva total de aulas e presença de cada aluno', async () => {
    service.addTeacher('Professor QA', 'senha');
    const teacher = service.getTeacherList().find((row) => row.name === 'Professor QA');
    service.createTurma('Turma QA', teacher.id, 'turma-senha');
    const turma = service.getTurmas().find((row) => row.name === 'Turma QA');

    service.createCandidate({ name: 'Aluno Presente', gender: 'male', presence: '0%', status: 'Bolsista', turma_id: turma.id });
    service.createCandidate({ name: 'Aluno Ausente', gender: 'female', presence: '0%', status: 'Bolsista', turma_id: turma.id });

    const candidates = service.getCandidatesByTurma(turma.id);
    const cookie = adminCookie();
    const form = new URLSearchParams();
    form.set('total_aulas', '10');
    form.set(`aulas_${candidates[0].id}`, '9');
    form.set(`aulas_${candidates[1].id}`, '2');

    const server = http.createServer(app).listen(0);

    try {
        const adminPage = await getText(server, `/admin/turma/${turma.id}`, cookie);
        form.set('_csrf', extractCsrfToken(adminPage.text));

        const res = await postForm(server, `/admin/turma/${turma.id}/aulas`, form, cookie);
        assert.equal(res.statusCode, 302);
        assert.ok(res.headers.location.startsWith(`/admin/turma/${turma.id}`));

        const summary = service.getAttendanceSummary(turma.id);
        assert.equal(summary[candidates[0].id].label, '90%');
        assert.equal(summary[candidates[1].id].label, '20%');
    } finally {
        server.close();
    }
});

test('vincula um único aluno e preserva vínculos alterados enquanto a lista estava aberta', async () => {
    service.addTeacher('Professor Vínculos', 'senha');
    const teacher = service.getTeacherList().find((row) => row.name === 'Professor Vínculos');
    service.createTurma('Turma Vínculos', teacher.id, 'turma-senha');
    const turma = service.getTurmas().find((row) => row.name === 'Turma Vínculos');
    service.createCandidate({ name: 'Aluno para vincular', gender: 'male', status: 'Bolsista' });
    const student = service.getCandidatesByTurma('all').find((row) => row.name === 'Aluno para vincular');
    const server = http.createServer(app).listen(0);
    try {
        const cookie = adminCookie();
        const adminPage = await getText(server, '/admin', cookie);
        const form = new URLSearchParams({
            turmaId: String(turma.id), _csrf: extractCsrfToken(adminPage.text), snapshot: '',
        });
        form.set('candidates', String(student.id));
        assert.equal((await postForm(server, '/admin/turma/assign', form, cookie)).statusCode, 200);
        assert.deepEqual(service.getCandidatesByTurma(turma.id).map(({ id }) => id), [student.id]);

        form.delete('candidates');
        assert.equal((await postForm(server, '/admin/turma/assign', form, cookie)).statusCode, 409);
        assert.deepEqual(service.getCandidatesByTurma(turma.id).map(({ id }) => id), [student.id]);
    } finally {
        server.close();
    }
});

test('cadastro de turma no painel redireciona para listagem e o recarregamento não repete o envio', async (t) => {
    const server = http.createServer(app).listen(0);
    t.after(() => server.close());
    const cookie = adminCookie();
    const admin = await getText(server, '/admin', cookie);
    const teacher = service.registerTeacherWithTemporaryAccess('Responsável Fictício da Turma', '');
    const form = new URLSearchParams({ name: 'Turma de teste do painel', teacherId: teacher.teacherId, ritmosAvaliados: 'Forró' });
    assert.equal((await postForm(server, '/admin/turma/add', form, cookie)).statusCode, 403);
    form.set('_csrf', extractCsrfToken(admin.text));
    const created = await postForm(server, '/admin/turma/add', form, cookie);
    assert.equal(created.statusCode, 303);
    assert.match(created.headers.location, /^\/admin\?.*#turmas$/);
    assert.equal((await getText(server, created.headers.location, cookie)).res.statusCode, 200);
    assert.equal((await getText(server, created.headers.location, cookie)).res.statusCode, 200);
    const turmas = service.getTurmas().filter(row => row.name === form.get('name'));
    assert.equal(turmas.length, 1);
    assert.equal(turmas[0].teacher_id, teacher.teacherId);
    assert.equal(turmas[0].ritmos_avaliados, 'Forró');
});
