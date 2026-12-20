const { createHash, randomBytes, randomInt } = require('node:crypto');
const { db, runInTransaction } = require('../db');
const { createCandidate } = require('./evaluation-service');

const days = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
const schoolClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Rio_Branco', dateStyle: 'short', timeStyle: 'short',
});
const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const alphabetical = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const resultKeyHash = (key) => createHash('sha256').update(key).digest('hex');
// A consulta publica do resultado fica aberta ate o inicio das aulas internas.
const RESULT_CONSULTATION_DAYS = 7;
// Rio Branco nao observa horario de verao: o deslocamento e fixo.
const SCHOOL_UTC_OFFSET = '-05:00';

class RecruitmentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function schoolNow(instant = new Date()) {
  return schoolClock.format(instant).replace(' ', 'T');
}

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS recruitment_editions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      turmaId INTEGER NOT NULL,
      venue TEXT NOT NULL,
      opensAt TEXT NOT NULL,
      closesAt TEXT NOT NULL,
      auditionAt TEXT NOT NULL,
      resultsAt TEXT NOT NULL,
      minAge INTEGER,
      maxAge INTEGER,
      minExtra INTEGER NOT NULL,
      vacancies INTEGER,
      schedule TEXT NOT NULL,
      phase TEXT NOT NULL DEFAULT 'draft',
      registrationCount INTEGER,
      attendanceCount INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS recruitment_one_open_edition
      ON recruitment_editions ((1)) WHERE phase NOT IN ('draft', 'closed');
    CREATE TABLE IF NOT EXISTS recruitment_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      editionId INTEGER NOT NULL REFERENCES recruitment_editions(id),
      name TEXT NOT NULL,
      nameKey TEXT NOT NULL,
      birthDate TEXT NOT NULL,
      sex TEXT NOT NULL,
      phone TEXT NOT NULL,
      days TEXT NOT NULL,
      protocol TEXT NOT NULL,
      qrToken TEXT UNIQUE,
      arrivalAt TEXT,
      confirmedAt TEXT,
      role TEXT,
      revision INTEGER NOT NULL DEFAULT 1,
      UNIQUE(editionId, nameKey, birthDate),
      UNIQUE(editionId, protocol)
    );
    CREATE TABLE IF NOT EXISTS recruitment_name_permissions (
      id INTEGER PRIMARY KEY,
      applicationId INTEGER NOT NULL REFERENCES recruitment_applications(id) ON DELETE CASCADE,
      evidenceReference TEXT NOT NULL,
      guardian INTEGER NOT NULL,
      grantedAt TEXT NOT NULL,
      revokedAt TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS recruitment_active_name_permission
      ON recruitment_name_permissions(applicationId) WHERE revokedAt IS NULL;
    CREATE TABLE IF NOT EXISTS recruitment_publications (
      editionId INTEGER PRIMARY KEY REFERENCES recruitment_editions(id) ON DELETE CASCADE,
      options TEXT NOT NULL
    );
    UPDATE recruitment_editions SET phase = 'published' WHERE phase IN ('conversation', 'presentation');
  `);
  if (!db.prepare('PRAGMA table_info(recruitment_applications)').all().some(({ name }) => name === 'resultKeyHash')) {
    db.exec('ALTER TABLE recruitment_applications ADD COLUMN resultKeyHash TEXT');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS recruitment_result_key ON recruitment_applications(resultKeyHash) WHERE resultKeyHash IS NOT NULL');
}

function text(value, limit) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, limit) : '';
}

function whole(value, min, max, label, optional = false) {
  if (optional && (value == null || value === '')) return null;
  const number = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)) ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new RecruitmentError(`${label} deve estar entre ${min} e ${max}.`);
  }
  return number;
}

function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
}

function validTime(time) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

function readEdition(row) {
  return row && { ...row, schedule: JSON.parse(row.schedule) };
}

function getEdition(id) {
  return readEdition(db.prepare('SELECT * FROM recruitment_editions WHERE id = ?').get(id));
}

function requireEdition(id) {
  const edition = getEdition(id);
  if (!edition) throw new RecruitmentError('Edição não encontrada.', 404);
  return edition;
}

function listEditions() {
  return db.prepare('SELECT id, title, phase FROM recruitment_editions ORDER BY id DESC').all();
}

function usesTurma(turmaId) {
  return Number.isSafeInteger(turmaId) && Boolean(db.prepare(
    "SELECT 1 FROM recruitment_editions WHERE turmaId = ? AND phase NOT IN ('draft', 'closed')"
  ).get(turmaId));
}

function saveEdition(body) {
  const title = text(body.title, 100);
  const venue = text(body.venue, 200);
  const turmaId = whole(body.turmaId, 1, Number.MAX_SAFE_INTEGER, 'Turma');
  const dates = ['opensAt', 'closesAt', 'auditionAt', 'resultsAt'].map((field) => text(body[field], 30));
  const [opensAt, closesAt, auditionAt, resultsAt] = dates;
  if (!title || !venue) throw new RecruitmentError('Informe o nome da edição e o local da seleção.');
  if (!dates.every((date) => date[10] === 'T' && validDate(date.slice(0, 10)) && validTime(date.slice(11)))
    || !(opensAt < closesAt && closesAt <= auditionAt && auditionAt < resultsAt)) {
    throw new RecruitmentError('Confira a ordem das datas de inscrição, seleção e resultado.');
  }
  const minAge = whole(body.minAge, 1, 120, 'Idade mínima', true);
  const maxAge = whole(body.maxAge, minAge ?? 1, 120, 'Idade máxima', true);
  const vacancies = whole(body.vacancies, 1, 10000, 'Número de vagas', true);
  const minExtra = whole(body.minExtra, 0, 6, 'Número mínimo de dias adicionais');
  const schedule = days.flatMap((_, day) => {
    const slot = body.schedule?.[day];
    if (!slot || slot.kind === 'off') return [];
    if (!['required', 'extra'].includes(slot.kind) || !validTime(slot.start) || !validTime(slot.end) || slot.start >= slot.end) {
      throw new RecruitmentError(`Confira os horários de ${days[day].toLowerCase()}.`);
    }
    return [{ day, kind: slot.kind, start: slot.start, end: slot.end }];
  });
  if (!schedule.some((slot) => slot.kind === 'required') || schedule.filter((slot) => slot.kind === 'extra').length < minExtra) {
    throw new RecruitmentError('Defina pelo menos um dia obrigatório e ofereça os dias adicionais exigidos.');
  }

  const values = [title, turmaId, venue, opensAt, closesAt, auditionAt, resultsAt, minAge, maxAge, minExtra, vacancies, JSON.stringify(schedule)];
  return runInTransaction(() => {
    if (!db.prepare('SELECT id FROM turmas WHERE id = ?').get(turmaId)) {
      throw new RecruitmentError('Selecione a turma de destino.');
    }
    if (body.id != null) {
      const edition = requireEdition(whole(body.id, 1, Number.MAX_SAFE_INTEGER, 'Edição'));
      if (edition.phase !== 'draft') throw new RecruitmentError('Somente rascunhos podem ser alterados.', 409);
      db.prepare(`UPDATE recruitment_editions SET title = ?, turmaId = ?, venue = ?, opensAt = ?, closesAt = ?,
        auditionAt = ?, resultsAt = ?, minAge = ?, maxAge = ?, minExtra = ?, vacancies = ?, schedule = ? WHERE id = ?`).run(...values, edition.id);
      return getEdition(edition.id);
    }
    const result = db.prepare(`INSERT INTO recruitment_editions
      (title, turmaId, venue, opensAt, closesAt, auditionAt, resultsAt, minAge, maxAge, minExtra, vacancies, schedule)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...values);
    return getEdition(result.lastInsertRowid);
  });
}

function isRegistrationOpen(edition, now) {
  return edition.phase === 'published' && edition.opensAt <= now && now < edition.closesAt;
}

function publicStage(edition, now, open, results, released) {
  if (results) return results.total ? 'results' : 'completed';
  if (released) return 'results-closed';
  if (edition.phase === 'closed' || edition.phase === 'selection' || now >= edition.resultsAt) return 'awaiting';
  if (open) return 'open';
  if (now < edition.opensAt) return 'upcoming';
  return now < edition.auditionAt ? 'registration-closed' : 'audition';
}

function resultsReleased(edition, now = schoolNow()) {
  return edition.phase === 'closed' && now >= edition.resultsAt;
}

/** Converte a hora de parede de Rio Branco em instante absoluto. */
function wallInstant(value) {
  return Date.parse(`${value}:00${SCHOOL_UTC_OFFSET}`);
}

/** A consulta publica do resultado vale da divulgacao ate o inicio das aulas internas. */
function resultsConsultable(edition, now = schoolNow()) {
  if (!resultsReleased(edition, now)) return false;
  return wallInstant(now) < wallInstant(edition.resultsAt) + RESULT_CONSULTATION_DAYS * 86_400_000;
}

function officialResult(edition, now) {
  if (!resultsReleased(edition, now)) return null;
  const total = db.prepare('SELECT COUNT(*) AS total FROM recruitment_applications WHERE editionId = ? AND role IS NOT NULL')
    .get(edition.id).total;
  const names = db.prepare(`SELECT a.name FROM recruitment_applications AS a
    JOIN recruitment_name_permissions AS p ON p.applicationId = a.id AND p.revokedAt IS NULL
    WHERE a.editionId = ? AND a.role IS NOT NULL ORDER BY a.id`)
    .all(edition.id).map(({ name }) => name).sort(alphabetical.compare);
  return { total, names };
}

function publicationOptions(editionId) {
  const record = db.prepare('SELECT options FROM recruitment_publications WHERE editionId = ?').get(editionId);
  return record ? JSON.parse(record.options) : null;
}

function publication(id) {
  const edition = requireEdition(id);
  return { edition, results: officialResult(edition), options: publicationOptions(id) };
}

function savePublication(id, options) {
  requireEdition(id);
  db.prepare(`INSERT INTO recruitment_publications (editionId, options) VALUES (?, ?)
    ON CONFLICT(editionId) DO UPDATE SET options = excluded.options`).run(id, JSON.stringify(options));
}

function lookupPrivateResult(id, key) {
  const edition = requireEdition(id);
  if (!resultsReleased(edition)) throw new RecruitmentError('O resultado ainda está indisponível.', 409);
  if (!resultsConsultable(edition)) throw new RecruitmentError('A consulta do resultado desta edição foi encerrada.', 409);
  if (typeof key !== 'string' || !/^RESULTADO-[A-Za-z0-9_-]{24}$/.test(key.trim())) {
    throw new RecruitmentError('Informe a chave privada do seu comprovante.', 400);
  }
  return Boolean(db.prepare(`SELECT 1 FROM recruitment_applications
    WHERE editionId = ? AND resultKeyHash = ? AND role IS NOT NULL`).get(id, resultKeyHash(key.trim())));
}

function publicEdition(id) {
  const row = id == null
    ? db.prepare("SELECT * FROM recruitment_editions WHERE phase != 'draft' ORDER BY (phase = 'closed'), id DESC LIMIT 1").get()
    : db.prepare("SELECT * FROM recruitment_editions WHERE id = ? AND phase != 'draft'").get(id);
  const edition = readEdition(row);
  if (!edition) return null;
  const instant = new Date();
  const now = schoolNow(instant);
  const released = officialResult(edition, now);
  const open = isRegistrationOpen(edition, now);
  // Depois do prazo, a lista sai do ar: o resultado continua registrado, mas
  // a consulta publica se encerra junto com o inicio das aulas internas.
  const results = released && resultsConsultable(edition, now) ? released : null;
  return {
    ...edition, open, stage: publicStage(edition, now, open, results, released), results, now,
    publication: results ? publicationOptions(edition.id) : null,
    millisecondsIntoMinute: instant.getTime() % 60_000,
  };
}

function ageAt(birthDate, date) {
  const yearDifference = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return yearDifference - Number(date.slice(5, 10) < birthDate.slice(5));
}

function readApplication(body, edition) {
  const name = text(body.name, 120);
  const birthDate = text(body.birthDate, 10);
  const sex = text(body.sex, 20);
  const phone = text(body.phone, 30).replace(/[\s()+.-]/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (!/\p{L}.*\s.*\p{L}/u.test(name)) throw new RecruitmentError('Informe seu nome completo.');
  if (!validDate(birthDate) || birthDate > schoolNow().slice(0, 10) || ageAt(birthDate, edition.auditionAt) > 120) {
    throw new RecruitmentError('Informe uma data de nascimento válida.');
  }
  const age = ageAt(birthDate, edition.auditionAt);
  if ((edition.minAge != null && age < edition.minAge) || (edition.maxAge != null && age > edition.maxAge)) {
    const { minAge, maxAge } = edition;
    const requirement = minAge == null ? `até ${maxAge} anos`
      : maxAge == null ? `a partir de ${minAge} anos` : `de ${minAge} a ${maxAge} anos`;
    throw new RecruitmentError(
      `Com a data informada, a idade na seleção será de ${age} ${age === 1 ? 'ano' : 'anos'}. Esta edição aceita pessoas ${requirement}. Confira o ano de nascimento.`
    );
  }
  if (!['female', 'male', 'unspecified'].includes(sex)) throw new RecruitmentError('Selecione uma opção no campo sexo.');
  if (!/^\d{10,11}$/.test(phone)) throw new RecruitmentError('Informe um celular com DDD.');
  const selected = [...new Set([body.days ?? []].flat().map(String))];
  const available = edition.schedule.filter((slot) => selected.includes(String(slot.day)));
  if (selected.length !== available.length || edition.schedule.some((slot) => slot.kind === 'required' && !selected.includes(String(slot.day)))) {
    throw new RecruitmentError('Confirme todos os dias obrigatórios da turma.');
  }
  if (available.filter((slot) => slot.kind === 'extra').length < edition.minExtra) {
    throw new RecruitmentError(`Selecione pelo menos ${edition.minExtra} dia(s) adicional(is).`);
  }
  return { name, nameKey: normalize(name), birthDate, sex, phone, days: JSON.stringify(available.map(({ day }) => day)) };
}

function register(id, body) {
  const email = text(body.email, 254);
  if (email && !/^[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[^\s@<>(),;:]+$/.test(email)) {
    throw new RecruitmentError('Confira o e-mail ou deixe o campo em branco.');
  }
  return runInTransaction(() => {
    const edition = requireEdition(id);
    if (!isRegistrationOpen(edition, schoolNow())) throw new RecruitmentError('As inscrições desta edição estão fechadas.', 409);
    const person = readApplication(body, edition);
    const qrToken = `FENIX-${randomBytes(18).toString('base64url')}`;
    const resultKey = `RESULTADO-${randomBytes(18).toString('base64url')}`;
    const insert = db.prepare(`INSERT INTO recruitment_applications
      (editionId, name, nameKey, birthDate, sex, phone, days, protocol, qrToken, resultKeyHash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT DO NOTHING`);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const protocol = String(randomInt(10000000, 100000000));
      if (insert.run(id, ...Object.values(person), protocol, qrToken, resultKeyHash(resultKey)).changes) {
        return { edition, name: person.name, protocol, qrToken, email, resultKey };
      }
      if (db.prepare('SELECT 1 FROM recruitment_applications WHERE editionId = ? AND nameKey = ? AND birthDate = ?')
        .get(id, person.nameKey, person.birthDate)) {
        throw new RecruitmentError('Já existe uma inscrição com esse nome e data de nascimento. Se precisar de ajuda com o comprovante, fale com a Secretaria.', 409);
      }
    }
    throw new RecruitmentError('Não foi possível gerar o protocolo. Tente novamente.', 503);
  });
}

function viewApplication(row, edition) {
  const { id, name, birthDate, sex, phone, days, protocol, arrivalAt, role, revision } = row;
  return { id, name, birthDate, sex, phone, days: JSON.parse(days), protocol, arrivalAt, role, revision,
    age: ageAt(birthDate, edition.auditionAt), publicationMinor: ageAt(birthDate, schoolNow()) < 18,
    nameAuthorized: Boolean(row.nameAuthorized) };
}

function panel(id) {
  const edition = requireEdition(id);
  const rows = db.prepare(`SELECT a.*, p.id IS NOT NULL AS nameAuthorized
    FROM recruitment_applications AS a LEFT JOIN recruitment_name_permissions AS p ON p.applicationId = a.id AND p.revokedAt IS NULL
    WHERE a.editionId = ? ORDER BY a.name COLLATE NOCASE, a.id`).all(id);
  return { edition, applications: rows.map((row) => viewApplication(row, edition)), now: schoolNow() };
}

function updateNamePermission(editionId, applicationId, body) {
  return runInTransaction(() => {
    const row = db.prepare('SELECT id, birthDate FROM recruitment_applications WHERE editionId = ? AND id = ? AND role IS NOT NULL')
      .get(editionId, applicationId);
    if (!row) throw new RecruitmentError('A autorização é registrada somente para quem está matriculado.', 404);
    const timestamp = new Date().toISOString();
    if (body.authorize === false) {
      db.prepare('UPDATE recruitment_name_permissions SET revokedAt = ? WHERE applicationId = ? AND revokedAt IS NULL')
        .run(timestamp, applicationId);
    } else {
      const evidence = text(body.evidenceReference, 120);
      const minor = ageAt(row.birthDate, schoolNow()) < 18;
      if (body.authorize !== true || !evidence || body.consentVerified !== true) {
        throw new RecruitmentError('Confirme a autorização específica e registre a referência do comprovante.');
      }
      if (minor && (body.guardianVerified !== true || body.bestInterestVerified !== true)) {
        throw new RecruitmentError('Confirme a autorização do responsável e a avaliação do melhor interesse.');
      }
      db.prepare(`INSERT INTO recruitment_name_permissions (applicationId, evidenceReference, guardian, grantedAt)
        VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`).run(applicationId, evidence, Number(minor), timestamp);
    }
    return panel(editionId);
  });
}

function advance(id, expectedPhase) {
  return runInTransaction(() => {
    const edition = requireEdition(id);
    if (edition.phase !== expectedPhase) throw new RecruitmentError('A etapa já mudou. Atualize a lista.', 409);
    if (edition.phase === 'draft') {
      if (edition.closesAt <= schoolNow()) throw new RecruitmentError('A data de encerramento das inscrições já passou.');
      if (!db.prepare('SELECT id FROM turmas WHERE id = ?').get(edition.turmaId)) throw new RecruitmentError('A turma de destino não existe mais.');
      if (db.prepare("SELECT 1 FROM recruitment_editions WHERE phase NOT IN ('draft', 'closed')").get()) {
        throw new RecruitmentError('Finalize a edição em andamento antes de publicar outra.', 409);
      }
    } else if (edition.phase !== 'published') {
      throw new RecruitmentError('Use a opção de finalizar a edição.', 409);
    }
    const nextPhase = edition.phase === 'draft' ? 'published' : 'selection';
    db.prepare('UPDATE recruitment_editions SET phase = ? WHERE id = ?').run(nextPhase, id);
    return panel(id);
  });
}

function resolveQr(id, token) {
  const edition = requireEdition(id);
  if (typeof token !== 'string' || !/^FENIX-[\w-]{24}$/.test(token) || edition.phase !== 'published') {
    throw new RecruitmentError('QR Code inválido para esta edição.', 404);
  }
  const row = db.prepare('SELECT * FROM recruitment_applications WHERE editionId = ? AND qrToken = ?').get(id, token);
  if (!row) throw new RecruitmentError('QR Code inválido para esta edição.', 404);
  return viewApplication(row, edition);
}

function updateApplication(id, personId, body) {
  return runInTransaction(() => {
    const edition = requireEdition(id);
    const row = db.prepare('SELECT * FROM recruitment_applications WHERE id = ? AND editionId = ?').get(personId, id);
    if (!row) throw new RecruitmentError('Inscrição não encontrada.', 404);
    if (['draft', 'closed'].includes(edition.phase)) throw new RecruitmentError('Esta edição não recebe alterações.', 409);
    const { action } = body;
    if (action === 'arrival') {
      if (edition.phase !== 'published') throw new RecruitmentError('A recepção já foi encerrada.', 409);
      if (!row.arrivalAt) db.prepare('UPDATE recruitment_applications SET arrivalAt = ?, revision = revision + 1 WHERE id = ?')
        .run(schoolNow(), personId);
    } else if (action === 'edit') {
      if (!row.arrivalAt || row.role) throw new RecruitmentError('Os dados podem ser corrigidos após a chegada e antes da matrícula.', 409);
      if (body.revision !== row.revision) throw new RecruitmentError('Outra pessoa atualizou esta inscrição. Atualize a lista antes de editar.', 409);
      const person = readApplication(body, edition);
      const duplicate = db.prepare(`SELECT 1 FROM recruitment_applications
        WHERE editionId = ? AND nameKey = ? AND birthDate = ? AND id != ?`).get(id, person.nameKey, person.birthDate, personId);
      if (duplicate) throw new RecruitmentError('Esses dados já pertencem a outra inscrição desta edição.', 409);
      db.prepare(`UPDATE recruitment_applications SET name = ?, nameKey = ?, birthDate = ?, sex = ?, phone = ?,
        days = ?, revision = revision + 1 WHERE id = ?`).run(...Object.values(person), personId);
    } else if (action === 'approve') {
      if (!['female', 'male'].includes(body.role)) throw new RecruitmentError('Escolha dama ou cavalheiro.');
      if (row.role === body.role) return panel(id);
      if (edition.phase !== 'selection' || !row.arrivalAt || row.role) {
        throw new RecruitmentError('A matrícula exige presença registrada e recepção encerrada.', 409);
      }
      if (body.revision !== row.revision) throw new RecruitmentError('Outra pessoa atualizou esta inscrição. Atualize a lista antes de aprovar.', 409);
      if (!db.prepare('SELECT id FROM turmas WHERE id = ?').get(edition.turmaId)) throw new RecruitmentError('A turma de destino não existe mais.');
      const { total } = db.prepare('SELECT COUNT(*) AS total FROM recruitment_applications WHERE editionId = ? AND role IS NOT NULL').get(id);
      if (edition.vacancies != null && total >= edition.vacancies) throw new RecruitmentError('Todas as vagas desta edição já foram preenchidas.', 409);
      createCandidate({ name: row.name, gender: body.role, status: 'Bolsista', turma_id: edition.turmaId });
      db.prepare('UPDATE recruitment_applications SET role = ?, revision = revision + 1 WHERE id = ?').run(body.role, personId);
    } else {
      throw new RecruitmentError('Ação inválida.');
    }
    return panel(id);
  });
}

function finalize(id, expectedPending) {
  return runInTransaction(() => {
    const edition = requireEdition(id);
    if (edition.phase !== 'selection') throw new RecruitmentError('Encerre a recepção antes de finalizar a edição.', 409);
    const counts = db.prepare(`SELECT COUNT(*) AS total, COUNT(arrivalAt) AS arrivals,
      COUNT(*) - COUNT(role) AS pending FROM recruitment_applications WHERE editionId = ?`).get(id);
    if (counts.pending !== expectedPending) throw new RecruitmentError('A lista mudou. Atualize e confira os totais antes de encerrar.', 409);
    db.prepare('DELETE FROM recruitment_applications WHERE editionId = ? AND role IS NULL').run(id);
    db.prepare('UPDATE recruitment_applications SET qrToken = NULL WHERE editionId = ?').run(id);
    db.prepare("UPDATE recruitment_editions SET phase = 'closed', registrationCount = ?, attendanceCount = ? WHERE id = ?")
      .run(counts.total, counts.arrivals, id);
    return panel(id);
  });
}

function offlineReception(id) {
  const edition = requireEdition(id);
  if (edition.phase !== 'published') throw new RecruitmentError('A recepção desta edição está encerrada.', 409);
  const candidates = db.prepare(
    'SELECT id, name, protocol, arrivalAt, qrToken FROM recruitment_applications WHERE editionId = ? ORDER BY name, id'
  ).all(id).map(({ qrToken, ...row }) => ({ ...row, codeHash: qrToken ? resultKeyHash(qrToken) : null }));
  return { title: edition.title, expiresAt: Date.now() + 12 * 60 * 60 * 1000, candidates };
}

function syncOfflineArrivals(id, arrivals) {
  return runInTransaction(() => {
    const edition = requireEdition(id);
    const find = db.prepare('SELECT arrivalAt FROM recruitment_applications WHERE editionId = ? AND id = ?');
    const mark = db.prepare(
      'UPDATE recruitment_applications SET arrivalAt = ?, revision = revision + 1 WHERE editionId = ? AND id = ? AND arrivalAt IS NULL'
    );
    const rejected = [];
    const now = Date.now();
    for (const { id: personId, capturedAt } of arrivals) {
      const person = find.get(id, personId);
      if (person?.arrivalAt) continue;
      if (person && edition.phase === 'published' && capturedAt >= now - 24 * 60 * 60 * 1000 && capturedAt <= now + 2 * 60_000) {
        mark.run(schoolNow(new Date(capturedAt)), id, personId);
      }
      else rejected.push(personId);
    }
    return rejected;
  });
}

module.exports = { days, RecruitmentError, initDb, listEditions, usesTurma, saveEdition, publicEdition, register,
  panel, advance, resolveQr, offlineReception, syncOfflineArrivals, updateApplication, finalize, publication, savePublication, updateNamePermission, lookupPrivateResult,
  resultsReleased, resultsConsultable, RESULT_CONSULTATION_DAYS };
