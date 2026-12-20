const { db, runInTransaction } = require('../db');
const { classes, week, sortSchedule, publicSchedule } = require('../data/november-classes.mjs');

class ScheduleError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS public_schedule (
      recordId INTEGER PRIMARY KEY,
      number INTEGER NOT NULL UNIQUE,
      rhythm TEXT NOT NULL,
      room TEXT NOT NULL,
      teachers TEXT NOT NULL,
      day TEXT NOT NULL,
      startTime TEXT NOT NULL,
      endTime TEXT NOT NULL,
      startDate TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open', 'module', 'closed')),
      archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
      revision INTEGER NOT NULL DEFAULT 1
    )
  `);

  runInTransaction(() => {
    if (db.prepare('SELECT 1 FROM public_schedule LIMIT 1').get()) return;
    const insert = db.prepare(`
      INSERT INTO public_schedule (number, rhythm, room, teachers, day, startTime, endTime, startDate, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of classes) {
      const [startTime, endTime] = item.time.split('–');
      insert.run(item.id, item.rhythm, String(item.room), item.teachers, item.day, startTime, endTime,
        item.start.split('/').reverse().join('-'), item.status);
    }
  });
}

function toPublic(row) {
  return {
    id: row.number,
    rhythm: row.rhythm,
    room: row.room,
    teachers: row.teachers,
    day: row.day,
    time: `${row.startTime}–${row.endTime}`,
    start: row.startDate.split('-').reverse().join('/'),
    status: row.status,
  };
}

function listPublic() {
  return sortSchedule(db.prepare('SELECT * FROM public_schedule WHERE archived = 0').all().map(toPublic));
}

function listAdmin(now = new Date()) {
  const rows = db.prepare('SELECT * FROM public_schedule ORDER BY number DESC').all();
  return rows.map(row => ({
    ...row,
    publicStatus: row.archived ? null : publicSchedule(now, [toPublic(row)])[0]?.status ?? 'upcoming',
  }));
}

function requiredText(value, message, limit) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!clean || clean.length > limit) throw new ScheduleError(message);
  return clean;
}

function requireCurrent(recordId, revision) {
  const current = db.prepare('SELECT * FROM public_schedule WHERE recordId = ?').get(recordId);
  if (!current) throw new ScheduleError('Turma não encontrada na grade pública.', 404);
  if (current.revision !== revision) {
    throw new ScheduleError('A turma foi atualizada em outra sessão. Recarregue a grade e confira os dados.', 409);
  }
  return current;
}

function save(input) {
  const { recordId, revision, number, day, startTime, endTime, startDate, status } = input || {};
  if (!Number.isSafeInteger(number) || number <= 0) throw new ScheduleError('Informe um número de turma válido.');
  const rhythm = requiredText(input.rhythm, 'Informe o ritmo e o nível em até 100 caracteres.', 100);
  const room = requiredText(input.room, 'Informe a sala em até 32 caracteres.', 32);
  const teachers = requiredText(input.teachers, 'Informe a dupla de professores em até 120 caracteres.', 120);
  if (!week.includes(day)) throw new ScheduleError('Escolha o dia da semana.');
  const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!validTime.test(startTime) || !validTime.test(endTime) || startTime >= endTime) {
    throw new ScheduleError('Informe os horários e deixe o fim depois do início.');
  }
  const start = new Date(`${startDate}T00:00:00Z`);
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isFinite(start.valueOf()) ||
    start.toISOString().slice(0, 10) !== startDate) throw new ScheduleError('Informe uma data de início válida.');
  if (!['open', 'module', 'closed'].includes(status)) throw new ScheduleError('Escolha a situação da turma.');

  return runInTransaction(() => {
    if (recordId != null) {
      if (!Number.isSafeInteger(recordId)) throw new ScheduleError('Identificador da turma inválido.');
      if (requireCurrent(recordId, revision).archived) throw new ScheduleError('Restaure a turma antes de editá-la.', 409);
    }
    const existing = db.prepare('SELECT recordId FROM public_schedule WHERE number = ?').get(number);
    if (existing && existing.recordId !== recordId) throw new ScheduleError('Esse número de turma já está na grade.', 409);
    if (recordId == null) {
      return Number(db.prepare(`
        INSERT INTO public_schedule (number, rhythm, room, teachers, day, startTime, endTime, startDate, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(number, rhythm, room, teachers, day, startTime, endTime, startDate, status).lastInsertRowid);
    }
    db.prepare(`
      UPDATE public_schedule SET number = ?, rhythm = ?, room = ?, teachers = ?, day = ?, startTime = ?,
        endTime = ?, startDate = ?, status = ?, revision = revision + 1 WHERE recordId = ?
    `).run(number, rhythm, room, teachers, day, startTime, endTime, startDate, status, recordId);
    return recordId;
  });
}

function setArchived(recordId, input) {
  const { archived, revision } = input || {};
  if (!Number.isSafeInteger(recordId) || typeof archived !== 'boolean') throw new ScheduleError('Arquivo inválido.');
  runInTransaction(() => {
    requireCurrent(recordId, revision);
    db.prepare('UPDATE public_schedule SET archived = ?, revision = revision + 1 WHERE recordId = ?')
      .run(Number(archived), recordId);
  });
}

module.exports = { ScheduleError, initDb, listPublic, listAdmin, save, setArchived };
