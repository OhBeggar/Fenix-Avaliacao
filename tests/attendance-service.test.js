const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-attendance-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');

const service = require('../src/services/evaluation-service');
const { classroomAttendanceView } = require('../src/utils/classroom-attendance-view.mjs');
const { db } = require('../src/db');

service.initDb();

test('Central da Turma distingue zero aulas de 0% real e usa o corte oficial de 80%', () => {
    const noClasses = classroomAttendanceView(0, {
        1: { source: 'manual', percentage: 0, label: '0%' },
        2: { source: 'manual', percentage: 90, label: '90%' },
    });
    assert.equal(noClasses.average, '—');
    assert.equal(noClasses.riskCount, '—');
    assert.deepEqual(noClasses.rows[1], { state: 'pending', label: '—', detail: 'Sem aulas contabilizadas' });
    assert.deepEqual(noClasses.rows[2], { state: 'manual', label: '90%', detail: 'Frequência informada manualmente' });

    const percentages = [0, 79, 80, 100];
    const consolidated = Object.fromEntries(percentages.map((percentage, id) => [id, {
        source: 'attendance', percentage, label: `${percentage}%`, present: percentage, absent: 100 - percentage,
    }]));
    const view = classroomAttendanceView(100, consolidated);
    assert.deepEqual(Object.values(view.rows).map(({ state }) => state), ['insufficient', 'insufficient', 'sufficient', 'sufficient']);
    assert.equal(view.rows[0].label, '0%');
    assert.equal(view.riskCount, 2);
});

test.after(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
});

function createTurmaWithCandidate(candidatePresence = '0%') {
    service.createTurma(`Turma ${Date.now()} ${Math.random()}`, null);
    const turma = service.getTurmas().at(-1);
    service.createCandidate({
        name: `Aluno ${Date.now()} ${Math.random()}`,
        gender: 'male',
        presence: candidatePresence,
        status: 'Bolsista',
        turma_id: turma.id,
    });
    const candidate = service.getCandidatesByTurma(turma.id).at(-1);
    return { turma, candidate };
}

test('turma sem total de aulas cai no fallback de presença manual', () => {
    const { turma, candidate } = createTurmaWithCandidate('75%');

    const summary = service.getAttendanceSummary(turma.id)[candidate.id];

    assert.equal(summary.source, 'manual');
    assert.equal(summary.percentage, 75);
    assert.equal(summary.total, 0);
});

test('setAttendanceForTurma calcula o percentual a partir de total x presentes', () => {
    const { turma, candidate } = createTurmaWithCandidate();

    service.setAttendanceForTurma(turma.id, {
        total_aulas: '100',
        [`aulas_${candidate.id}`]: '80',
    });

    const summary = service.getAttendanceSummary(turma.id)[candidate.id];

    assert.equal(summary.source, 'attendance');
    assert.equal(summary.present, 80);
    assert.equal(summary.absent, 20);
    assert.equal(summary.total, 100);
    assert.equal(summary.percentage, 80);
    assert.equal(summary.label, '80%');
});

test('setAttendanceForTurma trava aulas presentes no total de aulas', () => {
    const { turma, candidate } = createTurmaWithCandidate();

    service.setAttendanceForTurma(turma.id, {
        total_aulas: '10',
        [`aulas_${candidate.id}`]: '999',
    });

    const summary = service.getAttendanceSummary(turma.id)[candidate.id];
    assert.equal(summary.present, 10);
    assert.equal(summary.percentage, 100);
});

test('setAttendanceForTurma rejeita valores negativos/inválidos', () => {
    const { turma, candidate } = createTurmaWithCandidate();

    assert.throws(() => {
        service.setAttendanceForTurma(turma.id, {
            total_aulas: '100',
            [`aulas_${candidate.id}`]: '-5',
        });
    });
});

test('isPresenceEligible reflete o mesmo corte de 80% usado no resultado final', () => {
    const { turma, candidate } = createTurmaWithCandidate();

    service.setAttendanceForTurma(turma.id, {
        total_aulas: '100',
        [`aulas_${candidate.id}`]: '79',
    });
    let summary = service.getAttendanceSummary(turma.id)[candidate.id];
    assert.equal(summary.percentage < 80, true);

    service.setAttendanceForTurma(turma.id, {
        total_aulas: '100',
        [`aulas_${candidate.id}`]: '80',
    });
    summary = service.getAttendanceSummary(turma.id)[candidate.id];
    assert.equal(summary.percentage >= 80, true);
});

test('presença real abaixo de 80% continua abaixo do corte após formatar a exibição', () => {
    const { turma, candidate } = createTurmaWithCandidate();
    service.setAttendanceForTurma(turma.id, {
        total_aulas: '404',
        [`aulas_${candidate.id}`]: '323',
    });
    const summary = service.getAttendanceSummary(turma.id)[candidate.id];
    assert.equal(summary.label, '79.95%');
    assert.ok(summary.percentage < 80);

    service.generateSessionCode(turma.id);
    const evaluator = service.getOrCreateEvaluator('Avaliador do corte de presença');
    service.touchEvaluatorForSession(evaluator.id, turma.id);
    assert.equal(service.getResultsReport(turma.id).results[0].status, 'Presença insuficiente');
});
