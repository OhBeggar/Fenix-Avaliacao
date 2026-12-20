const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-routes-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.ADMIN_COOKIE_SECRET = 'test-cookie-secret';

const app = require('../app');
const service = require('../src/services/evaluation-service');
const { db } = require('../src/db');
const { db: galleryDb } = require('../src/db/gallery');
const { signAdminPayload } = require('../src/utils/admin-auth');
const config = require('../src/config');
const { conteudoEfetivo, ehShellSvelte } = require('./helpers/view-content');

function request(server, pathname, headers = {}) {
    const { port } = server.address();

    return new Promise((resolve, reject) => {
        const req = http.request({ port, path: pathname, method: 'GET', headers }, (res) => {
            res.resume();
            res.on('end', () => resolve(res));
        });

        req.on('error', reject);
        req.end();
    });
}

function getText(server, pathname, headers = {}) {
    const { port } = server.address();

    return new Promise((resolve, reject) => {
        const req = http.request({ port, path: pathname, method: 'GET', headers }, (res) => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => resolve({ res, text: Buffer.concat(chunks).toString('utf8') }));
        });

        req.on('error', reject);
        req.end();
    });
}

/**
 * O app tem duas camadas de view: o EJS classico e os apps Svelte (bundle em
 * static/app-svelte). Quando o bundle existe, o servidor entrega um shell vazio
 * e o texto vem do componente montado no cliente. O helper conteudoEfetivo()
 * (tests/helpers/view-content.js) devolve a camada que sera servida, para que a
 * mesma assercao valha para as duas.
 */

async function getJson(server, pathname, headers = {}) {
    const response = await getText(server, pathname, headers);
    return {
        res: response.res,
        json: JSON.parse(response.text),
    };
}

function postJson(server, pathname, payload, headers = {}) {
    const { port } = server.address();
    const body = JSON.stringify(payload);

    return new Promise((resolve, reject) => {
        const req = http.request({
            port,
            path: pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body),
                ...headers,
            },
        }, (res) => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => {
                const text = Buffer.concat(chunks).toString('utf8');
                resolve({ res, text, json: JSON.parse(text) });
            });
        });

        req.on('error', reject);
        req.end(body);
    });
}

function postForm(server, pathname, form, headers = {}) {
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
                ...headers,
            },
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
    const login = await postForm(server, '/login', new URLSearchParams({ name, password }));
    assert.equal(login.res.statusCode, 302);
    const rawCookie = login.res.headers['set-cookie']?.find(cookie => cookie.startsWith('teacher_access='));
    assert.ok(rawCookie, 'teacher_access cookie should be set after teacher login');
    return rawCookie.split(';')[0];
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
    const match = html.match(/csrfToken\) %>;[\s\S]*?input\.value = "([^"]+)"/)
        || html.match(/"csrfToken":\s*"([^"]+)"/)
        || html.match(/name="_csrf" value="([^"]+)"/)
        || html.match(/input\.value = "([^"]+)"/);
    assert.ok(match, 'page should include a CSRF token');
    return match[1].replace(/\\u002F/g, '/');
}

async function getTeacherCsrf(server, teacherName, cookie) {
    const page = await getText(server, `/turmas/${encodeURIComponent(teacherName)}`, { Cookie: cookie });
    assert.equal(page.res.statusCode, 200);
    return extractCsrfToken(page.text);
}

test.after(() => {
    galleryDb.close();
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
});

test('results require an explicit active turma session', async () => {
    service.addTeacher('Professor Resultado Seguro', 'senha');
    const teacher = service.getTeacherList().find((row) => row.name === 'Professor Resultado Seguro');
    service.createTurma('Turma Resultado Seguro', teacher.id, 'senha-da-turma');
    const turma = service.getTurmas().find((row) => row.name === 'Turma Resultado Seguro');
    service.createCandidate({ name: 'Aluno Resultado Seguro', gender: 'male', presence: '100%', status: 'Bolsista', turma_id: turma.id });
    service.generateSessionCode(turma.id);

    const server = http.createServer(app).listen(0);

    try {
        const res = await request(server, '/results');
        assert.equal(res.statusCode, 302);
        assert.equal(res.headers.location, '/admin/login');

        const activeWithoutAdmin = await request(server, `/results?turmaId=${turma.id}`);
        assert.equal(activeWithoutAdmin.statusCode, 302);
        assert.equal(activeWithoutAdmin.headers.location, '/admin/login');

        const active = await getText(server, `/results?turmaId=${turma.id}`, { Cookie: adminCookie() });
        assert.equal(active.res.statusCode, 200);
        assert.match(conteudoEfetivo(active.text), /Resultados Ao Vivo/i);

        const jsonHeaders = { Accept: 'application/json' };
        const withoutSession = await request(server, `/results?turmaId=${turma.id}`, jsonHeaders);
        assert.equal(withoutSession.statusCode, 302);
        assert.equal(withoutSession.headers.location, '/admin/login');
        const snapshot = await getJson(server, `/results?turmaId=${turma.id}`, { ...jsonHeaders, Cookie: adminCookie() });
        assert.equal(snapshot.res.statusCode, 200);
        assert.equal(snapshot.res.headers['cache-control'], 'no-store');
        assert.match(snapshot.res.headers.vary, /\bAccept\b/);
        assert.equal(snapshot.json.selectedTurmaId, turma.id);
        assert.ok(Array.isArray(snapshot.json.results));

        const adminPage = await getText(server, '/admin', { Cookie: adminCookie() });
        assert.equal(adminPage.res.statusCode, 200);
        // No EJS o link ja vem pronto (/results?turmaId=1); no Svelte o href e
        // montado a partir da sessao, entao conferimos o padrao e a sessao.
        const adminConteudo = conteudoEfetivo(adminPage.text);
        assert.match(adminConteudo, /\/results\?turmaId=/);
        assert.ok(
            new RegExp(`/results\\?turmaId=${turma.id}\\b`).test(adminConteudo)
            || new RegExp(`"turma_id"\\s*:\\s*${turma.id}\\b`).test(adminConteudo),
            'o painel deve apontar para o ao vivo da turma'
        );
        assert.match(adminConteudo, /Painel ao vivo/);

        service.endSessionByTurma(turma.id);
        const closed = await request(server, `/results?turmaId=${turma.id}`, { Cookie: adminCookie() });
        assert.equal(closed.statusCode, 302);
        assert.equal(closed.headers.location, '/results/history');
        const closedSnapshot = await request(server, `/results?turmaId=${turma.id}`, { ...jsonHeaders, Cookie: adminCookie() });
        assert.equal(closedSnapshot.statusCode, 302);
        assert.equal(closedSnapshot.headers.location, '/results/history');
    } finally {
        server.close();
    }
});

test('landing is public and evaluation login moved to /avaliacao', async () => {
    const server = http.createServer(app).listen(0);

    try {
        const landing = await getText(server, '/');
        assert.equal(landing.res.statusCode, 200);

        // A landing tem duas camadas: o EJS classico e o app Svelte. O servidor
        // escolhe a que tem bundle compilado em static/app-svelte. Nos dois casos
        // os links publicos precisam existir na camada que sera servida.
        const conteudo = conteudoEfetivo(landing.text);

        assert.match(conteudo, /Acessar as salas/);
        if (ehShellSvelte(landing.text)) {
            assert.match(landing.text, /<meta name="app-origin" content="">/);
            assert.match(conteudo, /href=\{`\$\{appOrigin\}\/avaliacao`\}/);
            assert.match(conteudo, /href=\{`\$\{appOrigin\}\/admin\/login`\}/);
        } else {
            assert.match(conteudo, /href="\/avaliacao"/);
            assert.match(conteudo, /href="\/admin\/login"/);
        }
        assert.match(conteudo, /href="#escola"/);
        assert.match(conteudo, /id="escola"/);
        assert.doesNotMatch(conteudo, /id="trilha"/);
        assert.match(conteudo, /href="\/audicao\/"/);

        const legacy = await request(server, '/jornada/');
        assert.equal(legacy.statusCode, 301);
        assert.equal(legacy.headers.location, '/audicao/');
        const journey = await getText(server, '/audicao/');
        assert.match(journey.text, /<link rel="canonical" href="https?:\/\/[^"]+\/audicao\/">/);
        assert.equal(journey.res.headers['x-robots-tag'], undefined);
        assert.equal(journey.res.statusCode, 200);
        assert.match(journey.text, /<title>Audição interna/);
        assert.match(journey.text, /id="avaliacao-interna"/);
        assert.match(journey.text, /href="\/avaliacao"/);
        assert.doesNotMatch(journey.text, /href="\/seja-bolsista"/);
        assert.doesNotMatch(conteudo, /href="\/?index\.ejs"/);
        assert.doesNotMatch(conteudo, /href="\/results"/);

        const login = await getText(server, '/avaliacao');
        assert.equal(login.res.statusCode, 200);
        assert.match(login.text, /<form method="post" action="\/login"/);
        assert.match(login.text, /autocomplete="username"/);
        assert.match(login.text, /autocomplete="current-password"/);
        assert.match(login.text, /Esqueci minha senha/);
        assert.equal(login.res.headers['x-robots-tag'], 'noindex, nofollow');
        assert.match(conteudoEfetivo(login.text), /Acessar minha área/);
        assert.doesNotMatch(conteudoEfetivo(login.text), /href="\/results"/);
    } finally {
        server.close();
    }
});

test('PDF export requires admin authentication', async () => {
    const server = http.createServer(app).listen(0);

    try {
        const res = await request(server, '/export_pdf');
        assert.equal(res.statusCode, 302);
        assert.equal(res.headers.location, '/admin/login');
    } finally {
        server.close();
    }
});

test('historical results require admin authentication', async () => {
    const server = http.createServer(app).listen(0);

    try {
        const res = await request(server, '/results/history/1');
        assert.equal(res.statusCode, 302);
        assert.equal(res.headers.location, '/admin/login');
    } finally {
        server.close();
    }
});

test('teacher turma list requires signed teacher session', async () => {
    service.addTeacher('Professor Seguro', 'senha');
    const server = http.createServer(app).listen(0);

    try {
        const direct = await request(server, '/turmas/Professor%20Seguro');
        assert.equal(direct.statusCode, 302);
        assert.match(direct.headers.location, /^\/avaliacao\?message=/);

        const cookie = await loginTeacher(server, 'Professor Seguro', 'senha');
        const allowed = await getText(server, '/turmas/Professor%20Seguro', { Cookie: cookie });
        assert.equal(allowed.res.statusCode, 200);
        assert.match(conteudoEfetivo(allowed.text), /Selecione a [Tt]urma/);
    } finally {
        server.close();
    }
});

test('teacher session cannot be reused for another teacher URL', async () => {
    service.addTeacher('Professor A Seguro', 'senha-a');
    service.addTeacher('Professor B Seguro', 'senha-b');
    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professor A Seguro', 'senha-a');
        const forged = await request(server, '/turmas/Professor%20B%20Seguro', { Cookie: cookie });
        assert.equal(forged.statusCode, 302);
        assert.equal(forged.headers.location, '/turmas/Professor%20A%20Seguro');
    } finally {
        server.close();
    }
});

test('teacher room access uses the authenticated teacher session', async () => {
    service.addTeacher('Professor Dono', 'senha');
    const teacher = service.getTeacherList().find((row) => row.name === 'Professor Dono');
    service.createTurma('Turma Anti Spoof', teacher.id, 'senha-da-turma');
    const turma = service.getTurmas().find((row) => row.name === 'Turma Anti Spoof');

    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professor Dono', 'senha');
        const room = await getText(server, `/turmas/Professor%20Dono/${turma.id}`, { Cookie: cookie });

        assert.equal(room.res.statusCode, 200);
        assert.match(conteudoEfetivo(room.text), /Turma Anti Spoof/);
    } finally {
        server.close();
    }
});

test('teacher can view a turma without password but only the responsible teacher can edit attendance and rhythms', async () => {
    service.addTeacher('Professor Responsavel', 'senha-responsavel');
    service.addTeacher('Professor Observador', 'senha-observador');
    const responsible = service.getTeacherList().find((row) => row.name === 'Professor Responsavel');
    service.createTurma('Turma Sem PIN', responsible.id, 'senha-que-nao-deve-ser-pedida');
    const turma = service.getTurmas().find((row) => row.name === 'Turma Sem PIN');
    service.createCandidate({ name: 'Aluno Sem PIN', gender: 'male', presence: '0%', status: 'Bolsista', turma_id: turma.id });

    const server = http.createServer(app).listen(0);

    try {
        const observerCookie = await loginTeacher(server, 'Professor Observador', 'senha-observador');
        const observerPage = await getText(server, `/turmas/Professor%20Observador/${turma.id}`, { Cookie: observerCookie });
        assert.equal(observerPage.res.statusCode, 200);
        assert.match(conteudoEfetivo(observerPage.text), /Turma Sem PIN/);

        const observerCsrf = extractCsrfToken(observerPage.text);
        const observerForm = new URLSearchParams({ _csrf: observerCsrf, total_aulas: '10' });
        const blocked = await postForm(
            server,
            `/turmas/Professor%20Observador/${turma.id}/aulas`,
            observerForm,
            { Cookie: observerCookie }
        );
        assert.equal(blocked.res.statusCode, 403);

        const rhythms = '1. Forró - 2. Samba de Gafieira';
        const blockedRhythms = await postForm(
            server,
            `/turmas/Professor%20Observador/${turma.id}/ritmos`,
            new URLSearchParams({ _csrf: observerCsrf, ritmosAvaliados: rhythms }),
            { Cookie: observerCookie }
        );
        assert.equal(blockedRhythms.res.statusCode, 403);
        assert.equal(service.getTurmaById(turma.id).ritmos_avaliados, turma.ritmos_avaliados);

        const responsibleCookie = await loginTeacher(server, 'Professor Responsavel', 'senha-responsavel');
        const responsiblePage = await getText(server, `/turmas/Professor%20Responsavel/${turma.id}`, { Cookie: responsibleCookie });
        assert.equal(responsiblePage.res.statusCode, 200);

        const responsibleCsrf = extractCsrfToken(responsiblePage.text);
        const saved = await postForm(
            server,
            `/turmas/Professor%20Responsavel/${turma.id}/aulas`,
            new URLSearchParams({ _csrf: responsibleCsrf, total_aulas: '10' }),
            { Cookie: responsibleCookie }
        );
        assert.equal(saved.res.statusCode, 302);
        assert.equal(service.getTurmaById(turma.id).total_aulas, 10);

        const savedRhythms = await postForm(
            server,
            `/turmas/Professor%20Responsavel/${turma.id}/ritmos`,
            new URLSearchParams({ _csrf: responsibleCsrf, ritmosAvaliados: rhythms }),
            { Cookie: responsibleCookie }
        );
        assert.equal(savedRhythms.res.statusCode, 302);
        assert.match(savedRhythms.res.headers.location, /#ritmos$/);
        assert.equal(service.getTurmaById(turma.id).ritmos_avaliados, rhythms);
    } finally {
        server.close();
    }
});

test('teacher check API confirms only exact registered names and returns no account details', async () => {
    service.addTeacher('Professor Cadastrado', 'senha');
    const server = http.createServer(app).listen(0);

    try {
        const known = await postJson(server, '/api/check-teacher', { name: '  Professor Cadastrado  ' });
        const unknown = await postJson(server, '/api/check-teacher', { name: 'Professor Inexistente' });
        const partial = await postJson(server, '/api/check-teacher', { name: 'Professor' });
        const short = await postJson(server, '/api/check-teacher', { name: 'Be' });

        const blank = await postJson(server, '/api/check-teacher', { name: '   ' });
        assert.deepEqual(known.json, { exists: true });
        for (const reply of [unknown, partial, short, blank]) {
            assert.deepEqual(reply.json, { exists: false });
        }
    } finally {
        server.close();
    }
});

test('teacher logout clears teacher session', async () => {
    service.addTeacher('Professor Troca', 'senha');
    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professor Troca', 'senha');
        const page = await getText(server, '/turmas/Professor%20Troca', { Cookie: cookie });
        assert.equal(page.res.statusCode, 200);
        assert.match(conteudoEfetivo(page.text), /Sair/);

        const csrfToken = extractCsrfToken(page.text);
        const logout = await postForm(
            server,
            '/teacher/logout',
            new URLSearchParams({ _csrf: csrfToken }),
            { Cookie: cookie }
        );
        assert.equal(logout.res.statusCode, 302);
        assert.equal(logout.res.headers.location, '/avaliacao');
        assert.match(logout.res.headers['set-cookie'].join(';'), /teacher_access=;/);

        const blocked = await request(server, '/turmas/Professor%20Troca');
        assert.equal(blocked.statusCode, 302);
        assert.match(blocked.headers.location, /^\/avaliacao\?message=/);
    } finally {
        server.close();
    }
});

test('back navigation script uses explicit href instead of history back', () => {
    const script = fs.readFileSync(path.join(__dirname, '..', 'static', 'back.js'), 'utf8');
    assert.doesNotMatch(script, /history\.back/);
    assert.match(script, /window\.location\.href = destination/);
});

test('session SSE payload never exposes active PIN code', async () => {
    const server = http.createServer(app).listen(0);

    try {
        const { port } = server.address();
        const received = await new Promise((resolve, reject) => {
            const req = http.request({ port, path: '/events', method: 'GET', headers: { Cookie: adminCookie() } }, (res) => {
                res.setEncoding('utf8');
                res.on('data', (chunk) => {
                    if (!chunk.includes('session_started')) return;
                    resolve(chunk);
                    req.destroy();
                });
            });

            req.on('error', reject);
            req.end();

            setTimeout(() => {
                app.locals.serverEvents.emit('session', { event: 'session_started', turmaId: 99, code: '1234' });
            }, 20);
        });

        assert.match(received, /session_started/);
        assert.doesNotMatch(received, /1234/);
        assert.doesNotMatch(received, /code/);
    } finally {
        server.close();
    }
});

test('teacher audition stream sends PIN-free snapshots on release and closure', async () => {
    service.addTeacher('Avaliador Central SSE', 'senha');
    const teacher = service.getTeacherByName('Avaliador Central SSE');
    service.createTurma('Turma Central SSE', teacher.id, 'senha-da-turma');
    const turma = service.getTurmas().find((row) => row.name === 'Turma Central SSE');
    service.createTurma('Turma Central SSE anterior', null);
    const other = service.getTurmas().find((row) => row.name === 'Turma Central SSE anterior');
    const server = http.createServer(app).listen(0);
    const controller = new AbortController();
    const url = `http://localhost:${server.address().port}/events?auditions=1`;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);

    try {
        const adminResponse = await fetch(url, { headers: { Cookie: adminCookie() }, signal });
        await adminResponse.body.cancel();
        assert.equal(adminResponse.status, 401);

        const teacherCookie = await loginTeacher(server, teacher.name, 'senha');
        const response = await fetch(url, { headers: { Cookie: teacherCookie }, signal });
        assert.equal(response.status, 200);
        const messages = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let pending = '';

        async function nextSnapshot() {
            while (true) {
                const delimiter = pending.indexOf('\n\n');
                if (delimiter !== -1) {
                    const event = pending.slice(0, delimiter);
                    pending = pending.slice(delimiter + 2);
                    const prefix = 'event: auditions_status\ndata: ';
                    if (event.startsWith(prefix)) {
                        return JSON.parse(event.slice(prefix.length));
                    }
                } else {
                    const { value, done } = await messages.read();
                    assert.equal(done, false, 'o fluxo encerrou antes da atualização');
                    pending += value;
                }
            }
        }

        const initial = await nextSnapshot();
        assert.equal(initial.find((row) => row.id === turma.id).hasActiveEvaluation, false);
        assert.equal(initial.find((row) => row.id === turma.id).isResponsible, true);
        assert.equal(initial.find((row) => row.id === other.id).isResponsible, false);
        const code = service.generateSessionCode(turma.id);
        app.locals.serverEvents.emit('session', { event: 'session_started', turmaId: turma.id, code });
        assert.deepEqual((await nextSnapshot()).find((row) => row.id === turma.id), {
            id: turma.id, name: turma.name, teacher_name: teacher.name, hasActiveEvaluation: true, isResponsible: true,
        });

        service.endSessionByTurma(turma.id);
        app.locals.serverEvents.emit('session', { event: 'session_closed', turmaId: turma.id });
        assert.equal((await nextSnapshot()).find((row) => row.id === turma.id).hasActiveEvaluation, false);
    } finally {
        controller.abort();
        server.close();
    }
});

test('live admin session status is uncached and restricted to the Secretariat', async () => {
    service.addTeacher('Professor Estado Administrativo', 'senha');
    const teacher = service.getTeacherByName('Professor Estado Administrativo');
    service.createTurma('Turma Estado Administrativo', teacher.id);
    const turma = service.getTurmas().find((row) => row.name === 'Turma Estado Administrativo');
    const code = service.generateSessionCode(turma.id);
    const server = http.createServer(app).listen(0);
    try {
        const cookies = [undefined, await loginTeacher(server, teacher.name, 'senha')];
        for (const Cookie of cookies) {
            const { res, text } = await getText(server, '/admin/session-status', Cookie ? { Cookie } : {});
            assert.equal(res.statusCode, 302);
            assert.equal(res.headers.location, '/admin/login');
            assert.ok(!text.includes(code));
        }
        const { res, json } = await getJson(server, '/admin/session-status', { Cookie: adminCookie() });
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers['cache-control'], 'no-store');
        const session = json.sessions.find(row => row.turma_id === turma.id);
        assert.equal(session.code, code);
        assert.equal(session.turma_name, turma.name);
        assert.ok(Date.parse(session.expires_at) > Date.now());
        assert.equal(typeof json.activeCount, 'number');
    } finally {
        service.endSessionByTurma(turma.id);
        server.close();
    }
});

test('audition review excludes PINs and an individual closure respects the reviewed session', async () => {
    service.createTurma('Revisão de Audição QA', null);
    service.createTurma('Sessão Paralela QA', null);
    const reviewed = service.getTurmas().find(row => row.name === 'Revisão de Audição QA');
    const parallel = service.getTurmas().find(row => row.name === 'Sessão Paralela QA');
    service.generateSessionCode(reviewed.id);
    service.generateSessionCode(parallel.id);
    const original = service.getActiveSessionForTurma(reviewed.id);
    const server = http.createServer(app).listen(0);
    try {
        const access = await getText(server, '/admin/semester-preflight');
        assert.equal(access.res.statusCode, 302);
        const Cookie = adminCookie();
        const page = await getText(server, '/admin', { Cookie });
        const headers = { Cookie, 'X-CSRF-Token': extractCsrfToken(page.text) };
        const preflight = await getJson(server, '/admin/semester-preflight', headers);
        assert.equal(preflight.res.headers['cache-control'], 'no-store');
        const snapshot = preflight.json.sessions.find(row => row.turmaId === reviewed.id);
        assert.equal(snapshot.sessionId, original.id);
        assert.ok(!Object.hasOwn(snapshot, 'code'));

        const regenerated = await postJson(server, '/admin/generate-code', { turmaId: reviewed.id }, headers);
        assert.equal(regenerated.res.statusCode, 200);
        const next = service.getActiveSessionForTurma(reviewed.id);
        assert.notEqual(next.id, original.id);
        const staleClose = await postJson(server, '/admin/close-semester', {
            turmaIds: preflight.json.sessions.map(row => row.turmaId),
            sessionIds: preflight.json.sessions.map(row => row.sessionId),
        }, headers);
        assert.equal(staleClose.res.statusCode, 409);

        const staleEnd = await postJson(server, '/admin/end-session', { turmaId: reviewed.id, sessionId: original.id }, headers);
        assert.equal(staleEnd.res.statusCode, 409);
        const validEnd = await postJson(server, '/admin/end-session', { turmaId: reviewed.id, sessionId: next.id }, headers);
        assert.equal(validEnd.res.statusCode, 200);
        assert.ok(!service.getActiveSessionForTurma(reviewed.id));
        assert.ok(service.getActiveSessionForTurma(parallel.id));
    } finally {
        service.endSessionByTurma(reviewed.id);
        service.endSessionByTurma(parallel.id);
        server.close();
    }
});

test('evaluation PIN does not require turma room access', async () => {
    service.addTeacher('Avaliador PIN', 'senha');
    const teacher = service.getTeacherList().find((row) => row.name === 'Avaliador PIN');
    service.createTurma('Turma PIN', teacher.id, 'senha-da-turma');
    const turma = service.getTurmas().find((row) => row.name === 'Turma PIN');
    service.createCandidate({ name: 'Aluno PIN', gender: 'male', presence: '100%', status: 'Bolsista', turma_id: turma.id });
    const code = service.generateSessionCode(turma.id);

    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Avaliador PIN', 'senha');
        const csrfToken = await getTeacherCsrf(server, 'Avaliador PIN', cookie);
        const bad = await postJson(server, '/turmas/evaluate-access', {
            evaluatorName: 'Avaliador PIN',
            turmaId: turma.id,
            code: '0000',
        }, { Cookie: cookie, 'X-CSRF-Token': csrfToken });
        assert.equal(bad.json.success, false);

        const good = await postJson(server, '/turmas/evaluate-access', {
            evaluatorName: 'Avaliador PIN',
            turmaId: turma.id,
            code,
        }, { Cookie: cookie, 'X-CSRF-Token': csrfToken });
        assert.equal(good.json.success, true);
        assert.equal(good.json.redirectUrl, `/evaluate/Avaliador%20PIN?turmaId=${turma.id}`);
        assert.match(good.res.headers['set-cookie'][0], new RegExp(`evaluation_access_${turma.id}=`));
    } finally {
        server.close();
    }
});

test('evaluator heartbeat requires evaluation cookie and stops after session closes', async () => {
    service.addTeacher('Avaliador Online Seguro', 'senha');
    const teacher = service.getTeacherList().find((row) => row.name === 'Avaliador Online Seguro');
    service.createTurma('Turma Online Seguro', teacher.id, 'senha-da-turma');
    const turma = service.getTurmas().find((row) => row.name === 'Turma Online Seguro');
    service.createCandidate({ name: 'Aluno Online Seguro', gender: 'male', presence: '100%', status: 'Bolsista', turma_id: turma.id });
    const code = service.generateSessionCode(turma.id);

    const server = http.createServer(app).listen(0);

    try {
        const teacherCookie = await loginTeacher(server, teacher.name, 'senha');
        const csrfToken = await getTeacherCsrf(server, teacher.name, teacherCookie);
        const unsigned = await getJson(
            server,
            `/api/evaluators/status?evaluatorName=${encodeURIComponent(teacher.name)}&turmaId=${turma.id}`,
            { Cookie: teacherCookie }
        );
        assert.equal(unsigned.json.sessionClosed, false);
        assert.equal(unsigned.json.activeCount, 0);

        const access = await postJson(server, '/turmas/evaluate-access', {
            evaluatorName: teacher.name,
            turmaId: turma.id,
            code,
        }, { Cookie: teacherCookie, 'X-CSRF-Token': csrfToken });
        const evaluationCookie = access.res.headers['set-cookie'][0].split(';')[0];
        const authCookies = `${teacherCookie}; ${evaluationCookie}`;

        const turmaList = await getText(server, `/turmas/${encodeURIComponent(teacher.name)}`, { Cookie: teacherCookie });
        assert.equal(turmaList.res.statusCode, 200);
        const turmaContent = conteudoEfetivo(turmaList.text);
        assert.match(turmaContent, /Audição liberada/);
        assert.match(turmaContent, /Entrar na avaliação/);
        assert.doesNotMatch(turmaContent, /turma-evaluate|\/results\?turmaId=/);

        for (const route of ['/results', '/export_pdf', '/export_excel']) {
            const denied = await request(server, `${route}?turmaId=${turma.id}`, { Cookie: authCookies });
            assert.equal(denied.statusCode, 302);
            assert.equal(denied.headers.location, '/admin/login');
        }

        const active = await getJson(
            server,
            `/api/evaluators/status?evaluatorName=${encodeURIComponent(teacher.name)}&turmaId=${turma.id}`,
            { Cookie: authCookies }
        );
        assert.equal(active.json.sessionClosed, false);
        assert.equal(active.json.activeCount, 1);
        assert.deepEqual(active.json.activeNames, [teacher.name]);

        const live = await getText(server, `/results?turmaId=${turma.id}`, { Cookie: adminCookie() });
        assert.match(conteudoEfetivo(live.text), /Avaliadores ativos/);

        service.endSessionByTurma(turma.id);

        const closed = await getJson(
            server,
            `/api/evaluators/status?evaluatorName=${encodeURIComponent(teacher.name)}&turmaId=${turma.id}`,
            { Cookie: authCookies }
        );
        assert.equal(closed.json.sessionClosed, true);
        assert.equal(closed.json.activeCount, 0);

        const closedResults = await getText(server, `/results?turmaId=${turma.id}`, { Cookie: adminCookie() });
        assert.equal(closedResults.res.statusCode, 302);
        assert.equal(closedResults.res.headers.location, '/results/history');
    } finally {
        server.close();
    }
});

test('tampered admin cookie is rejected', async () => {
    const server = http.createServer(app).listen(0);

    try {
        const forged = `${config.adminCookieName}=${encodeURIComponent(config.adminCookieValue)}`;
        const res = await request(server, '/admin', { Cookie: forged });
        assert.equal(res.statusCode, 302);
        assert.equal(res.headers.location, '/admin/login');
    } finally {
        server.close();
    }
});

test('sensitive authenticated POSTs require CSRF', async () => {
    service.addTeacher('Professor CSRF', 'senha');
    const server = http.createServer(app).listen(0);

    try {
        const cookie = await loginTeacher(server, 'Professor CSRF', 'senha');
        const res = await postJson(server, '/turmas/evaluate-access', {
            turmaId: 1,
            code: 'qualquer',
        }, { Cookie: cookie });

        assert.equal(res.res.statusCode, 403);
        assert.equal(res.json.success, false);
    } finally {
        server.close();
    }
});

test('evaluation POST ignores candidate scores outside the authorized turma', async () => {
    service.addTeacher('Professor Escopo', 'senha');
    const teacher = service.getTeacherList().find((row) => row.name === 'Professor Escopo');
    service.createTurma('Turma Permitida', teacher.id, 'senha-a');
    service.createTurma('Turma Bloqueada', teacher.id, 'senha-b');
    const allowedTurma = service.getTurmas().find((row) => row.name === 'Turma Permitida');
    const blockedTurma = service.getTurmas().find((row) => row.name === 'Turma Bloqueada');
    service.createCandidate({ name: 'Aluno Permitido', gender: 'male', presence: '100%', status: 'Bolsista', turma_id: allowedTurma.id });
    service.createCandidate({ name: 'Aluno Bloqueado', gender: 'male', presence: '100%', status: 'Bolsista', turma_id: blockedTurma.id });
    const allowedCandidate = service.getCandidatesByTurma(allowedTurma.id)[0];
    const blockedCandidate = service.getCandidatesByTurma(blockedTurma.id)[0];
    const code = service.generateSessionCode(allowedTurma.id);

    const server = http.createServer(app).listen(0);

    try {
        const teacherCookie = await loginTeacher(server, teacher.name, 'senha');
        const turmaCsrf = await getTeacherCsrf(server, teacher.name, teacherCookie);
        const access = await postJson(server, '/turmas/evaluate-access', {
            turmaId: allowedTurma.id,
            code,
        }, { Cookie: teacherCookie, 'X-CSRF-Token': turmaCsrf });
        const evaluationCookie = access.res.headers['set-cookie'][0].split(';')[0];
        const authCookies = `${teacherCookie}; ${evaluationCookie}`;

        const evaluatePage = await getText(
            server,
            `/evaluate/${encodeURIComponent(teacher.name)}?turmaId=${allowedTurma.id}`,
            { Cookie: authCookies }
        );
        const csrfToken = extractCsrfToken(evaluatePage.text);
        const form = new URLSearchParams({
            _csrf: csrfToken,
            [`${allowedCandidate.id}_presenca_auxilios`]: '8',
            [`${allowedCandidate.id}_comprometimento_eventos`]: '8',
            [`${allowedCandidate.id}_abraco_postura`]: '9',
            [`${blockedCandidate.id}_presenca_auxilios`]: '10',
        });

        const save = await postForm(
            server,
            `/evaluate/${encodeURIComponent(teacher.name)}?turmaId=${allowedTurma.id}`,
            form,
            { Cookie: authCookies }
        );
        assert.equal(save.res.statusCode, 302);

        const allowedScores = service.getEvaluatorScores(teacher.id, allowedTurma.id);
        const blockedScores = service.getEvaluatorScores(teacher.id, blockedTurma.id);
        assert.equal(allowedScores[allowedCandidate.id].presenca_auxilios, '8');
        assert.equal(allowedScores[allowedCandidate.id].comprometimento_eventos, '8');
        assert.equal(allowedScores[allowedCandidate.id].abraco_postura, '9');
        assert.equal(blockedScores[blockedCandidate.id], undefined);
    } finally {
        server.close();
    }
});
