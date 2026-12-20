const path = require('node:path');
const { isIP } = require('node:net');
const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas');
const { PDFDocument } = require('pdf-lib');
const QRCode = require('qrcode');
const Zip = require('jszip');
const { RecruitmentError } = require('./recruitment-service');
const { format } = require('../utils/recruitment-public');
const { whatsappLabel } = require('../data/site-contact.mjs');
const { publicBaseUrl } = require('../config');

const formats = { feed: 1350, square: 1080, story: 1920 };
const themes = {
  ivory: ['#fff8eb', '#efe0d1', '#321c25', '#8f2441', '#9f7950'],
  noir: ['#401b2a', '#1c121a', '#fff3e8', '#eac486', '#b58d57'],
  rose: ['#fff0f2', '#eecad1', '#3d222b', '#86203e', '#9a7250'],
};
const assetRoot = path.resolve(__dirname, '../../static/assets');
const display = 'Poster Cormorant';
const italic = 'Poster Cormorant Italic';
const sans = 'Poster DM';
const segmenter = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
let branding;

function getLogo() {
  if (!branding) {
    for (const [file, family] of [
      ['cormorant-garamond-normal-latin.woff2', display],
      ['cormorant-garamond-italic-latin.woff2', italic],
      ['dm-sans-normal-latin.woff2', sans],
    ]) {
      if (!GlobalFonts.registerFromPath(path.join(assetRoot, 'fonts', file), family)) {
        throw new Error('Fonte local do cartaz indisponível.');
      }
    }
    branding = loadImage(path.join(assetRoot, 'marca/fenix-app.png'));
  }
  return branding;
}

function text(value, maximum) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, maximum) : '';
}

function posterOptions(input = {}, defaultKind = 'announcement') {
  const kind = input.kind === 'announcement' || input.kind === 'results' ? input.kind : defaultKind;
  return {
    kind,
    theme: Object.hasOwn(themes, input.theme) ? input.theme : 'ivory',
    format: Object.hasOwn(formats, input.format) ? input.format : 'feed',
    title: text(input.title, 80),
    message: text(input.message, 240),
    guidance: text(input.guidance, 260),
    accent: typeof input.accent === 'string' && /^#[0-9a-f]{6}$/i.test(input.accent) ? input.accent : '',
    signature: input.signature !== false,
    decoration: input.decoration !== false,
  };
}

function resultSettings(input) {
  return posterOptions({ ...input, kind: 'results' }, 'results');
}

function editionPath(id, kind) {
  return '/seja-bolsista?edicao=' + id + (kind === 'results' ? '#resultado' : '');
}

function officialPage(id, kind, configuredBase = publicBaseUrl) {
  const url = URL.parse(configuredBase);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/\.$/, '');
  if (!host.includes('.') || isIP(host) || /(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp|test|invalid|onion)$/.test(host)) return null;
  return new URL(editionPath(id, kind), url.origin);
}

function font(ctx, size, family = sans) {
  ctx.font = size + 'px "' + family + '"';
}

function wrap(ctx, value, width) {
  const lines = [];
  let active = '';
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const candidate = active ? active + ' ' + word : word;
    if (ctx.measureText(candidate).width <= width) {
      active = candidate;
      continue;
    }
    if (active) lines.push(active);
    active = '';
    for (const { segment } of segmenter.segment(word)) {
      if (active && ctx.measureText(active + segment).width > width) {
        lines.push(active);
        active = '';
      }
      active += segment;
    }
  }
  if (active) lines.push(active);
  return lines;
}

function fitTitle(ctx, title) {
  for (let size = 94; size >= 58; size -= 6) {
    font(ctx, size, display);
    const lines = wrap(ctx, title, 830);
    if (lines.length <= 2 || size === 58) return { lines, size };
  }
}

function rowPages(rows, available) {
  const pages = [[]];
  let used = 0;
  for (const row of rows) {
    if (used && used + row.height > available) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1).push(row);
    used += row.height;
  }
  return pages;
}

function proseRows(ctx, value, size, pitch, introduction, available) {
  font(ctx, size);
  const lines = wrap(ctx, value, 890);
  const atMost = Math.max(1, Math.floor((available - 14) / pitch));
  const rows = [];
  for (let offset = 0; offset < lines.length; offset += atMost) {
    const cell = lines.slice(offset, offset + atMost);
    rows.push({ lines: cell, size, pitch, height: cell.length * pitch + 14, introduction });
  }
  return rows;
}

const shortDays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
function announcementRows(ctx, edition, available) {
  const { minAge, maxAge } = edition;
  const age = minAge != null && maxAge != null ? minAge + ' a ' + maxAge + ' anos'
    : minAge != null ? 'A partir de ' + minAge + ' anos' : maxAge != null ? 'Até ' + maxAge + ' anos' : '';
  const slots = kind => edition.schedule.filter(slot => slot.kind === kind)
    .map(slot => shortDays[slot.day] + ' ' + slot.start + '–' + slot.end).join(' · ');
  const required = slots('required');
  const extra = slots('extra');
  const rows = [
    age && 'Faixa etária · ' + age,
    required && 'Dias obrigatórios · ' + required,
    extra && 'Dias adicionais' + (edition.minExtra ? ' (mín. ' + edition.minExtra + ')' : '') + ' · ' + extra,
    'Inscrições até · ' + format(edition.closesAt, true),
    'Seleção · ' + format(edition.auditionAt, true) + ' (Rio Branco)',
    'Local · ' + edition.venue,
  ].filter(Boolean);
  return rows.flatMap(value => proseRows(ctx, value, 33, 41, false, available));
}

function fillColumns(entries, capacity) {
  const columns = [];
  let used = 0;
  for (const entry of entries) {
    if (!columns.length || used + entry.height > capacity) {
      columns.push([]);
      used = 0;
    }
    columns.at(-1).push(entry);
    used += entry.height;
  }
  return columns;
}

function balanceColumns(entries, limit, capacity) {
  let low = Math.ceil(Math.max(...entries.map(entry => entry.height),
    entries.reduce((sum, entry) => sum + entry.height, 0) / limit));
  let high = Math.floor(capacity);
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (fillColumns(entries, middle).length > limit) low = middle + 1;
    else high = middle;
  }
  return fillColumns(entries, high);
}

function paginateNames(ctx, names, height, available, firstPage) {
  if (!names.length) return { pages: [], width: 916 };
  const layouts = [{ count: 1, size: 40 }];
  if (names.length > 1) layouts.push({ count: 2, size: 36 });
  if (height !== formats.story && names.length > 12) layouts.push({ count: 3, size: 32 });
  const plans = layouts.map(({ count, size }) => {
    const width = 916 / count;
    const pitch = Math.ceil(size * 1.2);
    font(ctx, size);
    const entries = names.map(name => {
      const lines = wrap(ctx, name, width - 46);
      return { lines, size, pitch, height: lines.length * pitch + 7 };
    });
    if (entries.some(entry => entry.height > available)) return null;
    const pages = [];
    let offset = 0;
    let capacity = Math.floor(firstPage);
    while (offset < entries.length) {
      let end = offset;
      let used = 0;
      let column = 1;
      while (end < entries.length && entries[end].height <= capacity) {
        const block = entries[end].height;
        if (used + block > capacity) {
          if (column === count) break;
          column += 1;
          used = 0;
        }
        used += block;
        end += 1;
      }
      pages.push(end === offset ? [] : balanceColumns(entries.slice(offset, end), count, capacity));
      offset = end;
      capacity = Math.floor(available);
    }
    const wrapped = entries.reduce((sum, entry) => sum + entry.lines.length - 1, 0) / entries.length;
    return { pages, width, score: pages.length + wrapped * .65 + (count - 1) * .12 };
  }).filter(Boolean);
  if (!plans.length) throw new RecruitmentError('O texto excede a área segura do cartaz. Encurte o título ou o nome da edição.');
  return plans.sort((a, b) => a.score - b.score)[0];
}

async function createPoster(model, options, watermark) {
  const logo = await getLogo();
  const { edition, results } = model;
  const height = formats[options.format];
  const canvas = createCanvas(1080, height);
  const ctx = canvas.getContext('2d');
  const forResult = options.kind === 'results';
  const [base, deep, ink, emphasis, detail] = themes[options.theme];
  const accent = options.accent || emphasis;
  const link = officialPage(edition.id, options.kind);
  if (!link && !watermark) throw new RecruitmentError('Configure PUBLIC_BASE_URL com o domínio público HTTPS para exportar.', 409);
  const qr = link && QRCode.create(link.href, { errorCorrectionLevel: 'M' }).modules;
  const title = options.title || (forResult ? (results?.total === 0 ? 'Resultado da seleção' : 'Parabéns aos novos bolsistas') : 'Seja um bolsista!');
  const editorial = { 'Parabéns aos novos bolsistas': ['Parabéns aos', 'novos bolsistas'], 'Seja um bolsista!': ['Seja um', 'bolsista!'] };
  const heading = Object.hasOwn(editorial, title) ? { size: 92, lines: editorial[title] } : fitTitle(ctx, title);
  font(ctx, 35);
  const editionLines = wrap(ctx, edition.title, 890);
  const message = options.message || (forResult ? 'Sejam bem-vindos ao Centro de Danças Fênix.' : 'Programa de bolsas · Centro de Danças Fênix');
  const headerY = height >= 1500 ? 242 : 180;
  const editionY = headerY + heading.lines.length * heading.size * .86 + 18;
  const bodyY = editionY + editionLines.length * 40 + 22;
  const footerY = height - 172;
  const available = footerY - bodyY - 17;
  if (available < 200) throw new RecruitmentError('Encurte o título ou o nome da edição para compor o cartaz nesta proporção.');
  const names = results?.names || [];
  const summary = results ? results.total ? results.total + (results.total === 1 ? ' novo bolsista' : ' novos bolsistas')
    : 'Edição encerrada sem matrículas.' : 'A lista será inserida após a liberação oficial.';
  const introduction = forResult ? [summary, message, options.guidance] : [message];
  const rows = introduction.filter(Boolean).flatMap(value => proseRows(ctx, value, 28, 35, true, available));
  if (!forResult) rows.push(...announcementRows(ctx, edition, available));
  const pages = rowPages(rows, available).map(prose => ({ prose, columns: [] }));
  const firstCapacity = available - pages.at(-1).prose.reduce((sum, row) => sum + row.height, 0);
  const nameLayout = paginateNames(ctx, forResult ? names : [], height, available, firstCapacity);
  pages.at(-1).columns = nameLayout.pages[0] || [];
  pages.push(...nameLayout.pages.slice(1).map(columns => ({ prose: [], columns })));

  function line(value, x, y, color, size, family = sans) {
    font(ctx, size, family);
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function paint(page) {
    const gradient = ctx.createLinearGradient(0, 0, 1080, height);
    gradient.addColorStop(0, base);
    gradient.addColorStop(1, deep);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1080, height);
    if (options.decoration) {
      ctx.strokeStyle = detail;
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = .45;
      ctx.beginPath();
      ctx.ellipse(100, 65, 475, 280, -.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(1040, height - 105, 410, 238, -.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = detail;
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, 1012, height - 68);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (options.signature) {
      const logoSize = 60;
      const ratio = Math.min(logoSize / logo.width, logoSize / logo.height);
      const width = logo.width * ratio;
      const logoHeight = logo.height * ratio;
      ctx.drawImage(logo, 540 - width / 2, 52, width, logoHeight);
      line('CENTRO DE DANÇAS FÊNIX', 540, 130, ink, 23);
    }
    heading.lines.forEach((value, index) => line(value, 540, headerY + heading.size * .86 * index,
      index || heading.lines.length === 1 ? accent : ink, heading.size, index ? italic : display));
    editionLines.forEach((value, index) => line(value, 540, editionY + index * 40, ink, 35));
    ctx.fillStyle = detail;
    ctx.fillRect(84, bodyY - 32, 912, 2);

    ctx.textAlign = 'left';
    const { prose, columns } = pages[page];
    let y = bodyY;
    for (const row of prose) {
      if (!row.introduction) line('•', 84, y, emphasis, row.size);
      row.lines.forEach((value, index) => line(value, row.introduction ? 84 : 106, y + index * row.pitch, ink, row.size));
      y += row.height;
    }
    columns.forEach((column, columnIndex) => {
      const x = columns.length === 1 ? 84 : 84 + nameLayout.width * columnIndex;
      let top = y;
      for (const name of column) {
        line('•', x, top, emphasis, name.size);
        name.lines.forEach((value, index) => line(value, x + 22, top + index * name.pitch, ink, name.size));
        top += name.height;
      }
    });

    ctx.fillStyle = detail;
    ctx.fillRect(84, footerY, 912, 2);
    line(forResult ? (results ? 'Resultado oficial · ' : 'Divulgação prevista · ') + format(edition.resultsAt, true) : 'Inscreva-se pelo site', 84, footerY + 38, ink, 33);
    line('WhatsApp ' + whatsappLabel + ' · Rio Branco, Acre', 84, footerY + 77, ink, 26);
    if (link) {
      font(ctx, 23);
      for (const [index, value] of wrap(ctx, link.host + '/seja-bolsista', 720).slice(0, 2).entries()) {
        line(value, 84, footerY + 108 + index * 23, ink, 23);
      }
      const moduleSize = Math.floor(132 / (qr.size + 8));
      const gridSize = (qr.size + 8) * moduleSize;
      const qrLeft = 996 - gridSize;
      const qrTop = footerY + 12;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qrLeft, qrTop, gridSize, gridSize);
      ctx.fillStyle = '#211317';
      for (let row = 0; row < qr.size; row += 1) {
        for (let column = 0; column < qr.size; column += 1) {
          if (qr.get(row, column)) ctx.fillRect(qrLeft + (column + 4) * moduleSize,
            qrTop + (row + 4) * moduleSize, moduleSize, moduleSize);
        }
      }
    }
    if (pages.length > 1) {
      ctx.textAlign = 'center';
      line((page + 1) + ' / ' + pages.length, 540, height - 60, ink, 22);
    }
    if (watermark) {
      ctx.fillStyle = '#782038';
      ctx.fillRect(0, 0, 1080, 36);
      ctx.textAlign = 'center';
      line('PRÉVIA PRIVADA · NÃO PUBLICADA', 540, 18, '#ffffff', 20);
    }
  }

  return { width: 1080, height, pages: pages.length, async image(page, type = 'png', scale = 1) {
    if (!Number.isInteger(page) || page < 0 || page >= pages.length) throw new RecruitmentError('Página do cartaz indisponível.', 404);
    paint(page);
    if (scale < 1) {
      const thumbnail = createCanvas(Math.round(1080 * scale), Math.round(height * scale));
      thumbnail.getContext('2d').drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
      return thumbnail.encode(type, 88);
    }
    return canvas.encode(type, 92);
  } };
}

async function exportPoster(poster, fileType, page = 0, all = true) {
  if (fileType === 'pdf') {
    const document = await PDFDocument.create();
    const portrait = poster.height / poster.width;
    const width = Math.min(545, 792 / portrait);
    const height = width * portrait;
    for (const index of all ? Array.from({ length: poster.pages }, (_, i) => i) : [page]) {
      const image = await document.embedPng(await poster.image(index));
      const sheet = document.addPage([595.28, 841.89]);
      sheet.drawImage(image, { x: (595.28 - width) / 2, y: (841.89 - height) / 2, width, height });
    }
    return Buffer.from(await document.save());
  }
  if (fileType === 'zip') {
    const archive = new Zip();
    for (let index = 0; index < poster.pages; index += 1) {
      archive.file('fenix-' + String(index + 1).padStart(2, '0') + '.png', await poster.image(index));
    }
    return archive.generateAsync({ type: 'nodebuffer' });
  }
  return poster.image(page, fileType);
}

module.exports = { posterOptions, resultSettings, editionPath, officialPage, createPoster, exportPoster };
