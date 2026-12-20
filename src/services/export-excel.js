const ExcelJS = require('exceljs');
const { average, calculateFinalNote, determineResultStatus, isPresenceEligible, parsePresence, roundOneDecimal } = require('./scoring-rules');

const CRITERIA = [
  ['presenca_auxilios', 'Presença nos auxílios', 16],
  ['comprometimento_eventos', 'Comprometimento', 17],
  ['desloc', 'Deslocamento / Floreio', 16],
  ['abraco_postura', 'Abraço e postura', 13],
  ['equilibrio', 'Equilíbrio', 12],
  ['passos', 'Passos', 10],
  ['ritmo', 'Ritmo', 10],
  ['corpo_ritmo', 'Corpo do ritmo', 13],
  ['conducao', 'Condução', 11],
  ['musicalidade', 'Musicalidade', 14],
];
const GROUPS = [
  { start: 4, end: 5, weight: 10, color: '8E2436' },
  { start: 6, end: 8, weight: 30, color: '775016' },
  { start: 9, end: 13, weight: 60, color: '23594C' },
];
const DASH = '—';
const NO_GRADES = 'Sem notas lançadas';
const INCOMPLETE = 'Ficha incompleta';
const WINE = '4A1C27';
const INK = '2A1614';
const PAPER = 'FBF6F0';
const INPUT = 'FFF2DB';
const SUCCESS = '22634B';
const FAILURE = '8E2436';

function fill(color) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${color}` } };
}

function font(color, bold = false) {
  return { name: 'Calibri', size: 11, bold, color: { argb: `FF${color}` } };
}

function uniqueSheetName(name, used) {
  const base = String(name || 'Avaliador')
    .replace(/[\\/?*\[\]:\x00-\x1F]/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '') || 'Avaliador';
  let suffix = '';
  for (let index = 2; ; index += 1) {
    const candidate = base.slice(0, 31 - suffix.length).replace(/[\s']+$/, '') + suffix;
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
    suffix = ` (${index})`;
  }
}

function addGradeSheet(workbook, name, { individual = false, archivedCalculations = false, coloredGroups = false, rankLabel = 'Patente' } = {}) {
  const columns = [
    ['n', 'Nº', 6],
    ['name', 'Candidato', 29],
    ['presence', 'Presença', 13],
    ...CRITERIA,
    ['final_note', archivedCalculations ? 'Nota simulada' : 'Nota final', 12],
    ...(individual
      ? [
          ['decision', archivedCalculations ? 'Decisão simulada' : 'Decisão', 19],
          ...(archivedCalculations ? [
            ['approval_flag', '', 8],
            ['rejection_flag', '', 8],
            ['archived_note', 'Nota registrada', 15],
            ['archived_decision', 'Decisão registrada', 22],
          ] : []),
        ]
      : [
          ['approved', 'Aprov.', 10],
          ['reproved', 'Reprov.', 10],
          ['status', 'Status', 26],
          ['final_status', rankLabel, 16],
          ['pending', 'Pendentes', 12],
        ]),
  ];
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 1, showGridLines: false }],
    properties: { tabColor: { argb: `FF${individual ? '775016' : WINE}` } },
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  sheet.columns = columns.map(([key, header, width]) => ({ key, header, width }));
  const header = sheet.getRow(1);
  header.height = 34;
  header.eachCell((cell, column) => {
    const group = coloredGroups && GROUPS.find(({ start, end }) => column >= start && column <= end);
    cell.fill = fill(group ? group.color : WINE);
    cell.font = font('FFFFFF', true);
    cell.alignment = { vertical: 'middle', horizontal: column === 2 ? 'left' : 'center', wrapText: true };
  });
  return sheet;
}

function styleGradeRow(row, editableColumns = []) {
  row.height = 23;
  for (let column = 1; column <= row.worksheet.columnCount; column += 1) {
    const cell = row.getCell(column);
    const editable = editableColumns.includes(column);
    cell.fill = fill(editable ? INPUT : (row.number % 2 ? PAPER : 'FFFFFF'));
    cell.font = font(INK, column === 2 || column === 14);
    cell.alignment = { vertical: 'middle', horizontal: column === 2 ? 'left' : 'center' };
    if (column >= 4 && column <= 14) cell.numFmt = '0.0';
  }
}

function mark(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  if (String(value).trim() === '') return undefined;
  const numeric = Number(String(value).replace(',', '.'));
  return Number.isFinite(numeric) ? numeric : undefined;
}

function criterionValues(scores = {}) {
  return Object.fromEntries(CRITERIA.map(([key]) => [
    key,
    key === 'desloc'
      ? (mark(scores.deslocamento_cavalheiro) ?? mark(scores.floreio_dama) ?? mark(scores.desloc))
      : mark(scores[key]),
  ]));
}

function recordedCriteria(scores = {}) {
  return {
    ...Object.fromEntries(CRITERIA.map(([key]) => [key, scores[key] ?? DASH])),
    desloc: [scores.deslocamento_cavalheiro, scores.floreio_dama].find(value => value != null && value !== DASH && value !== '-') ?? DASH,
  };
}

function presenceValue(result) {
  return result.attendance?.percentage ?? parsePresence(result.presence);
}

function validate(sheet, range, type, max, min = 0) {
  sheet.dataValidations.add(range, {
    type,
    operator: 'between',
    formulae: [min, max],
    allowBlank: true,
    showErrorMessage: true,
    errorTitle: 'Valor fora da faixa',
    error: 'Confira os valores aceitos na aba Info.',
  });
}

function setPresence(row, value) {
  const cell = row.getCell('presence');
  cell.value = value;
  cell.numFmt = '0.00%';
}

function weightFormula(row, scoreExpression) {
  const sums = GROUPS.map(({ start, end, weight }) => {
    const tenths = CRITERIA.slice(start - 4, end - 3).map((_, offset) => {
      const address = row.getCell(start + offset).address;
      return `ROUND(${scoreExpression(address)}*10,0)`;
    });
    return `SUM(${tenths.join(',')})*${weight / (end - start + 1)}`;
  });
  // --- ARREDONDAMENTO DA NOTA FINAL (Excel) ---
  // Com arredondamento (padrão atual, 1 casa decimal):
  return `ROUND((${sums.join('+')})/100,0)/10`;
  // Sem arredondamento (alinhado ao JavaScript):
  // return `(${sums.join('+')})/1000`;
}

function setFormula(cell, formula, result) {
  cell.value = { formula, result };
}

function styleDecisions(sheet, column) {
  if (sheet.rowCount < 2) return;
  sheet.addConditionalFormatting({
    ref: `${column}2:${column}${sheet.rowCount}`,
    rules: [
      { type: 'expression', formulae: [`${column}2="Aprovado"`], style: { fill: fill('E4F2EA'), font: font(SUCCESS, true) } },
      { type: 'expression', formulae: [`OR(${column}2="Reprovado",${column}2="Presença insuficiente")`], style: { fill: fill('FBE7E9'), font: font(FAILURE, true) } },
    ],
  });
}

function recordedOutcome(result, evaluation) {
  const entered = evaluation?.enteredScores;
  const hasNoGrades = entered && Object.keys(entered).length === 0;
  const decision = entered && result.status === 'Presença insuficiente'
    ? result.status
    : hasNoGrades ? NO_GRADES : evaluation?.isApproved === null ? INCOMPLETE
    : evaluation ? (evaluation.isApproved ? 'Aprovado' : 'Reprovado') : DASH;
  return { note: hasNoGrades ? DASH : evaluation?.finalNote ?? DASH, decision };
}

function addRecordedRows(sheet, results, evaluatorId) {
  results.forEach((result, index) => {
    const individual = evaluatorId !== undefined;
    const evaluation = result.individual_evaluations?.[evaluatorId];
    const entered = evaluation?.enteredScores;
    const outcome = recordedOutcome(result, evaluation);
    const row = sheet.addRow({
      n: index + 1,
      name: result.name,
      presence: result.presence,
      ...recordedCriteria(individual ? entered ?? evaluation?.scores : result.averages),
      final_note: individual ? outcome.note : result.final_note,
      ...(individual
        ? { decision: outcome.decision }
        : { approved: result.approved, reproved: result.reproved, status: result.status, final_status: result.final_status, pending: result.pending ?? DASH }),
    });
    styleGradeRow(row);
  });
  styleDecisions(sheet, evaluatorId === undefined ? 'Q' : 'O');
}

function sheetRange(sheets) {
  const names = sheets.length === 1 ? sheets[0].name : `${sheets[0].name}:${sheets.at(-1).name}`;
  return `'${names.replace(/'/g, "''")}'!`;
}

function addCalculationRows(sheet, results, evaluatorSheets) {
  const linked = evaluatorSheets.length > 0;
  const range = linked ? sheetRange(evaluatorSheets) : '';
  results.forEach((result, index) => {
    const presence = presenceValue(result);
    const eligible = isPresenceEligible(presence);
    const averages = criterionValues(result.averages);
    const rejections = Number(result.reproved) || 0;
    const pending = Number(result.pending) || 0;
    const total = linked ? evaluatorSheets.length : (Number(result.approved) || 0) + rejections + pending;
    const approvals = eligible ? Number(result.approved) || 0 : 0;
    const note = eligible ? calculateFinalNote(averages, 'desloc') : 0;
    const row = sheet.addRow({
      n: index + 1,
      name: result.name,
      ...averages,
      approved: linked ? undefined : Number(result.approved) || 0,
      reproved: linked ? undefined : rejections,
      final_status: result.final_status,
      pending: linked ? undefined : result.pending ?? DASH,
    });
    const r = row.number;
    styleGradeRow(row, linked ? [3] : [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 19]);
    setPresence(row, presence / 100);

    if (linked) {
      for (const [key] of CRITERIA) {
        const cell = row.getCell(key);
        const scores = range + cell.address;
        setFormula(cell, `IF(OR(C${r}<80%,COUNT(${scores})=0),"${DASH}",ROUND(AVERAGE(${scores}),1))`, eligible ? averages[key] ?? DASH : DASH);
      }
    }

    setFormula(row.getCell('final_note'), `IF(C${r}<80%,0,${weightFormula(row, address => `N(${address})`)})`, note);
    if (linked) {
      setFormula(row.getCell('approved'), `SUM(${range}P${r})`, approvals);
      setFormula(row.getCell('reproved'), `IF(C${r}<80%,${total},SUM(${range}Q${r}))`, rejections);
      setFormula(row.getCell('pending'), `${total}-O${r}-P${r}`, pending);
    }
    setFormula(
      row.getCell('status'),
      `IF(C${r}<80%,"Presença insuficiente",IF(AND(N${r}>=7,O${r}>(O${r}+P${r}+N(S${r}))/2),"Aprovado","Reprovado"))`,
      eligible ? determineResultStatus(note, approvals, total) : 'Presença insuficiente',
    );
  });
  if (results.length) {
    validate(sheet, `C2:C${sheet.rowCount}`, 'decimal', 1);
    if (!linked) {
      validate(sheet, `D2:M${sheet.rowCount}`, 'decimal', 10);
      validate(sheet, `O2:P${sheet.rowCount}`, 'whole', 1048576);
      validate(sheet, `S2:S${sheet.rowCount}`, 'whole', 1048576);
    }
  }
  styleDecisions(sheet, 'Q');
}

function addEvaluatorCalculations(sheet, results, evaluatorId, calculationSheet, recordedResults) {
  sheet.getColumn('P').hidden = true;
  sheet.getColumn('Q').hidden = true;
  results.forEach((result, index) => {
    const evaluation = result.individual_evaluations?.[evaluatorId];
    const presence = presenceValue(result);
    const eligible = isPresenceEligible(presence);
    const entered = eligible || recordedResults ? criterionValues(evaluation?.enteredScores) : {};
    const hasGrades = Object.values(entered).some(Number.isFinite);
    const row = sheet.addRow({
      n: index + 1,
      name: result.name,
      ...entered,
    });
    const r = row.number;
    const consolidated = sheetRange([calculationSheet]);
    if (recordedResults) {
      const recorded = recordedResults[index];
      const outcome = recordedOutcome(recorded, recorded.individual_evaluations?.[evaluatorId]);
      row.getCell('archived_note').value = outcome.note;
      row.getCell('archived_note').numFmt = '0.0';
      row.getCell('archived_decision').value = outcome.decision;
    }
    styleGradeRow(row, [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    setPresence(row, { formula: `${consolidated}C${r}`, result: presence / 100 });
    const weighted = weightFormula(row, address => {
      const optional = address.startsWith('D') || address.startsWith('E');
      return optional ? `IF(ISNUMBER(${address}),${address},N(${consolidated}${address}))` : `N(${address})`;
    });
    const decision = !eligible ? 'Presença insuficiente'
      : !hasGrades ? NO_GRADES : evaluation.isApproved === null ? INCOMPLETE
      : evaluation.isApproved ? 'Aprovado' : 'Reprovado';
    setFormula(row.getCell('final_note'), `IF(OR(C${r}<80%,COUNT(F${r}:M${r})=0),"${DASH}",${weighted})`, eligible ? evaluation?.finalNote ?? DASH : DASH);
    setFormula(row.getCell('decision'), `IF(C${r}<80%,"Presença insuficiente",IF(ISNUMBER(N${r}),IF(N${r}>=7,"Aprovado","Reprovado"),IF(COUNT(D${r}:M${r})=0,"${NO_GRADES}","${INCOMPLETE}")))`, decision);
    setFormula(row.getCell('P'), `IF(O${r}="Aprovado",1,0)`, eligible && evaluation?.isApproved === true ? 1 : 0);
    setFormula(row.getCell('Q'), `IF(O${r}="Reprovado",1,0)`, eligible && evaluation?.isApproved === false ? 1 : 0);
  });
  if (results.length) validate(sheet, `D2:M${sheet.rowCount}`, 'whole', 10, 1);
  styleDecisions(sheet, 'O');
}

function simulateArchivedRows(results, evaluators) {
  return results.map(result => {
    const evaluations = result.individual_evaluations;
    const entries = Array.from(evaluators.keys(), id => [id, criterionValues(evaluations[id].enteredScores)]);
    const eligible = isPresenceEligible(presenceValue(result));
    const averages = eligible ? Object.fromEntries(CRITERIA.map(([key]) => {
      const scores = entries.map(([, entered]) => entered[key]).filter(Number.isFinite);
      // The spreadsheet exposes a dash, but the weighted formula uses zero.
      const criterionAverage = average(scores);
      // Com arredondamento (padrão atual, 1 casa decimal):
      return [key, scores.length ? roundOneDecimal(criterionAverage) : undefined];
      // Sem arredondamento (mantém mais casas):
      // return [key, scores.length ? criterionAverage : undefined];
    })) : {};
    let approved = 0;
    let pending = 0;
    const individualEvaluations = Object.fromEntries(entries.map(([id, entered]) => {
      let finalNote = null;
      let isApproved = null;
      if (eligible) {
        const hasTechnicalScore = CRITERIA.slice(2).some(([key]) => Number.isFinite(entered[key]));
        if (hasTechnicalScore) {
          finalNote = calculateFinalNote({
            ...entered,
            presenca_auxilios: entered.presenca_auxilios ?? averages.presenca_auxilios,
            comprometimento_eventos: entered.comprometimento_eventos ?? averages.comprometimento_eventos,
          }, 'desloc');
          isApproved = finalNote >= 7;
          if (isApproved) approved += 1;
        } else pending += 1;
      }
      return [id, { ...evaluations[id], finalNote, isApproved }];
    }));
    return {
      ...result,
      averages,
      approved,
      reproved: evaluators.size - approved - pending,
      pending,
      individual_evaluations: individualEvaluations,
    };
  });
}

function addInfoSheet(workbook, report, evaluatorCount, archived, linked) {
  const sheet = workbook.addWorksheet('Info', { views: [{ showGridLines: false }] });
  sheet.columns = [{ width: 105 }];
  const paragraphs = [
    'Centro de Danças Fênix',
    report.dynamicTitle || report.event?.title || 'Resultados da avaliação',
    `Turma: ${report.turma?.name || 'Todas'}   •   Avaliadores: ${evaluatorCount}   •   Candidatos: ${report.results?.length || 0}`,
    `Gerado em ${new Date().toLocaleString('pt-BR')}`,
    '',
    archived ? 'Registro oficial e simulação' : 'Como usar a planilha',
    archived ? 'A Consolidação reproduz o resultado oficial. As abas dos avaliadores exibem os lançamentos originais quando preservados no histórico.' : 'As células em dourado claro são editáveis.',
    archived && !linked
      ? 'Este histórico não tem os lançamentos originais completos da banca. A simulação usa as médias e os totais de votos como entradas.'
      : '',
    linked
      ? `Edite as notas inteiras de 1 a 10 nas abas dos avaliadores e a presença na aba ${archived ? 'Simulação' : 'Consolidação'}. Use, por exemplo, 85%.`
      : `${archived ? 'Na aba Simulação, edite' : 'Edite'} a presença, as médias por critério (0 a 10) e os totais de votos para testar a regra atual.`,
    archived && linked ? 'Nota registrada e Decisão registrada mostram os valores do fechamento. As fórmulas aplicam as regras atuais.' : '',
    linked
      ? 'Os critérios de 10% em branco usam a média da banca no cálculo do voto. Os critérios de 30% e 60% em branco valem zero na nota individual.'
      : 'Médias em branco contribuem com zero para a nota final.',
    linked && !archived ? 'Para quem estava abaixo de 80% na exportação, as notas de origem ficam em branco.' : '',
    'A nota final soma as médias dos três grupos com pesos de 10%, 30% e 60%, arredondada a uma casa decimal.',
    'A aprovação exige frequência de 80% ou mais, nota final a partir de 7,0 e votos favoráveis de mais da metade da banca.',
    'Na audição, a chamada segue a ordem alfabética e os pares são sorteados. Os professores podem pedir movimentos, condução ou repetições.',
    'O lançamento aceita notas inteiras de 1 a 10. Em novas consolidações, a coluna Pendentes conta as fichas sem qualquer nota nos grupos de 30% e 60%.',
    'A patente exibida corresponde ao resultado exportado.',
  ].filter((paragraph, index) => paragraph || index === 4);
  paragraphs.forEach((paragraph, index) => {
    const row = sheet.addRow([paragraph]);
    const cell = row.getCell(1);
    row.height = index === 0 ? 34 : 28;
    cell.font = font(index === 0 ? 'FFFFFF' : INK, index <= 1 || index === 5);
    cell.fill = fill(index === 0 ? WINE : index % 2 ? PAPER : 'FFFFFF');
    cell.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
  });
}

async function buildResultsExcel(report) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Fênix Avaliação';
  workbook.created = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  const results = report.results || [];
  const archived = Boolean(report.event);
  const evaluators = new Map(
    report.exportEvaluators?.map(({ id, name }) => [String(id), name])
      ?? results.flatMap(result => Object.entries(result.individual_evaluations || {}).map(([id, data]) => [id, data.name])),
  );
  const linkHistory = archived && results.length > 0 && evaluators.size > 0 && evaluators.size === report.numEvaluators
    && results.every(result => Array.from(evaluators.keys()).every(id => result.individual_evaluations?.[id]?.enteredScores));
  const linked = linkHistory || (!archived && Boolean(report.exportEvaluators?.length));
  const consolidation = addGradeSheet(workbook, 'Consolidação', {
    coloredGroups: !archived,
    rankLabel: archived ? 'Patente' : 'Patente exportada',
  });
  const simulation = archived
    ? addGradeSheet(workbook, 'Simulação', { coloredGroups: true, rankLabel: 'Patente oficial' })
    : consolidation;
  const calculationResults = linkHistory ? simulateArchivedRows(results, evaluators) : results;
  const usedNames = new Set(['consolidação', 'simulação', 'info', 'history']);
  const evaluatorSheets = [];
  for (const [id, name] of evaluators) {
    const sheet = addGradeSheet(workbook, uniqueSheetName(name || `Avaliador ${id}`, usedNames), {
      individual: true,
      archivedCalculations: linkHistory,
      coloredGroups: linked,
    });
    evaluatorSheets.push(sheet);
    if (linked) addEvaluatorCalculations(sheet, calculationResults, id, simulation, linkHistory ? results : null);
    else addRecordedRows(sheet, results, id);
  }
  if (archived) addRecordedRows(consolidation, results);
  addCalculationRows(simulation, calculationResults, linked ? evaluatorSheets : []);
  addInfoSheet(workbook, report, report.numEvaluators ?? evaluators.size, archived, linked);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

module.exports = { buildResultsExcel };
