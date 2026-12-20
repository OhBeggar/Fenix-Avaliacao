const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createCanvas } = require('@napi-rs/canvas');
const fs = require('node:fs');
const { galleryAlbumDate } = require('../static/gallery-order.mjs');

process.env.EVALUATIONS_DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = 'gallery-test-password';
const app = require('../app');
const { db: evaluationDb } = require('../src/db');
const { db: galleryDb } = require('../src/db/gallery');
const { photoFiles } = require('../src/services/gallery-media');

test('gallery interprets Brazilian and ISO dates, including the first day of a show', () => {
  assert.equal(galleryAlbumDate('05/12/2026'), 20261205);
  assert.equal(galleryAlbumDate('2026-12-05'), 20261205);
  assert.equal(galleryAlbumDate('18 e 19 de outubro de 2024'), 20241018);
  assert.equal(galleryAlbumDate('30 de setembro de 2023'), 20230930);
  assert.equal(galleryAlbumDate('31/02/2026'), null);
});

test('gallery keeps the archive, isolates drafts and publishes photo and video presentations', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, options) => fetch(base + path, options);
  const archive = await get('/galeria/mostra-iv/');
  assert.equal(archive.status, 200);
  assert.match(await archive.text(), /Recepção/);
  const unauthorized = await get('/admin/galerias/api', { redirect: 'manual' });
  assert.equal(unauthorized.status, 302);

  const login = await get('/admin/login', {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({ password: process.env.ADMIN_PASSWORD }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const panel = await get('/admin', { headers: { Cookie: cookie } }).then(res => res.text());
  const csrf = panel.match(/"csrfToken":"([^"]+)"/)?.[1];
  assert.ok(csrf);
  const admin = (path, method = 'GET', body, csrfToken = csrf) => get('/admin/galerias' + path, {
    method, body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    headers: {
      Cookie: cookie,
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
      'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json',
    },
  });
  const initial = await admin('/api').then(res => res.json());
  assert.equal(initial.albums.find(album => album.slug === 'mostra-iv').photoCount, 29);
  assert.equal(initial.albums.find(album => album.slug === 'mostra-iii').photoCount, 14);
  assert.equal(initial.videos.length, 14);
  assert.equal((await admin('/album', 'POST', { title: 'Evento' }, '')).status, 403);
  assert.equal((await admin('/album/0', 'POST', { title: 'Evento' })).status, 400);

  const title = 'Mostra Convidada';
  const { id: albumId } = await admin('/album', 'POST', { title }).then(res => res.json());
  const slug = '/galeria/mostra-convidada/';
  assert.equal((await get(slug)).status, 404);
  assert.equal((await admin('/album/' + albumId, 'POST', { title, published: true })).status, 400);

  const { id: videoId } = await admin('/video', 'POST', {
    title: 'Forró no palco', youtube: 'https://youtu.be/CZ5Q8YsD1Qc', embed: false,
  }).then(res => res.json());
  assert.ok(videoId);
  assert.equal((await admin('/video/' + videoId, 'POST', { title: 'Forró', youtube: 'https://www.youtube.com.example/watch?v=CZ5Q8YsD1Qc' })).status, 400);
  const folder = '/album/' + albumId + '/apresentacao';
  const { id: entryId } = await admin(folder, 'POST', { title: 'Forró', videoId }).then(res => res.json());
  const upload = '/apresentacao/' + entryId + '/foto';
  assert.equal((await admin(upload, 'POST', Buffer.from('<svg/>'))).status, 400);
  const original = createCanvas(100, 90).toBuffer('image/png');
  const { id: photoId } = await admin(upload, 'POST', original).then(res => res.json());
  assert.ok(photoId);
  const { mime, storage_key: key } = galleryDb.prepare('SELECT mime, storage_key FROM gallery_photos WHERE id = ?').get(photoId);
  const files = photoFiles(albumId, entryId, key, mime);
  assert.deepEqual(fs.readFileSync(files.original), original);
  assert.ok(fs.existsSync(files.thumb));
  assert.ok(!evaluationDb.prepare("SELECT 1 FROM sqlite_master WHERE name = 'gallery_photos'").get());
  const photo = '/galeria/foto/' + photoId;
  assert.equal((await get(photo)).status, 404);
  const privatePhoto = await admin('/foto/' + photoId + '/miniatura');
  assert.equal(privatePhoto.headers.get('content-type'), 'image/jpeg');
  assert.equal(privatePhoto.headers.get('cache-control'), 'no-store');
  await privatePhoto.arrayBuffer();

  assert.equal((await admin(folder + '/' + entryId, 'POST', { title: 'Forró', videoId, coverPhoto: photoId, published: true })).status, 200);
  assert.equal((await get(photo)).status, 404);
  assert.equal((await admin('/album/' + albumId, 'POST', { title, date: '05/12/2026', coverEntry: entryId, published: true })).status, 200);
  const published = await get(slug);
  assert.equal(published.status, 200);
  assert.match(published.headers.get('content-security-policy'), /frame-src https:\/\/www\.youtube-nocookie\.com/);
  const html = await published.text();
  assert.match(html, /1 foto\s*· 1 vídeo/);
  assert.match(html, /loading="lazy"/);
  assert.match(html, /https:\/\/www\.youtube\.com\/watch\?v=CZ5Q8YsD1Qc/);
  const ascending = await get('/galeria/?ordem=crescente').then(res => res.text());
  const descending = await get('/galeria/?ordem=decrescente').then(res => res.text());
  assert.ok(ascending.indexOf('III Mostra de Danças') < ascending.indexOf(title));
  assert.ok(descending.indexOf(title) < descending.indexOf('III Mostra de Danças'));
  const fromAscending = await get(slug + '?ordem=crescente').then(res => res.text());
  assert.match(fromAscending, /class="gallery-action gallery-return" href="\/galeria\/\?ordem=crescente"/);
  const publicPhoto = await get(photo);
  assert.equal(publicPhoto.status, 200);
  assert.deepEqual(Buffer.from(await publicPhoto.arrayBuffer()), original);

  assert.equal((await admin('/video/' + videoId, 'DELETE')).status, 409);
  assert.equal((await admin('/album/' + albumId, 'POST', { title, published: false })).status, 200);
  assert.equal((await get(photo)).status, 404);
  assert.equal((await get(slug)).status, 404);
  assert.equal((await admin('/album/' + albumId, 'DELETE')).status, 200);
  assert.equal((await admin('/foto/' + photoId)).status, 404);
  assert.ok(!fs.existsSync(files.original));
  assert.ok(!fs.existsSync(files.thumb));
  assert.equal((await admin('/video/' + videoId, 'DELETE')).status, 200);
});
