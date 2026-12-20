const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getCriteriaFor } = require('../src/constants');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-close-semester-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');

const service = require('../src/services/evaluation-service');
const { db } = require('../src/db');

service.initDb();

test.after(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
});

function createTurmaWithCandidate(presence = '100%') {
    service.createTurma(`Turma ${Date.now()} ${Math.random()}`, null);
    const turma = service.getTurmas().at(-1);
    service.createCandidate({
        name: `Aluno ${Date.now()} ${Math.random()}`,
        gender: 'male',
        presence,
        status: 'Bolsista',
        turma_id: turma.id,
    });
    const candidate = service.getCandidatesByTurma(turma.id).at(-1);
    return { turma, candidate };
}

function saveScoresForCandidate(candidate, score) {
    const evaluator = service.getOrCreateEvaluator(`avaliador-${Date.now()}-${Math.random()}`);
    service.touchEvaluatorForSession(evaluator.id, candidate.turma_id);

    const formBody = {};
    const criteria = getCriteriaFor(candidate.gender);
    criteria.forEach(criterion => {
        formBody[`${candidate.id}_${criterion}`] = String(score);
    });
    service.saveScores(evaluator.id, formBody);

    return evaluator;
}

test('closeSemesterForTurmas closes a turma with active session and evaluator', () => {
    const { turma, candidate } = createTurmaWithCandidate('100%');

    // Create a session
    const code = service.generateSessionCode(turma.id);
    assert.ok(code);

    // Ensure evaluator exists (sets last_seen_at)
    const evaluator = service.getOrCreateEvaluator('tester-close');
    assert.ok(evaluator && evaluator.id);

    // Create and save sample scores for the candidate so we can assert they are cleared on close
    const formBody = {};
    const criteria = getCriteriaFor(candidate.gender);
    criteria.forEach(criterion => {
        formBody[`${candidate.id}_${criterion}`] = '5';
    });
    service.saveScores(evaluator.id, formBody);

    // Ensure there were scores before closing
    const preScores = service.getEvaluatorScores(evaluator.id);
    assert.ok(Object.keys(preScores).length > 0);

    // Call closeSemesterForTurmas
    const result = service.closeSemesterForTurmas([turma.id], 'test', { preserveSnapshots: true });

    assert.equal(result.successes.length, 1);
    assert.equal(result.errors.length, 0);

    // Check that total de aulas e presença dos alunos foram zerados
    const refreshedTurma = service.getTurmas().find(t => t.id === turma.id);
    assert.equal(refreshedTurma.total_aulas, 0);

    // Candidate presence should be reset to '0%'
    const refreshed = service.getCandidatesByTurma(turma.id).find(c => c.id === candidate.id);
    assert.equal(refreshed.presence, '0%');

    // There should be at least one evaluation_event recorded
    const history = service.getEvaluationHistory().filter(h => h.turma_id === turma.id);
    assert.ok(history.length >= 1);

    // After close, scores for evaluators should be cleared
    const postScores = service.getEvaluatorScores(evaluator.id);
    assert.equal(Object.keys(postScores).length, 0);
});

test('closeSemesterForTurmas returns error when there is no active session', () => {
    const { turma } = createTurmaWithCandidate('100%');

    // Do not generate session for this turma, call close
    const result = service.closeSemesterForTurmas([turma.id], 'test', { preserveSnapshots: true });

    assert.equal(result.successes.length, 0);
    assert.equal(result.errors.length, 1);
    assert.ok(result.errors[0].error.includes('sessão') || result.errors[0].error.length > 0);
});

test('approved candidate is promoted after official close', () => {
    const { turma, candidate } = createTurmaWithCandidate('100%');
    service.generateSessionCode(turma.id);
    saveScoresForCandidate(candidate, 10);

    const eventId = service.closeEvaluationEvent(turma.id, 'test');
    assert.ok(eventId);

    const refreshed = service.getCandidatesByTurma(turma.id).find(c => c.id === candidate.id);
    assert.equal(refreshed.status, 'Auxiliar');

    const snapshot = service.getEvaluationHistoryReport(eventId).results.find(result => result.name === candidate.name);
    assert.equal(snapshot.status, 'Aprovado');
    assert.equal(snapshot.current_rank, 'Bolsista');
    assert.equal(snapshot.final_status, 'Auxiliar');
});

test('reproved candidate keeps current rank after official close', () => {
    const { turma, candidate } = createTurmaWithCandidate('100%');
    service.generateSessionCode(turma.id);
    saveScoresForCandidate(candidate, 5);

    service.closeEvaluationEvent(turma.id, 'test');

    const refreshed = service.getCandidatesByTurma(turma.id).find(c => c.id === candidate.id);
    assert.equal(refreshed.status, 'Bolsista');

    const snapshot = service.getEvaluationHistory().find(h => h.turma_id === turma.id);
    const report = service.getEvaluationHistoryReport(snapshot.id);
    const result = report.results.find(row => row.name === candidate.name);
    assert.equal(result.current_rank, 'Bolsista');
    assert.equal(result.final_status, 'Bolsista');
    assert.equal(result.reproved, 1);
    assert.equal(result.pending, 0);
});

test('presence insufficient candidate keeps current rank after official close', () => {
    const { turma, candidate } = createTurmaWithCandidate('75%');
    service.generateSessionCode(turma.id);
    saveScoresForCandidate(candidate, 10);

    service.closeEvaluationEvent(turma.id, 'test');

    const refreshed = service.getCandidatesByTurma(turma.id).find(c => c.id === candidate.id);
    assert.equal(refreshed.status, 'Bolsista');

    const snapshot = service.getEvaluationHistory().find(h => h.turma_id === turma.id);
    const report = service.getEvaluationHistoryReport(snapshot.id);
    const result = report.results.find(row => row.name === candidate.name);
    assert.equal(result.status, 'Presença insuficiente');
    assert.equal(result.current_rank, 'Bolsista');
    assert.equal(Object.values(result.individual_evaluations)[0].enteredScores.deslocamento_cavalheiro, 10);
    assert.equal(Object.values(result.individual_evaluations)[0].finalNote, undefined);
});

test('closing the semester keeps actual entries separate from calculated scores', () => {
    const { turma, candidate } = createTurmaWithCandidate('90%');
    service.generateSessionCode(turma.id);
    const evaluator = service.getOrCreateEvaluator('complete-' + turma.id);
    const partial = service.getOrCreateEvaluator('partial-' + turma.id);
    const blank = service.getOrCreateEvaluator('blank-' + turma.id);
    const auxiliary = service.getOrCreateEvaluator('auxiliary-' + turma.id);
    service.touchEvaluatorForSession(evaluator.id, turma.id);
    service.touchEvaluatorForSession(partial.id, turma.id);
    service.touchEvaluatorForSession(blank.id, turma.id);
    service.touchEvaluatorForSession(auxiliary.id, turma.id);
    const complete = Object.fromEntries(getCriteriaFor(candidate.gender).filter(criterion => criterion !== 'comprometimento_eventos').map(criterion => [`${candidate.id}_${criterion}`, '8']));
    service.saveScores(evaluator.id, complete, turma.id);
    service.saveScores(partial.id, { [candidate.id + '_comprometimento_eventos']: '6', [candidate.id + '_deslocamento_cavalheiro']: '9' }, turma.id);
    service.saveScores(auxiliary.id, { [candidate.id + '_presenca_auxilios']: '7' }, turma.id);

    const live = service.getResultsReport(turma.id).results[0];
    assert.equal(live.averages.presenca_auxilios, 7.5);
    assert.equal(live.averages.comprometimento_eventos, 6);
    assert.equal(live.final_note, 7.9);
    assert.equal(live.approved, 1);
    assert.equal(live.reproved, 1);
    assert.equal(live.pending, 2);
    assert.equal(live.received_sheets, 3);
    assert.equal(live.status, 'Reprovado');
    assert.equal(service.closeSemesterForTurmas([turma.id], 'test').successes.length, 1);
    assert.equal(service.getCandidatesByTurma(turma.id)[0].status, 'Bolsista');
    assert.deepEqual(service.getEvaluatorScores(evaluator.id, turma.id), {});

    const history = service.getEvaluationHistory().find(item => item.turma_id === turma.id);
    const recorded = service.getEvaluationHistoryReport(history.id).results[0];
    assert.equal(recorded.individual_evaluations[evaluator.id].enteredScores.presenca_auxilios, 8);
    assert.deepEqual(recorded.individual_evaluations[partial.id].enteredScores, { comprometimento_eventos: 6, deslocamento_cavalheiro: 9 });
    assert.equal(recorded.individual_evaluations[partial.id].finalNote, 1.6);
    assert.equal(recorded.individual_evaluations[partial.id].isApproved, false);
    assert.equal(recorded.individual_evaluations[auxiliary.id].finalNote, null);
    assert.deepEqual(recorded.individual_evaluations[blank.id].enteredScores, {});
    assert.equal(recorded.individual_evaluations[blank.id].finalNote, null);
    assert.deepEqual(recorded.averages, live.averages);
    assert.equal(recorded.final_note, live.final_note);
    assert.equal(recorded.approved, live.approved);
    assert.equal(recorded.reproved, live.reproved);
    assert.equal(recorded.pending, live.pending);
    assert.equal(recorded.status, live.status);
});

test('a technical score left blank can still yield a favorable vote at 7.0', () => {
    const { turma, candidate } = createTurmaWithCandidate('90%');
    service.generateSessionCode(turma.id);
    const evaluator = service.getOrCreateEvaluator('limiar-' + turma.id);
    service.touchEvaluatorForSession(evaluator.id, turma.id);
    const grades = Object.fromEntries(getCriteriaFor(candidate.gender)
        .filter(criterion => criterion !== 'conducao')
        .map(criterion => [`${candidate.id}_${criterion}`, '8']));
    service.saveScores(evaluator.id, grades, turma.id);

    const result = service.getResultsReport(turma.id, { includeExportScores: true }).results[0];
    const individual = result.individual_evaluations[evaluator.id];
    assert.equal(individual.finalNote, 7);
    assert.equal(individual.isApproved, true);
    assert.equal(Object.hasOwn(individual.enteredScores, 'conducao'), false);
    assert.deepEqual([result.approved, result.reproved, result.pending], [1, 0, 0]);
    assert.equal(result.status, 'Aprovado');
});
