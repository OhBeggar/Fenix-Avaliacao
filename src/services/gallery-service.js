const { randomUUID } = require('node:crypto');
const { db: evaluationDb } = require('../db');
const { db, transaction: runInTransaction } = require('../db/gallery');
const { photoFiles, writeFile, removeFile } = require('./gallery-media');
const { Image, createCanvas } = require('@napi-rs/canvas');
const { archiveAlbums, describeVideo, galleryAlbum, youtubeId } = require('../data/gallery-model.mjs');

class GalleryError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const maxUploadBytes = 12 * 1024 * 1024;

if (evaluationDb.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gallery_seed'").get()
  && !db.prepare('SELECT 1 FROM gallery_seed WHERE version = 2').get()) {
  throw new Error('Migre a galeria existente com node scripts/migrate-gallery-storage.js antes de iniciar.');
}

runInTransaction(() => {
  if (db.prepare('SELECT 1 FROM gallery_seed').get()) return;
  db.prepare('INSERT INTO gallery_seed VALUES (1)').run();
  const insertAlbum = db.prepare('INSERT INTO gallery_albums (slug, title, date, venue, published) VALUES (?, ?, ?, ?, 1)');
  const insertEntry = db.prepare('INSERT INTO gallery_entries (album_id, title, video_id, published) VALUES (?, ?, ?, 1)');
  const insertPhoto = db.prepare('INSERT INTO gallery_photos (entry_id, alt, original_path) VALUES (?, ?, ?)');
  const insertVideo = db.prepare('INSERT OR IGNORE INTO gallery_videos (youtube_id, title, embed) VALUES (?, ?, ?)');
  for (const album of archiveAlbums.toReversed()) {
    const albumId = Number(insertAlbum.run(album.slug, album.title, album.date, album.venue).lastInsertRowid);
    for (const entry of album.entries) {
      let videoId = null;
      if (entry.video) {
        insertVideo.run(entry.video.youtubeId, entry.video.title, Number(entry.video.embed));
        videoId = db.prepare('SELECT id FROM gallery_videos WHERE youtube_id = ?').get(entry.video.youtubeId).id;
      }
      const entryId = Number(insertEntry.run(albumId, entry.title, videoId).lastInsertRowid);
      for (const photo of entry.photos) insertPhoto.run(entryId, photo.alt, photo.src);
      if (entry.id === album.coverEntry) db.prepare('UPDATE gallery_albums SET cover_entry = ? WHERE id = ?').run(entryId, albumId);
    }
  }
});

function newSlug(title) {
  const base = title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 85).replace(/-$/, '') || 'album';
  let slug = base;
  for (let index = 2; db.prepare('SELECT 1 FROM gallery_albums WHERE slug = ?').get(slug); index++) slug = base + '-' + index;
  return slug;
}

function field(value, max, requiredMessage) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if ((!clean && requiredMessage) || clean.length > max) throw new GalleryError(clean.length > max ? 'O texto excede ' + max + ' caracteres.' : requiredMessage);
  return clean;
}

function record(table, id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new GalleryError('Identificador inválido.');
  // Os nomes das tabelas são definidos pelas operações internas.
  const item = db.prepare('SELECT id FROM ' + table + ' WHERE id = ?').get(id);
  if (!item) throw new GalleryError('Registro não encontrado.', 404);
  return item;
}

function saveAlbum(input, id) {
  const title = field(input.title, 120, 'Informe o título do álbum.');
  const date = field(input.date, 80);
  const venue = field(input.venue, 120);
  const published = input.published === true;
  const cover = input.coverEntry ? Number(input.coverEntry) : null;
  if (!id) return runInTransaction(() => Number(db.prepare('INSERT INTO gallery_albums (slug, title, date, venue) VALUES (?, ?, ?, ?)')
    .run(newSlug(title), title, date, venue).lastInsertRowid));
  record('gallery_albums', id);
  if (cover && !db.prepare('SELECT 1 FROM gallery_entries WHERE id = ? AND album_id = ?').get(cover, id)) {
    throw new GalleryError('Escolha uma apresentação que pertença ao álbum.');
  }
  if (published && !db.prepare(`SELECT 1 FROM gallery_entries e WHERE e.album_id = ? AND e.published = 1
      AND (e.video_id IS NOT NULL OR EXISTS (SELECT 1 FROM gallery_photos WHERE entry_id = e.id))`).get(id)) {
    throw new GalleryError('Publique pelo menos uma apresentação com fotos ou vídeo antes de publicar o álbum.');
  }
  db.prepare('UPDATE gallery_albums SET title = ?, date = ?, venue = ?, published = ?, cover_entry = ? WHERE id = ?')
    .run(title, date, venue, Number(published), cover, id);
  return id;
}

function saveEntry(albumId, input, id) {
  record('gallery_albums', albumId);
  const title = field(input.title, 120, 'Informe o título da apresentação.');
  const video = input.videoId ? record('gallery_videos', Number(input.videoId)).id : null;
  if (!id) return Number(db.prepare('INSERT INTO gallery_entries (album_id, title, video_id) VALUES (?, ?, ?)').run(albumId, title, video).lastInsertRowid);

  if (!db.prepare('SELECT 1 FROM gallery_entries WHERE id = ? AND album_id = ?').get(id, albumId)) {
    throw new GalleryError('Apresentação não encontrada no álbum.', 404);
  }
  const photo = input.coverPhoto ? Number(input.coverPhoto) : null;
  if (photo && !db.prepare('SELECT 1 FROM gallery_photos WHERE id = ? AND entry_id = ?').get(photo, id)) {
    throw new GalleryError('Escolha uma foto que pertença à apresentação.');
  }
  if (input.published === true && !video && !db.prepare('SELECT 1 FROM gallery_photos WHERE entry_id = ?').get(id)) {
    throw new GalleryError('Adicione uma foto ou vincule um vídeo antes de publicar.');
  }
  db.prepare('UPDATE gallery_entries SET title = ?, video_id = ?, cover_photo = ?, published = ? WHERE id = ?')
    .run(title, video, photo, Number(input.published === true), id);
  return id;
}

function saveVideo(input, id) {
  const title = field(input.title, 120, 'Informe o título do vídeo.');
  const youtube = youtubeId(typeof input.youtube === 'string' ? input.youtube.trim() : '');
  if (!youtube) throw new GalleryError('Informe um link válido do YouTube.');
  const existing = db.prepare('SELECT id FROM gallery_videos WHERE youtube_id = ?').get(youtube);
  if (existing && existing.id !== id) throw new GalleryError('Este vídeo já está cadastrado na biblioteca.', 409);
  if (!id) return Number(db.prepare('INSERT INTO gallery_videos (youtube_id, title, embed) VALUES (?, ?, ?)')
    .run(youtube, title, Number(input.embed === true)).lastInsertRowid);
  record('gallery_videos', id);
  db.prepare('UPDATE gallery_videos SET youtube_id = ?, title = ?, embed = ? WHERE id = ?')
    .run(youtube, title, Number(input.embed === true), id);
  return id;
}

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function photoType(buffer) {
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(pngSignature)) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function addPhoto(entryId, content) {
  record('gallery_entries', entryId);
  const { album_id: albumId } = db.prepare('SELECT album_id FROM gallery_entries WHERE id = ?').get(entryId);
  if (!Buffer.isBuffer(content) || content.length === 0) throw new GalleryError('Escolha um arquivo de imagem.');
  if (content.length > maxUploadBytes) throw new GalleryError('Cada arquivo deve ter até 12 MB.', 413);
  const mime = photoType(content);
  if (!mime) throw new GalleryError('Use uma imagem JPG, PNG ou WebP.');
  let thumb;
  try {
    const photo = new Image();
    photo.src = content;
    if (!photo.width || !photo.height || photo.width * photo.height > 36_000_000) throw new Error();
    const ratio = Math.min(1, 800 / Math.max(photo.width, photo.height));
    const canvas = createCanvas(Math.max(1, Math.round(photo.width * ratio)), Math.max(1, Math.round(photo.height * ratio)));
    const context = canvas.getContext('2d');
    context.fillStyle = '#f5eee8';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(photo, 0, 0, canvas.width, canvas.height);
    thumb = canvas.toBuffer('image/jpeg', 82);
  } catch {
    throw new GalleryError('Não foi possível ler a imagem. Use um arquivo válido com até 36 megapixels.');
  }
  const key = randomUUID();
  const files = photoFiles(albumId, entryId, key, mime);
  try {
    return runInTransaction(() => {
      const id = Number(db.prepare('INSERT INTO gallery_photos (entry_id, mime, storage_key) VALUES (?, ?, ?)')
        .run(entryId, mime, key).lastInsertRowid);
      writeFile(files.original, content);
      writeFile(files.thumb, thumb);
      return id;
    });
  } catch (error) {
    removeFile(files.original);
    removeFile(files.thumb);
    throw error;
  }
}

function describePhoto(row, admin) {
  const base = (admin ? '/admin/galerias/foto/' : '/galeria/foto/') + row.id;
  return { id: row.id, alt: row.alt, src: row.original_path ?? base, thumbnail: row.original_path ?? base + '/miniatura' };
}

function readAlbums(admin) {
  const albums = db.prepare('SELECT * FROM gallery_albums WHERE ? OR published = 1 ORDER BY id').all(Number(admin));
  const entries = db.prepare(`SELECT e.*, v.youtube_id, v.title AS video_title, v.embed FROM gallery_entries e
    LEFT JOIN gallery_videos v ON v.id = e.video_id WHERE ? OR e.published = 1 ORDER BY e.id`).all(Number(admin));
  const photos = db.prepare('SELECT id, entry_id, alt, original_path FROM gallery_photos ORDER BY id').all();
  const photosByEntry = Map.groupBy(photos, row => row.entry_id);
  const entriesByAlbum = Map.groupBy(entries, row => row.album_id);
  return albums.reverse().map(row => {
    const cards = (entriesByAlbum.get(row.id) ?? []).map(entry => {
      const photos = (photosByEntry.get(entry.id) ?? []).map(row => describePhoto(row, admin));
      const video = entry.youtube_id ? describeVideo(entry.youtube_id, entry.video_title, entry.embed) : null;
      const cover = photos.find(photo => photo.id === entry.cover_photo) ?? photos[0]
        ?? (video ? { src: video.thumbnail, alt: '' } : null);
      return {
        id: entry.id, title: entry.title, photos, video, cover,
        ...(admin ? { published: Boolean(entry.published), videoId: entry.video_id, coverPhoto: entry.cover_photo } : {}),
      };
    }).filter(entry => admin || entry.cover);
    const { id, slug, title, date, venue } = row;
    return galleryAlbum({
      id, slug, title, date, venue, coverEntry: row.cover_entry,
      ...(admin ? { published: Boolean(row.published) } : {}),
    }, cards);
  });
}

function readLibrary() {
  return db.prepare(`SELECT v.*, (SELECT count(*) FROM gallery_entries WHERE video_id = v.id) AS uses
    FROM gallery_videos v ORDER BY v.title COLLATE NOCASE`).all().map(row => ({
    id: row.id, uses: row.uses, ...describeVideo(row.youtube_id, row.title, row.embed),
  }));
}

function readPhoto(id, thumb, admin) {
  const row = db.prepare(`SELECT p.mime, p.storage_key, e.album_id, e.id AS entry_id FROM gallery_photos p
    JOIN gallery_entries e ON e.id = p.entry_id JOIN gallery_albums a ON a.id = e.album_id
    WHERE p.id = ? AND (? OR (e.published = 1 AND a.published = 1))`).get(id, Number(admin));
  if (!row?.storage_key) return null;
  const paths = photoFiles(row.album_id, row.entry_id, row.storage_key, row.mime);
  return { type: thumb ? 'image/jpeg' : row.mime, path: thumb ? paths.thumb : paths.original };
}

function setPhotoAlt(id, alt) {
  record('gallery_photos', id);
  db.prepare('UPDATE gallery_photos SET alt = ? WHERE id = ?').run(field(alt, 250), id);
}

function remove(table, id) {
  record(table, id);
  if (table === 'gallery_videos' && db.prepare('SELECT 1 FROM gallery_entries WHERE video_id = ?').get(id)) {
    throw new GalleryError('Desvincule o vídeo das apresentações antes de removê-lo.', 409);
  }
  const join = `SELECT p.storage_key, p.mime, p.entry_id, e.album_id FROM gallery_photos p
    JOIN gallery_entries e ON e.id = p.entry_id WHERE p.storage_key IS NOT NULL AND `;
  const selector = { gallery_photos: 'p.id', gallery_entries: 'p.entry_id', gallery_albums: 'e.album_id' }[table];
  const paths = runInTransaction(() => {
    const paths = selector ? db.prepare(join + selector + ' = ?').all(id)
      .map(row => photoFiles(row.album_id, row.entry_id, row.storage_key, row.mime)) : [];
    db.prepare('DELETE FROM ' + table + ' WHERE id = ?').run(id);
    return paths;
  });
  for (const file of paths) {
    removeFile(file.original);
    removeFile(file.thumb);
  }
}

module.exports = { GalleryError, maxUploadBytes, readAlbums, readLibrary, saveAlbum, saveEntry, saveVideo, addPhoto, setPhotoAlt, readPhoto, remove };
