const { db } = require('../db');
const { formatEventPrice, schoolDate } = require('../utils/event-calendar.mjs');

const MAX_POSTER_BYTES = 5 * 1024 * 1024;
const ARCHIVE_PAGE_SIZE = 10;
const fields = 'id, title, date, time, venue, price, description, note, published, revision, poster_type IS NOT NULL AS hasPoster';
const studioFields = `${fields}, poster_type AS posterType, length(poster) AS posterBytes`;
const publicFields = 'id, title, date, time, venue, price, description, note, revision, poster_type IS NOT NULL AS hasPoster';
const normalizeSearch = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const studioViews = { todos: '', proximos: 'date >= ?', publicados: 'published = 1', rascunhos: 'published = 0', arquivo: 'date < ?' };

class EventError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function initDb() {
  db.exec(`CREATE TABLE IF NOT EXISTS site_events (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    venue TEXT NOT NULL,
    price TEXT NOT NULL,
    description TEXT NOT NULL,
    note TEXT NOT NULL,
    published INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL DEFAULT 1,
    poster_type TEXT,
    poster BLOB
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_site_events_date ON site_events(date, time, id)');
  db.function('event_search_text', { deterministic: true }, normalizeSearch);
}

function listUpcoming() {
  return db.prepare(`SELECT ${fields} FROM site_events WHERE date >= ? ORDER BY date, time, id`).all(schoolDate());
}

function listArchive(year, requestedPage, { publishedOnly = false } = {}) {
  const today = schoolDate();
  const older = publishedOnly ? 'published = 1 AND date < ?' : 'date < ?';
  const years = db.prepare(`SELECT DISTINCT substr(date, 1, 4) AS year FROM site_events
    WHERE ${older} ORDER BY year DESC`).all(today).map(row => row.year);
  const filter = year ? `${older} AND date BETWEEN ? AND ?` : older;
  const dates = year ? [today, `${year}-01-01`, `${year}-12-31`] : [today];
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM site_events WHERE ${filter}`).get(...dates);
  const totalPages = Math.max(1, Math.ceil(total / ARCHIVE_PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const events = db.prepare(`SELECT ${publishedOnly ? publicFields : fields} FROM site_events WHERE ${filter}
    ORDER BY date DESC, time DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...dates, ARCHIVE_PAGE_SIZE, (page - 1) * ARCHIVE_PAGE_SIZE);
  return { events, years, total, page, totalPages };
}

function getEvent(id) {
  return db.prepare(`SELECT ${studioFields} FROM site_events WHERE id = ?`).get(id);
}

function listStudio({ view, year, page: requestedPage, search, editorial }) {
  const today = schoolDate();
  const conditions = [];
  const params = [];
  if (studioViews[view]) conditions.push(studioViews[view]);
  if (view === 'proximos' || view === 'arquivo') params.push(today);
  if (editorial) {
    conditions.push('published = ?');
    params.push(Number(editorial === 'publicado'));
  }
  if (year) {
    conditions.push('date BETWEEN ? AND ?');
    params.push(`${year}-01-01`, `${year}-12-31`);
  }
  if (search) {
    conditions.push("instr(event_search_text(title || ' ' || venue), ?) > 0");
    params.push(normalizeSearch(search));
  }
  const filter = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM site_events ${filter}`).get(...params);
  const totalPages = Math.max(1, Math.ceil(total / ARCHIVE_PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const events = db.prepare(`SELECT ${studioFields} FROM site_events ${filter}
    ORDER BY date < ?, CASE WHEN date >= ? THEN date || time END ASC,
      CASE WHEN date < ? THEN date || time END DESC, id ${view === 'arquivo' ? 'DESC' : 'ASC'}
    LIMIT ? OFFSET ?`).all(...params, today, today, today, ARCHIVE_PAGE_SIZE, (page - 1) * ARCHIVE_PAGE_SIZE);
  const counts = db.prepare(`SELECT COUNT(*) AS todos, count(CASE WHEN date >= ? THEN 1 END) AS proximos,
    count(CASE WHEN published = 1 THEN 1 END) AS publicados, count(CASE WHEN published = 0 THEN 1 END) AS rascunhos,
    count(CASE WHEN date < ? THEN 1 END) AS arquivo FROM site_events`).get(today, today);
  const years = db.prepare(`SELECT DISTINCT substr(date, 1, 4) AS year FROM site_events
    ${view === 'arquivo' ? 'WHERE date < ?' : ''} ORDER BY year DESC`).all(...(view === 'arquivo' ? [today] : [])).map(row => row.year);
  return { events, years, total, page, totalPages, counts, today };
}

function listPublishedUpcoming() {
  return db.prepare(`SELECT ${publicFields}
    FROM site_events WHERE published = 1 AND date >= ? ORDER BY date, time, id`).all(schoolDate());
}

function getPublished(id) {
  return db.prepare(`SELECT ${publicFields} FROM site_events WHERE id = ? AND published = 1`).get(id) || null;
}

function getPoster(id, publicOnly = false) {
  const row = publicOnly
    ? db.prepare('SELECT poster, poster_type FROM site_events WHERE id = ? AND published = 1').get(id)
    : db.prepare('SELECT poster, poster_type FROM site_events WHERE id = ?').get(id);
  return row?.poster ? { type: row.poster_type, data: Buffer.from(row.poster) } : null;
}

function readText(form, key, label, max) {
  const value = form.get(key) ?? '';
  if (typeof value !== 'string' || value.length > max) {
    throw new EventError(`${label} deve ter até ${max} caracteres.`);
  }
  return value.trim();
}

async function readPoster(file) {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > MAX_POSTER_BYTES) throw new EventError('O cartaz deve ter até 5 MB.', 413);

  const data = Buffer.from(await file.arrayBuffer());
  const jpeg = data.length >= 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  const png = data.length >= 24 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = data.length >= 16 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  const type = jpeg ? 'image/jpeg' : png ? 'image/png' : webp ? 'image/webp' : '';
  if (!type || file.type !== type) throw new EventError('Envie um cartaz válido em JPG, PNG ou WebP.');
  return { data, type };
}

function checkRevision(form, record) {
  if (!record) throw new EventError('Evento não encontrado.', 404);
  if (form.get('revision') !== String(record.revision)) {
    throw new EventError('Este evento foi alterado em outra sessão. Recarregue a página e tente novamente.', 409);
  }
}

async function saveEvent(form) {
  const intent = form.get('intent');
  if (!['draft', 'publish', 'withdraw'].includes(intent)) throw new EventError('Ação de evento inválida.');
  const idValue = form.get('id');
  const id = idValue ? Number(idValue) : null;
  if (idValue && (!Number.isSafeInteger(id) || id <= 0)) throw new EventError('Evento inválido.');

  // Leitura do arquivo antes de consultar a revisão para manter o trecho de escrita síncrono.
  const poster = intent === 'withdraw' ? null : await readPoster(form.get('poster'));
  const removePoster = form.get('removePoster') === '1';
  if (intent !== 'withdraw' && poster && removePoster) throw new EventError('Escolha entre remover e substituir o cartaz.');
  const record = id === null ? null : getEvent(id);
  if (id !== null || intent === 'withdraw') checkRevision(form, record);

  if (intent === 'withdraw') {
    db.prepare('UPDATE site_events SET published = 0, revision = revision + 1 WHERE id = ?').run(id);
    return id;
  }

  const title = readText(form, 'title', 'Nome do evento', 120);
  const date = readText(form, 'date', 'Data', 10);
  const time = readText(form, 'time', 'Horário', 5);
  const venue = readText(form, 'venue', 'Local', 220);
  const price = formatEventPrice(readText(form, 'price', 'Valor da entrada', 50));
  const description = readText(form, 'description', 'Descrição', 400);
  const note = readText(form, 'note', 'Observações', 180);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== date) {
    throw new EventError('Informe o nome do evento e uma data válida.');
  }
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new EventError('Informe um horário válido.');
  if (intent === 'draft' && record?.published) throw new EventError('Retire o evento da landing antes de voltar a editá-lo como rascunho.');
  if (intent === 'publish' && (date < schoolDate() || !time || !venue || !(poster || (!removePoster && record?.hasPoster)))) {
    throw new EventError('Para publicar, informe uma data de hoje em diante, horário, local e cartaz.');
  }

  const values = [title, date, time, venue, price, description, note, Number(intent === 'publish')];
  const posterType = poster?.type ?? null;
  const posterData = poster?.data ?? null;
  if (id === null) {
    return Number(db.prepare(`INSERT INTO site_events (title, date, time, venue, price, description, note, published, poster_type, poster)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...values, posterType, posterData).lastInsertRowid);
  }

  const result = db.prepare(`UPDATE site_events SET title = ?, date = ?, time = ?, venue = ?, price = ?, description = ?, note = ?, published = ?,
    poster_type = COALESCE(?, CASE WHEN ? = 0 THEN poster_type END),
    poster = COALESCE(?, CASE WHEN ? = 0 THEN poster END), revision = revision + 1 WHERE id = ? AND revision = ?`)
    .run(...values, posterType, Number(removePoster), posterData, Number(removePoster), id, record.revision);
  if (!result.changes) throw new EventError('Este evento foi alterado em outra sessão. Recarregue a página e tente novamente.', 409);
  return id;
}

module.exports = { initDb, listUpcoming, listArchive, listStudio, studioViews, getEvent, listPublishedUpcoming, getPublished, getPoster, saveEvent, EventError, MAX_POSTER_BYTES };
