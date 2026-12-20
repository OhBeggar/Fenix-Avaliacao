const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'avali-save-scores-'));
process.env.EVALUATIONS_DB_PATH = path.join(tempDir, 'evaluations.db');

const service = require('../src/services/evaluation-service');
const { db } = require('../src/db');

service.initDb();

test.after(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
});

test('editing replaces a saved score and clearing it removes that evaluator’s score', () => {
    const suffix = `${Date.now()}-${Math.random()}`;
    const turmaName = `Turma notas ${suffix}`;
    service.createTurma(turmaName, null);
    const turma = service.getTurmas().find((row) => row.name === turmaName);
    service.createCandidate({
        name: `Aluno notas ${suffix}`,
        gender: 'male',
        presence: '100%',
        status: 'Bolsista',
        turma_id: turma.id,
    });
    const candidate = service.getCandidatesByTurma(turma.id)[0];
    service.generateSessionCode(turma.id);
    const firstEvaluator = service.getOrCreateEvaluator(`Avaliador A ${suffix}`);
    const secondEvaluator = service.getOrCreateEvaluator(`Avaliador B ${suffix}`);
    service.touchEvaluatorForSession(firstEvaluator.id, turma.id);
    service.touchEvaluatorForSession(secondEvaluator.id, turma.id);
    const attendanceCriterion = `${candidate.id}_presenca_auxilios`;
    const eventsCriterion = `${candidate.id}_comprometimento_eventos`;

    service.saveScores(firstEvaluator.id, {
        [attendanceCriterion]: '5',
        [eventsCriterion]: '7',
    }, turma.id);
    service.saveScores(secondEvaluator.id, {
        [attendanceCriterion]: '9',
    }, turma.id);

    const before = service.getResultsReport(turma.id).results[0];
    assert.equal(before.averages.presenca_auxilios, 7);
    assert.equal(before.final_note, 0.7);

    service.saveScores(firstEvaluator.id, {
        [attendanceCriterion]: '7',
    }, turma.id);

    const editedScores = service.getEvaluatorScores(firstEvaluator.id);
    const afterEdit = service.getResultsReport(turma.id).results[0];
    assert.equal(editedScores[candidate.id].presenca_auxilios, '7');
    assert.equal(afterEdit.averages.presenca_auxilios, 8);

    service.saveScores(firstEvaluator.id, {
        [attendanceCriterion]: '',
    }, turma.id);
    service.saveScores(secondEvaluator.id, {
        [eventsCriterion]: '',
    }, turma.id);

    const firstScores = service.getEvaluatorScores(firstEvaluator.id);
    const secondScores = service.getEvaluatorScores(secondEvaluator.id);
    const after = service.getResultsReport(turma.id).results[0];

    assert.equal(firstScores[candidate.id].presenca_auxilios, undefined);
    assert.equal(firstScores[candidate.id].comprometimento_eventos, '7');
    assert.equal(secondScores[candidate.id].presenca_auxilios, '9');
    assert.equal(secondScores[candidate.id].comprometimento_eventos, undefined);
    assert.equal(after.averages.presenca_auxilios, 9);
    assert.equal(after.final_note, 0.8);

    service.saveScores(firstEvaluator.id, {
        [eventsCriterion]: '',
    }, turma.id);
    service.saveScores(secondEvaluator.id, {
        [attendanceCriterion]: '',
    }, turma.id);
    const withAllWeightOneScoresCleared = service.getResultsReport(turma.id).results[0];
    assert.equal(withAllWeightOneScoresCleared.averages.presenca_auxilios, '-');
    assert.equal(withAllWeightOneScoresCleared.averages.comprometimento_eventos, '-');
    assert.equal(withAllWeightOneScoresCleared.final_note, 0);
});
