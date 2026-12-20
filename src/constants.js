const optionalCriteria = ['presenca_auxilios', 'comprometimento_eventos'];

const commonCriteria = [
    ...optionalCriteria,
    'abraco_postura',
    'equilibrio',
    'passos',
    'ritmo',
    'corpo_ritmo',
    'conducao',
    'musicalidade',
];

const maleCriteria = 'deslocamento_cavalheiro';
const femaleCriteria = 'floreio_dama';

function getCriteriaFor(gender) {
    return commonCriteria.concat(gender === 'male' ? maleCriteria : femaleCriteria);
}

module.exports = {
    FIRST_ACCESS_CODE_MINUTES: 5,
    commonCriteria,
    optionalCriteria,
    maleCriteria,
    femaleCriteria,
    getCriteriaFor,
};
