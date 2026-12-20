const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { transact } = require('./transaction');

const project = path.resolve(__dirname, '../..');
const evaluationPath = process.env.EVALUATIONS_DB_PATH || path.join(project, 'evaluations.db');
const inMemory = evaluationPath === ':memory:' && !process.env.GALLERY_STORAGE_DIR;
const isDefaultEvaluation = path.resolve(evaluationPath) === path.join(project, 'evaluations.db');
const dataDir = process.env.GALLERY_STORAGE_DIR
  ? path.resolve(process.env.GALLERY_STORAGE_DIR)
  : inMemory ? fs.mkdtempSync(path.join(os.tmpdir(), 'avali-galeria-'))
    : isDefaultEvaluation ? path.join(project, 'dados', 'galeria')
      : path.resolve(evaluationPath + '.galeria');
fs.mkdirSync(dataDir, { recursive: true });
const storage = fs.realpathSync(dataDir);
const publicDir = fs.realpathSync(path.join(project, 'static'));
const mediaDir = path.join(storage, 'fotos');
fs.mkdirSync(mediaDir, { recursive: true });
const galleryPath = path.join(storage, 'galeria.db');
const academic = fs.existsSync(evaluationPath) ? fs.realpathSync(evaluationPath) : path.resolve(evaluationPath);
const destination = fs.existsSync(galleryPath) ? fs.realpathSync(galleryPath) : galleryPath;
for (const location of [storage, fs.realpathSync(mediaDir), destination]) {
  const relative = path.relative(publicDir, location);
  if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) {
    throw new Error('GALLERY_STORAGE_DIR deve ficar fora da pasta pública estática.');
  }
}
if (!inMemory && path.relative(academic, destination) === '') {
  throw new Error('O banco da galeria deve ser diferente do banco do Avali.');
}

const db = new DatabaseSync(inMemory ? ':memory:' : galleryPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000');
if (inMemory) process.once('exit', () => fs.rmSync(dataDir, { recursive: true, force: true }));

db.exec(`
  CREATE TABLE IF NOT EXISTS gallery_seed (version INTEGER PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS gallery_albums (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    date TEXT NOT NULL DEFAULT '',
    venue TEXT NOT NULL DEFAULT '',
    published INTEGER NOT NULL DEFAULT 0,
    cover_entry INTEGER
  );
  CREATE TABLE IF NOT EXISTS gallery_videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    youtube_id TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    embed INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS gallery_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    album_id INTEGER NOT NULL REFERENCES gallery_albums(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    published INTEGER NOT NULL DEFAULT 0,
    video_id INTEGER REFERENCES gallery_videos(id) ON DELETE SET NULL,
    cover_photo INTEGER
  );
  CREATE INDEX IF NOT EXISTS gallery_entries_album ON gallery_entries(album_id);
  CREATE TABLE IF NOT EXISTS gallery_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES gallery_entries(id) ON DELETE CASCADE,
    alt TEXT NOT NULL DEFAULT '',
    original_path TEXT,
    mime TEXT,
    storage_key TEXT UNIQUE
  );
  CREATE INDEX IF NOT EXISTS gallery_photos_entry ON gallery_photos(entry_id);
`);

const transaction = callback => transact(db, callback);

module.exports = { db, evaluationPath, dataDir, mediaDir, transaction };
