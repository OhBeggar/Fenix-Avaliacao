const test = require('node:test');
const assert = require('node:assert/strict');

const {
    calculateFinalNote,
    calculateTotalPoints,
    determineResultStatus,
    isPresenceEligible,
    parsePresence,
} = require('../src/services/scoring-rules');

test('parsePresence handles percentage strings and special cases', () => {
    assert.equal(parsePresence('95.52%'), 95.52);
    assert.equal(parsePresence('83,58%'), 83.58);
    assert.equal(parsePresence('Grávida'), 0);
});

test('isPresenceEligible enforces the 80 percent rule', () => {
    assert.equal(isPresenceEligible(80), true);
    assert.equal(isPresenceEligible(79.99), false);
});

test('simulação com médias de uma casa decimal acompanha o arredondamento da nota oficial', async () => {
    const { calculateExample } = await import('../static/jornada-simulador.mjs');
    assert.deepEqual(calculateExample(8, 8, 7.6), { weighted: 7.76, final: 7.8 });
    assert.deepEqual(calculateExample(6.5, 7, 7), { weighted: 6.95, final: 7 });
    assert.deepEqual(calculateExample(6.4, 7, 7), { weighted: 6.94, final: 6.9 });

    for (const commitment of [0, 6.4, 6.5, 8, 9.7, 10]) {
        for (const posture of [0, 1, 6.8, 7.1, 8, 10]) {
            for (let tenths = 0; tenths <= 100; tenths++) {
                const technique = tenths / 10;
                const grades = {
                    presenca_auxilios: commitment, comprometimento_eventos: commitment,
                    floreio_dama: posture, abraco_postura: posture, equilibrio: posture,
                    passos: technique, ritmo: technique, corpo_ritmo: technique,
                    conducao: technique, musicalidade: technique,
                };
                assert.equal(calculateExample(commitment, posture, technique).final, calculateFinalNote(grades, 'floreio_dama'));
            }
        }
    }
});

test('simulador distingue banca vazia, empate e maioria até 50 avaliadores', async () => {
    const { getSimulatedPanel } = await import('../static/jornada-simulador.mjs');
    assert.deepEqual(getSimulatedPanel(0, 0), { majority: null, hasMajority: null });
    for (let total = 1; total <= 50; total++) {
        for (let favorable = 0; favorable <= total; favorable++) {
            const panel = getSimulatedPanel(total, favorable);
            assert.equal(panel.majority, Math.floor(total / 2) + 1);
            assert.equal(panel.hasMajority, determineResultStatus(7, favorable, total) === 'Aprovado');
        }
    }
});

test('calculateTotalPoints matches the weighting model', () => {
    const scoreMap = {
        presenca_auxilios: 10,
        comprometimento_eventos: 10,
        deslocamento_cavalheiro: 10,
        abraco_postura: 10,
        equilibrio: 10,
        passos: 10,
        ritmo: 10,
        corpo_ritmo: 10,
        conducao: 10,
        musicalidade: 10,
    };

    assert.equal(calculateTotalPoints(scoreMap, 'deslocamento_cavalheiro'), 250);
    assert.equal(calculateFinalNote(scoreMap, 'deslocamento_cavalheiro', 100), 10);
});

test('calculateFinalNote handles score boundaries and gender-specific criteria', () => {
    const allSeven = {
        presenca_auxilios: 7,
        comprometimento_eventos: 7,
        deslocamento_cavalheiro: 7,
        floreio_dama: 2,
        abraco_postura: 7,
        equilibrio: 7,
        passos: 7,
        ritmo: 7,
        corpo_ritmo: 7,
        conducao: 7,
        musicalidade: 7,
    };

    assert.equal(calculateFinalNote(allSeven, 'deslocamento_cavalheiro', 70), 7);
    assert.equal(calculateFinalNote(allSeven, 'deslocamento_cavalheiro', 80), 7);
    assert.equal(calculateFinalNote(allSeven, 'deslocamento_cavalheiro', 100), 7);
    assert.equal(calculateFinalNote(allSeven, 'floreio_dama', 100), 6.5);

    const missingScores = { presenca_auxilios: 10 };
    assert.equal(calculateFinalNote(missingScores, 'floreio_dama', 100), 0.5);
});

test('calculateFinalNote ignores missing technical scores as zero', () => {
    const scoreMap = {
        presenca_auxilios: 8,
        comprometimento_eventos: 7,
        floreio_dama: 6,
        abraco_postura: '-',
        equilibrio: '-',
        passos: '-',
        ritmo: '-',
        corpo_ritmo: '-',
        conducao: '-',
        musicalidade: '-',
    };

    assert.equal(calculateTotalPoints(scoreMap, 'floreio_dama'), 35);
    assert.equal(calculateFinalNote(scoreMap, 'floreio_dama', 0), 1.4);
});

test('calculateFinalNote arredonda para cima quando a nota cai exatamente no meio décimo', () => {
    const scores = {
        presenca_auxilios: 2,
        comprometimento_eventos: 1,
        deslocamento_cavalheiro: 2,
        abraco_postura: 1,
        equilibrio: 1,
        passos: 9,
        ritmo: 9,
        corpo_ritmo: 9,
        conducao: 9,
        musicalidade: 9,
    };
    assert.equal(calculateFinalNote(scores, 'deslocamento_cavalheiro'), 6);
});

test('determineResultStatus requires final note and majority approval', () => {
    assert.equal(determineResultStatus(7.3, 7, 12), 'Aprovado');
    assert.equal(determineResultStatus(7, 7, 12), 'Aprovado');
    assert.equal(determineResultStatus(6.9, 10, 12), 'Reprovado');
    assert.equal(determineResultStatus(7.3, 6, 12), 'Reprovado');
    assert.equal(determineResultStatus(7.3, 6, 12), 'Reprovado');
});
