const config = require('../config');
const { db, runInTransaction } = require('../db');
const defaultCandidates = require('../data/default-candidates');
const {
  commonCriteria,
  maleCriteria,
  femaleCriteria,
  getCriteriaFor,
  optionalCriteria,
  FIRST_ACCESS_CODE_MINUTES,
} = require('../constants');
const {
  average,
  calculateFinalNote,
  calculateTotalPoints,
  determineResultStatus,
  isPresenceEligible,
  numericValue,
  parsePresence,
  roundOneDecimal,
} = require('./scoring-rules');
const crypto = require('crypto');
const { sendResetEmail } = require('./mail-service');
const { cleanText } = require('../utils/security');
const { calculateAttendance } = require('../utils/attendance-math.mjs');

const SCORE_PATTERN = /^\d+$/;
const PASSWORD_ALGORITHM = 'scrypt';
const DEFAULT_TEACHER_PASSWORD = '1532';
const TEMPORARY_ACCESS_MS = 48 * 60 * 60 * 1000;

// --- Inicialização do Banco de Dados ---

function initDb() {
  // Tabela de Candidatos (Alunos)
  db.exec(`CREATE TABLE IF NOT EXISTS candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    gender TEXT,
    presence TEXT,
    status TEXT,
    turma_id INTEGER
  )`);

  // Tabela de Avaliadores (Professores)
  db.exec(`CREATE TABLE IF NOT EXISTS evaluators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    password_hash TEXT,
    last_seen_at TEXT
  )`);

  // Tabela de Turmas
  db.exec(`CREATE TABLE IF NOT EXISTS turmas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    teacher_id INTEGER,
    access_password_hash TEXT,
    FOREIGN KEY (teacher_id) REFERENCES evaluators(id)
  )`);

  // Tabela de Sessões Ativas (Segurança do Código)
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    turma_id INTEGER,
    status TEXT DEFAULT 'active',
    created_at TEXT,
    session_date TEXT,
    closed_at TEXT,
    FOREIGN KEY (turma_id) REFERENCES turmas(id)
  )`);

  // Tabela de Notas
  db.exec(`CREATE TABLE IF NOT EXISTS scores (
    evaluator_id INTEGER,
    candidate_id INTEGER,
    criterion TEXT,
    score TEXT,
    PRIMARY KEY(evaluator_id, candidate_id, criterion)
  )`);

  db.exec(`CREATE TABLE IF NOT EXISTS evaluator_session_presence (
    session_id INTEGER NOT NULL,
    turma_id INTEGER NOT NULL,
    evaluator_id INTEGER NOT NULL,
    last_seen_at TEXT NOT NULL,
    PRIMARY KEY(session_id, evaluator_id),
    FOREIGN KEY (session_id) REFERENCES sessions(id),
    FOREIGN KEY (turma_id) REFERENCES turmas(id),
    FOREIGN KEY (evaluator_id) REFERENCES evaluators(id)
  )`);

  db.exec(`CREATE TABLE IF NOT EXISTS teacher_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    evaluator_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (evaluator_id) REFERENCES evaluators(id) ON DELETE CASCADE
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_teacher_reset_tokens_evaluator
    ON teacher_reset_tokens(evaluator_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_teacher_reset_tokens_active
    ON teacher_reset_tokens(evaluator_id, used_at, expires_at)`);

  db.exec(`CREATE TABLE IF NOT EXISTS teacher_first_access (
    evaluator_id INTEGER NOT NULL REFERENCES evaluators(id) ON DELETE CASCADE,
    binding TEXT NOT NULL,
    email TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    verified INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (evaluator_id, binding)
  )`);

  db.exec(`CREATE TABLE IF NOT EXISTS admin_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_admin_reset_active
    ON admin_reset_tokens(token_hash)
    WHERE used_at IS NULL`);

  // Chaves de login por biometria (WebAuthn/passkeys). Guarda só a chave PÚBLICA.
  db.exec(`CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    evaluator_id INTEGER NOT NULL,
    credential_id TEXT NOT NULL UNIQUE,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    device_type TEXT,
    backed_up INTEGER NOT NULL DEFAULT 0,
    label TEXT NOT NULL DEFAULT 'Aparelho',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_used_at TEXT,
    FOREIGN KEY (evaluator_id) REFERENCES evaluators(id) ON DELETE CASCADE
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_evaluator
    ON webauthn_credentials(evaluator_id)`);

  // Biometria do admin (a senha do painel é única, então não há "dono"). A coluna
  // `fingerprint` amarra a chave ao segredo atual: trocar a senha do admin invalida as chaves.
  db.exec(`CREATE TABLE IF NOT EXISTS webauthn_admin_credentials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    credential_id TEXT NOT NULL UNIQUE,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    device_type TEXT,
    backed_up INTEGER NOT NULL DEFAULT 0,
    label TEXT NOT NULL DEFAULT 'Aparelho',
    fingerprint TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_used_at TEXT
  )`);

  // Sistema antigo de chamadas (class_meetings/attendance_records) foi substituído
  // pelo modelo simplificado de "total de aulas x aulas presentes". Remove tabelas antigas.
  db.exec('DROP TABLE IF EXISTS attendance_records');
  db.exec('DROP TABLE IF EXISTS class_meetings');

  db.exec(`CREATE TABLE IF NOT EXISTS evaluation_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    turma_id INTEGER,
    session_id INTEGER,
    title TEXT,
    closed_at TEXT,
    closed_by TEXT,
    num_evaluators INTEGER,
    evaluator_names TEXT,
    FOREIGN KEY (turma_id) REFERENCES turmas(id),
    FOREIGN KEY (session_id) REFERENCES sessions(id)
  )`);

  db.exec(`CREATE TABLE IF NOT EXISTS evaluation_snapshots (
    event_id INTEGER NOT NULL,
    candidate_id INTEGER,
    candidate_name TEXT,
    payload TEXT NOT NULL,
    PRIMARY KEY(event_id, candidate_id),
    FOREIGN KEY (event_id) REFERENCES evaluation_events(id)
  )`);

  db.exec(`CREATE TABLE IF NOT EXISTS candidate_fixed_scores (
    candidate_id INTEGER NOT NULL,
    criterion TEXT NOT NULL,
    score INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(candidate_id, criterion),
    FOREIGN KEY (candidate_id) REFERENCES candidates(id)
  )`);

  ensureEvaluatorEmailColumns(db);

  // Garante que a coluna turma_id exista em candidates (para atualizações de DB antigos)
  try {
    db.exec("ALTER TABLE candidates ADD COLUMN turma_id INTEGER");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE turmas ADD COLUMN access_password_hash TEXT");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE turmas ADD COLUMN ritmos_avaliados TEXT");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE sessions ADD COLUMN session_date TEXT");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE sessions ADD COLUMN closed_at TEXT");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE sessions ADD COLUMN expires_at TEXT");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE turmas ADD COLUMN total_aulas INTEGER DEFAULT 0");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE candidates ADD COLUMN aulas_presentes INTEGER DEFAULT 0");
  } catch (e) {}
  try {
    db.exec("ALTER TABLE teacher_reset_tokens ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0");
  } catch (e) {}

  seedCandidates();
}

function ensureEvaluatorEmailColumns(database) {
  const columns = database.prepare('PRAGMA table_info(evaluators)').all().map(column => column.name);

  if (!columns.includes('email')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN email TEXT');
  }
  if (!columns.includes('must_change_password')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0');
  }
  if (!columns.includes('temporary_access_expires_at')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN temporary_access_expires_at INTEGER');
  }
  if (!columns.includes('temporary_access_used_at')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN temporary_access_used_at INTEGER');
  }
  if (!columns.includes('deactivated_at')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN deactivated_at TEXT');
  }
  // Foto de perfil do professor (JPEG já reduzido pelo navegador) e versão para cache.
  if (!columns.includes('photo')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN photo BLOB');
  }
  if (!columns.includes('photo_updated_at')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN photo_updated_at TEXT');
  }
  // Quando o professor escolheu "Agora não" no aviso para cadastrar o e-mail.
  if (!columns.includes('email_prompt_dismissed_at')) {
    database.exec('ALTER TABLE evaluators ADD COLUMN email_prompt_dismissed_at TEXT');
  }

  database.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_evaluators_email
    ON evaluators(email)
    WHERE email IS NOT NULL AND email != ''`);
}

// --- Seed Inicial ---

function seedCandidates() {
  const count = db.prepare('SELECT COUNT(*) AS cnt FROM candidates').get().cnt;
  if (count > 0) return;

  const insertCandidate = db.prepare(
    'INSERT INTO candidates (name, gender, presence, status, turma_id) VALUES (?, ?, ?, ?, NULL)'
  );

  runInTransaction(() => {
    defaultCandidates.forEach((candidate) => {
      insertCandidate.run(candidate.name, candidate.gender, candidate.presence, candidate.status);
    });
  });
}

// --- Autenticação e Gerenciamento de Professores ---

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
  return `${PASSWORD_ALGORITHM}$${salt}$${derived}`;
}

function legacyHashPassword(password) {
  return crypto.createHash('sha256').update(String(password || '')).digest('hex');
}

function verifyPassword(password, storedHash) {
  if (!storedHash) return false;

  if (!storedHash.startsWith(`${PASSWORD_ALGORITHM}$`)) {
    if (Buffer.byteLength(legacyHashPassword(password)) !== Buffer.byteLength(String(storedHash))) return false;
    return crypto.timingSafeEqual(
      Buffer.from(legacyHashPassword(password)),
      Buffer.from(String(storedHash))
    );
  }

  const [, salt, hash] = storedHash.split('$');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(String(password || ''), salt, 64).toString('hex');
  if (Buffer.byteLength(derived) !== Buffer.byteLength(hash)) return false;
  return crypto.timingSafeEqual(Buffer.from(derived), Buffer.from(hash));
}

function normalizeTeacherEmail(email, required = false) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized && !required) return null;
  if (!normalized || normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Informe um e-mail válido para o professor.');
  }
  return normalized;
}

function addTeacher(nameOrData, legacyPassword, temporaryAccess = null) {
  const usesObject = nameOrData && typeof nameOrData === 'object';
  const name = String(usesObject ? nameOrData.name : nameOrData || '').trim();
  const rawPassword = usesObject ? nameOrData.password : legacyPassword;
  const password = temporaryAccess?.password || String(rawPassword || '').trim() || DEFAULT_TEACHER_PASSWORD;
  const email = normalizeTeacherEmail(usesObject ? nameOrData.email : null, usesObject && !temporaryAccess && password !== DEFAULT_TEACHER_PASSWORD);
  if (!name) throw new Error('Informe o nome do professor.');

  const existingName = db.prepare('SELECT id FROM evaluators WHERE lower(trim(name)) = lower(trim(?))').get(name);
  if (existingName) throw new Error('Já existe um professor com esse nome.');
  if (email && db.prepare('SELECT id FROM evaluators WHERE lower(email) = ?').get(email)) {
    throw new Error('Já existe um professor com esse e-mail.');
  }

  const mustChangePassword = temporaryAccess || password === DEFAULT_TEACHER_PASSWORD ? 1 : 0;
  const result = db.prepare(`INSERT INTO evaluators (name, email, password_hash, must_change_password, temporary_access_expires_at)
    VALUES (?, ?, ?, ?, ?)`).run(name, email, hashPassword(password), mustChangePassword, temporaryAccess?.expiresAt ?? null);
  return temporaryAccess ? Number(result.lastInsertRowid) : true;
}

function registerTeacherWithTemporaryAccess(name, email) {
  const access = createTemporaryTeacherPassword(name);
  const teacherId = addTeacher({ name, email }, undefined, access);
  return { teacherId, ...access };
}

function createTemporaryTeacherPassword(name) {
  return {
    name,
    password: crypto.randomBytes(18).toString('base64url'),
    expiresAt: Date.now() + TEMPORARY_ACCESS_MS,
  };
}

function issueTemporaryTeacherAccess(teacherId) {
  return runInTransaction(() => {
    const teacher = db.prepare(`SELECT id, name, must_change_password, deactivated_at, NULLIF(trim(password_hash), '') IS NOT NULL AS has_password
      FROM evaluators WHERE id = ?`).get(teacherId);
    if (!teacher) throw new Error('Professor não encontrado.');
    if (teacher.has_password && !teacher.deactivated_at && !teacher.must_change_password) {
      throw new Error('Use a recuperação de senha para uma conta já ativada.');
    }
    const access = createTemporaryTeacherPassword(teacher.name);
    db.prepare(`UPDATE evaluators
      SET password_hash = ?, must_change_password = 1, temporary_access_expires_at = ?, temporary_access_used_at = NULL, deactivated_at = NULL
      WHERE id = ?`).run(hashPassword(access.password), access.expiresAt, teacher.id);
    revokeTeacherAccessArtifacts(teacher.id);
    return access;
  });
}

function revokeTeacherAccessArtifacts(teacherId) {
  db.prepare('DELETE FROM webauthn_credentials WHERE evaluator_id = ?').run(teacherId);
  db.prepare('DELETE FROM teacher_first_access WHERE evaluator_id = ?').run(teacherId);
  db.prepare("UPDATE teacher_reset_tokens SET used_at = datetime('now') WHERE evaluator_id = ? AND used_at IS NULL").run(teacherId);
}

function deactivateTeacher(teacherId) {
  return runInTransaction(() => {
    const teacher = db.prepare('SELECT id FROM evaluators WHERE id = ?').get(teacherId);
    if (!teacher) throw new Error('Professor não encontrado.');
    db.prepare(`UPDATE evaluators
      SET password_hash = NULL, temporary_access_expires_at = NULL, temporary_access_used_at = NULL, deactivated_at = datetime('now')
      WHERE id = ? AND deactivated_at IS NULL`).run(teacher.id);
    revokeTeacherAccessArtifacts(teacher.id);
  });
}

let dummyPasswordHash = null;

function verifyTeacher(name, password, { consumeTemporaryAccess = false } = {}) {
  const teacher = db.prepare('SELECT id, name, password_hash, must_change_password, temporary_access_expires_at, temporary_access_used_at FROM evaluators WHERE name = ? AND password_hash IS NOT NULL AND deactivated_at IS NULL').get(String(name || '').trim());
  if (!teacher) {
    // Gasta o mesmo tempo de uma verificação real: o tempo de resposta não revela
    // se o nome está cadastrado.
    if (!dummyPasswordHash) dummyPasswordHash = hashPassword('avali-dummy-password');
    verifyPassword(password, dummyPasswordHash);
    return false;
  }
  if (!verifyPassword(password, teacher.password_hash)) return false;
  if (teacher.temporary_access_expires_at) {
    const now = Date.now();
    if (teacher.temporary_access_used_at || teacher.temporary_access_expires_at <= now) return false;
    if (consumeTemporaryAccess) {
      const claimed = db.prepare(`UPDATE evaluators SET temporary_access_used_at = ?
        WHERE id = ? AND password_hash = ? AND deactivated_at IS NULL
          AND temporary_access_expires_at > ? AND temporary_access_used_at IS NULL`)
        .run(now, teacher.id, teacher.password_hash, now);
      if (!claimed.changes) return false;
    }
  }

  let mustChangePassword = Number(teacher.must_change_password) === 1;
  if (!String(teacher.password_hash || '').startsWith(`${PASSWORD_ALGORITHM}$`)) {
    resetTeacherPassword(teacher.id, password);
    mustChangePassword = String(password || '').trim() === DEFAULT_TEACHER_PASSWORD;
  }

  // Quem entra com a senha padrão sempre precisa trocá-la, mesmo em cadastros
  // antigos que ainda não tinham a marcação.
  if (!mustChangePassword && String(password || '').trim() === DEFAULT_TEACHER_PASSWORD) {
    db.prepare('UPDATE evaluators SET must_change_password = 1 WHERE id = ?').run(teacher.id);
    mustChangePassword = true;
  }

  return {
    id: teacher.id,
    name: teacher.name,
    mustChangePassword,
  };
}

function getTeacherById(teacherId) {
  return db.prepare(`SELECT id, name, email, must_change_password, photo_updated_at, temporary_access_expires_at
    FROM evaluators WHERE id = ? AND password_hash IS NOT NULL AND deactivated_at IS NULL`).get(teacherId) || null;
}

function getTeacherByName(name) {
  return db.prepare('SELECT id, name FROM evaluators WHERE name = ? AND password_hash IS NOT NULL AND deactivated_at IS NULL').get(String(name || '').trim()) || null;
}

// Impressão digital da senha atual do professor. Vai dentro do cookie de sessão:
// ao trocar/redefinir a senha, as sessões antigas deixam de valer.
function getTeacherAuthVersion(teacherId) {
  const row = db.prepare('SELECT password_hash FROM evaluators WHERE id = ? AND password_hash IS NOT NULL AND deactivated_at IS NULL').get(teacherId);
  if (!row) return null;
  return crypto.createHash('sha256').update(String(row.password_hash)).digest('hex').slice(0, 24);
}

function getTeacherList() {
  return db.prepare(`SELECT id, name, email, photo_updated_at, must_change_password, deactivated_at,
      NULLIF(trim(password_hash), '') IS NOT NULL AND deactivated_at IS NULL AS active,
      temporary_access_expires_at IS NOT NULL AS has_temporary_access,
      deactivated_at IS NULL AND coalesce(last_seen_at >= ?, 0) AS online
    FROM evaluators ORDER BY deactivated_at IS NOT NULL, name`).all(getActiveEvaluatorCutoffIso());
}

// --- E-mail de recuperação cadastrado pelo próprio professor ---

const EMAIL_PROMPT_SNOOZE_DAYS = 7;

// Pergunta pelo e-mail enquanto não houver um cadastrado, mas respeita o "Agora não":
// só volta a perguntar depois de EMAIL_PROMPT_SNOOZE_DAYS dias.
function shouldPromptTeacherEmail(teacherId) {
  const row = db.prepare('SELECT email, email_prompt_dismissed_at FROM evaluators WHERE id = ? AND password_hash IS NOT NULL').get(teacherId);
  if (!row) return false;
  if (String(row.email || '').trim()) return false;

  const dismissedAt = Date.parse(row.email_prompt_dismissed_at || '');
  if (Number.isFinite(dismissedAt)) {
    return Date.now() - dismissedAt >= EMAIL_PROMPT_SNOOZE_DAYS * 24 * 60 * 60 * 1000;
  }
  return true;
}

function snoozeTeacherEmailPrompt(teacherId) {
  db.prepare('UPDATE evaluators SET email_prompt_dismissed_at = ? WHERE id = ?')
    .run(new Date().toISOString(), teacherId);
}

function setOwnTeacherEmail(teacherId, email) {
  const id = Number.parseInt(teacherId, 10);
  let normalized;
  try {
    normalized = normalizeTeacherEmail(email, true);
  } catch {
    throw new Error('Informe um e-mail válido.');
  }

  const unavailable = 'Esse e-mail não pode ser usado. Tente outro ou fale com a secretaria.';
  if (!getTeacherById(id)) throw new Error('Professor não encontrado.');
  if (db.prepare('SELECT id FROM evaluators WHERE lower(email) = ? AND id != ?').get(normalized, id)) {
    throw new Error(unavailable);
  }

  try {
    db.prepare('UPDATE evaluators SET email = ?, email_prompt_dismissed_at = NULL WHERE id = ?').run(normalized, id);
  } catch {
    throw new Error(unavailable);
  }
  return normalized;
}

// --- Foto de perfil do professor ---

const MAX_TEACHER_PHOTO_BYTES = 64 * 1024;

// Só aceita JPEG íntegro (marcadores de início e fim) e pequeno.
// O navegador já reduz e recodifica a imagem antes de enviar.
function isValidTeacherPhoto(buffer) {
  return Buffer.isBuffer(buffer)
    && buffer.length >= 4
    && buffer.length <= MAX_TEACHER_PHOTO_BYTES
    && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    && buffer[buffer.length - 2] === 0xff && buffer[buffer.length - 1] === 0xd9;
}

function setTeacherPhoto(teacherId, buffer) {
  const id = Number.parseInt(teacherId, 10);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Professor não encontrado.');
  if (!isValidTeacherPhoto(buffer)) {
    throw new Error('Imagem inválida. Use uma foto JPEG de até 64 KB.');
  }

  const updatedAt = new Date().toISOString();
  const result = db.prepare('UPDATE evaluators SET photo = ?, photo_updated_at = ? WHERE id = ? AND password_hash IS NOT NULL')
    .run(buffer, updatedAt, id);
  if (!result.changes) throw new Error('Professor não encontrado.');
  return updatedAt;
}

function clearTeacherPhoto(teacherId) {
  const id = Number.parseInt(teacherId, 10);
  if (!Number.isInteger(id) || id <= 0) return;
  db.prepare('UPDATE evaluators SET photo = NULL, photo_updated_at = NULL WHERE id = ?').run(id);
}

function getTeacherPhoto(teacherId) {
  const row = db.prepare('SELECT photo, photo_updated_at FROM evaluators WHERE id = ?').get(teacherId);
  if (!row || !row.photo) return null;
  return { data: Buffer.from(row.photo), updatedAt: row.photo_updated_at };
}

function getTeacherPhotoVersion(teacherId) {
  const row = db.prepare('SELECT photo_updated_at FROM evaluators WHERE id = ? AND photo IS NOT NULL').get(teacherId);
  return row ? row.photo_updated_at : null;
}

function resetTeacherPassword(teacherId, newPassword) {
  const hash = hashPassword(newPassword);
  const mustChangePassword = String(newPassword || '').trim() === DEFAULT_TEACHER_PASSWORD ? 1 : 0;
  db.prepare(`UPDATE evaluators SET password_hash = ?, must_change_password = ?, temporary_access_expires_at = NULL, temporary_access_used_at = NULL
    WHERE id = ? AND deactivated_at IS NULL`)
    .run(hash, mustChangePassword, teacherId);
}

function changeTeacherPassword(teacherId, newPassword) {
  const id = Number.parseInt(teacherId, 10);
  const password = String(newPassword || '');
  if (!Number.isInteger(id) || id <= 0) throw new Error('Professor não encontrado.');
  if (!password || password.trim() === DEFAULT_TEACHER_PASSWORD) {
    throw new Error('Escolha uma senha diferente da padrão 1532.');
  }
  if (!getTeacherById(id)) {
    throw new Error('Professor não encontrado.');
  }

  const hash = hashPassword(password);
  db.prepare(`UPDATE evaluators SET password_hash = ?, must_change_password = 0, temporary_access_expires_at = NULL, temporary_access_used_at = NULL
    WHERE id = ? AND deactivated_at IS NULL`).run(hash, id);
}

function updateTeacherProfile(teacherId, email, password = '', { emailRequired = true } = {}) {
  const id = Number.parseInt(teacherId, 10);
  const normalizedEmail = normalizeTeacherEmail(email, emailRequired);
  const teacher = getTeacherById(id);
  if (!teacher) throw new Error('Professor não encontrado.');

  const normalizedPassword = String(password || '').trim();
  runInTransaction(() => {
    const duplicate = db.prepare('SELECT id FROM evaluators WHERE lower(email) = ? AND id != ?').get(normalizedEmail, id);
    if (duplicate) throw new Error('Já existe um professor com esse e-mail.');

    if (normalizedPassword) resetTeacherPassword(id, normalizedPassword);
    db.prepare('UPDATE evaluators SET email = ? WHERE id = ?').run(normalizedEmail, id);
  });
  return { id, email: normalizedEmail };
}

function hashAdminResetCode(code) {
  return crypto.createHmac('sha256', String(config.adminCookieValue || config.adminPassword || 'avali-admin-reset'))
    .update(`admin-reset:${String(code)}`)
    .digest('hex');
}

async function requestAdminResetCode(email, mailer = sendResetEmail) {
  const expectedEmail = String(config.adminEmail || '').trim().toLowerCase();
  const requestedEmail = String(email || '').trim().toLowerCase();
  if (!expectedEmail || requestedEmail !== expectedEmail) return { ok: true, sent: false };

  const code = String(crypto.randomInt(0, 100_000)).padStart(5, '0');
  const tokenHash = hashAdminResetCode(code);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  runInTransaction(() => {
    db.prepare(`UPDATE admin_reset_tokens SET used_at = datetime('now') WHERE used_at IS NULL`).run();
    db.prepare(`INSERT INTO admin_reset_tokens (token_hash, expires_at) VALUES (?, ?)`).run(tokenHash, expiresAt);
  });

  try {
    await mailer({ to: expectedEmail, nome: 'Administrador', codigo: code });
  } catch (error) {
    db.prepare(`UPDATE admin_reset_tokens SET used_at = datetime('now') WHERE token_hash = ? AND used_at IS NULL`).run(tokenHash);
    throw error;
  }

  return { ok: true, sent: true };
}

function consumeAdminResetCode(email, code) {
  const expectedEmail = String(config.adminEmail || '').trim().toLowerCase();
  const requestedEmail = String(email || '').trim().toLowerCase();
  const normalizedCode = String(code || '').trim();
  if (!expectedEmail || requestedEmail !== expectedEmail || !/^\d{5}$/.test(normalizedCode)) return { ok: false };

  const tokenHash = hashAdminResetCode(normalizedCode);
  return runInTransaction(() => {
    const row = db.prepare(`SELECT id, expires_at FROM admin_reset_tokens
      WHERE token_hash = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1`).get(tokenHash);
    if (!row || new Date(row.expires_at).getTime() < Date.now()) return { ok: false };

    const consumed = db.prepare(`UPDATE admin_reset_tokens SET used_at = datetime('now')
      WHERE id = ? AND used_at IS NULL`).run(row.id);
    if (consumed.changes !== 1) return { ok: false };

    return {
      ok: true,
      sessionExpiresAt: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
    };
  });
}

const MAX_RESET_ATTEMPTS = 5;

function hashResetToken(pin, evaluatorId) {
  // HMAC com o segredo do servidor + id do professor: o hash de um código de 5 dígitos
  // não pode ser revertido por dicionário sem conhecer o segredo.
  return crypto
    .createHmac('sha256', String(config.adminCookieValue || config.adminPassword || 'avali-reset'))
    .update(`reset:${evaluatorId}:${String(pin)}`)
    .digest('hex');
}

function generateResetPin(teacherId) {
  const teacher = getTeacherById(teacherId);
  if (!teacher) throw new Error('Professor não encontrado.');

  const pin = String(crypto.randomInt(0, 100_000)).padStart(5, '0');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  storeTeacherResetPin(teacher.id, pin, expiresAt);

  return { pin, expiresAt };
}

function storeTeacherResetPin(teacherId, pin, expiresAt) {
  runInTransaction(() => {
    db.prepare(`UPDATE teacher_reset_tokens
      SET used_at = datetime('now')
      WHERE evaluator_id = ? AND used_at IS NULL`).run(teacherId);
    db.prepare(`INSERT INTO teacher_reset_tokens (evaluator_id, token_hash, expires_at)
      VALUES (?, ?, ?)`).run(teacherId, hashResetToken(pin, teacherId), expiresAt);
  });
}

async function requestTeacherResetByEmail(name, email, mailer = sendResetEmail) {
  const normalizedName = String(name || '').trim().slice(0, 200);
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedName || !normalizedEmail) return { ok: true, sent: false };

  const teacher = db.prepare(`SELECT id, name, email FROM evaluators
    WHERE lower(trim(name)) = lower(?)
      AND email IS NOT NULL
      AND lower(trim(email)) = ?
      AND must_change_password = 0
      AND password_hash IS NOT NULL`).get(normalizedName, normalizedEmail);
  if (!teacher) return { ok: true, sent: false };

  const pin = String(crypto.randomInt(0, 100_000)).padStart(5, '0');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  storeTeacherResetPin(teacher.id, pin, expiresAt);

  try {
    await mailer({ to: teacher.email, nome: teacher.name, codigo: pin });
  } catch (error) {
    db.prepare(`UPDATE teacher_reset_tokens SET used_at = datetime('now')
      WHERE evaluator_id = ? AND used_at IS NULL`).run(teacher.id);
    throw error;
  }

  return { ok: true, sent: true };
}

function resetPasswordWithPin(teacherName, pin, newPassword) {
  const teacher = getTeacherByName(teacherName);
  const normalizedPin = String(pin || '').trim();
  if (!teacher || !/^\d{5}$/.test(normalizedPin)) {
    throw new Error('Código inválido ou expirado.');
  }
  if (String(newPassword || '').trim() === DEFAULT_TEACHER_PASSWORD) {
    throw new Error('Escolha uma senha diferente da padrão 1532.');
  }

  const row = db.prepare(`SELECT id, token_hash, expires_at, attempts
    FROM teacher_reset_tokens
    WHERE evaluator_id = ? AND used_at IS NULL
    ORDER BY id DESC LIMIT 1`).get(teacher.id);

  if (!row || new Date(row.expires_at) < new Date() || (row.attempts || 0) >= MAX_RESET_ATTEMPTS) {
    throw new Error('Código inválido ou expirado.');
  }

  const expected = Buffer.from(String(row.token_hash));
  const provided = Buffer.from(hashResetToken(normalizedPin, teacher.id));
  const matches = expected.length === provided.length && crypto.timingSafeEqual(expected, provided);

  if (!matches) {
    // Após MAX_RESET_ATTEMPTS erros o código é invalidado (impede força bruta dos 100 mil códigos).
    const attempts = (row.attempts || 0) + 1;
    db.prepare(`UPDATE teacher_reset_tokens
      SET attempts = ?, used_at = CASE WHEN ? >= ? THEN datetime('now') ELSE used_at END
      WHERE id = ?`).run(attempts, attempts, MAX_RESET_ATTEMPTS, row.id);
    throw new Error('Código inválido ou expirado.');
  }

  runInTransaction(() => {
    const account = getTeacherById(teacher.id);
    if (!account) {
      throw new Error('Código inválido ou expirado.');
    }
    if (Number(account.must_change_password) === 1) {
      throw new Error('Entre com a senha inicial para confirmar seu e-mail e criar uma senha.');
    }
    const consumed = db.prepare(`UPDATE teacher_reset_tokens SET used_at = datetime('now')
      WHERE id = ? AND used_at IS NULL`).run(row.id);
    if (consumed.changes !== 1) throw new Error('Código inválido ou expirado.');
    resetTeacherPassword(teacher.id, newPassword);
  });
}

const FIRST_ACCESS_CODE_MS = FIRST_ACCESS_CODE_MINUTES * 60 * 1000;
const FIRST_ACCESS_VERIFIED_MS = 10 * 60 * 1000;

function firstAccessState(teacherId, binding) {
  return db.prepare(`SELECT evaluator_id, binding, email, token_hash, expires_at, attempts, verified
    FROM teacher_first_access WHERE evaluator_id = ? AND binding = ? AND expires_at > ?`)
    .get(teacherId, binding, Date.now());
}

async function sendFirstAccessCode(teacherId, binding, submittedEmail, mailer = sendResetEmail) {
  const teacher = getTeacherById(teacherId);
  if (!teacher || Number(teacher.must_change_password) !== 1) return { error: 'Entre novamente para continuar.' };
  let email;
  try {
    email = normalizeTeacherEmail(teacher.email || submittedEmail, true);
  } catch (error) {
    return { error: error.message };
  }
  if (db.prepare('SELECT 1 FROM evaluators WHERE lower(email) = ? AND id != ?').get(email, teacherId)) {
    return { error: 'Esse e-mail não pode ser usado. Confira o endereço informado.' };
  }

  const pin = String(crypto.randomInt(0, 100_000)).padStart(5, '0');
  const hash = hashResetToken(`${binding}:${pin}`, teacherId);
  runInTransaction(() => {
    db.prepare('DELETE FROM teacher_first_access WHERE expires_at <= ?').run(Date.now());
    db.prepare(`INSERT INTO teacher_first_access (evaluator_id, binding, email, token_hash, expires_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(evaluator_id, binding) DO UPDATE SET email = excluded.email,
        token_hash = excluded.token_hash, expires_at = excluded.expires_at, attempts = 0, verified = 0`)
      .run(teacherId, binding, email, hash, Date.now() + FIRST_ACCESS_CODE_MS);
  });
  try {
    const delivery = await mailer({ to: email, nome: teacher.name, codigo: pin, firstAccess: true });
    if (delivery?.accepted?.length === 0) throw new Error('Destinatário recusado.');
  } catch {
    db.prepare('DELETE FROM teacher_first_access WHERE evaluator_id = ? AND binding = ? AND token_hash = ?').run(teacherId, binding, hash);
    return { error: 'Não foi possível enviar o código agora. Tente novamente.' };
  }
  return {};
}

function confirmFirstAccessCode(teacherId, binding, code) {
  return runInTransaction(() => {
    const state = firstAccessState(teacherId, binding);
    if (!state || state.verified || state.attempts >= MAX_RESET_ATTEMPTS) return false;
    if (!/^\d{5}$/.test(code) || !crypto.timingSafeEqual(Buffer.from(state.token_hash), Buffer.from(hashResetToken(`${binding}:${code}`, teacherId)))) {
      db.prepare('UPDATE teacher_first_access SET attempts = attempts + 1 WHERE evaluator_id = ? AND binding = ?').run(teacherId, binding);
      return false;
    }
    db.prepare('UPDATE teacher_first_access SET verified = 1, expires_at = ? WHERE evaluator_id = ? AND binding = ?')
      .run(Date.now() + FIRST_ACCESS_VERIFIED_MS, teacherId, binding);
    return true;
  });
}

function canActivateWithoutEmail(teacher) {
  return Boolean(teacher?.temporary_access_expires_at > Date.now() && !teacher.email);
}

function completeFirstAccess(teacherId, binding, newPassword) {
  runInTransaction(() => {
    const teacher = getTeacherById(teacherId);
    if (!teacher || Number(teacher.must_change_password) !== 1 ||
        (teacher.temporary_access_expires_at && teacher.temporary_access_expires_at <= Date.now())) {
      throw new Error('O acesso inicial expirou. Solicite uma nova credencial à Secretaria.');
    }

    if (teacher.temporary_access_expires_at) {
      const { password_hash: hash } = db.prepare('SELECT password_hash FROM evaluators WHERE id = ?').get(teacherId);
      if (verifyPassword(newPassword, hash)) throw new Error('Crie uma senha diferente da credencial temporária.');
    }

    if (!canActivateWithoutEmail(teacher)) {
      const state = firstAccessState(teacherId, binding);
      if (!state?.verified) throw new Error('Confirme seu e-mail novamente para continuar.');
      if (teacher.email && normalizeTeacherEmail(teacher.email) !== state.email) {
        throw new Error('O e-mail do cadastro mudou. Solicite outro código.');
      }
      setOwnTeacherEmail(teacherId, state.email);
    }
    changeTeacherPassword(teacherId, newPassword);
    db.prepare('DELETE FROM teacher_first_access WHERE evaluator_id = ?').run(teacherId);
    db.prepare("UPDATE teacher_reset_tokens SET used_at = datetime('now') WHERE evaluator_id = ? AND used_at IS NULL").run(teacherId);
  });
}

function deleteTeacher(teacherId) {
  const id = Number.parseInt(teacherId, 10);
  runInTransaction(() => {
    if (!db.prepare('SELECT 1 FROM evaluators WHERE id = ?').get(id)) throw new Error('Professor não encontrado.');
    if (db.prepare('SELECT 1 FROM turmas WHERE teacher_id = ? LIMIT 1').get(id)) {
      throw new Error('Transfira as turmas deste professor para outro responsável antes de excluí-lo.');
    }
    if (db.prepare('SELECT 1 FROM scores WHERE evaluator_id = ? LIMIT 1').get(id)) {
      throw new Error('Este professor possui avaliações registradas. Use Desativar acesso para preservar a autoria.');
    }
    db.prepare('DELETE FROM evaluator_session_presence WHERE evaluator_id = ?').run(id);
    revokeTeacherAccessArtifacts(id);
    db.prepare('DELETE FROM teacher_reset_tokens WHERE evaluator_id = ?').run(id);
    db.prepare('DELETE FROM evaluators WHERE id = ?').run(id);
  });
}

// --- Gerenciamento de Turmas ---

function createTurma(name, teacherId, ritmosAvaliados = '') {
  db.prepare('INSERT INTO turmas (name, teacher_id, access_password_hash, ritmos_avaliados) VALUES (?, ?, ?, ?)').run(
    String(name || '').trim().slice(0, 100),
    teacherId,
    null,
    String(ritmosAvaliados || '').trim().slice(0, 200)
  );
}

function getTurmas() {
  return db.prepare(`SELECT t.id, t.name, t.teacher_id, t.total_aulas, t.ritmos_avaliados, e.name as teacher_name
    FROM turmas t LEFT JOIN evaluators e ON t.teacher_id = e.id ORDER BY t.name`).all();
}

function getTurmaById(turmaId) {
  return db.prepare(`SELECT t.id, t.name, t.teacher_id, t.total_aulas, t.ritmos_avaliados, e.name as teacher_name
    FROM turmas t LEFT JOIN evaluators e ON t.teacher_id = e.id WHERE t.id = ?`).get(turmaId);
}

function updateTurmaRitmos(turmaId, ritmosAvaliados) {
  db.prepare('UPDATE turmas SET ritmos_avaliados = ? WHERE id = ?').run(
    String(ritmosAvaliados || '').trim(), 
    turmaId
  );
}

function getCandidatesByTurma(turmaId) {
  // Se turmaId for 0 ou null, retorna todos (para admin)
  if (!turmaId || turmaId === 'all') {
    return db.prepare('SELECT id, name, gender, presence, status, turma_id, aulas_presentes FROM candidates ORDER BY name').all();
  }
  return db.prepare('SELECT id, name, gender, presence, status, turma_id, aulas_presentes FROM candidates WHERE turma_id = ? ORDER BY name').all(turmaId);
}

function assignCandidateToTurma(candidateId, turmaId) {
  db.prepare('UPDATE candidates SET turma_id = ? WHERE id = ?').run(turmaId, candidateId);
}

function replaceTurmaCandidates(turmaId, candidateIds, snapshot) {
  return runInTransaction(() => {
    if (!db.prepare('SELECT 1 FROM turmas WHERE id = ?').get(turmaId)) {
      return 'A turma não está mais disponível.';
    }
    const students = getCandidatesByTurma('all');
    const current = students.filter((student) => student.turma_id === turmaId);
    const membership = current.map(({ id }) => id).sort((a, b) => a - b).join(',');
    if (snapshot !== undefined && snapshot !== membership) {
      return 'Os vínculos desta turma mudaram. Abra a lista novamente antes de salvar.';
    }
    const knownIds = new Set(students.map(({ id }) => id));
    if (candidateIds.some((id) => !knownIds.has(id))) {
      return 'A lista de alunos mudou. Abra a lista novamente antes de salvar.';
    }
    const selected = new Set(candidateIds);
    for (const student of current) {
      if (!selected.has(student.id)) assignCandidateToTurma(student.id, null);
    }
    for (const student of students) {
      if (selected.has(student.id) && student.turma_id !== turmaId) assignCandidateToTurma(student.id, turmaId);
    }
    return null;
  });
}

function getStudentsSimpleByTurma(turmaId) {
  return db.prepare(`SELECT id, name, gender, status
    FROM candidates
    WHERE turma_id = ?
    ORDER BY name COLLATE NOCASE`).all(turmaId);
}

// Modulo pra renomear as turmas, usado no front-end para permitir que o professor altere o nome da turma.
function updateTurmaName(turmaId, newName) {
    const name = String(newName || '').trim();
    if (!name) {
        throw new Error('O nome da turma não pode estar vazio.');
    }
    db.prepare('UPDATE turmas SET name = ? WHERE id = ?').run(name, turmaId);
}

// --- Sessão e Códigos de Acesso ---

function generateUniqueSessionCode() {
  // PIN de 4 dígitos gerado com gerador criptográfico
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const code = String(crypto.randomInt(1000, 10000));
    const active = db.prepare("SELECT id FROM sessions WHERE code = ? AND status = 'active'").get(code);
    if (active) continue;

    // A coluna `code` é UNIQUE em todo o histórico: "aposenta" o código de sessões já
    // encerradas para que ele possa ser reutilizado (senão o sistema esgota os 9 mil PINs).
    db.prepare("UPDATE sessions SET code = code || '#' || id WHERE code = ? AND status != 'active'").run(code);
    return code;
  }
  throw new Error('Não foi possível gerar um PIN livre. Encerre sessões antigas e tente novamente.');
}

function generateSessionCode(turmaId) {
  const code = generateUniqueSessionCode();

  const now = new Date();
  const expiresAt = new Date(now.getTime() + (6 * 60 * 60 * 1000)); // +6 horas

  db.prepare("UPDATE sessions SET status = 'closed', closed_at = ? WHERE turma_id = ? AND status = 'active'")
    .run(now.toISOString(), turmaId);
  db.prepare('INSERT INTO sessions (code, turma_id, status, created_at, session_date, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(code, turmaId, 'active', now.toISOString(), getLocalDateString(now), expiresAt.toISOString());
  return code;
}

function verifySessionCode(code, turmaId = null) {
  const today = getLocalDateString();
  const session = turmaId
    ? db.prepare('SELECT * FROM sessions WHERE code = ? AND turma_id = ? AND status = ? AND session_date = ? AND (expires_at IS NULL OR expires_at > ?)').get(code, turmaId, 'active', today, getNowIsoString())
    : db.prepare('SELECT * FROM sessions WHERE code = ? AND status = ? AND session_date = ? AND (expires_at IS NULL OR expires_at > ?)').get(code, 'active', today, getNowIsoString());
  return session || false;
}

function endCurrentSession() {
  // Encerra a sessão ativa (fecha todas as sessões 'active' na prática, ou usa lógica mais complexa se necessário)
  // Para simplicidade, vamos encerrar todas as sessões ativas
  db.prepare("UPDATE sessions SET status = 'closed', closed_at = ? WHERE status = ?").run(getNowIsoString(), 'active');
  db.prepare('UPDATE evaluators SET last_seen_at = NULL').run();
}

function endSessionByTurma(turmaId, sessionId = null) {
  const now = getNowIsoString();
  return db.prepare(`UPDATE sessions SET status = 'closed', closed_at = ?
    WHERE turma_id = ? AND status = 'active'
      AND (? IS NULL OR (id = ? AND (expires_at IS NULL OR expires_at > ?)))`)
    .run(now, turmaId, sessionId, sessionId, now).changes;
}

function getActiveSessionForTurma(turmaId) {
  return db.prepare("SELECT * FROM sessions WHERE turma_id = ? AND status = 'active' AND session_date = ? ORDER BY id DESC LIMIT 1")
    .get(turmaId, getLocalDateString());
}

// --- Lógica de Avaliação ---

function getOpenEvaluationSessionForTurma(turmaId) {
  const session = getActiveSessionForTurma(turmaId);
  if (session?.expires_at && Date.parse(session.expires_at) <= Date.now()) return null;
  return session;
}

function getCandidatesForEvaluation(turmaId) {
  return getCandidatesByTurma(turmaId);
}

function touchEvaluator(evaluatorId) {
  db.prepare('UPDATE evaluators SET last_seen_at = ? WHERE id = ?').run(getNowIsoString(), evaluatorId);
}

function touchEvaluatorForSession(evaluatorId, turmaId) {
  const session = getOpenEvaluationSessionForTurma(turmaId);
  if (!session) return false;

  const now = getNowIsoString();
  db.prepare('UPDATE evaluators SET last_seen_at = ? WHERE id = ?').run(now, evaluatorId);
  db.prepare(`INSERT INTO evaluator_session_presence
    (session_id, turma_id, evaluator_id, last_seen_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(session_id, evaluator_id) DO UPDATE SET
      turma_id = excluded.turma_id,
      last_seen_at = excluded.last_seen_at`)
    .run(session.id, turmaId, evaluatorId, now);
  return true;
}

function getOrCreateEvaluator(name) {
  let evaluator = db.prepare('SELECT id, name FROM evaluators WHERE name = ?').get(name);
  if (evaluator) {
    touchEvaluator(evaluator.id);
    return evaluator;
  }

  const insert = db.prepare(
    'INSERT INTO evaluators (name, password_hash, last_seen_at) VALUES (?, NULL, ?)'
  ).run(name, getNowIsoString());

  return { id: insert.lastInsertRowid, name };
}

function getActiveEvaluatorCutoffIso() {
  return new Date(
    Date.now() - (config.evaluatorOnlineWindowMinutes * 60 * 1000)
  ).toISOString();
}

function getGlobalActiveEvaluators(cutoffIso) {
  return db.prepare(
    'SELECT id, name, last_seen_at FROM evaluators WHERE last_seen_at IS NOT NULL AND last_seen_at >= ? ORDER BY name'
  ).all(cutoffIso);
}

function getGlobalActiveEvaluatorsForTurma(turmaId, cutoffIso) {
  return db.prepare(`SELECT DISTINCT e.id, e.name, e.last_seen_at
    FROM evaluators e
    INNER JOIN scores s ON s.evaluator_id = e.id
    INNER JOIN candidates c ON c.id = s.candidate_id
    WHERE c.turma_id = ?
      AND e.last_seen_at IS NOT NULL
      AND e.last_seen_at >= ?
    ORDER BY e.name`).all(turmaId, cutoffIso);
}

function getActiveEvaluators(turmaId = null) {
  const cutoffIso = getActiveEvaluatorCutoffIso();

  if (turmaId) {
    const session = getActiveSessionForTurma(turmaId);
    if (!session) return [];

    const scoped = db.prepare(`SELECT e.id, e.name, p.last_seen_at
      FROM evaluator_session_presence p
      INNER JOIN evaluators e ON e.id = p.evaluator_id
      WHERE p.session_id = ?
        AND p.turma_id = ?
        AND p.last_seen_at >= ?
      ORDER BY e.name`).all(session.id, turmaId, cutoffIso);

    if (scoped.length > 0) return scoped;

    const legacyByTurma = getGlobalActiveEvaluatorsForTurma(turmaId, cutoffIso);
    return legacyByTurma.length > 0
      ? legacyByTurma
      : getGlobalActiveEvaluators(cutoffIso);
  }

  const activeSessions = getActiveSessions();
  if (activeSessions.length === 0) return [];

  const sessionIds = activeSessions.map(session => session.id);
  const placeholders = sessionIds.map(() => '?').join(', ');
  const scoped = db.prepare(`SELECT DISTINCT e.id, e.name, p.last_seen_at
    FROM evaluator_session_presence p
    INNER JOIN evaluators e ON e.id = p.evaluator_id
    WHERE p.session_id IN (${placeholders})
      AND p.last_seen_at >= ?
    ORDER BY e.name`).all(...sessionIds, cutoffIso);

  return scoped.length > 0
    ? scoped
    : getGlobalActiveEvaluators(cutoffIso);
}

function getActiveEvaluatorStatus(turmaId = null) {
  const activeEvaluators = getActiveEvaluators(turmaId);
  return {
    activeCount: activeEvaluators.length,
    activeNames: activeEvaluators.map((evaluator) => evaluator.name),
    activeEvaluators,
    timeoutMinutes: config.evaluatorOnlineWindowMinutes,
  };
}

function saveScores(evaluatorId, formBody, turmaId = null) {
  const candidates = turmaId
    ? db.prepare('SELECT id, gender FROM candidates WHERE turma_id = ? ORDER BY name').all(turmaId)
    : db.prepare('SELECT id, gender FROM candidates ORDER BY name').all();
  
  const upsert = db.prepare(
    'INSERT OR REPLACE INTO scores (evaluator_id, candidate_id, criterion, score) VALUES (?, ?, ?, ?)'
  );
  const remove = db.prepare(
    'DELETE FROM scores WHERE evaluator_id = ? AND candidate_id = ? AND criterion = ?'
  );

  runInTransaction(() => {
    touchEvaluator(evaluatorId);
    candidates.forEach((candidate) => {
      const criteria = getCriteriaFor(candidate.gender);
      criteria.forEach((criterion) => {
        const key = `${candidate.id}_${criterion}`;
        if (formBody[key] === undefined) return;

        const score = String(formBody[key]).trim().toUpperCase();
        // Campo vazio (ou X legado) anula uma nota anterior deste avaliador.
        if (!score || score === 'X') {
          remove.run(evaluatorId, candidate.id, criterion);
          return;
        }

        if (isValidScore(score)) {
          upsert.run(evaluatorId, candidate.id, criterion, score);
        }
      });
    });
  });
}

function isValidScore(score) {
  if (!SCORE_PATTERN.test(String(score))) return false;
  const value = Number.parseInt(score, 10);
  return value >= 1 && value <= 10;
}

function getNowIsoString() {
  return new Date().toISOString();
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Busca as notas de um avaliador específico
function getEvaluatorScores(evaluatorId, turmaId = null) {
  if (!evaluatorId) return {};

  // Garante que é um número inteiro
  const id = Number.parseInt(evaluatorId, 10);

  const rows = turmaId
    ? db.prepare(`SELECT s.candidate_id, s.criterion, s.score
      FROM scores s
      INNER JOIN candidates c ON c.id = s.candidate_id
      WHERE s.evaluator_id = ? AND c.turma_id = ?`).all(id, turmaId)
    : db.prepare(
      'SELECT candidate_id, criterion, score FROM scores WHERE evaluator_id = ?'
    ).all(id);

  const scoresMap = {};
  rows.forEach(row => {
    if (row.score === 'X') return;
    if (!scoresMap[row.candidate_id]) {
      scoresMap[row.candidate_id] = {};
    }
    scoresMap[row.candidate_id][row.criterion] = row.score;
  });

  return scoresMap;
}

// --- Admin & CRUD Candidatos ---

function createCandidate(payload) {
  db.prepare('INSERT INTO candidates (name, gender, presence, status, turma_id) VALUES (?, ?, ?, ?, ?)').run(
    String(payload.name || '').trim().slice(0, 120),
    normalizeGender(payload.gender),
    String(payload.presence || '0%').trim().slice(0, 10),
    normalizeStatus(payload.status),
    payload.turma_id || null
  );
}

function previewCandidatesBulk({ turmaId, gender, status, names = [] }) {
  const id = Number(turmaId);
  const turma = Number.isSafeInteger(id) && id > 0
    ? db.prepare('SELECT id, name FROM turmas WHERE id = ?').get(id)
    : null;
  if (!turma) throw new Error('Selecione uma turma válida.');

  const normalizedGender = gender === 'male' ? 'male' : 'female';
  const normalizedStatus = status === 'Auxiliar' ? 'Auxiliar' : 'Bolsista';
  const list = (Array.isArray(names) ? names : String(names ?? '').split(/\r\n?|\n/))
    .filter(name => typeof name === 'string')
    .map(name => name.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  if (!list.length) throw new Error('Informe ao menos um nome.');
  if (list.length > 500) throw new Error('Informe até 500 nomes por lote.');

  const nameKey = name => cleanText(name)
    .normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  const existingNames = new Set(getCandidatesByTurma(id).map(({ name }) => nameKey(name)));
  const seenNames = new Set();
  const rows = list.map(raw => {
    const prefix = raw.match(/^([mf]) (.+)$/i);
    const name = cleanText(prefix ? prefix[2] : raw, 120);
    const candidateGender = prefix ? (prefix[1].toLowerCase() === 'm' ? 'male' : 'female') : normalizedGender;
    const key = nameKey(name);
    let reason = null;
    if (!name) reason = 'Nome inválido';
    else if (existingNames.has(key)) reason = 'Possível duplicidade na turma';
    else if (seenNames.has(key)) reason = 'Nome repetido na lista';
    seenNames.add(key);
    return { name, gender: candidateGender, reason };
  });
  const preview = { turmaId: id, turmaName: turma.name, status: normalizedStatus, rows };
  return { ...preview, revision: crypto.createHash('sha256').update(JSON.stringify(preview)).digest('hex') };
}

function addCandidatesBulk({ revision, ...inputs }) {
  return runInTransaction(() => {
    const preview = previewCandidatesBulk(inputs);
    if (revision !== undefined && revision !== preview.revision) return { preview };

    const insert = db.prepare(`
      INSERT INTO candidates (name, gender, presence, status, turma_id)
      VALUES (?, ?, '0%', ?, ?)
    `);
    const skipped = [];
    let created = 0;
    for (const { name, gender, reason } of preview.rows) {
      if (reason) {
        skipped.push({ name, reason });
        continue;
      }
      insert.run(name, gender, preview.status, preview.turmaId);
      created++;
    }
    return { created, skipped };
  });
}

function updateCandidate(payload) {
  db.prepare('UPDATE candidates SET name = ?, gender = ?, presence = ?, status = ?, turma_id = ? WHERE id = ?').run(
    String(payload.name || '').trim(),
    normalizeGender(payload.gender),
    String(payload.presence || '').trim(),
    String(payload.status || 'Bolsista').trim(),
    payload.turma_id || null,
    Number.parseInt(payload.id, 10)
  );
}

function updateCandidateStatus(candidateId, status) {
  const allowedStatuses = new Set(['Bolsista', 'Auxiliar']);
  if (!allowedStatuses.has(status)) {
    throw new Error('Status de aluno inválido.');
  }

  db.prepare('UPDATE candidates SET status = ? WHERE id = ?').run(
    status,
    Number.parseInt(candidateId, 10)
  );
}

function deleteCandidate(candidateId, { onlyUnassigned = false } = {}) {
  const id = Number.parseInt(candidateId, 10);
  return runInTransaction(() => {
    const candidate = db.prepare(`SELECT c.name, t.id AS turmaId FROM candidates c
      LEFT JOIN turmas t ON t.id = c.turma_id WHERE c.id = ?`).get(id);
    if (!candidate) throw new Error('Aluno não encontrado. Atualize a lista.');
    if (onlyUnassigned && candidate.turmaId != null) {
      throw new Error('Este aluno já está vinculado a uma turma. Atualize a lista.');
    }
    // Remove notas fixas do candidato (candidate_fixed_scores tem FOREIGN KEY em candidate_id)
    db.prepare('DELETE FROM candidate_fixed_scores WHERE candidate_id = ?').run(id);
    // Remove as notas do candidato
    db.prepare('DELETE FROM scores WHERE candidate_id = ?').run(id);
    db.prepare('UPDATE evaluation_snapshots SET candidate_id = NULL WHERE candidate_id = ?').run(id);
    // Remove o candidato
    db.prepare('DELETE FROM candidates WHERE id = ?').run(id);
    return { deleted: true, name: candidate.name };
  });
}

function removeCandidateFromTurma(candidateId, turmaId) {
  const id = Number.parseInt(candidateId, 10);
  const turma = Number.parseInt(turmaId, 10);
  const candidate = db.prepare('SELECT id, name FROM candidates WHERE id = ? AND turma_id = ?').get(id, turma);
  if (!candidate) throw new Error('Aluno não encontrado nesta turma.');
  db.prepare('UPDATE candidates SET turma_id = NULL WHERE id = ? AND turma_id = ?').run(id, turma);
  return candidate;
}

function deleteTurma(turmaId) {
  const id = Number.parseInt(turmaId, 10);
  runInTransaction(() => {
    // Remove todos os alunos vinculados a esta turma
    db.prepare('UPDATE candidates SET turma_id = NULL WHERE turma_id = ?').run(id);
    // Remove registros de presença de avaliadores ligados às sessões desta turma
    // (evaluator_session_presence tem FOREIGN KEY em turma_id)
    db.prepare('DELETE FROM evaluator_session_presence WHERE turma_id = ?').run(id);
    // Preserva o histórico oficial, apenas desvinculando da turma e da sessão que serão removidas
    // (o título do evento já guarda o nome da turma no momento do fechamento,
    // e evaluation_events tem FOREIGN KEY tanto em turma_id quanto em session_id)
    db.prepare('UPDATE evaluation_events SET turma_id = NULL, session_id = NULL WHERE turma_id = ?').run(id);
    // Remove as sessões desta turma (também tem FOREIGN KEY em turma_id)
    db.prepare('DELETE FROM sessions WHERE turma_id = ?').run(id);
    // Remove a turma
    db.prepare('DELETE FROM turmas WHERE id = ?').run(id);
  });
}

// --- Presença / Aulas ---

/**
 * Salva, em uma única operação, o total de aulas do período de uma turma
 * e a quantidade de aulas que cada aluno compareceu.
 * formBody esperado: { total_aulas: '100', aulas_<candidateId>: '80', ... }
 */
function setAttendanceForTurma(turmaId, formBody = {}) {
  const id = Number.parseInt(turmaId, 10);
  const total = Math.max(0, Number.parseInt(formBody.total_aulas, 10) || 0);
  const candidates = getCandidatesByTurma(id);

  runInTransaction(() => {
    db.prepare('UPDATE turmas SET total_aulas = ? WHERE id = ?').run(total, id);

    const update = db.prepare('UPDATE candidates SET aulas_presentes = ? WHERE id = ?');
    candidates.forEach((candidate) => {
      const key = `aulas_${candidate.id}`;
      if (!Object.prototype.hasOwnProperty.call(formBody, key)) return;

      const raw = String(formBody[key] ?? '').trim();
      let value = raw === '' ? 0 : Number.parseInt(raw, 10);
      if (Number.isNaN(value) || value < 0) {
        throw new Error(`Quantidade de aulas presentes inválida para ${candidate.name}.`);
      }
      if (value > total) value = total;
      update.run(value, candidate.id);
    });
  });
}

function getAttendanceSummary(turmaId) {
  const candidates = getCandidatesByTurma(turmaId);
  const turmaCache = new Map();

  return candidates.reduce((map, candidate) => {
    if (!candidate.turma_id) {
      map[candidate.id] = calculateCandidatePresence(candidate, 0);
      return map;
    }

    if (!turmaCache.has(candidate.turma_id)) {
      turmaCache.set(candidate.turma_id, getTurmaById(candidate.turma_id));
    }
    const turma = turmaCache.get(candidate.turma_id);
    map[candidate.id] = calculateCandidatePresence(candidate, turma ? turma.total_aulas : 0);
    return map;
  }, {});
}

function calculateCandidatePresence(candidate, totalAulas = 0) {
  const total = Number(totalAulas) || 0;

  if (!candidate.turma_id || total <= 0) {
    const fallback = parsePresence(candidate.presence);
    return {
      percentage: fallback,
      label: candidate.presence || `${fallback}%`,
      present: 0,
      absent: 0,
      total: 0,
      source: 'manual',
    };
  }

  return calculateAttendance(Number(candidate.aulas_presentes) || 0, total);
}

// --- Relatórios e Resultados ---

/**
 * Gera o relatório de resultados consolidado
 * @param {number|null} turmaId - ID da turma para filtrar (null = todos)
 * @param {object} options - Inclui as notas originais para a planilha recalculável.
 * @returns {object} { results, numEvaluators, activeEvaluators }
 */
function getResultsReport(turmaId = null, { includeExportScores = false } = {}) {
  const turma = getReportTurma(turmaId);
  const activeEvaluators = getActiveEvaluators(turmaId);
  const evaluatorIds = activeEvaluators.map(e => e.id);
  const numEvaluators = evaluatorIds.length;

  if (numEvaluators === 0) {
    return { 
      results: [], 
      numEvaluators: 0, 
      activeEvaluators: [],
      turma,
    };
  }

  // Filtra candidatos pela turma se especificado
  const candidates = turmaId 
    ? getCandidatesByTurma(turmaId) 
    : getCandidatesByTurma('all');

  const results = candidates.map(candidate => calculateCandidateResult(candidate, activeEvaluators, includeExportScores));

  return {
    results,
    numEvaluators,
    activeEvaluators: activeEvaluators.map(e => e.name),
    ...(includeExportScores ? { exportEvaluators: activeEvaluators.map(({ id, name }) => ({ id, name })) } : {}),
    turma,
  };
}

function getReportTurma(turmaId) {
  if (!turmaId) return null;
  const turma = getTurmas().find(row => String(row.id) === String(turmaId));
  return turma ? { id: turma.id, name: turma.name, teacher_name: turma.teacher_name, ritmos_avaliados: turma.ritmos_avaliados } : null;
}

// Define a progressão de patentes
function getNextStatus(currentStatus) {
  const hierarchy = ['Bolsista', 'Auxiliar', 'Assistente', 'Monitor', 'Professor'];
  const normalized = String(currentStatus || '').trim().toLowerCase();

  const currentIndex = hierarchy.findIndex(h => h.toLowerCase() === normalized);

  // Se o status atual não estiver na lista ou já for o nível máximo, mantém o atual
  if (currentIndex === -1 || currentIndex === hierarchy.length - 1) {
    return currentStatus;
  }

  return hierarchy[currentIndex + 1];
}

function promoteApprovedCandidates(results, idByName) {
  const updateStatus = db.prepare('UPDATE candidates SET status = ? WHERE id = ?');

  results.forEach(result => {
    if (!result || result.status !== 'Aprovado') return;

    const candidateId = idByName.get(result.name);
    if (!candidateId || !result.final_status) return;

    updateStatus.run(result.final_status, candidateId);
  });
}

/**
 * Calcula o resultado individual de um candidato
 */
function calculateCandidateResult(candidate, activeEvaluators, includeExportScores) {
  const evaluatorIds = activeEvaluators.map(e => e.id);
  const numEvaluators = evaluatorIds.length;
  const turma = candidate.turma_id ? getTurmaById(candidate.turma_id) : null;
  const presenceSummary = calculateCandidatePresence(candidate, turma ? turma.total_aulas : 0);
  const presenceValue = presenceSummary.percentage;
  const evaluatorCriteria = getCriteriaFor(candidate.gender);

  // Reprovação automática por presença
  if (!isPresenceEligible(presenceValue)) {
    const result = buildReprovedResult({ ...candidate, presence: presenceSummary.label }, numEvaluators, 'Presença insuficiente', presenceSummary);
    if (includeExportScores) {
      result.individual_evaluations = Object.fromEntries(activeEvaluators.map(({ id, name }) => [
        id,
        { name, enteredScores: scoresForCriteria(getScoresForEvaluatorCandidate(id, candidate.id), evaluatorCriteria) },
      ]));
    }
    return result;
  }

  // Calcula médias globais
  const averages = calculateAverages(candidate.id, evaluatorIds);
  
  // Critérios específicos por gênero
  const peso2Criterion = candidate.gender === 'male' ? maleCriteria : femaleCriteria;
  
  // Nota final global
  const finalNote = calculateFinalNote(averages, peso2Criterion, presenceValue);
  
  // Aprovações individuais e avaliações individuais
  let approvedCount = 0;
  let pendingCount = 0;
  let receivedSheets = 0;
  const individual_evaluations = {};

  for (const evaluator of activeEvaluators) {
    const indResult = getIndividualEvaluatorResult(evaluator.id, candidate.id, evaluatorCriteria, peso2Criterion, averages, presenceValue);
    if (Object.keys(indResult.enteredScores).length > 0) receivedSheets++;
    
    individual_evaluations[evaluator.id] = {
      name: evaluator.name,
      finalNote: indResult.finalNote,
      isApproved: indResult.isApproved,
      scores: indResult.scores,
      ...(includeExportScores ? { enteredScores: indResult.enteredScores } : {}),
    };

    if (indResult.isApproved === null) {
      pendingCount++;
    } else if (indResult.isApproved) {
      approvedCount++;
    }
  }

  const reprovedCount = numEvaluators - approvedCount - pendingCount;
  
  // Status final
  const status = determineResultStatus(finalNote, approvedCount, numEvaluators);

  return {
    name: candidate.name,
    presence: presenceSummary.label,
    presence_source: presenceSummary.source,
    attendance: presenceSummary,
    averages,
    final_note: finalNote,
    approved: approvedCount,
    reproved: reprovedCount,
    pending: pendingCount,
    received_sheets: receivedSheets,
    status,
    current_rank: candidate.status,
    final_status: status === 'Aprovado' ? getNextStatus(candidate.status) : candidate.status,
    individual_evaluations,
  };
}

function scoresForCriteria(scores, criteria) {
  return Object.fromEntries(Object.entries(scores).filter(([criterion]) => criteria.includes(criterion)));
}

/**
 * Calcula as médias de todas as critérios para um candidato
 */
function calculateAverages(candidateId, evaluatorIds) {
  const criteria = getCriteriaFor(getCandidateGender(candidateId));
  const averages = {};

  criteria.forEach(criterion => {
    const scores = getScoresForCriterion(candidateId, criterion, evaluatorIds);
    const criterionAverage = average(scores);
    // Com arredondamento (padrão atual, 1 casa decimal):
    averages[criterion] = scores.length > 0 ? roundOneDecimal(criterionAverage) : '-';
    // Sem arredondamento (mantém mais casas):
    // averages[criterion] = scores.length > 0 ? criterionAverage : '-';
  });

  return averages;
}

/**
 * Calcula a aprovação e as notas de um avaliador individualmente
 */
function getIndividualEvaluatorResult(evaluatorId, candidateId, criteria, peso2Criterion, averages, presencePercentage) {
  const enteredScores = scoresForCriteria(getScoresForEvaluatorCandidate(evaluatorId, candidateId), criteria);
  const hasTechnicalScore = Object.keys(enteredScores).some(criterion => !optionalCriteria.includes(criterion));
  if (!hasTechnicalScore) {
    return { isApproved: null, finalNote: null, scores: enteredScores, enteredScores };
  }

  const scores = { ...enteredScores };
  for (const criterion of optionalCriteria) {
    scores[criterion] ??= numericValue(averages[criterion]);
  }
  const finalNote = calculateFinalNote(scores, peso2Criterion, presencePercentage);
  return {
    isApproved: finalNote >= 7,
    finalNote,
    scores,
    enteredScores,
  };
}

// --- Funções Auxiliares ---

function buildReprovedResult(candidate, numEvaluators, reason = 'Reprovado', presenceSummary = null) {
  return {
    name: candidate.name,
    presence: candidate.presence,
    presence_source: presenceSummary ? presenceSummary.source : 'manual',
    attendance: presenceSummary,
    averages: {},
    final_note: 0,
    approved: 0,
    reproved: numEvaluators,
    pending: 0,
    status: reason,
    current_rank: candidate.status,
    final_status: candidate.status,
    individual_evaluations: {},
  };
}

// --- Histórico oficial ---

function closeEvaluationEvent(turmaId, closedBy = 'admin') {
  const session = getActiveSessionForTurma(turmaId);
  if (!session) {
    throw new Error('Não existe sessão ativa hoje para esta turma.');
  }

  const report = getResultsReport(turmaId, { includeExportScores: true });
  if (report.numEvaluators === 0) {
    throw new Error('Não há avaliadores online para fechar esta avaliação.');
  }

  const turma = getTurmaById(turmaId);
  const title = `Avaliação - ${turma ? turma.name : `Turma ${turmaId}`} - ${getLocalDateString()}`;

  return runInTransaction(() => {
    const event = db.prepare(`INSERT INTO evaluation_events
      (turma_id, session_id, title, closed_at, closed_by, num_evaluators, evaluator_names)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
        turmaId,
        session.id,
        title,
        getNowIsoString(),
        closedBy,
        report.numEvaluators,
        JSON.stringify(report.activeEvaluators)
      );

    const eventId = event.lastInsertRowid;
    const insertSnapshot = db.prepare(`INSERT INTO evaluation_snapshots
      (event_id, candidate_id, candidate_name, payload) VALUES (?, ?, ?, ?)`);
    const candidates = getCandidatesByTurma(turmaId);
    const idByName = new Map(candidates.map(candidate => [candidate.name, candidate.id]));

    report.results.forEach(result => {
      insertSnapshot.run(eventId, idByName.get(result.name) || null, result.name, JSON.stringify(result));
    });

    promoteApprovedCandidates(report.results, idByName);

    db.prepare("UPDATE sessions SET status = 'closed', closed_at = ? WHERE id = ?").run(getNowIsoString(), session.id);
    db.prepare('UPDATE evaluators SET last_seen_at = NULL').run();

    return eventId;
  });
}

function getEvaluationHistory() {
  return db.prepare(`SELECT ev.*, t.name AS turma_name
    FROM evaluation_events ev
    LEFT JOIN turmas t ON t.id = ev.turma_id
    ORDER BY ev.closed_at DESC`).all().map(row => ({
      ...row,
      evaluator_names: safeJsonParse(row.evaluator_names, []),
    }));
}

function getEvaluationHistoryReport(eventId) {
  const event = db.prepare(`SELECT ev.*, t.name AS turma_name, e.name AS teacher_name, t.ritmos_avaliados
    FROM evaluation_events ev
    LEFT JOIN turmas t ON t.id = ev.turma_id
    LEFT JOIN evaluators e ON e.id = t.teacher_id
    WHERE ev.id = ?`).get(eventId);
  if (!event) return null;

  const snapshots = db.prepare('SELECT payload FROM evaluation_snapshots WHERE event_id = ? ORDER BY candidate_name').all(eventId);
  return {
    event: {
      ...event,
      evaluator_names: safeJsonParse(event.evaluator_names, []),
    },
    turma: {
      id: event.turma_id,
      name: event.turma_name,
      teacher_name: event.teacher_name,
      ritmos_avaliados: event.ritmos_avaliados
    },
    results: snapshots.map(row => safeJsonParse(row.payload, {})),
    numEvaluators: event.num_evaluators,
    activeEvaluators: safeJsonParse(event.evaluator_names, []),
  };
}

function deleteEvaluationHistoryEvent(eventId) {
  const id = Number.parseInt(eventId, 10);
  runInTransaction(() => {
    // Remove os snapshots de notas deste evento (evaluation_snapshots tem FOREIGN KEY em event_id)
    db.prepare('DELETE FROM evaluation_snapshots WHERE event_id = ?').run(id);
    // Remove o evento do histórico
    db.prepare('DELETE FROM evaluation_events WHERE id = ?').run(id);
  });
}

/**
 * Fecha o semestre (ou reinicia dados) para turmas especificadas.
 * @param {Array<number>} turmaIds
 * @param {string} closedBy
 * @param {object} options - { preserveSnapshots: boolean }
 * @returns {object} resumo { successes: [], errors: [{turmaId, error}] }
 */
function closeSemesterForTurmas(turmaIds = [], closedBy = 'admin', options = { preserveSnapshots: true }) {
  if (!Array.isArray(turmaIds)) turmaIds = [turmaIds];

  const summary = { successes: [], errors: [] };

  turmaIds.forEach(tid => {
    try {
      // 1) Fecha a avaliação oficial (gera evento + snapshots)
      // closeEvaluationEvent já valida sessão ativa e avaliadores
      try {
        closeEvaluationEvent(tid, closedBy);
      } catch (e) {
        // Se não houver sessão ativa ou avaliadores, registramos o erro e continuamos
        throw e;
      }

      // 2) Encerra sessão ativa da turma
      endSessionByTurma(tid);

      // 3) Se preservamos snapshots, removemos apenas reuniões e presenças para reiniciar o semestre
      //    Os registros históricos (evaluation_events / evaluation_snapshots) já foram gravados.
      //    Ajustamos também o campo `presence` dos candidatos para '0%'.
      runInTransaction(() => {
        // Zera total de aulas e presença dos alunos desta turma
        db.prepare('UPDATE turmas SET total_aulas = 0 WHERE id = ?').run(tid);
        db.prepare('UPDATE candidates SET aulas_presentes = 0 WHERE turma_id = ?').run(tid);

        // Remove notas (scores) dos candidatos desta turma para reinício
        db.prepare('DELETE FROM scores WHERE candidate_id IN (SELECT id FROM candidates WHERE turma_id = ?)').run(tid);
        db.prepare('DELETE FROM candidate_fixed_scores WHERE candidate_id IN (SELECT id FROM candidates WHERE turma_id = ?)').run(tid);

        // Zera presença manual (fallback) dos candidatos desta turma para reinício
        db.prepare("UPDATE candidates SET presence = '0%' WHERE turma_id = ?").run(tid);
      });

      summary.successes.push(tid);
    } catch (error) {
      summary.errors.push({ turmaId: tid, error: String(error && error.message ? error.message : error) });
    }
  });

  return summary;
}

/**
 * Reabre o semestre/cria nova sessão para a turma se já houver evento histórico.
 * Não restaura reuniões apagadas; cria uma nova sessão ativa para que avaliações possam recomeçar.
 * @param {number} turmaId
 * @param {string} reopenedBy
 * @returns {string} novo código de sessão
 */
function reopenSemesterForTurma(turmaId, reopenedBy = 'admin') {
  const lastEvent = db.prepare('SELECT id FROM evaluation_events WHERE turma_id = ? ORDER BY closed_at DESC LIMIT 1').get(turmaId);
  if (!lastEvent) {
    throw new Error('Não há eventos fechados para esta turma.');
  }

  // Gera uma nova sessão ativa para a turma
  const code = generateSessionCode(turmaId);
  return code;
}

function getActiveSessions() {
  const now = new Date().toISOString();
  return db.prepare(`SELECT s.*, t.name as turma_name 
    FROM sessions s 
    JOIN turmas t ON t.id = s.turma_id 
    WHERE s.status = 'active' AND (s.expires_at IS NULL OR s.expires_at > ?)
    ORDER BY s.created_at DESC`).all(now);
}

function getActiveSessionCodeForTurma(turmaId) {
  const now = new Date().toISOString();
  return db.prepare(`SELECT code, turma_id, expires_at, t.name as turma_name 
    FROM sessions s 
    JOIN turmas t ON t.id = s.turma_id 
    WHERE s.turma_id = ? AND s.status = 'active' AND (s.expires_at IS NULL OR s.expires_at > ?)
    ORDER BY s.id DESC LIMIT 1`).get(turmaId, now);
}

function getSemesterPreflight() {
  return getActiveSessions().map((session) => {
    const turmaId = session.turma_id;
    const currentSession = getActiveSessionForTurma(turmaId);
    const canReviewResults = currentSession?.id === session.id;
    const report = canReviewResults ? getResultsReport(turmaId) : null;
    const eligible = report?.numEvaluators > 0;
    const scoredResults = eligible ? report.results.filter(result => result.status !== 'Presença insuficiente') : [];
    const pending = eligible ? scoredResults.reduce((sum, result) => sum + result.pending, 0) : null;

    return {
      sessionId: session.id,
      turmaId,
      turmaName: session.turma_name,
      presenceRecords: getCandidatesByTurma(turmaId).length,
      evaluators: report?.numEvaluators ?? 0,
      results: eligible ? report.results.length : null,
      completed: eligible ? scoredResults.length * report.numEvaluators - pending : null,
      pending,
      blockedReason: !canReviewResults ? 'Sessão fora da data de fechamento.' : !eligible ? 'Sem avaliadores online.' : null,
    };
  });
}

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function getScoresForCriterion(candidateId, criterion, evaluatorIds) {
  const rows = selectScoresForActiveEvaluators(
    "SELECT score FROM scores WHERE candidate_id = ? AND criterion = ? AND score != 'X'",
    [candidateId, criterion],
    evaluatorIds
  );
  
  return rows
    .map(row => row.score)
    .filter(isValidScore)
    .map(Number);
}

function getScoresForEvaluatorCandidate(evaluatorId, candidateId) {
  const rows = db.prepare(
    "SELECT criterion, score FROM scores WHERE evaluator_id = ? AND candidate_id = ? AND score != 'X'"
  ).all(evaluatorId, candidateId);

  const scores = {};
  rows.forEach(row => {
    if (isValidScore(row.score)) {
      scores[row.criterion] = Number.parseInt(row.score, 10);
    }
  });

  return scores;
}

function getCandidateGender(candidateId) {
  const candidate = db.prepare('SELECT gender FROM candidates WHERE id = ?').get(candidateId);
  return candidate ? candidate.gender : 'male';
}

function getCandidateGenderById(candidateId) {
  return getCandidateGender(candidateId);
}

const CANDIDATE_STATUSES = ['Bolsista', 'Auxiliar', 'Assistente', 'Monitor', 'Professor'];

function normalizeStatus(status) {
  const normalized = String(status || '').trim().toLowerCase();
  return CANDIDATE_STATUSES.find((item) => item.toLowerCase() === normalized) || 'Bolsista';
}

function normalizeGender(gender) {
  return gender === 'female' ? 'female' : 'male';
}

function selectScoresForActiveEvaluators(baseSql, params, activeEvaluatorIds) {
  if (activeEvaluatorIds.length === 0) return [];
  const placeholders = activeEvaluatorIds.map(() => '?').join(', ');
  const statement = db.prepare(`${baseSql} AND evaluator_id IN (${placeholders})`);
  return statement.all(...params, ...activeEvaluatorIds);
}

module.exports = {
  // Autenticação
  DEFAULT_TEACHER_PASSWORD,
  addTeacher,
  registerTeacherWithTemporaryAccess,
  issueTemporaryTeacherAccess,
  deactivateTeacher,
  canActivateWithoutEmail,
  verifyTeacher,
  getTeacherById,
  getTeacherByName,
  getTeacherList,
  getTeacherAuthVersion,
  setTeacherPhoto,
  clearTeacherPhoto,
  getTeacherPhoto,
  getTeacherPhotoVersion,
  shouldPromptTeacherEmail,
  snoozeTeacherEmailPrompt,
  setOwnTeacherEmail,
  resetTeacherPassword,
  changeTeacherPassword,
  updateTeacherProfile,
  requestAdminResetCode,
  consumeAdminResetCode,
  generateResetPin,
  requestTeacherResetByEmail,
  resetPasswordWithPin,
  firstAccessState,
  sendFirstAccessCode,
  confirmFirstAccessCode,
  completeFirstAccess,
  deleteTeacher,
  
  // Turmas
  createTurma,
  updateTurmaName,
  getTurmas,
  getTurmaById,
  updateTurmaRitmos,
  getCandidatesByTurma,
  assignCandidateToTurma,
  replaceTurmaCandidates,
  getStudentsSimpleByTurma,
  deleteTurma,
  
  // Sessão
  generateSessionCode,
  verifySessionCode,
  endCurrentSession,
  endSessionByTurma,
  getActiveSessionForTurma,
  getOpenEvaluationSessionForTurma,
  
  // Presença
  setAttendanceForTurma,
  getAttendanceSummary,
  
  // Avaliação
  initDb,
  getCandidates: getCandidatesByTurma,
  getOrCreateEvaluator,
  touchEvaluatorForSession,
  saveScores,
  getEvaluatorScores,
  getActiveEvaluatorStatus,
  getResultsReport,
  closeEvaluationEvent,
  closeSemesterForTurmas,
  reopenSemesterForTurma,
  getEvaluationHistory,
  getEvaluationHistoryReport,
  deleteEvaluationHistoryEvent,
  getActiveSessions,
  getSemesterPreflight,
  getActiveSessionCodeForTurma,

  // Admin
  createCandidate,
  addCandidatesBulk,
  previewCandidatesBulk,
  updateCandidate,
  updateCandidateStatus,
  deleteCandidate,
  removeCandidateFromTurma,
};
