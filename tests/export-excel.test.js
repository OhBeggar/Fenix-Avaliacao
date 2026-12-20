const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { buildResultsExcel } = require('../src/services/export-excel');

test('buildResultsExcel generates valid workbook buffer with consolidation and evaluator sheets', async () => {
    const mockReport = {
        dynamicTitle: 'Audição Bolsistas 2025_1',
        turma: { name: 'Ivan Bonatti 2025_1' },
        results: [
            {
                name: 'Aluno A',
                presence: '100%',
                averages: {
                    presenca_auxilios: '10',
                    comprometimento_eventos: '9',
                    deslocamento_cavalheiro: '8',
                    abraco_postura: '8',
                    equilibrio: '9',
                    passos: '8',
                    ritmo: '9',
                    corpo_ritmo: '8',
                    conducao: '9',
                    musicalidade: '8',
                },
                final_note: 8.5,
                approved: 2,
                reproved: 0,
                status: 'Aprovado',
                final_status: 'Auxiliar',
                individual_evaluations: {
                    '1': {
                        name: 'Ivan Bonatti',
                        finalNote: 8.5,
                        isApproved: true,
                        scores: {
                            presenca_auxilios: 10,
                            comprometimento_eventos: 9,
                            deslocamento_cavalheiro: 8,
                            abraco_postura: 8,
                            equilibrio: 9,
                            passos: 8,
                            ritmo: 9,
                            corpo_ritmo: 8,
                            conducao: 9,
                            musicalidade: 8,
                        },
                    },
                    '2': {
                        name: 'Bruna Ribeiro',
                        finalNote: 8.5,
                        isApproved: true,
                        scores: {
                            presenca_auxilios: 10,
                            comprometimento_eventos: 9,
                            deslocamento_cavalheiro: 8,
                            abraco_postura: 8,
                            equilibrio: 9,
                            passos: 8,
                            ritmo: 9,
                            corpo_ritmo: 8,
                            conducao: 9,
                            musicalidade: 8,
                        },
                    },
                },
            },
            {
                name: 'Aluno B',
                presence: '70%',
                averages: {},
                final_note: 0,
                approved: 0,
                reproved: 2,
                status: 'Reprovado',
                final_status: 'Bolsista',
                individual_evaluations: {},
            },
        ],
    };

    const buffer = await buildResultsExcel(mockReport);
    assert.ok(Buffer.isBuffer(buffer));
    assert.ok(buffer.length > 0);

    // Read back workbook from buffer to verify contents
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);

    const consolSheet = workbook.getWorksheet('Consolidação');
    assert.ok(consolSheet, 'Consolidação sheet should exist');
    assert.equal(consolSheet.rowCount, 3); // Header + 2 rows

    const ivanSheet = workbook.getWorksheet('Ivan Bonatti');
    assert.ok(ivanSheet, 'Evaluator Ivan Bonatti sheet should exist');

    const brunaSheet = workbook.getWorksheet('Bruna Ribeiro');
    assert.ok(brunaSheet, 'Evaluator Bruna Ribeiro sheet should exist');

    const infoSheet = workbook.getWorksheet('Info');
    assert.ok(infoSheet, 'Info sheet should exist');
});

test('links entered grades in live exports and keeps official snapshots separate from simulations', async () => {
    const { getCriteriaFor } = require('../src/constants');
    const scores = Object.fromEntries(getCriteriaFor('female').map(criterion => [criterion, 7]));
    const { presenca_auxilios: _omitted, ...enteredScores } = scores;
    const report = {
        numEvaluators: 4,
        exportEvaluators: [{ id: 1, name: "D'Ávila" }, { id: 2, name: 'Info' }, { id: 3, name: 'Ficha vazia' }, { id: 4, name: 'Ficha parcial' }],
        results: [{
            name: 'Candidata de teste',
            presence: '80%',
            averages: scores,
            final_note: 7,
            approved: 2,
            reproved: 1,
            pending: 1,
            status: 'Reprovado',
            individual_evaluations: {
                1: { name: "D'Ávila", enteredScores, scores, finalNote: 7, isApproved: true },
                2: { name: 'Info', enteredScores: scores, scores, finalNote: 7, isApproved: true },
                3: { name: 'Ficha vazia', enteredScores: {}, finalNote: null, isApproved: null },
                4: { name: 'Ficha parcial', enteredScores: { presenca_auxilios: 7, floreio_dama: 7 }, finalNote: 1.4, isApproved: false },
            },
        }],
    };

    const live = new ExcelJS.Workbook();
    await live.xlsx.load(await buildResultsExcel(report));
    const consolidated = live.getWorksheet('Consolidação');
    const evaluator = live.getWorksheet("D'Ávila");
    assert.equal(evaluator.getCell('D2').value, null);
    assert.match(evaluator.getCell('N2').formula, /'Consolidação'!D2/);
    assert.match(consolidated.getCell('D2').formula, /AVERAGE\('D''Ávila:Ficha parcial'!D2\)/);
    assert.equal(consolidated.getCell('N2').result, 7);
    assert.equal(consolidated.getCell('Q2').result, 'Reprovado');
    assert.match(consolidated.getCell('Q2').formula, /N\(S2\)/);
    assert.equal(consolidated.getCell('O2').result, 2);
    assert.equal(consolidated.getCell('P2').result, 1);
    assert.equal(consolidated.getCell('S2').result, 1);
    const liveBlank = live.getWorksheet('Ficha vazia');
    assert.equal(liveBlank.getCell('D2').value, null);
    assert.equal(liveBlank.getCell('N2').result, '—');
    assert.equal(liveBlank.getCell('O2').result, 'Sem notas lançadas');
    assert.equal(liveBlank.getCell('P2').result, 0);
    assert.equal(liveBlank.getCell('Q2').result, 0);
    assert.match(liveBlank.getCell('N2').formula, /COUNT\(F2:M2\)=0/);
    const livePartial = live.getWorksheet('Ficha parcial');
    assert.equal(livePartial.getCell('L2').value, null);
    assert.match(livePartial.getCell('N2').formula, /N\(L2\)/);
    assert.equal(livePartial.getCell('N2').result, 1.4);
    assert.equal(livePartial.getCell('O2').result, 'Reprovado');
    assert.equal(livePartial.getCell('Q2').result, 1);

    const history = new ExcelJS.Workbook();
    await history.xlsx.load(await buildResultsExcel({
        event: { title: 'Audição arquivada' },
        numEvaluators: 4,
        results: [{
            ...report.results[0],
            final_note: 6.5,
            status: 'Reprovado',
            individual_evaluations: {
                ...report.results[0].individual_evaluations,
                2: { name: 'Info', scores, finalNote: 7, isApproved: true },
            },
        }],
    }));
    assert.equal(history.getWorksheet('Consolidação').getCell('N2').value, 6.5);
    assert.equal(history.getWorksheet('Simulação').getCell('N2').result, 7);
    assert.equal(history.getWorksheet('Simulação').getCell('D2').value, 7);
    assert.equal(history.getWorksheet("D'Ávila").getCell('D2').value, '—');
    assert.equal(history.getWorksheet("D'Ávila").getCell('F2').value, 7);
    assert.equal(history.getWorksheet('Ficha vazia').getCell('D2').value, '—');
    assert.equal(history.getWorksheet('Ficha vazia').getCell('N2').value, '—');
    assert.equal(history.getWorksheet('Ficha vazia').getCell('O2').value, 'Sem notas lançadas');
    assert.equal(history.getWorksheet('Ficha parcial').getCell('O2').value, 'Reprovado');
    assert.equal(history.getWorksheet('Consolidação').getCell('S2').value, 1);
    assert.equal(history.getWorksheet('Simulação').getCell('Q2').result, 'Reprovado');

    const archivedWithRawScores = new ExcelJS.Workbook();
    const original = report.results[0];
    await archivedWithRawScores.xlsx.load(await buildResultsExcel({
        event: { title: 'Audição arquivada com fichas originais' },
        numEvaluators: 4,
        results: [{
            ...original,
            approved: 2,
            reproved: 0,
            pending: 2,
            individual_evaluations: {
                ...original.individual_evaluations,
                4: { ...original.individual_evaluations[4], finalNote: null, isApproved: null },
            },
        }],
    }));
    const official = archivedWithRawScores.getWorksheet('Consolidação');
    const simulation = archivedWithRawScores.getWorksheet('Simulação');
    const archivedPartial = archivedWithRawScores.getWorksheet('Ficha parcial');
    const archivedEvaluator = archivedWithRawScores.getWorksheet("D'Ávila");
    assert.equal(official.getCell('P2').value, 0);
    assert.equal(official.getCell('S2').value, 2);
    assert.equal(simulation.getCell('N2').result, 7);
    assert.equal(simulation.getCell('P2').result, 1);
    assert.equal(simulation.getCell('S2').result, 1);
    assert.match(simulation.getCell('D2').formula, /AVERAGE\('D''Ávila:Ficha parcial'!D2\)/);
    assert.match(archivedEvaluator.getCell('C2').formula, /'Simulação'!C2/);
    assert.match(archivedEvaluator.getCell('N2').formula, /'Simulação'!D2/);
    assert.equal(archivedEvaluator.getCell('D2').value, null);
    assert.equal(archivedEvaluator.getCell('N2').result, 7);
    assert.equal(archivedEvaluator.getCell('R2').value, 7);
    assert.equal(archivedPartial.getCell('N2').result, 1.4);
    assert.equal(archivedPartial.getCell('O2').result, 'Reprovado');
    assert.equal(archivedPartial.getCell('R2').value, '—');
    assert.equal(archivedPartial.getCell('S2').value, 'Ficha incompleta');
});
