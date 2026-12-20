const { minimumAttendance, roundOneDecimal } = require('../utils/attendance-math.mjs');

function parsePresence(presence) {
    const normalized = String(presence || '').replace('%', '').replace(',', '.');
    const parsed = Number.parseFloat(normalized);
    return Number.isNaN(parsed) ? 0 : parsed;
}

function isPresenceEligible(presenceValue) {
    return presenceValue >= minimumAttendance;
}

function numericValue(value) {
    return typeof value === 'number' ? value : 0;
}

function average(values) {
    if (!values.length) return 0;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Nota final alinhada à planilha Excel da Fênix.
 *
 * Peso 1 (10%): Presença nos auxílios + Comprometimento
 * Peso 2 (30%): Deslocamento/Floreio + Abraço e Postura + Equilíbrio
 * Peso 3 (60%): Passos + Ritmo + Corpo do Ritmo + Condução + Musicalidade
 *
 * Presença nas aulas (%) NÃO entra na nota — só no filtro isPresenceEligible (>= 80).
 * 
 * Nota Final = (médiaPeso1 * 0.1) + (médiaPeso2 * 0.3) + (médiaPeso3 * 0.6)
 *
 * @param {object} scoreMap - Notas inteiras ou médias por critério com uma casa decimal.
 * @param {string} peso2Criterion - Critério de gênero (deslocamento_cavalheiro ou floreio_dama)
 * @param {number} [_presencePercentage] - Mantido por compatibilidade; não entra na nota.
 */
function calculateFinalNote(scoreMap, peso2Criterion, _presencePercentage) {
    const sumInTenths = (values) => values.reduce((sum, value) => sum + Math.round(numericValue(value) * 10), 0);
    const sumPeso1 = sumInTenths([
        scoreMap.presenca_auxilios,
        scoreMap.comprometimento_eventos,
    ]);

    const sumPeso2 = sumInTenths([
        scoreMap[peso2Criterion],
        scoreMap.abraco_postura,
        scoreMap.equilibrio,
    ]);

    const sumPeso3 = sumInTenths([
        scoreMap.passos,
        scoreMap.ritmo,
        scoreMap.corpo_ritmo,
        scoreMap.conducao,
        scoreMap.musicalidade,
    ]);

    // Cada critério vale 10/2, 30/3 ou 60/5 por cento da nota.
    const weightedTenths = sumPeso1 * 5 + sumPeso2 * 10 + sumPeso3 * 12;
    // --- ARREDONDAMENTO DA NOTA FINAL ---
    // Com arredondamento (padrão atual, 1 casa decimal):
    return Math.round(weightedTenths / 100) / 10;
    // Sem arredondamento (mais casas decimais):
    // return weightedTenths / 1000;
}

/**
 * @deprecated Preferir calculateFinalNote. Mantida por compatibilidade.
 */
function calculateTotalPoints(scoreMap, peso2Criterion) {
    return calculateFinalNote(scoreMap, peso2Criterion) * 25;
}

function determineResultStatus(finalNote, approved, numEvaluators) {
    // Aprovado se: nota >= 7 E maioria simples dos avaliadores.
    return finalNote >= 7 && approved > (numEvaluators / 2)
        ? 'Aprovado'
        : 'Reprovado';
}

module.exports = {
    average,
    calculateFinalNote,
    calculateTotalPoints,
    determineResultStatus,
    isPresenceEligible,
    numericValue,
    parsePresence,
    roundOneDecimal,
};
