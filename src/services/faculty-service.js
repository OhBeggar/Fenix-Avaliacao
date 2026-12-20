const { db, runInTransaction } = require('../db');
const { createCanvas, Image } = require('@napi-rs/canvas');

db.exec(`
  CREATE TABLE IF NOT EXISTS faculty_profiles (
    evaluator_id INTEGER PRIMARY KEY REFERENCES evaluators(id),
    draft TEXT NOT NULL,
    revision INTEGER NOT NULL,
    published TEXT,
    published_slug TEXT UNIQUE,
    published_revision INTEGER
  );
  CREATE TABLE IF NOT EXISTS faculty_audit (
    id INTEGER PRIMARY KEY,
    evaluator_id INTEGER NOT NULL,
    operation TEXT NOT NULL,
    actor TEXT NOT NULL,
    session_started_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

function record(teacherId, operation, session) {
  db.prepare('INSERT INTO faculty_audit (evaluator_id, operation, actor, session_started_at) VALUES (?, ?, ?, ?)')
    .run(teacherId, operation, session.adminAuthMode === 'emergency' ? 'secretaria-emergencial' : 'secretaria', session.iat);
}

function accountExists(id) {
  const teacher = db.prepare('SELECT id FROM evaluators WHERE id = ?').get(id);
  if (!teacher) throw new Error('Professor não encontrado.');
}

const blankProfile = {
  displayName: '', slug: '', biography: '', specialties: '', experience: '', trajectory: '',
  portrait: '', portraitAuthorized: false,
};

function getProfile(id) {
  accountExists(id);
  const row = db.prepare('SELECT draft, revision, published_slug, published_revision FROM faculty_profiles WHERE evaluator_id = ?').get(id);
  return {
    draft: row ? JSON.parse(row.draft) : blankProfile,
    revision: row?.revision ?? 0,
    publishedSlug: row?.published_slug ?? null,
    publishedRevision: row?.published_revision ?? null,
  };
}

function portraitData(dataUrl) {
  if (dataUrl === '') return '';
  const match = typeof dataUrl === 'string' && dataUrl.length <= 86 * 1024
    && /^data:image\/jpeg;base64,([a-zA-Z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new Error('Envie uma fotografia JPEG de até 64 KB.');
  try {
    const image = new Image();
    image.src = Buffer.from(match[1], 'base64');
    if (!image.width || !image.height || image.width > 512 || image.height > 512) throw new Error();
    const canvas = createCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    return `data:image/jpeg;base64,${canvas.toBuffer('image/jpeg', 80).toString('base64')}`;
  } catch {
    throw new Error('Fotografia institucional inválida.');
  }
}

function saveDraft(id, input, session) {
  return runInTransaction(() => {
    const profile = getProfile(id);
    if (input.revision !== profile.revision) throw new Error('O perfil mudou. Reabra a ficha para revisar a versão atual.');
    const draft = {};
    for (const [field, max] of Object.entries({ displayName: 100, slug: 80, biography: 1500, specialties: 240, experience: 1200, trajectory: 1200 })) {
      const value = typeof input[field] === 'string' ? input[field].trim() : '';
      if (value.length > max) throw new Error('Confira o limite dos campos do perfil.');
      draft[field] = value;
    }
    if (draft.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)) throw new Error('Use apenas letras minúsculas, números e hífens no endereço.');
    draft.portrait = input.portrait === profile.draft.portrait ? profile.draft.portrait : portraitData(input.portrait ?? '');
    draft.portraitAuthorized = Boolean(draft.portrait && input.portraitAuthorized === true);
    db.prepare(`INSERT INTO faculty_profiles (evaluator_id, draft, revision) VALUES (?, ?, 1)
      ON CONFLICT(evaluator_id) DO UPDATE SET draft = excluded.draft, revision = revision + 1`)
      .run(id, JSON.stringify(draft));
    record(id, 'perfil.rascunho', session);
    return getProfile(id);
  });
}

function changePublication(id, action, revision, session) {
  return runInTransaction(() => {
    const profile = getProfile(id);
    if (profile.revision !== revision) throw new Error('O perfil mudou. Reabra a ficha antes de publicar ou retirar.');
    if (action === 'publish') {
      const { draft } = profile;
      if (!draft.displayName || !draft.slug || !draft.biography) throw new Error('Preencha nome de exibição, endereço e biografia antes de publicar.');
      if (draft.portrait && !draft.portraitAuthorized) throw new Error('Confirme a autorização da foto ou remova-a antes de publicar.');
      if (db.prepare('SELECT 1 FROM faculty_profiles WHERE published_slug = ? AND evaluator_id != ?').get(draft.slug, id)) {
        throw new Error('Este endereço já está em uso.');
      }
      db.prepare('UPDATE faculty_profiles SET published = draft, published_slug = ?, published_revision = revision WHERE evaluator_id = ?')
        .run(draft.slug, id);
    } else {
      db.prepare('UPDATE faculty_profiles SET published = NULL, published_slug = NULL, published_revision = NULL WHERE evaluator_id = ?').run(id);
    }
    record(id, action === 'publish' ? 'perfil.publicar' : 'perfil.retirar', session);
    return getProfile(id);
  });
}

const names = new Intl.Collator('pt-BR', { sensitivity: 'base' });

function publishedProfile(row) {
  const { displayName, biography, specialties, experience, trajectory, portrait, portraitAuthorized } = JSON.parse(row.published);
  const slug = row.published_slug;
  return {
    slug, displayName, biography, specialties, experience, trajectory,
    portraitUrl: portraitAuthorized && portrait ? `/api/equipe/${slug}/foto` : null,
  };
}

function listPublished() {
  const rows = db.prepare(`SELECT published_slug AS slug,
    json_extract(published, '$.displayName') AS displayName,
    json_extract(published, '$.specialties') AS specialties,
    json_extract(published, '$.portraitAuthorized') = 1
      AND coalesce(json_extract(published, '$.portrait'), '') <> '' AS hasPortrait
    FROM faculty_profiles WHERE published_slug IS NOT NULL AND published IS NOT NULL`).all();
  return rows
    .map(({ slug, displayName, specialties, hasPortrait }) => ({
      slug, displayName, specialties, portraitUrl: hasPortrait ? `/api/equipe/${slug}/foto` : null,
    }))
    .sort((first, second) => names.compare(first.displayName, second.displayName) || names.compare(first.slug, second.slug));
}

function removeProfile(id) {
  db.prepare('DELETE FROM faculty_profiles WHERE evaluator_id = ?').run(id);
}

function getPublished(slug) {
  const row = db.prepare('SELECT published_slug, published FROM faculty_profiles WHERE published_slug = ? AND published IS NOT NULL').get(slug);
  return row ? publishedProfile(row) : null;
}

function getPublishedPortrait(slug) {
  const row = db.prepare(`SELECT json_extract(published, '$.portrait') AS portrait FROM faculty_profiles
    WHERE published_slug = ? AND json_extract(published, '$.portraitAuthorized') = 1`).get(slug);
  return row?.portrait ? Buffer.from(row.portrait.split(',')[1], 'base64') : null;
}

module.exports = { record, getProfile, saveDraft, changePublication, removeProfile, listPublished, getPublished, getPublishedPortrait };
