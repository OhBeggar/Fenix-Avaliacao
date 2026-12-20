const fs = require('node:fs');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
require('../load-env');
const { db, evaluationPath, dataDir, transaction } = require('../src/db/gallery');
const { photoFiles, writeFile } = require('../src/services/gallery-media');

const tables = {
  gallery_albums: 'id, slug, title, date, venue, published, cover_entry',
  gallery_videos: 'id, youtube_id, title, embed',
  gallery_entries: 'id, album_id, title, published, video_id, cover_photo',
};
const photoFields = 'id, entry_id, alt, original_path, mime';

function copyLegacyGallery(source) {
  if (!source.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gallery_seed'").get()) {
    console.log('Nenhuma galeria antiga encontrada no banco do Avali.');
    return;
  }

  const oldPhotos = source.prepare(`SELECT p.${photoFields.split(', ').join(', p.')}, p.original, p.thumb, e.album_id
    FROM gallery_photos p JOIN gallery_entries e ON e.id = p.entry_id ORDER BY p.id`);
  function verify() {
    for (const [table, fields] of Object.entries(tables)) {
      const sql = 'SELECT ' + fields + ' FROM ' + table + ' ORDER BY id';
      assert.deepEqual(db.prepare(sql).all(), source.prepare(sql).all(), table);
    }

    assert.equal(db.prepare('SELECT count(*) AS total FROM gallery_photos').get().total,
      source.prepare('SELECT count(*) AS total FROM gallery_photos').get().total);
    const find = db.prepare('SELECT ' + photoFields + ', storage_key FROM gallery_photos WHERE id = ?');
    let uploads = 0;
    for (const row of oldPhotos.iterate()) {
      const { original, thumb, album_id, ...metadata } = row;
      const saved = find.get(row.id);
      assert.ok(saved, 'Foto ausente: ' + row.id);
      const { storage_key: key, ...fields } = saved;
      assert.deepEqual(fields, { ...metadata });
      if (!original) {
        assert.ok(row.original_path && key === null);
        continue;
      }
      const paths = photoFiles(album_id, row.entry_id, key, row.mime);
      assert.ok(fs.readFileSync(paths.original).equals(Buffer.from(original)), 'Original divergente: ' + row.id);
      assert.ok(fs.readFileSync(paths.thumb).equals(Buffer.from(thumb)), 'Miniatura divergente: ' + row.id);
      uploads++;
    }
    return uploads;
  }

  const seeded = db.prepare('SELECT version FROM gallery_seed').get();
  let uploads;
  if (seeded?.version === 2) {
    uploads = verify();
  } else {
    if (seeded) throw new Error('A galeria de destino já tem dados próprios. Use uma pasta de destino vazia.');
    uploads = transaction(() => {
      for (const [table, fields] of Object.entries(tables)) {
        const bind = fields.split(', ').map(() => '?').join(', ');
        const insert = db.prepare('INSERT INTO ' + table + ' (' + fields + ') VALUES (' + bind + ')');
        for (const row of source.prepare('SELECT ' + fields + ' FROM ' + table + ' ORDER BY id').iterate()) {
          insert.run(...Object.values(row));
        }
      }

      const insertPhoto = db.prepare('INSERT INTO gallery_photos (' + photoFields + ', storage_key) VALUES (?, ?, ?, ?, ?, ?)');
      for (const row of oldPhotos.iterate()) {
        const key = row.original ? 'legado-' + row.id : null;
        if (key) {
          const paths = photoFiles(row.album_id, row.entry_id, key, row.mime);
          assert.ok(row.thumb, 'A miniatura original está ausente: ' + row.id);
          writeFile(paths.original, row.original);
          writeFile(paths.thumb, row.thumb);
        }
        insertPhoto.run(row.id, row.entry_id, row.alt, row.original_path, row.mime, key);
      }

      for (const { name, seq } of source.prepare("SELECT name, seq FROM sqlite_sequence WHERE name GLOB 'gallery_*'").all()) {
        db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(name);
        db.prepare('INSERT INTO sqlite_sequence(name, seq) VALUES (?, ?)').run(name, seq);
      }

      const count = verify();
      if (db.prepare('PRAGMA foreign_key_check').get()) throw new Error('A galeria de destino tem vínculos inválidos.');
      db.prepare('INSERT INTO gallery_seed VALUES (2)').run();
      return count;
    });
  }
  console.log('Galeria migrada e verificada: ' + uploads + ' pares de originais e miniaturas em ' + dataDir);
}

if (evaluationPath === ':memory:') throw new Error('Informe o caminho do banco em EVALUATIONS_DB_PATH.');
const source = new DatabaseSync(evaluationPath, { readOnly: true });
try {
  copyLegacyGallery(source);
} finally {
  source.close();
  db.close();
}
