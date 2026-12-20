const test = require('node:test');
const assert = require('node:assert/strict');
const Zip = require('jszip');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { PDFDocument } = require('pdf-lib');
const jsQR = require('jsqr');
process.env.EVALUATIONS_DB_PATH = ':memory:';
process.env.PUBLIC_BASE_URL = 'https://fenix.example.org';
const { createPoster, exportPoster, posterOptions, officialPage } = require('../src/services/recruitment-poster');

const edition = {
  id: 1,
  title: 'Seleção fictícia 2027.1',
  closesAt: '2027-01-11T19:00',
  auditionAt: '2027-01-15T18:00',
  resultsAt: '2027-01-18T07:00',
  venue: 'Centro de teste · Rua Exemplo, 182 · Rio Branco',
  minAge: 17, maxAge: 35, minExtra: 1,
  schedule: [{ day: 0, kind: 'required', start: '19:00', end: '21:00' }, { day: 4, kind: 'extra', start: '18:00', end: '20:00' }],
};

test('Cartazes preservam nomes longos, acentos, limites da área e páginas em grupos de 1, 15, 31, 32, 60 e 100', async (t) => {
  const prototype = Object.getPrototypeOf(createCanvas(10, 10).getContext('2d'));
  const original = prototype.fillText;
  const calls = [];
  t.mock.method(prototype, 'fillText', function (value, x, y) {
    const width = this.measureText(value).width;
    calls.push({ value, x, y, width });
    return original.call(this, value, x, y);
  });
  let previous = 0;
  for (const count of [1, 15, 31, 32, 60, 100]) {
    const names = Array.from({ length: count }, (_, index) =>
      'Exemplo' + index + ' Áurea da Conceição Íñiguez d’Ávila de Souza e Albuquerque Júnior');
    const model = { edition, results: { total: count, names } };
    const format = count === 31 ? 'story' : 'square';
    const height = format === 'story' ? 1920 : 1080;
    const poster = await createPoster(model, posterOptions({ kind: 'results', format }), false);
    const seen = [];
    for (let index = 0; index < poster.pages; index += 1) {
      calls.length = 0;
      const png = await poster.image(index);
      assert.equal(png.readUInt32BE(16), 1080);
      assert.equal(png.readUInt32BE(20), height);
      assert.ok(calls.filter(call => call.value.includes('Exemplo')).every(({ x, y, width }) => x >= 84 && x + width <= 1015 && y < height - 172));
      if (format === 'story') assert.ok(new Set(calls.filter(call => call.value.startsWith('Exemplo')).map(call => call.x)).size <= 2);
      assert.equal(calls.filter(call => call.value.includes('Exemplo')).length, calls.filter(call => call.value.includes('Júnior')).length, 'Each name stays on the same page');
      seen.push(...calls.flatMap(call => call.value.match(/Exemplo\d+/g) || []));
    }
    assert.deepEqual(seen, names.map(name => name.split(' ')[0]));
    if (format === 'square') {
      assert.ok(poster.pages >= previous);
      previous = poster.pages;
    }
  }
  assert.ok(previous > 1);
});

test('Exporta as três proporções, WebP, ZIP paginado e PDF A4', async () => {
  for (const [format, height] of [['feed', 1350], ['square', 1080], ['story', 1920]]) {
    const poster = await createPoster({ edition, results: null }, posterOptions({ format, theme: 'rose' }), false);
    const webp = await exportPoster(poster, 'webp');
    assert.equal(webp.toString('ascii', 8, 12), 'WEBP');
    const image = await loadImage(webp);
    assert.equal(image.width, 1080);
    assert.equal(image.height, height);
  }
  const names = Array.from({ length: 60 }, (_, index) => 'Nome Fictício ' + index + ' Laranjeira de Araújo e Gonçalves');
  const poster = await createPoster({ edition, results: { total: names.length, names } }, posterOptions({ kind: 'results' }), false);
  const zip = await Zip.loadAsync(await exportPoster(poster, 'zip'));
  assert.equal(Object.keys(zip.files).length, poster.pages);
  assert.ok(poster.pages > 1);
  const pdf = await PDFDocument.load(await exportPoster(poster, 'pdf'));
  assert.equal(pdf.getPageCount(), poster.pages);
  assert.deepEqual(pdf.getPage(0).getSize(), { width: 595.28, height: 841.89 });
  const selected = await PDFDocument.load(await exportPoster(poster, 'pdf', 1, false));
  assert.equal(selected.getPageCount(), 1);
});

test('QR usa HTTPS configurado e mantém edição e âncora sem aceitar hosts internos', () => {
  for (const origin of ['', 'http://fenix.example.org', 'https://localhost', 'https://127.0.0.1', 'https://192.168.1.2',
    'https://[::1]', 'https://fenix.internal', 'https://fenix.local', 'https://login@fenix.example.org', 'https://fenix.example.org:8080']) {
    assert.equal(officialPage(17, 'results', origin), null, origin);
  }
  assert.equal(officialPage(17, 'announcement').href, 'https://fenix.example.org/seja-bolsista?edicao=17');
  assert.equal(officialPage(17, 'results').href, 'https://fenix.example.org/seja-bolsista?edicao=17#resultado');
});

test('Prévia e PNG exportado compartilham composição e QR legível nas três identidades', async () => {
  const results = { total: 3, names: ['Áurea da Conceição Íñiguez d’Ávila', 'João da Silva', 'Luísa Pereira'] };
  for (const [theme, format, kind] of [['ivory', 'feed', 'results'], ['noir', 'story', 'results'], ['rose', 'square', 'announcement']]) {
    const options = posterOptions({ kind, format, theme });
    const model = { edition, results };
    const preview = await createPoster(model, options, true);
    const exported = await createPoster(model, options, false);
    const canvas = createCanvas(exported.width, exported.height);
    const ctx = canvas.getContext('2d');
    const pixels = async (file, y, height) => {
      ctx.drawImage(await loadImage(await file), 0, 0);
      return Buffer.from(ctx.getImageData(0, y, canvas.width, height).data);
    };
    const previewPng = preview.image(0);
    const exportPng = exportPoster(exported, 'png');
    assert.equal(preview.pages, exported.pages);
    assert.ok((await pixels(previewPng, 36, canvas.height - 36)).equals(await pixels(exportPng, 36, canvas.height - 36)));
    assert.ok(!(await pixels(previewPng, 0, 36)).equals(await pixels(exportPng, 0, 36)));
    const scan = ctx.getImageData(842, canvas.height - 170, 168, 150);
    assert.equal(jsQR(scan.data, scan.width, scan.height)?.data, officialPage(edition.id, kind).href);
  }
});
