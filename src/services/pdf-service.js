const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const RANK_HIERARCHY = ['Bolsista', 'Auxiliar', 'Assistente', 'Monitor', 'Professor'];
const PAGE_SIZE = [842, 595];
const MARGIN_X = 28;
const TABLE_WIDTH = PAGE_SIZE[0] - (MARGIN_X * 2);
const ROW_HEIGHT = 24;
const HEADER_HEIGHT = 58;
const MIN_BOTTOM_MARGIN = 16;
const TABLE_TOP = 492;

const COLORS = {
  black: rgb(0.12, 0.04, 0.05),
  white: rgb(1, 1, 1),
  border: rgb(0.87, 0.82, 0.79),
  separator: rgb(0.71, 0.63, 0.60),
  wine: rgb(0.29, 0.11, 0.15),
  rose: rgb(0.56, 0.14, 0.21),
  bronze: rgb(0.47, 0.31, 0.09),
  pine: rgb(0.14, 0.35, 0.30),
  paper: rgb(0.99, 0.97, 0.95),
  roseTint: rgb(0.99, 0.93, 0.94),
  goldTint: rgb(0.99, 0.95, 0.87),
  greenTint: rgb(0.92, 0.97, 0.94),
  failPink: rgb(0.99, 0.91, 0.92),
  muted: rgb(0.41, 0.32, 0.29),
};

const COLUMNS = [
  { key: 'index', label: 'Nº', width: 20, align: 'center' },
  { key: 'name', label: 'Candidatos', width: 84, align: 'left' },
  { key: 'presence', label: 'Presença\nnas aulas', width: 42, align: 'center' },
  { key: 'presenca_auxilios', label: 'Presença e\ncomportamento\nnos auxílios', width: 50, align: 'center' },
  { key: 'comprometimento_eventos', label: 'Comprometimento\ne participação\nem eventos', width: 58, align: 'center' },
  { key: 'genderCriterion', label: 'Deslocamento\n/ Floreio', width: 54, align: 'center' },
  { key: 'abraco_postura', label: 'Abraço e\nPostura', width: 44, align: 'center' },
  { key: 'equilibrio', label: 'Equilíbrio', width: 40, align: 'center' },
  { key: 'passos', label: 'Passos', width: 38, align: 'center' },
  { key: 'ritmo', label: 'Ritmo', width: 36, align: 'center' },
  { key: 'corpo_ritmo', label: 'Corpo do\nRitmo', width: 44, align: 'center' },
  { key: 'conducao', label: 'Condução', width: 44, align: 'center' },
  { key: 'musicalidade', label: 'Musicalidade', width: 50, align: 'center' },
  { key: 'final_note', label: 'NOTA\nFINAL', width: 44, align: 'center' },
  { key: 'approved', label: 'A\nfavor', width: 24, align: 'center' },
  { key: 'reproved', label: 'Contra', width: 24, align: 'center' },
  { key: 'status', label: 'STATUS', width: 48, align: 'center' },
  { key: 'final_status', label: 'PATENTE', width: 42, align: 'center' },
];

function sanitize(text) {
  return String(text ?? '')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF]/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .trim();
}

function getDynamicTitle(report) {
  const normalizedReport = Array.isArray(report) ? { results: report } : (report || {});
  const turmaName = getReportTurmaName(normalizedReport);

  if (!turmaName) return 'Avaliação Geral - Resultado Consolidado';

  const results = Array.isArray(normalizedReport.results) ? normalizedReport.results : [];
  const baseRank = getPredominantRank(results) || 'Candidato';
  const nextRank = getNextRank(baseRank);

  // Extrai ano_semestre do nome da turma (ex: "Ivan Bonatti 2025_1" → "2025_1")
  const periodMatch = turmaName.match(/(\d{4}_\d)/);
  if (!periodMatch) {
    // Fallback se não encontrar o padrão ano_semestre
    return `Audição ${pluralizeRank(baseRank)} para ${pluralizeRank(nextRank)}`;
  }

  const currentPeriod = periodMatch[1]; // ex: "2025_1"
  const [yearStr, semester] = currentPeriod.split('_');
  const nextPeriod = `${Number(yearStr) + 1}_${semester}`; // ex: "2026_1"

  return `Audição ${pluralizeRank(baseRank)} ${currentPeriod} para ${pluralizeRank(nextRank)} ${nextPeriod}`;
}

function getReportTurmaName(report) {
  const turmaName = report?.turma?.name || report?.event?.turma_name || '';
  return String(turmaName).trim();
}

function getPredominantRank(results) {
  const counts = new Map();
  let bestRank = null;
  let bestCount = 0;

  results.forEach(result => {
    const rank = getRankForResult(result);
    if (!rank) return;

    const count = (counts.get(rank) || 0) + 1;
    counts.set(rank, count);

    if (count > bestCount) {
      bestRank = rank;
      bestCount = count;
    }
  });

  return bestRank;
}

function getRankForResult(result) {
  const findInHierarchy = (val) => {
    if (!val) return null;
    const clean = String(val).trim().toLowerCase();
    return RANK_HIERARCHY.find(r => r.toLowerCase() === clean) || null;
  };
  return findInHierarchy(result?.current_rank)
    || findInHierarchy(result?.final_status)
    || findInHierarchy(result?.status)
    || null;
}

function getNextRank(rank) {
  const currentIndex = RANK_HIERARCHY.indexOf(rank);
  if (currentIndex === -1 || currentIndex >= RANK_HIERARCHY.length - 1) return rank;
  return RANK_HIERARCHY[currentIndex + 1];
}

function pluralizeRank(rank) {
  const plural = {
    Bolsista: 'Bolsistas',
    Auxiliar: 'Auxiliares',
    Assistente: 'Assistentes',
    Monitor: 'Monitores',
    Professor: 'Professores',
    Candidato: 'Candidatos',
  };
  return plural[rank] || `${rank}s`;
}

async function buildResultsPdf(report) {
  const { results = [], numEvaluators = 0 } = report || {};
  const pdfDoc = await PDFDocument.create();
  const fonts = {
    regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    title: await pdfDoc.embedFont(StandardFonts.TimesRoman),
  };
  const logo = await pdfDoc.embedPng(await readFile(path.join(__dirname, '../../static/assets/marca/fenix-app.png')));
  const titleText = getDynamicTitle(report);
  const archived = Boolean(report?.event);

  let page = pdfDoc.addPage(PAGE_SIZE);
  let y = drawReportHeader(page, fonts, logo, titleText, report);
  let headerTopY = y;
  drawTableHeader(page, fonts, y, numEvaluators, report);
  y -= HEADER_HEIGHT;

  let pageData = [];
  let currentTopY = headerTopY - 20; // Starts right below the top header text
  let currentBottomY = y;

  results.forEach((result, index) => {
    if (y - ROW_HEIGHT < MIN_BOTTOM_MARGIN) {
      pageData.push({ page, topY: currentTopY, bottomY: currentBottomY });
      
      page = pdfDoc.addPage(PAGE_SIZE);
      y = drawReportHeader(page, fonts, logo, titleText, report, true);
      headerTopY = y;
      drawTableHeader(page, fonts, y, numEvaluators, report);
      
      currentTopY = headerTopY - 20;
      y -= HEADER_HEIGHT;
      currentBottomY = y;
    }

    drawResultRow(page, fonts, result, index, y);
    y -= ROW_HEIGHT;
    currentBottomY = y;
  });

  pageData.push({ page, topY: currentTopY, bottomY: currentBottomY });

  // Draw separators for all pages
  pageData.forEach(({ page, topY, bottomY }, index) => {
    drawWeightSeparators(page, topY, bottomY, archived);
    drawCenteredText(page, `${index + 1} / ${pageData.length}`, PAGE_SIZE[0] / 2, 6, 6.5, fonts.regular);
  });

  return pdfDoc.save();
}

function drawWeightSeparators(page, topY, bottomY, archived) {
  const separatorIndices = archived ? [2, 12] : [2, 4, 7, 12];
  let x = MARGIN_X;
  
  COLUMNS.forEach((column, index) => {
    x += column.width;
    if (separatorIndices.includes(index)) {
      page.drawLine({
        start: { x: x, y: topY },
        end: { x: x, y: bottomY },
        thickness: 0.65,
        color: COLORS.separator
      });
    }
  });
}

function drawReportHeader(page, fonts, logo, titleText, report, continued = false) {
  const right = MARGIN_X + TABLE_WIDTH;
  page.drawRectangle({
    x: MARGIN_X,
    y: 536,
    width: 42,
    height: 42,
    color: COLORS.wine,
  });
  const dimensions = logo.scaleToFit(36, 36);
  page.drawImage(logo, {
    x: MARGIN_X + (42 - dimensions.width) / 2,
    y: 536 + (42 - dimensions.height) / 2,
    ...dimensions,
  });
  page.drawText('CENTRO DE DANÇAS FÊNIX', {
    x: MARGIN_X + 53, y: 568, size: 8, font: fonts.bold, color: COLORS.rose,
  });
  const title = truncateText(sanitize(titleText), fonts.title, 21, TABLE_WIDTH - 185);
  page.drawText(title, {
    x: MARGIN_X + 53, y: 542, size: 21, font: fonts.title, color: COLORS.black,
  });
  const kind = report?.event ? 'REGISTRO OFICIAL' : 'RESULTADOS AO VIVO';
  page.drawText(kind, {
    x: right - fonts.bold.widthOfTextAtSize(kind, 8), y: 568, size: 8, font: fonts.bold, color: COLORS.rose,
  });
  if (continued) {
    const label = 'Continuação';
    page.drawText(label, {
      x: right - fonts.regular.widthOfTextAtSize(label, 8), y: 551, size: 8, font: fonts.regular, color: COLORS.muted,
    });
  }
  page.drawLine({
    start: { x: MARGIN_X, y: 531 },
    end: { x: right, y: 531 },
    thickness: 0.8,
    color: COLORS.rose,
  });
  const meta = buildMetaText(report);
  wrapText(sanitize(meta), fonts.regular, 8, TABLE_WIDTH, 2).forEach((line, index) => {
    page.drawText(line, {
      x: MARGIN_X, y: 517 - (index * 10), size: 8, font: fonts.regular, color: COLORS.muted,
    });
  });
  return TABLE_TOP;
}

function buildMetaText(report) {
  const turma = report?.turma;
  return [
    report?.event?.title || (turma?.name && `Turma: ${turma.name}`),
    turma?.teacher_name && `Responsável: ${turma.teacher_name}`,
    turma?.ritmos_avaliados && `Ritmos: ${turma.ritmos_avaliados}`,
  ].filter(Boolean).join('  ·  ');
}

function drawTableHeader(page, fonts, y, numEvaluators, report) {
  const topY = y;
  const groupY = topY - 20;
  const labelY = groupY - 38;

  const groups = [
    [0, 3, 'CANDIDATOS', COLORS.wine, COLORS.paper],
    ...(report?.event
      ? [[3, 13, 'CRITÉRIOS AVALIADOS', COLORS.wine, COLORS.paper]]
      : [
          [3, 5, 'PESO 1 · 10%', COLORS.rose, COLORS.roseTint],
          [5, 8, 'PESO 2 · 30%', COLORS.bronze, COLORS.goldTint],
          [8, 13, 'PESO 3 · 60%', COLORS.pine, COLORS.greenTint],
        ]),
    [13, COLUMNS.length, `RESULTADO · ${numEvaluators} AVAL.`, COLORS.wine, COLORS.paper],
  ];
  groups.forEach(([start, end, label, fill]) => {
    drawCell(page, MARGIN_X + sumWidths(0, start), groupY, sumWidths(start, end), 20, label, fonts.bold, 8, {
      fill, color: COLORS.white, align: 'center', border: fill, borderWidth: 0,
    });
  });

  let x = MARGIN_X;
  COLUMNS.forEach((column, index) => {
    const [, , , , fill] = groups.find(([start, end]) => index >= start && index < end);
    drawCell(page, x, labelY, column.width, 38, column.label, fonts.regular, index === 1 ? 7.5 : 6.4, {
      fill,
      align: 'center',
      lineGap: 8,
    });
    x += column.width;
  });
}

function drawResultRow(page, fonts, result, index, y) {
  const values = getResultValues(result, index);
  const baseFill = index % 2 === 0 ? COLORS.white : COLORS.paper;
  let x = MARGIN_X;

  COLUMNS.forEach((column) => {
    const value = values[column.key] ?? '-';
    let fill = baseFill;
    let color = COLORS.black;
    let font = fonts.regular;

    if (column.key === 'final_note') {
      color = Number(result.final_note) < 7 ? COLORS.rose : COLORS.pine;
      font = fonts.bold;
    }
    if (column.key === 'status') {
      if (result.status === 'Aprovado') {
        fill = COLORS.greenTint;
        color = COLORS.pine;
        font = fonts.bold;
      } else if (result.status !== 'Aprovado' && result.status !== '-') {
        fill = COLORS.failPink;
        color = COLORS.rose;
        font = fonts.bold;
      }
    }
    if (column.key === 'name') {
      font = fonts.bold;
    }

    drawCell(page, x, y - ROW_HEIGHT, column.width, ROW_HEIGHT, value, font, column.key === 'name' ? 6.8 : 7, {
      fill,
      color,
      align: column.align,
      padding: 3,
      lineGap: 8,
    });
    x += column.width;
  });
}

function getResultValues(result, index) {
  const averages = result.averages || {};
  const genderCriterion = averages.deslocamento_cavalheiro ?? averages.floreio_dama ?? '-';

  return {
    index: String(index + 1),
    name: result.name || '-',
    presence: result.presence || '-',
    presenca_auxilios: valueOrDash(averages.presenca_auxilios),
    comprometimento_eventos: valueOrDash(averages.comprometimento_eventos),
    genderCriterion: valueOrDash(genderCriterion),
    abraco_postura: valueOrDash(averages.abraco_postura),
    equilibrio: valueOrDash(averages.equilibrio),
    passos: valueOrDash(averages.passos),
    ritmo: valueOrDash(averages.ritmo),
    corpo_ritmo: valueOrDash(averages.corpo_ritmo),
    conducao: valueOrDash(averages.conducao),
    musicalidade: valueOrDash(averages.musicalidade),
    final_note: valueOrDash(result.final_note),
    approved: String(result.approved ?? 0),
    reproved: String(result.reproved ?? 0),
    status: result.status || '-',
    final_status: result.final_status || result.current_rank || '-',
  };
}

function drawCell(page, x, y, width, height, text, font, size, options = {}) {
  page.drawRectangle({
    x,
    y,
    width,
    height,
    borderColor: options.border || COLORS.border,
    borderWidth: options.borderWidth ?? 0.45,
    color: options.fill || COLORS.white,
  });

  const padding = options.padding ?? 2;
  const lines = wrapText(sanitize(text), font, size, width - (padding * 2), 3);
  const lineGap = options.lineGap ?? (size + 1);
  const totalTextHeight = (lines.length - 1) * lineGap;
  let textY = y + ((height + totalTextHeight) / 2) - size + 1;

  lines.forEach(line => {
    const lineWidth = font.widthOfTextAtSize(line, size);
    let textX = x + padding;
    if (options.align === 'center') {
      textX = x + ((width - lineWidth) / 2);
    } else if (options.align === 'right') {
      textX = x + width - padding - lineWidth;
    }

    page.drawText(line, {
      x: Math.max(x + padding, textX),
      y: textY,
      size,
      font,
      color: options.color || COLORS.black,
    });
    textY -= lineGap;
  });
}

function drawCenteredText(page, text, centerX, y, size, font) {
  const safe = sanitize(text);
  page.drawText(safe, {
    x: centerX - (font.widthOfTextAtSize(safe, size) / 2),
    y,
    size,
    font,
    color: COLORS.black,
  });
}

function wrapText(text, font, size, maxWidth, maxLines = 2) {
  const explicitLines = String(text).split('\n');
  const lines = [];

  explicitLines.forEach(part => {
    const words = part.split(/\s+/).filter(Boolean);
    let current = '';

    words.forEach(word => {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        return;
      }
      if (current) lines.push(current);
      current = truncateText(word, font, size, maxWidth);
    });

    if (current || words.length === 0) lines.push(current);
  });

  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncateText(`${kept[maxLines - 1]}...`, font, size, maxWidth);
  return kept;
}

function truncateText(text, font, size, maxWidth) {
  let output = String(text);
  while (output.length > 1 && font.widthOfTextAtSize(output, size) > maxWidth) {
    output = output.slice(0, -1);
  }
  return output;
}

function valueOrDash(value) {
  if (value === undefined || value === null || value === '') return '-';
  return String(value);
}

function asciiFilename(value, fallback = 'arquivo') {
  const normalized = String(value || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);

  return normalized || fallback;
}

function buildAttachmentDisposition(filename) {
  const safeAscii = asciiFilename(filename, 'download.pdf');
  const utf8Name = encodeURIComponent(filename).replace(/[()]/g, escape);
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${utf8Name}`;
}

function sumWidths(startIndex, endIndexExclusive) {
  return COLUMNS
    .slice(startIndex, endIndexExclusive)
    .reduce((sum, column) => sum + column.width, 0);
}

module.exports = {
  buildResultsPdf,
  buildAttachmentDisposition,
  asciiFilename,
  getDynamicTitle,
  _private: {
    getDynamicTitle,
    sanitize,
    buildAttachmentDisposition,
    asciiFilename,
    COLUMNS,
    RANK_HIERARCHY,
  },
};
