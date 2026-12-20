require('./load-env'); // <-- carrega as variáveis de ambiente do .env
const QRCode = require('qrcode');
const { getNetworkUrls } = require('./src/utils/network');
const { seasonalTheme } = require('./src/utils/seasonal-calendar.mjs');
const { schoolAge, schoolDate, eventCountdown, eventStart, formatEventDate, formatEventPrice, monthlyBallForecast } = require('./src/utils/event-calendar.mjs');
const { createEventCalendar } = require('./src/utils/site-event-ics');
const { regularHero, seasonalHeroes } = require('./svelte/pages/seasonal-hero.js');
const { schoolTimeline } = require('./src/data/school-timeline.mjs');
const { schoolHistory } = require('./src/data/school-history-copy.mjs');

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cookieParser = require('cookie-parser');
const evaluationService = require('./src/services/evaluation-service');
const { classroomAttendanceView } = require('./src/utils/classroom-attendance-view.mjs');
const siteEvents = require('./src/services/site-events-service');
const publicGrade = require('./src/services/public-schedule-service');
const { createSocialMetrics } = require('./src/services/social-metrics-service');
const recruitment = require('./src/services/recruitment-service');
const { selectionEvent, withRecruitmentEvent, RECRUITMENT_EVENT_PATH } = require('./src/services/recruitment-event');
const ritmos = require('./src/data/ritmos.json');
const siteContact = require('./src/data/site-contact.mjs');
const { registerOfflineAuditionRoutes } = require('./src/routes/offline-audition-routes');
const { registerGalleryRoutes } = require('./src/routes/gallery-routes');
const { registerRecruitmentRoutes } = require('./src/routes/recruitment-routes');
const { commonCriteria, maleCriteria, femaleCriteria, FIRST_ACCESS_CODE_MINUTES } = require('./src/constants');
const { isAdminAuthenticated, getAdminPayload, setAdminCookie, clearAdminCookie } = require('./src/utils/admin-auth');
const { isTeacherAuthenticated, setTeacherCookie, clearTeacherCookie, readTeacherPayload } = require('./src/utils/teacher-auth');
const { buildResultsPdf, buildAttachmentDisposition, getDynamicTitle } = require('./src/services/pdf-service');
const { buildResultsExcel } = require('./src/services/export-excel');
const config = require('./src/config');
const { publicIndexPaths, publicSeoFor, publicSiteOrigin } = require('./src/utils/public-seo.mjs');
const {
  safeEqual,
  deriveKey,
  signPayload,
  readSignedPayload,
  safeJson,
  cleanText,
  validatePassword,
  getClientIp,
} = require('./src/utils/security');
const {
  AttemptTracker,
  lockedForAny,
  failAll,
  clearAll,
  tooManyAttemptsMessage,
  requestLimiter,
} = require('./src/utils/rate-limit');
const webauthnService = require('./src/services/webauthn-service');
const { registerWebauthnRoutes } = require('./src/routes/webauthn-routes');
const { registerFacultyRoutes } = require('./src/routes/faculty-routes');

function validateSecurityConfig() {
  if (process.env.NODE_ENV !== 'production') return;

  const weakValues = new Set(['', 'troque-esta-senha', 'troque-este-segredo', 'avali-admin-cookie-secret']);
  const cookieSecret = process.env.ADMIN_COOKIE_SECRET || '';

  if (weakValues.has(config.adminPassword) || weakValues.has(cookieSecret)) {
    throw new Error('Configure ADMIN_PASSWORD e ADMIN_COOKIE_SECRET fortes em produção.');
  }
  if (config.adminPassword.length < 6) {
    throw new Error('ADMIN_PASSWORD deve ter pelo menos 6 caracteres em produção.');
  }
  if (cookieSecret.length < 32) {
    throw new Error('ADMIN_COOKIE_SECRET deve ter pelo menos 32 caracteres em produção.');
  }
}

validateSecurityConfig();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.locals.safeJson = safeJson;
Object.assign(app.locals, siteContact);
const publicOrigin = publicSiteOrigin(config.publicBaseUrl);
app.locals.publicSeo = publicSeoFor(publicOrigin);
const socialMetrics = createSocialMetrics({
  instagramAccessToken: process.env.INSTAGRAM_ACCESS_TOKEN?.trim(),
  youtubeApiKey: process.env.YOUTUBE_API_KEY?.trim(),
});

// --- Proteção contra força bruta (em memória; instância única) ---
const FIFTEEN_MIN = 15 * 60 * 1000;
const FIVE_MIN = 5 * 60 * 1000;
const adminLoginByIp = new AttemptTracker({ maxAttempts: 5, windowMs: FIFTEEN_MIN, lockMs: FIFTEEN_MIN });
const adminLoginGlobal = new AttemptTracker({ maxAttempts: 30, windowMs: FIFTEEN_MIN, lockMs: FIFTEEN_MIN });
const teacherLoginByIpName = new AttemptTracker({ maxAttempts: 6, windowMs: FIFTEEN_MIN, lockMs: FIVE_MIN });
const teacherLoginByIp = new AttemptTracker({ maxAttempts: 25, windowMs: FIFTEEN_MIN, lockMs: FIVE_MIN });
const teacherLoginByName = new AttemptTracker({ maxAttempts: 40, windowMs: 60 * 60 * 1000, lockMs: FIVE_MIN });
const resetByIp = new AttemptTracker({ maxAttempts: 10, windowMs: FIFTEEN_MIN, lockMs: 30 * 60 * 1000 });
const resetByName = new AttemptTracker({ maxAttempts: 10, windowMs: 30 * 60 * 1000, lockMs: 30 * 60 * 1000 });
const teacherResetRequestLimiter = requestLimiter({
  windowMs: FIFTEEN_MIN,
  max: 5,
  keyFn: req => getClientIp(req),
  message: 'Se os dados estiverem corretos, enviamos um código para o e-mail cadastrado. Válido por 30 minutos.',
});
const firstAccessSendLimit = requestLimiter({ windowMs: FIVE_MIN, max: 8 });
const firstAccessSendPerTeacher = requestLimiter({
  windowMs: FIVE_MIN, max: 3, keyFn: req => req.firstAccess.teacher.evaluatorId,
});
const pinByTeacher = new AttemptTracker({ maxAttempts: 10, windowMs: 10 * 60 * 1000, lockMs: 10 * 60 * 1000 });
const pinByIp = new AttemptTracker({ maxAttempts: 40, windowMs: 10 * 60 * 1000, lockMs: 10 * 60 * 1000 });
const checkTeacherLimiter = requestLimiter({ windowMs: 60 * 1000, max: 120 });
const generalLimiter = requestLimiter({ windowMs: 60 * 1000, max: 1500 });
const adminResetRequestLimiter = requestLimiter({
  windowMs: FIFTEEN_MIN,
  max: 5,
  keyFn: req => getClientIp(req),
  message: 'Se o e-mail estiver cadastrado, enviaremos um código válido por 30 minutos.',
});
const adminEmergencyLoginByIp = new AttemptTracker({ maxAttempts: 5, windowMs: FIFTEEN_MIN, lockMs: FIFTEEN_MIN });
const adminEmergencyLoginGlobal = new AttemptTracker({ maxAttempts: 25, windowMs: FIFTEEN_MIN, lockMs: FIFTEEN_MIN });

const TEACHER_COOKIE_NAME = 'teacher_access';
const ACCESS_COOKIE_MAX_AGE_MS = 1000 * 60 * 60 * 8;
const CSRF_TOKEN_MAX_AGE_MS = 1000 * 60 * 60 * 8;

// Middlewares
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  const offlineWorkspace = req.path === '/audicao-offline/' || req.path === '/audicao-offline/index.html';
  res.setHeader('Permissions-Policy',
    (offlineWorkspace ? 'camera=(self)' : 'camera=()') + ', microphone=(), geolocation=(), payment=(), usb=()');
  if (offlineWorkspace) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (isSecureRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  }
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );

  if (
    req.path.startsWith('/admin')
    || req.path.startsWith('/evaluate')
    || req.path.startsWith('/turmas')
    || req.path.startsWith('/results')
    || req.path.startsWith('/export_pdf')
    || req.path.startsWith('/export_excel')
    || req.path.startsWith('/api')
    || req.path.startsWith('/avaliacao')
    || req.path.startsWith('/events')
    || req.path.startsWith('/login')
    || req.path.startsWith('/professor')
    || req.path.startsWith('/teacher')
  ) {
    res.setHeader('Cache-Control', 'no-store');
  }

  next();
});
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(cookieParser());
app.get('/robots.txt', (_req, res) => {
  res.type('text').send('User-agent: *\nAllow: /\n\nSitemap: ' + publicOrigin + '/sitemap.xml\n');
});

app.get('/sitemap.xml', (_req, res) => {
  const urls = publicIndexPaths.map(pathname => '  <url><loc>' + publicOrigin + pathname + '</loc></url>');
  res.type('xml').send(['<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n'));
});

app.use(express.static(path.join(__dirname, 'static')));

app.get('/jornada', (_req, res) => res.redirect(301, '/audicao/'));

const indexablePaths = new Set(publicIndexPaths.map(pathname => pathname.replace(/\/$/, '')));
app.use((req, res, next) => {
  const pathname = req.path.toLowerCase().replace(/\/$/, '');
  if (!indexablePaths.has(pathname) || (pathname === '/seja-bolsista' && req.query.edicao !== undefined)) {
    res.set('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
});

app.use(generalLimiter);

app.use((req, res, next) => {
  if (isAdminAuthenticated(req)) return next();

  const teacher = readTeacherPayload(req.cookies[TEACHER_COOKIE_NAME]);
  if (!teacher?.mustChangePassword) return next();

  const allowedWhileChangingPassword = req.path === '/avaliacao/alterar-senha'
    || (req.path === '/teacher/logout' && req.method === 'POST');
  if (allowedWhileChangingPassword) return next();

  return res.redirect('/avaliacao/alterar-senha');
});

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'templates'));

// Inicializar banco de dados
evaluationService.initDb();
siteEvents.initDb();
publicGrade.initDb();
recruitment.initDb();

// Server-Sent Events: EventEmitter para comunicar mudanças ao cliente (PINs, sessões)
const EventEmitter = require('events');
const serverEvents = new EventEmitter();
app.locals.serverEvents = serverEvents;

// Middleware de autenticação admin
function adminAuthMiddleware(req, res, next) {
  if (!isAdminAuthenticated(req)) {
    const payload = getAdminPayload(req, true);
    const expiredEmergency = payload?.adminAuthMode === 'emergency'
      && Date.parse(payload.adminEmergencyUntil || '') <= Date.now();
    return res.redirect(expiredEmergency ? '/admin/login?erro=sessao_expirada' : '/admin/login');
  }
  next();
}

// Middleware para permitir admin OU professor
function adminOrTeacherAuthMiddleware(req, res, next) {
  if (isAdminAuthenticated(req) || isTeacherAuthenticated(req)) {
    return next();
  }
  if (req.path.startsWith('/admin')) {
    return res.redirect('/admin/login');
  } else {
    return res.redirect('/avaliacao');
  }
}

function isSecureRequest(req) {
  return req.secure;
}

// Helper para obter detalhes da sessão (admin ou professor)
function getAuthDetails(req) {
  let user = null;
  let isAdmin = false;
  let isTeacher = false;

  if (isAdminAuthenticated(req)) {
    isAdmin = true;
    user = { type: 'admin', name: 'Administrador' };
  } else if (isTeacherAuthenticated(req)) {
    isTeacher = true;
    const teacherPayload = readTeacherPayload(req.cookies['teacher_access']);
    if (teacherPayload) {
      user = { type: 'teacher', id: teacherPayload.evaluatorId, name: teacherPayload.evaluatorName };
    }
  }
  const adminPayload = isAdmin ? getAdminPayload(req) : null;
  return {
    user,
    isAdmin,
    isTeacher,
    adminAuthMode: adminPayload?.adminAuthMode || 'normal',
    adminEmergencyUntil: adminPayload?.adminEmergencyUntil || null,
  };
}

function getAdminLocals(message = null, extra = {}) {
  let authDetails = { isAdmin: true, isTeacher: false, user: { type: 'admin', name: 'Administrador' } };
  if (this && this.req) {
    authDetails = getAuthDetails(this.req);
  }

  const activeSessions = evaluationService.getActiveSessions();
  const latestSession = activeSessions[0] || null;

  return {
    teachers: evaluationService.getTeacherList(),
    webauthnCounts: webauthnService.countByTeacher(),
    turmas: evaluationService.getTurmas(),
    allCandidates: evaluationService.getCandidatesByTurma('all'),
    activeStatus: evaluationService.getActiveEvaluatorStatus(),
    history: evaluationService.getEvaluationHistory(),
    sessionCode: latestSession ? latestSession.code : null,
    currentTurmaName: latestSession ? latestSession.turma_name : null,
    currentTurmaId: latestSession ? latestSession.turma_id : null,
    activeSessions: activeSessions,
    message,
    ...authDetails,
    ...extra,
  };
}

function renderAuthForm(res, mode, message = null, status = 200, messageType = 'error', fallbackView = null, fields = {}) {
  const view = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'auth-form.js'))
    ? 'auth-form-svelte'
    : fallbackView;
  if (!view) throw new Error(`View de autenticação ausente para ${mode}.`);
  return res.status(status).render(view, { mode, message, messageType, fields });
}

function renderAdminLogin(res, message = null, status = 200) {
  const view = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'admin-login.js'))
    ? 'admin-login-svelte'
    : 'admin-login';
  return res.status(status).render(view, { message, webauthn: webauthnService.publicConfig() });
}

function renderAdminDashboard(req, res, message = null, status = 200) {
  res.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
  const view = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'admin.js'))
    ? 'admin-svelte'
    : 'adm';
  return res.status(status).render(view, getAdminLocals.call({ req }, message));
}

// Chaves separadas por finalidade: um token de CSRF nunca vale como cookie de avaliação, etc.
const ACCESS_MASTER = config.adminCookieValue || config.adminPassword || 'avali-local-secret';
const EVALUATION_KEY = deriveKey(ACCESS_MASTER, 'evaluation');
const CSRF_KEY = deriveKey(ACCESS_MASTER, 'csrf');
const TEACHER_PORTRAIT_KEY = deriveKey(ACCESS_MASTER, 'teacher-login-portrait');
const TEACHER_PORTRAIT_COOKIE = 'teacher_login_portrait';
const TEACHER_PORTRAIT_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function portraitCookieOptions(req) {
  return { httpOnly: true, sameSite: 'strict', secure: isSecureRequest(req), path: '/api/check-teacher' };
}

function readRememberedTeacherPortrait(req, teacherId) {
  const saved = readSignedPayload(req.cookies[TEACHER_PORTRAIT_COOKIE], TEACHER_PORTRAIT_KEY);
  return saved?.id === teacherId && saved.pv === evaluationService.getTeacherAuthVersion(teacherId)
    ? saved : null;
}

function isAjaxRequest(req) {
  return Boolean(req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.is('application/json'));
}

// Erro de validação nas rotas do painel admin: JSON para chamadas fetch, página para formulários.
function respondAdminError(req, res, message, status = 400) {
  if (isAjaxRequest(req)) {
    return res.status(status).json({ ok: false, message });
  }
  return renderAdminDashboard(req, res, { type: 'error', text: message }, status);
}

function signAccessPayload(payload) {
  return signPayload(payload, EVALUATION_KEY);
}

function readAccessPayload(token) {
  return readSignedPayload(token, EVALUATION_KEY);
}

function setAccessCookie(req, res, name, payload) {
  res.cookie(name, signAccessPayload({
    ...payload,
    iat: Date.now(),
    exp: Date.now() + ACCESS_COOKIE_MAX_AGE_MS,
  }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    maxAge: ACCESS_COOKIE_MAX_AGE_MS,
  });
}

function clearAccessCookie(req, res, name) {
  res.clearCookie(name, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
  });
}

// O token CSRF fica amarrado à sessão (cookies de admin/professor da requisição):
// um token obtido em outra sessão não serve para atacar esta.
function csrfBinding(req) {
  const cookies = req.cookies || {};
  return crypto
    .createHash('sha256')
    .update(`${cookies[config.adminCookieName] || ''}|${cookies[TEACHER_COOKIE_NAME] || ''}`)
    .digest('base64url');
}

function createCsrfToken(req) {
  return signPayload({
    type: 'csrf',
    b: csrfBinding(req),
    iat: Date.now(),
    exp: Date.now() + CSRF_TOKEN_MAX_AGE_MS,
  }, CSRF_KEY);
}

function verifyCsrfToken(token, req) {
  const payload = readSignedPayload(token, CSRF_KEY);
  if (!payload || payload.type !== 'csrf' || typeof payload.b !== 'string') return false;
  return safeEqual(payload.b, csrfBinding(req));
}

function csrfTokenFromRequest(req) {
  return req.body?._csrf || req.headers['x-csrf-token'];
}

function requireCsrf(req, res, next) {
  if (verifyCsrfToken(csrfTokenFromRequest(req), req)) {
    return next();
  }

  if (req.is('application/json') || (req.accepts('json') && !req.accepts('html'))) {
    return res.status(403).json({ success: false, code: 'CSRF_INVALID', message: 'Token CSRF inválido ou ausente.' });
  }

  return res.status(403).send('Token CSRF inválido ou ausente.');
}

app.use((req, res, next) => {
  res.locals.csrfToken = createCsrfToken(req);
  res.locals.webauthn = webauthnService.publicConfig();
  next();
});

function evaluationCookieName(turmaId) {
  return `evaluation_access_${turmaId}`;
}

function clearTeacherAccessCookiesAndRelatedCookies(req, res) {
  clearTeacherCookie(res, isSecureRequest(req));
  evaluationService.getTurmas().forEach((turma) => {
    clearAccessCookie(req, res, evaluationCookieName(turma.id));
  });
}

function hasEvaluationAccess(req, turmaId, evaluatorName) {
  // O cookie de avaliação só vale para o professor que está logado agora.
  const teacherPayload = readTeacherPayload(req.cookies[TEACHER_COOKIE_NAME]);
  if (!teacherPayload || teacherPayload.evaluatorName !== evaluatorName) return false;

  const payload = readAccessPayload(req.cookies[evaluationCookieName(turmaId)]);
  if (!payload || payload.type !== 'evaluation') return false;
  if (String(payload.evaluatorName) !== String(evaluatorName) || String(payload.turmaId) !== String(turmaId)) return false;

  const activeSession = evaluationService.getOpenEvaluationSessionForTurma(turmaId);
  if (!activeSession) return false;
  return String(payload.sessionId) === String(activeSession.id);
}

function getTeacherSession(req) {
  const payload = readTeacherPayload(req.cookies['teacher_access']);
  if (!payload || payload.mustChangePassword) return null;
  const teacher = evaluationService.getTeacherById(payload.evaluatorId);
  if (!teacher || teacher.name !== payload.evaluatorName) return null;
  return teacher;
}

function getLiveSessionState(turmaId = null) {
  const turmas = turmaId ? [{ id: turmaId }] : evaluationService.getTurmas();
  const activeTurmaIds = turmas
    .filter(turma => Boolean(evaluationService.getOpenEvaluationSessionForTurma(turma.id)))
    .map(turma => turma.id);

  return {
    hasLiveSession: activeTurmaIds.length > 0,
    activeTurmaIds,
  };
}

// === ROTAS PÚBLICAS ===

// Landing pública
app.get('/', (req, res) => {
  const view = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'landing.js'))
    ? 'landing-svelte'
    : 'landing';
  res.set('Cache-Control', 'no-cache');
  const season = seasonalTheme();
  const upcoming = withRecruitmentEvent(siteEvents.listPublishedUpcoming());
  res.render(view, {
    siteEvent: upcoming[0] ?? null,
    heroEvents: upcoming.map(({ id, title, date, time, hasPoster, revision, href, kicker, recruitment, action }) => ({ id, title, date, time, hasPoster, revision, href, kicker, recruitment, action })),
    season,
    schoolYears: schoolAge(),
    heroContent: seasonalHeroes[season] ?? regularHero,
    ritmos,
    schoolSchedule: publicGrade.listPublic(),
    socialMetrics: socialMetrics.read(),
  });
});

app.get('/audicao', (_req, res) => {
  res.render('jornada', { ritmos });
});

app.get('/horarios', (_req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.render('horarios', { schoolSchedule: publicGrade.listPublic() });
});

app.get('/nossa-historia', (_req, res) => {
  const historySvelte = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'school-history.js'));
  res.render('nossa-historia', { schoolTimeline, schoolHistory, historySvelte });
});

registerGalleryRoutes(app, { adminAuthMiddleware, requireCsrf });

function respondWithPublicGrade(res, change) {
  try {
    const recordId = change?.();
    return res.set('Cache-Control', 'no-store').json({ records: publicGrade.listAdmin(), recordId });
  } catch (error) {
    if (!(error instanceof publicGrade.ScheduleError)) throw error;
    return res.status(error.status).json({ message: error.message });
  }
}

app.get('/admin/grade-publica', adminAuthMiddleware, (_req, res) => respondWithPublicGrade(res));
app.post('/admin/grade-publica', adminAuthMiddleware, requireCsrf, (req, res) =>
  respondWithPublicGrade(res, () => publicGrade.save(req.body)));
app.post('/admin/grade-publica/:id/arquivo', adminAuthMiddleware, requireCsrf, (req, res) =>
  respondWithPublicGrade(res, () => publicGrade.setArchived(Number(req.params.id), req.body)));

function publicEventListing(events) {
  return events.map(event => ({
    ...event, price: formatEventPrice(event.price), dateLabel: formatEventDate(event.date), start: eventStart(event.date, event.time),
  }));
}

function eventArchiveQuery(query) {
  const { ano = '', pagina = '1' } = query;
  const page = Number(pagina);
  if (typeof ano !== 'string' || (ano && !/^\d{4}$/.test(ano))
    || typeof pagina !== 'string' || !/^[1-9]\d*$/.test(pagina) || !Number.isSafeInteger(page)) return null;
  return { year: ano, page };
}

app.get('/eventos', (_req, res) => {
  res.set('Cache-Control', 'no-cache');
  const events = publicEventListing(withRecruitmentEvent(siteEvents.listPublishedUpcoming()));
  res.render('site-event-list', { events, archive: null, forecast: events.length ? null : monthlyBallForecast() });
});

app.get('/eventos/arquivo', (req, res) => {
  const selection = eventArchiveQuery(req.query);
  if (!selection) return res.redirect('/eventos/arquivo/');
  const { events, ...archive } = siteEvents.listArchive(selection.year, selection.page, { publishedOnly: true });
  res.set('Cache-Control', 'no-cache');
  return res.render('site-event-list', { events: publicEventListing(events), archive: { ...archive, year: selection.year } });
});

// A selecao de bolsistas e um evento derivado: enquanto houver inscricao
// aberta ele aparece na agenda, e some sozinho quando a janela fecha.
app.get('/eventos/bolsistas', (_req, res) => res.redirect(RECRUITMENT_EVENT_PATH));

app.get('/eventos/bolsistas/calendario.ics', (_req, res) => {
  const recruitmentEvent = selectionEvent();
  if (!recruitmentEvent || !recruitmentEvent.calendar) return res.status(404).end();
  res.set('Cache-Control', 'no-cache');
  return res.attachment('fenix-selecao-bolsistas.ics').type('text/calendar')
    .send(createEventCalendar(recruitmentEvent, publicOrigin + RECRUITMENT_EVENT_PATH));
});

function sendEventPoster(req, res, publicOnly) {
  const id = Number(req.params.id);
  const poster = Number.isSafeInteger(id) && id > 0 ? siteEvents.getPoster(id, publicOnly) : null;
  if (!poster) return res.status(404).end();
  if (publicOnly) res.set('Cache-Control', 'no-cache');
  return res.type(poster.type).send(poster.data);
}

app.get('/api/site-eventos/:id/cartaz', (req, res) => sendEventPoster(req, res, true));

app.get(['/eventos/:id', '/eventos/:id/calendario.ics'], (req, res) => {
  const id = Number(req.params.id);
  const event = Number.isSafeInteger(id) && id > 0 ? siteEvents.getPublished(id) : null;
  if (!event) return res.status(404).end();

  const archived = event.date < schoolDate();
  const canonicalUrl = publicOrigin + '/eventos/' + id;
  const poster = event.hasPoster ? `/api/site-eventos/${id}/cartaz?v=${event.revision}` : null;
  res.set('Cache-Control', 'no-cache');
  if (req.path.endsWith('/calendario.ics')) {
    if (archived) return res.status(404).end();
    return res.attachment(`fenix-evento-${id}.ics`).type('text/calendar').send(createEventCalendar(event, canonicalUrl));
  }
  const start = eventStart(event.date, event.time);
  const metadata = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate: start,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: event.venue.split(/\r?\n/)[0], address: event.venue },
    ...(poster ? { image: [new URL(poster, canonicalUrl).href] } : {}),
    url: canonicalUrl,
    ...(event.description ? { description: event.description } : {}),
  };
  const description = event.description || `${event.title} · ${formatEventDate(event.date)} · ${event.venue.replace(/\s+/g, ' ')}`;
  return res.render('site-event', {
    event: { ...event, price: formatEventPrice(event.price) }, canonicalUrl, poster, description, metadata: archived ? null : metadata, start, archived,
    countdown: archived ? '' : eventCountdown(event.date), dateLabel: formatEventDate(event.date),
  });
});

registerRecruitmentRoutes(app, { adminAuthMiddleware, requireCsrf, isSecureRequest });
registerOfflineAuditionRoutes(app, { getTeacherSession, hasEvaluationAccess, requireCsrf });

// Home - Login da avaliação
app.get('/login-teachers', (req, res) => res.redirect('/avaliacao'));

app.get('/avaliacao', (req, res) => {
  const loginView = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'login.js'))
    ? 'home-svelte'
    : 'home';
  const teacher = getTeacherSession(req);
  res.render(loginView, {
    message: req.query.message || null,
    webauthn: webauthnService.publicConfig(),
    signedInProfileName: teacher && evaluationService.getTeacherPhotoVersion(teacher.id) ? teacher.name : '',
  });
});

function requireFirstAccess(req, res, next) {
  const teacher = readTeacherPayload(req.cookies[TEACHER_COOKIE_NAME]);
  if (!teacher) return res.redirect('/avaliacao?message=Faça login para continuar.');
  if (!teacher.mustChangePassword) return res.redirect(`/turmas/${encodeURIComponent(teacher.evaluatorName)}`);
  req.firstAccess = { teacher, binding: csrfBinding(req) };
  return next();
}

const firstAccessPath = '/avaliacao/alterar-senha';

function renderFirstAccess(req, res, message = null, status = 200, submittedEmail = '') {
  const { teacher, binding } = req.firstAccess;
  const account = evaluationService.getTeacherById(teacher.evaluatorId);
  const state = evaluationService.firstAccessState(teacher.evaluatorId, binding);
  const mode = (state?.verified || evaluationService.canActivateWithoutEmail(account)) ? 'teacher-change' : state ? 'teacher-verify-email' : 'teacher-send-email';
  return renderAuthForm(res, mode, message, status, 'error', 'teacher-change-password', {
    email: account?.email ? '' : submittedEmail || state?.email || '',
    hasEmail: Boolean(account?.email),
    canEditEmail: !account?.email,
    emailConfirmed: Boolean(state?.verified),
    codeMinutes: FIRST_ACCESS_CODE_MINUTES,
  });
}

app.get(firstAccessPath, requireFirstAccess, (req, res) => renderFirstAccess(req, res));

app.post(firstAccessPath, requireCsrf, requireFirstAccess, async (req, res, next) => {
  const { teacher, binding } = req.firstAccess;
  const { action } = req.body;
  if (action === 'send-code') {
    return firstAccessSendLimit(req, res, () => firstAccessSendPerTeacher(req, res, async () => {
      const email = typeof req.body.email === 'string' ? req.body.email.trim().slice(0, 255) : '';
      try {
        const { error } = await evaluationService.sendFirstAccessCode(teacher.evaluatorId, binding, email);
        return error ? renderFirstAccess(req, res, error, 400, email) : res.redirect(303, firstAccessPath);
      } catch (error) {
        return next(error);
      }
    }));
  }
  if (action === 'verify-code') {
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    if (evaluationService.confirmFirstAccessCode(teacher.evaluatorId, binding, code)) return res.redirect(303, firstAccessPath);
    return renderFirstAccess(req, res, 'Código inválido ou expirado. Confira o e-mail ou solicite outro código.', 400);
  }
  if (action !== 'save-password') return renderFirstAccess(req, res, 'Escolha uma opção para continuar.', 400);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const password2 = typeof req.body.password2 === 'string' ? req.body.password2 : '';
  const fail = (message) => renderFirstAccess(req, res, message, 400);
  if (password !== password2) {
    return fail('As senhas não coincidem.');
  }
  if (password.trim() === evaluationService.DEFAULT_TEACHER_PASSWORD) {
    return fail('Escolha uma senha diferente da padrão 1532.');
  }
  const passwordError = validatePassword(password, { name: teacher.evaluatorName });
  if (passwordError) return fail(passwordError);

  try {
    evaluationService.completeFirstAccess(teacher.evaluatorId, binding, password);
  } catch (error) {
    return fail(error.message || 'Não foi possível concluir o primeiro acesso.');
  }
  setTeacherCookie(res, teacher.evaluatorId, teacher.evaluatorName, isSecureRequest(req));
  return res.redirect(`/turmas/${encodeURIComponent(teacher.evaluatorName)}`);
});

const teacherResetMessage = 'Se os dados estiverem corretos, enviamos um código para o e-mail cadastrado. Válido por 30 minutos.';

function renderTeacherForgot(req, res, message = null, status = 200) {
  return renderAuthForm(res, 'teacher-forgot', message, status, 'success', 'teacher-forgot');
}

app.get(['/avaliacao/esqueci-senha', '/professor/esqueci-senha'], (req, res) => {
  renderTeacherForgot(req, res);
});

app.post(['/avaliacao/esqueci-senha', '/professor/esqueci-senha'], requireCsrf, teacherResetRequestLimiter, async (req, res) => {
  try {
    await evaluationService.requestTeacherResetByEmail(req.body.name, req.body.email);
  } catch (error) {
    console.error('Falha ao solicitar reset de senha do professor:', error.message);
  }
  renderTeacherForgot(req, res, teacherResetMessage);
});

function renderTeacherReset(req, res, message = null, status = 200) {
  return renderAuthForm(res, 'teacher-reset', message, status, 'error', 'teacher-reset');
}

app.get(['/avaliacao/redefinir-senha', '/professor/redefinir-senha'], (req, res) => {
  renderTeacherReset(req, res);
});

app.post(['/avaliacao/redefinir-senha', '/professor/redefinir-senha'], requireCsrf, (req, res) => {
  const { password, password2 } = req.body;
  const name = String(req.body.name || '').trim().slice(0, 200);
  const code = String(req.body.code || '').trim();
  const resetPairs = [[resetByIp, getClientIp(req)], [resetByName, name.toLowerCase()]];
  const resetWait = lockedForAny(resetPairs);
  if (resetWait) {
    return renderTeacherReset(req, res, tooManyAttemptsMessage(resetWait), 429);
  }
  if (password !== password2) {
    return renderTeacherReset(req, res, 'As senhas não coincidem.', 400);
  }

  const passwordError = validatePassword(password, { name });
  if (passwordError) {
    return renderTeacherReset(req, res, passwordError, 400);
  }
  if (String(password || '').trim() === '1532') {
    return renderTeacherReset(req, res, 'Escolha uma senha diferente da padrão 1532.', 400);
  }

  try {
    evaluationService.resetPasswordWithPin(name, code, password);
    clearAll(resetPairs);
    return res.redirect(`/avaliacao?message=${encodeURIComponent('Senha atualizada. Faça login.')}`);
  } catch (error) {
    failAll(resetPairs);
    return renderTeacherReset(req, res, error.message, 400);
  }
});

// Login POST
app.post('/login', async (req, res) => {
  const { name, password } = req.body;

  // 1. Verificar Professor
  const loginName = String(name || '').trim().slice(0, 200);
  const loginPassword = typeof password === 'string' ? password : '';
  const json = req.accepts(['html', 'json']) === 'json';
  const failure = (status, message) => {
    if (json) return res.status(status).json({ message });
    const view = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'login.js')) ? 'home-svelte' : 'home';
    return res.status(status === 401 ? 200 : status).render(view, {
      message, professorName: loginName, webauthn: webauthnService.publicConfig(),
    });
  };
  const loginIp = getClientIp(req);
  const loginPairs = [
    [teacherLoginByIpName, `${loginIp}|${loginName.toLowerCase()}`],
    [teacherLoginByIp, loginIp],
    [teacherLoginByName, loginName.toLowerCase()],
  ];
  const loginWait = lockedForAny(loginPairs);
  if (loginWait) {
    return failure(429, tooManyAttemptsMessage(loginWait));
  }

  const teacher = loginPassword.length <= 128
    ? evaluationService.verifyTeacher(loginName, loginPassword, { consumeTemporaryAccess: true })
    : null;
  if (!teacher) {
    failAll(loginPairs);
    return failure(401, loginPassword === evaluationService.DEFAULT_TEACHER_PASSWORD
      ? 'A senha 1532 vale apenas para o primeiro acesso. Use sua senha pessoal ou clique em “Esqueci a senha”.'
      : 'Professor ou senha inválidos.');
  }

  clearAll([loginPairs[0]]);
  setTeacherCookie(res, teacher.id, teacher.name, isSecureRequest(req), {
    mustChangePassword: teacher.mustChangePassword,
  });

  const redirect = teacher.mustChangePassword
    ? '/avaliacao/alterar-senha'
    : `/turmas/${encodeURIComponent(teacher.name)}`;
  return json ? res.json({ redirect }) : res.redirect(redirect);
});

// A foto só acompanha a confirmação na sessão do professor ou no navegador em que ele saiu.
app.post('/api/check-teacher', checkTeacherLimiter, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const teacher = name.length >= 2 && name.length <= 200 ? evaluationService.getTeacherByName(name) : null;
  if (!teacher) return res.json({ exists: false });

  const session = readTeacherPayload(req.cookies[TEACHER_COOKIE_NAME]);
  const ownSession = session?.evaluatorId === teacher.id && !session.mustChangePassword;
  const remembered = !session && readRememberedTeacherPortrait(req, teacher.id);
  const photo = ownSession || remembered ? evaluationService.getTeacherPhoto(teacher.id) : null;
  if (photo && (ownSession || remembered.version === photo.updatedAt)) {
    return res.json({ exists: true, portrait: `data:image/jpeg;base64,${photo.data.toString('base64')}` });
  }
  res.json({ exists: true });
});

// --- Foto de perfil do professor ---
// O navegador reduz a imagem para 256x256 JPEG e envia como data URL (sem dependências novas).
const TEACHER_PHOTO_DATA_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;
const TEACHER_PHOTO_MAX_DATA_URL_LENGTH = 90 * 1024;

function getTeacherForPhoto(req, res) {
  const teacher = readTeacherPayload(req.cookies['teacher_access']);
  if (!teacher || teacher.mustChangePassword) {
    res.status(401).json({ success: false, message: 'Faça login para alterar a foto.' });
    return null;
  }
  return teacher;
}

app.post('/teacher/foto', requireCsrf, (req, res) => {
  const teacher = getTeacherForPhoto(req, res);
  if (!teacher) return;

  const image = typeof req.body?.image === 'string' ? req.body.image : '';
  if (image.length > TEACHER_PHOTO_MAX_DATA_URL_LENGTH) {
    return res.status(413).json({ success: false, message: 'A imagem é grande demais.' });
  }

  const match = TEACHER_PHOTO_DATA_URL.exec(image);
  if (!match) {
    return res.status(400).json({ success: false, message: 'Envie uma imagem JPEG válida.' });
  }

  try {
    const version = evaluationService.setTeacherPhoto(teacher.evaluatorId, Buffer.from(match[1], 'base64'));
    res.json({ success: true, version });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

app.post('/teacher/foto/remover', requireCsrf, (req, res) => {
  const teacher = getTeacherForPhoto(req, res);
  if (!teacher) return;

  evaluationService.clearTeacherPhoto(teacher.evaluatorId);
  res.clearCookie(TEACHER_PORTRAIT_COOKIE, portraitCookieOptions(req));
  res.json({ success: true });
});

// --- E-mail de recuperação cadastrado pelo próprio professor ---
// Aparece como aviso na página de turmas; o professor pode adiar ("Agora não").
function getTeacherForEmail(req, res) {
  const teacher = readTeacherPayload(req.cookies['teacher_access']);
  if (!teacher || teacher.mustChangePassword) {
    res.status(401).json({ success: false, message: 'Faça login para continuar.' });
    return null;
  }
  return teacher;
}

app.post('/teacher/email', requireCsrf, (req, res) => {
  const teacher = getTeacherForEmail(req, res);
  if (!teacher) return;

  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
  const emailConfirm = typeof req.body?.emailConfirm === 'string' ? req.body.emailConfirm.trim() : '';
  if (email.toLowerCase() !== emailConfirm.toLowerCase()) {
    return res.status(400).json({ success: false, message: 'Os e-mails não coincidem.' });
  }

  try {
    evaluationService.setOwnTeacherEmail(teacher.evaluatorId, email);
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

app.post('/teacher/email/depois', requireCsrf, (req, res) => {
  const teacher = getTeacherForEmail(req, res);
  if (!teacher) return;

  evaluationService.snoozeTeacherEmailPrompt(teacher.evaluatorId);
  res.json({ success: true });
});

// Qualquer professor ou admin autenticado pode ver as fotos; visitantes não.
app.get('/teacher/foto/:id', adminOrTeacherAuthMiddleware, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  const photo = Number.isInteger(id) && id > 0 ? evaluationService.getTeacherPhoto(id) : null;
  if (!photo) return res.status(404).end();

  res.set({
    'Content-Type': 'image/jpeg',
    'Content-Length': String(photo.data.length),
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(photo.data);
});

app.post('/teacher/logout', requireCsrf, (req, res) => {
  const teacher = readTeacherPayload(req.cookies[TEACHER_COOKIE_NAME]);
  const version = teacher && !teacher.mustChangePassword
    ? evaluationService.getTeacherPhotoVersion(teacher.evaluatorId) : null;
  clearTeacherAccessCookiesAndRelatedCookies(req, res);
  if (version) {
    const token = signPayload({
      id: teacher.evaluatorId, version, pv: teacher.pv, exp: Date.now() + TEACHER_PORTRAIT_AGE_MS,
    }, TEACHER_PORTRAIT_KEY);
    res.cookie(TEACHER_PORTRAIT_COOKIE, token, { ...portraitCookieOptions(req), maxAge: TEACHER_PORTRAIT_AGE_MS });
  } else {
    res.clearCookie(TEACHER_PORTRAIT_COOKIE, portraitCookieOptions(req));
  }
  res.redirect('/avaliacao');
});

// Página de Seleção de Turmas
function getPortalTurmas(evaluatorId) {
  return evaluationService.getTurmas().map(({ id, name, teacher_id, teacher_name }) => ({
    id,
    name,
    teacher_name,
    hasActiveEvaluation: Boolean(evaluationService.getOpenEvaluationSessionForTurma(id)),
    isResponsible: teacher_id === evaluatorId,
  }));
}

app.get('/turmas/:name', (req, res) => {
  const evaluatorName = req.params.name; // o Express já decodifica os parâmetros
  const teacher = readTeacherPayload(req.cookies['teacher_access']);
  if (!teacher) return res.redirect('/avaliacao?message=Faça login para acessar suas turmas.');

  if (teacher.evaluatorName !== evaluatorName) {
    return res.redirect(`/turmas/${encodeURIComponent(teacher.evaluatorName)}`);
  }

  const turmas = getPortalTurmas(teacher.evaluatorId);
  const activeEvaluationTurmas = turmas
    .filter(turma => turma.hasActiveEvaluation)
    .map(turma => ({
      id: turma.id,
      name: turma.name,
      teacher_name: turma.teacher_name,
    }));

  const turmasView = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'turmas.js'))
    ? 'turmas-svelte'
    : 'turmas';
  res.render(turmasView, {
    evaluatorName,
    evaluatorId: teacher.evaluatorId,
    photoVersion: evaluationService.getTeacherPhotoVersion(teacher.evaluatorId),
    hasEmail: Boolean(evaluationService.getTeacherById(teacher.evaluatorId)?.email),
    needsEmailPrompt: evaluationService.shouldPromptTeacherEmail(teacher.evaluatorId),
    webauthn: webauthnService.publicConfig(),
    turmas,
    activeEvaluationTurmas,
    message: req.query.message || null,
  });
});

// Sala da Turma com reconhecimento de professor e verificação de acesso sem senha
app.get('/turmas/:name/:turmaId', (req, res) => {
  const evaluatorName = req.params.name; // o Express já decodifica os parâmetros
  const turmaId = parseInt(req.params.turmaId, 10);
  const teacher = readTeacherPayload(req.cookies['teacher_access']);
  if (!teacher) return res.redirect('/avaliacao?message=Faça login para acessar suas turmas.');

  if (teacher.evaluatorName !== evaluatorName) {
    return res.redirect(`/turmas/${encodeURIComponent(teacher.evaluatorName)}/${turmaId}`);
  }

  const turma = evaluationService.getTurmaById(turmaId);
  if (!turma) return res.status(404).send('Turma não encontrada');

  const candidates = evaluationService.getCandidatesByTurma(turmaId);
  const attendanceSummary = evaluationService.getAttendanceSummary(turmaId);
  const activeSession = evaluationService.getOpenEvaluationSessionForTurma(turmaId);

  const roomView = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'room.js'))
    ? 'turma-sala-svelte'
    : 'turma-sala';
  res.render(roomView, {
    evaluatorName: teacher.evaluatorName,
    turma,
    candidates,
    attendanceSummary,
    activeSession: Boolean(activeSession),
    canManageAttendance: teacher.evaluatorId === turma.teacher_id,
    message: req.query.message || null,
    messageType: req.query.type === 'success' ? 'success' : 'error',
  });
});

app.post('/turmas/:name/:turmaId/aulas', requireCsrf, (req, res) => {
  const evaluatorName = req.params.name; // o Express já decodifica os parâmetros
  const turmaId = parseInt(req.params.turmaId, 10);
  const turma = evaluationService.getTurmaById(turmaId);
  const teacher = readTeacherPayload(req.cookies['teacher_access']);

  if (!teacher) {
    return res.status(401).send('Faça login novamente.');
  }

  if (!turma) {
    return res.status(404).send('Turma não encontrada.');
  }

  if (teacher.evaluatorName !== evaluatorName || teacher.evaluatorId !== turma.teacher_id) {
    return res.status(403).send('Acesso negado. Apenas o professor responsável pode alterar a presença.');
  }

  try {
    evaluationService.setAttendanceForTurma(turmaId, req.body);
    res.redirect(`/turmas/${encodeURIComponent(evaluatorName)}/${turmaId}?type=success&message=${encodeURIComponent('Presença atualizada com sucesso.')}#frequencia`);
  } catch (error) {
    res.redirect(`/turmas/${encodeURIComponent(evaluatorName)}/${turmaId}?message=${encodeURIComponent(error.message)}#frequencia`);
  }
});

app.post('/turmas/:name/:turmaId/ritmos', requireCsrf, (req, res) => {
  const evaluatorName = req.params.name; // o Express já decodifica os parâmetros
  const turmaId = parseInt(req.params.turmaId, 10);
  const turma = evaluationService.getTurmaById(turmaId);
  const teacher = readTeacherPayload(req.cookies['teacher_access']);

  if (!teacher) {
    return res.status(401).send('Faça login novamente.');
  }

  if (!turma) {
    return res.status(404).send('Turma não encontrada.');
  }

  if (teacher.evaluatorName !== evaluatorName || teacher.evaluatorId !== turma.teacher_id) {
    return res.status(403).send('Acesso negado. Apenas o professor responsável pode alterar os ritmos.');
  }

  try {
    const { ritmosAvaliados } = req.body;
    evaluationService.updateTurmaRitmos(turmaId, ritmosAvaliados);
    res.redirect(`/turmas/${encodeURIComponent(evaluatorName)}/${turmaId}?type=success&message=${encodeURIComponent('Ritmos atualizados com sucesso.')}#ritmos`);
  } catch (error) {
    res.redirect(`/turmas/${encodeURIComponent(evaluatorName)}/${turmaId}?message=${encodeURIComponent(error.message || 'Erro ao atualizar ritmos.')}#ritmos`);
  }
});

// API: Verificar Código PIN da avaliação
app.post('/turmas/evaluate-access', requireCsrf, (req, res) => {
  const turmaId = Number.parseInt(req.body.turmaId, 10);
  const code = String(req.body.code ?? '').trim();
  const teacher = getTeacherSession(req);
  if (!teacher) {
    return res.status(401).json({ success: false, message: 'Faça login novamente para acessar a avaliação.' });
  }
  
  if (!Number.isInteger(turmaId) || turmaId <= 0) {
    return res.status(400).json({ success: false, message: 'Turma inválida.' });
  }

  // Limite de tentativas: o PIN tem só 4 dígitos
  const pinPairs = [[pinByTeacher, String(teacher.id)], [pinByIp, getClientIp(req)]];
  const pinWait = lockedForAny(pinPairs);
  if (pinWait) {
    return res.status(429).json({ success: false, message: tooManyAttemptsMessage(pinWait) });
  }

  // 1. Verificar se o código existe e está ativo
  const session = evaluationService.verifySessionCode(code, turmaId);
  if (!session) {
    failAll(pinPairs);
    return res.json({ success: false, message: 'PIN inválido, expirado ou fora da data de avaliação.' });
  }
  clearAll([pinPairs[0]]);

  setAccessCookie(req, res, evaluationCookieName(turmaId), {
    type: 'evaluation',
    evaluatorName: teacher.name,
    turmaId,
    sessionId: session.id,
  });

  res.json({ success: true, redirectUrl: `/evaluate/${encodeURIComponent(teacher.name)}?turmaId=${turmaId}` });
});


app.get('/evaluation-offline-shell', (_req, res) => {
  res.render('avaliacao-svelte', { offlineShell: true });
});

// Avaliação (Corrigido para carregar notas salvas)
app.get('/evaluate/:name', (req, res) => {
  const evaluatorName = req.params.name; // o Express já decodifica os parâmetros
  const turmaId = req.query.turmaId ? parseInt(req.query.turmaId, 10) : null;
  const teacher = readTeacherPayload(req.cookies['teacher_access']);
  if (!teacher) return res.redirect('/avaliacao?message=Faça login para acessar suas turmas.');

  if (!turmaId || !hasEvaluationAccess(req, turmaId, evaluatorName)) {
    return res.redirect(`/turmas/${encodeURIComponent(evaluatorName)}?message=${encodeURIComponent('Informe o PIN ativo antes de avaliar.')}`);
  }

  const attendanceSummary = evaluationService.getAttendanceSummary(turmaId);
  const candidates = evaluationService.getCandidatesByTurma(turmaId).map(candidate => ({
    ...candidate,
    displayName: candidate.name.trim().split(/\s+/).slice(0, 2).join(' '),
    presence: attendanceSummary[candidate.id]?.label || candidate.presence,
  }));

  // Identifica ou cria o avaliador
  const evaluator = evaluationService.getOrCreateEvaluator(evaluatorName);
  evaluationService.touchEvaluatorForSession(evaluator.id, turmaId);

  // Busca as notas salvas usando o ID do avaliador
  const currentScores = evaluationService.getEvaluatorScores(evaluator.id, turmaId);

  const activeEvaluatorStatus = evaluationService.getActiveEvaluatorStatus(turmaId);
  const { commonCriteria, maleCriteria, femaleCriteria } = require('./src/constants');

  const turma = evaluationService.getTurmaById(turmaId);

  const evaluationView = fs.existsSync(path.join(__dirname, 'static', 'evaluation-svelte', 'evaluation.js'))
    ? 'avaliacao-svelte'
    : 'avaliacao';

  const session = evaluationService.getOpenEvaluationSessionForTurma(turmaId);
  res.render(evaluationView, {
    offline: {
      owner: teacher.evaluatorId,
      session: session.id,
      expiresAt: Math.min(Date.now() + 6 * 60 * 60 * 1000, Date.parse(session.expires_at) || Infinity),
    },
    evaluatorName,
    turmaId,
    turma,
    candidates,
    currentScores,
    activeEvaluatorStatus,
    commonCriteria,
    maleCriteria,
    femaleCriteria,
  });
});

app.post('/evaluate/:name', requireCsrf, (req, res) => {
  const evaluatorName = req.params.name; // o Express já decodifica os parâmetros
  const turmaId = req.query.turmaId ? parseInt(req.query.turmaId, 10) : null;
  const teacher = readTeacherPayload(req.cookies['teacher_access']);
  const isAjax = req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest';

  if (!teacher) {
    if (isAjax) return res.status(401).json({ ok: false, message: 'Faça login novamente.' });
    return res.redirect('/avaliacao?message=Faça login para acessar suas turmas.');
  }

  if (!turmaId || !hasEvaluationAccess(req, turmaId, evaluatorName)) {
    if (isAjax) return res.status(403).json({ ok: false, message: 'Acesso à avaliação não liberado.' });
    return res.status(403).send('Acesso à avaliação não liberado.');
  }

  try {
    const evaluator = evaluationService.getOrCreateEvaluator(evaluatorName);
    evaluationService.touchEvaluatorForSession(evaluator.id, turmaId);
    evaluationService.saveScores(evaluator.id, req.body, turmaId);

    if (isAjax) {
      return res.json({ ok: true, message: 'Notas salvas com sucesso!' });
    }

    return res.redirect(`/evaluate/${encodeURIComponent(evaluatorName)}?turmaId=${turmaId}&saved=1`);
  } catch (error) {
    console.error('Erro ao salvar notas:', error);
    if (isAjax) {
      return res.status(500).json({ ok: false, message: 'Erro ao salvar as notas.' });
    }
    return res.status(500).send('Erro ao salvar as notas.');
  }
});

// Endpoints de tempo real: exigem sessão de admin ou de professor.
function requireLiveAuth(req, res, next) {
  if (isAdminAuthenticated(req) || isTeacherAuthenticated(req)) return next();
  return res.status(401).json({ ok: false, message: 'Faça login para continuar.' });
}

const SSE_MAX_PER_IP = 20;
const SSE_MAX_TOTAL = 300;
const SSE_HEARTBEAT_MS = 25 * 1000;
const sseConnections = new Map();
let sseTotal = 0;

app.get('/api/evaluators/status', requireLiveAuth, (req, res) => {
  const turmaId = req.query.turmaId ? parseInt(req.query.turmaId, 10) : null;
  const { hasLiveSession } = getLiveSessionState(turmaId);

  if (!turmaId || !hasLiveSession) {
    return res.json({
      activeCount: 0,
      activeNames: [],
      activeEvaluators: [],
      timeoutMinutes: config.evaluatorOnlineWindowMinutes,
      sessionClosed: true,
    });
  }

  const teacher = getTeacherSession(req);
  const hasAuthorizedEvaluation = Boolean(teacher && hasEvaluationAccess(req, turmaId, teacher.name));
  if (hasAuthorizedEvaluation) {
    const evaluator = evaluationService.getOrCreateEvaluator(teacher.name);
    evaluationService.touchEvaluatorForSession(evaluator.id, turmaId);
  }

  const activeStatus = evaluationService.getActiveEvaluatorStatus(turmaId);
  res.json({
    ...activeStatus,
    activeNames: hasAuthorizedEvaluation ? activeStatus.activeNames : [],
    activeEvaluators: hasAuthorizedEvaluation ? activeStatus.activeEvaluators : [],
    sessionClosed: false,
  });
});

// Resultados em Tempo Real (SEM botão de PDF)
app.get('/results', adminAuthMiddleware, (req, res) => {
  const turmaId = req.query.turmaId ? parseInt(req.query.turmaId, 10) : null;
  const { hasLiveSession } = getLiveSessionState(turmaId);

  if (!turmaId || !hasLiveSession) {
    return res.redirect('/results/history');
  }

  const report = evaluationService.getResultsReport(turmaId);
  const activeSessions = evaluationService.getActiveSessions ? evaluationService.getActiveSessions() : [];
  const activeTurmas = activeSessions.map(s => ({ id: s.turma_id, name: s.turma_name }));
  const liveEvaluatorStatus = hasLiveSession
    ? evaluationService.getActiveEvaluatorStatus(turmaId)
    : {
      activeCount: 0,
      activeNames: [],
      activeEvaluators: [],
      timeoutMinutes: config.evaluatorOnlineWindowMinutes,
    };

  const resultsView = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'results.js'))
    ? 'resultados-svelte'
    : 'resultados';
  const resultPage = {
    ...report,
    turmas: activeTurmas,
    activeTurmas,
    selectedTurmaId: turmaId || '',
    liveEvaluatorStatus,
    sessionClosed: !hasLiveSession,
    updatedAt: new Date().toISOString(),
    canExportPdf: false,
    dynamicTitle: getDynamicTitle(report),
  };
  res.vary('Accept');
  if (req.accepts(['html', 'json']) === 'json') return res.json(resultPage);
  return res.render(resultsView, resultPage);
});

// Exportar PDF (também com filtro opcional por turma)
app.get('/export_pdf', adminAuthMiddleware, async (req, res) => {
  try {
    const turmaId = req.query.turmaId ? parseInt(req.query.turmaId, 10) : null;
    const report = evaluationService.getResultsReport(turmaId);
    const pdfBytes = await buildResultsPdf(report);

    res.setHeader('Content-Type', 'application/pdf');
    // Nome do arquivo inclui o ID da turma se houver filtro
    const filename = turmaId ? `resultados-turma-${turmaId}.pdf` : 'resultados.pdf';
    res.setHeader('Content-Disposition', buildAttachmentDisposition(filename));
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    console.error('Erro ao gerar PDF:', error);
    res.status(500).send('Erro ao gerar PDF');
  }
});

// === NOVA ROTA: PDF do Histórico ===
app.get('/export_pdf/history/:eventId', adminAuthMiddleware, async (req, res) => {
  try {
    // Busca os dados congelados do histórico
    const report = evaluationService.getEvaluationHistoryReport(req.params.eventId);
    if (!report) return res.status(404).send('Histórico não encontrado.');
    
    // Gera o PDF com a biblioteca atual
    const pdfBytes = await buildResultsPdf(report);
    
    res.setHeader('Content-Type', 'application/pdf');
    // Gera um nome de arquivo seguro (ex: historico-Avaliacao-Teste.pdf)
    const filename = `historico-${report.event.title.replace(/[\s\/\\]/g, '_')}.pdf`;
    res.setHeader(
      'Content-Disposition',
      buildAttachmentDisposition(`historico-${report.event.title.replace(/[\s\/\\]/g, '_')}.pdf`)
    );
    res.send(Buffer.from(pdfBytes));
  } catch (error) {
    console.error('Erro ao gerar PDF do histórico:', error);
    res.status(500).send('Erro ao gerar PDF.');
  }
});

// === EXPORTAR EXCEL (.XLSX) ===

// Resultados ao vivo (com filtro opcional por turma)
app.get('/export_excel', adminAuthMiddleware, async (req, res) => {
  try {
    const turmaId = req.query.turmaId ? parseInt(req.query.turmaId, 10) : null;
    const report = evaluationService.getResultsReport(turmaId, { includeExportScores: true });
    const buffer = await buildResultsExcel(report);

    const filename = turmaId ? `resultados-turma-${turmaId}.xlsx` : 'resultados.xlsx';

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', buildAttachmentDisposition(filename));
    res.send(buffer);
  } catch (error) {
    console.error('Erro ao gerar Excel:', error);
    res.status(500).send('Erro ao gerar Excel');
  }
});

// Excel do Histórico
app.get('/export_excel/history/:eventId', adminAuthMiddleware, async (req, res) => {
  try {
    const report = evaluationService.getEvaluationHistoryReport(req.params.eventId);
    if (!report) return res.status(404).send('Histórico não encontrado.');

    const buffer = await buildResultsExcel(report);
    const safeTitle = (report.event?.title || 'historico')
      .replace(/[\s\/\\]+/g, '_')
      .slice(0, 80);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      buildAttachmentDisposition(`historico-${safeTitle}.xlsx`)
    );
    res.send(buffer);
  } catch (error) {
    console.error('Erro ao gerar Excel do histórico:', error);
    res.status(500).send('Erro ao gerar Excel');
  }
});

// === ROTAS DE ADMIN ===

// Login Admin
app.get('/admin/login', (req, res) => {
  const message = req.query.erro === 'sessao_expirada' ? 'A sessão de emergência expirou. Entre novamente.' : null;
  renderAdminLogin(res, message);
});

app.post('/admin/login', (req, res) => {
  const json = req.accepts(['html', 'json']) === 'json';
  const rejectLogin = (message, status) => json
    ? res.status(status).json({ message })
    : renderAdminLogin(res, message, status);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const adminIp = getClientIp(req);
  const adminPairs = [[adminLoginByIp, adminIp], [adminLoginGlobal, 'admin']];
  const adminWait = lockedForAny(adminPairs);
  if (adminWait) {
    return rejectLogin(tooManyAttemptsMessage(adminWait), 429);
  }
  
  if (config.adminPassword && safeEqual(password, config.adminPassword)) {
    clearAll(adminPairs);
    setAdminCookie(res, isSecureRequest(req));
    if (json) return res.json({ redirect: '/admin' });
    return res.redirect('/admin');
  }
  
  failAll(adminPairs);
  return rejectLogin('Senha incorreta.', 401);
});

app.get('/admin/forgot', (req, res) => {
  renderAuthForm(res, 'admin-forgot', null, 200, 'success', 'admin-forgot');
});

app.post('/admin/forgot', requireCsrf, adminResetRequestLimiter, async (req, res) => {
  const genericMessage = 'Se o e-mail estiver cadastrado, enviaremos um código válido por 30 minutos.';
  try {
    await evaluationService.requestAdminResetCode(req.body.email);
  } catch (error) {
    console.error('Falha ao enviar código de emergência do admin:', error.message);
  }
  renderAuthForm(res, 'admin-forgot', genericMessage, 200, 'success', 'admin-forgot');
});

app.get('/admin/emergency-login', (req, res) => {
  renderAuthForm(res, 'admin-emergency', null, 200, 'error', 'admin-emergency-login');
});

app.post('/admin/emergency-login', requireCsrf, (req, res) => {
  const ip = getClientIp(req);
  const email = String(req.body.email || '').trim().toLowerCase();
  const pairs = [[adminEmergencyLoginByIp, ip], [adminEmergencyLoginGlobal, 'admin-emergency']];
  const wait = lockedForAny(pairs);
  if (wait) return renderAuthForm(res, 'admin-emergency', tooManyAttemptsMessage(wait), 429, 'error', 'admin-emergency-login');

  const result = evaluationService.consumeAdminResetCode(email, req.body.code);
  if (!result.ok) {
    failAll(pairs);
    return renderAuthForm(res, 'admin-emergency', 'E-mail ou código inválido ou expirado.', 401, 'error', 'admin-emergency-login');
  }

  clearAll(pairs);
  setAdminCookie(res, isSecureRequest(req), {
    adminAuthMode: 'emergency',
    adminEmergencyUntil: Date.parse(result.sessionExpiresAt),
  });
  return res.redirect('/admin');
});

app.post('/admin/logout', adminAuthMiddleware, requireCsrf, (req, res) => {
  clearAdminCookie(res, isSecureRequest(req));
  res.redirect('/admin/login');
});

// Admin Dashboard
app.get('/admin', adminAuthMiddleware, (req, res) => {
  renderAdminDashboard(req, res, req.query.message ? { type: req.query.type, text: req.query.message } : null);
});

app.get('/admin/session-status', adminAuthMiddleware, (req, res) => {
  const sessions = evaluationService.getActiveSessions().map(({ id, turma_id, turma_name, code, expires_at }) => ({ id, turma_id, turma_name, code, expires_at }));
  return res.json({ sessions, activeCount: evaluationService.getActiveEvaluatorStatus().activeCount, now: Date.now() });
});

app.get('/admin/semester-preflight', adminAuthMiddleware, (_req, res) => {
  res.json({ sessions: evaluationService.getSemesterPreflight() });
});

app.get('/admin/site-eventos', adminAuthMiddleware, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { visao, busca = '', situacao = '' } = req.query;
  if (visao !== undefined) {
    const selection = eventArchiveQuery(req.query);
    if (!selection || typeof visao !== 'string' || !Object.hasOwn(siteEvents.studioViews, visao)
      || typeof busca !== 'string' || busca.length > 120 || !['', 'publicado', 'rascunho'].includes(situacao)) {
      return res.status(400).json({ ok: false, message: 'Confira os filtros dos eventos.' });
    }
    return res.json(siteEvents.listStudio({ ...selection, view: visao, search: busca.trim(), editorial: situacao }));
  }
  res.json({ events: siteEvents.listUpcoming() });
});

app.get('/admin/site-eventos/arquivo', adminAuthMiddleware, (req, res) => {
  const selection = eventArchiveQuery(req.query);
  if (!selection) return res.status(400).json({ ok: false, message: 'Informe um ano e uma página válidos.' });
  return res.json(siteEvents.listArchive(selection.year, selection.page));
});

app.get('/admin/site-eventos/:id/cartaz', adminAuthMiddleware, (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  return sendEventPoster(req, res, false);
});

const eventUpload = express.raw({ type: 'multipart/form-data', limit: siteEvents.MAX_POSTER_BYTES + 16 * 1024 });
app.post('/admin/site-eventos', adminAuthMiddleware, requireCsrf, (req, res, next) => {
  eventUpload(req, res, (error) => {
    if (error?.status === 413) return res.status(413).json({ ok: false, message: 'O cartaz deve ter até 5 MB.' });
    return next(error);
  });
}, async (req, res) => {
  if (!Buffer.isBuffer(req.body)) return res.status(415).json({ ok: false, message: 'Formato de envio inválido.' });
  let form;
  try {
    const upload = new Response(req.body, { headers: { 'Content-Type': req.get('Content-Type') } });
    form = await upload.formData();
  } catch {
    return res.status(400).json({ ok: false, message: 'Não foi possível ler o formulário do evento.' });
  }
  try {
    const id = await siteEvents.saveEvent(form);
    return res.json({ ok: true, id, event: siteEvents.getEvent(id), events: siteEvents.listUpcoming() });
  } catch (error) {
    if (!(error instanceof siteEvents.EventError)) throw error;
    return res.status(error.status).json({ ok: false, message: error.message });
  }
});

// SSE endpoint para clientes ouvirem eventos do servidor (PINs / sessões)
app.get('/events', requireLiveAuth, (req, res) => {
  const watchAuditions = req.query.auditions === '1';
  if (watchAuditions && !getTeacherSession(req)) {
    return res.status(401).json({ ok: false, message: 'Faça login para continuar.' });
  }

  const sseIp = getClientIp(req);
  if (sseTotal >= SSE_MAX_TOTAL || (sseConnections.get(sseIp) || 0) >= SSE_MAX_PER_IP) {
    return res.status(429).json({ ok: false, message: 'Muitas conexões abertas.' });
  }
  sseConnections.set(sseIp, (sseConnections.get(sseIp) || 0) + 1);
  sseTotal += 1;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders && res.flushHeaders();

  let lastAuditions;
  function sendAuditions() {
    // Uma sessão pode expirar sem que a Secretaria envie um evento.
    const teacher = getTeacherSession(req);
    if (!teacher) {
      res.end();
      return;
    }
    const snapshot = JSON.stringify(getPortalTurmas(teacher.id));
    if (snapshot !== lastAuditions) {
      res.write(`event: auditions_status\ndata: ${snapshot}\n\n`);
      lastAuditions = snapshot;
    }
  }

  // batimento periódico: mantém a conexão viva atrás do túnel e detecta clientes mortos
  const heartbeat = setInterval(() => {
    if (watchAuditions) sendAuditions();
    if (!res.writableEnded) res.write(': ping\n\n');
  }, SSE_HEARTBEAT_MS);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  const send = (data) => {
    try {
      const { code, ...safePayload } = data || {};
      res.write(`data: ${JSON.stringify(safePayload)}\n\n`);
    } catch (e) {
      // ignore
    }
  };

  // Envia um ping inicial para confirmar conexão
  send({ event: 'connected', time: new Date().toISOString() });

  const handler = watchAuditions ? sendAuditions : send;
  serverEvents.on('session', handler);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseTotal = Math.max(0, sseTotal - 1);
    const remaining = (sseConnections.get(sseIp) || 1) - 1;
    if (remaining <= 0) sseConnections.delete(sseIp);
    else sseConnections.set(sseIp, remaining);
    serverEvents.removeListener('session', handler);
    try { res.end(); } catch (e) {}
  });
  if (watchAuditions) sendAuditions();
});

// Gerar Código de Sessão
app.post('/admin/generate-code', adminAuthMiddleware, requireCsrf, (req, res) => {
  const turmaId = Number(req.body.turmaId);
  if (!Number.isSafeInteger(turmaId) || turmaId < 1 || !evaluationService.getTurmaById(turmaId)) {
    return respondAdminError(req, res, 'Selecione uma turma válida.');
  }
  evaluationService.generateSessionCode(turmaId);
  // Emite evento para clientes informando que uma sessão foi iniciada (PIN gerado)
  try {
    app.locals.serverEvents.emit('session', { event: 'session_started', turmaId: Number(turmaId) });
  } catch (e) {}

  if (isAjaxRequest(req)) return res.json({ ok: true });
  return res.redirect('/admin#audicao');
});

// Encerrar Sessão
app.post('/admin/end-session', adminAuthMiddleware, requireCsrf, (req, res) => {
  let turmaId;
  if (req.body.turmaId !== undefined || req.body.sessionId !== undefined) {
    turmaId = Number(req.body.turmaId);
    const sessionId = Number(req.body.sessionId);
    if (!Number.isSafeInteger(turmaId) || turmaId < 1 || !Number.isSafeInteger(sessionId) || sessionId < 1) {
      return respondAdminError(req, res, 'Selecione uma sessão válida.');
    }
    if (!evaluationService.endSessionByTurma(turmaId, sessionId)) {
      return respondAdminError(req, res, 'A sessão selecionada mudou ou já foi encerrada.', 409);
    }
  } else {
    evaluationService.endCurrentSession();
  }
  try { app.locals.serverEvents.emit('session', { event: 'session_ended', turmaId }); } catch (e) {}

  if (isAjaxRequest(req)) return res.json({ ok: true });
  return res.redirect('/admin#audicao');
});

app.post('/admin/close-evaluation', adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    const eventId = evaluationService.closeEvaluationEvent(req.body.turmaId, 'admin');
    try { app.locals.serverEvents.emit('session', { event: 'session_closed', turmaId: Number(req.body.turmaId) }); } catch (e) {}
    res.redirect('/admin#audicao');
  } catch (error) {
    renderAdminDashboard(req, res, { type: 'error', text: error.message });
  }
});

// Fechar semestre (para turmas selecionadas)
app.post('/admin/close-semester', adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    // turmaIds pode vir como uma string única ou um array
    let turmaIds = req.body.turmaIds || req.body.turmaId || [];
    if (!Array.isArray(turmaIds)) {
      turmaIds = turmaIds ? [turmaIds] : [];
    }
    // Normaliza para inteiros
    turmaIds = turmaIds.map(id => parseInt(id, 10)).filter(Boolean);

    if (turmaIds.length === 0) {
      if (isAjaxRequest(req)) return respondAdminError(req, res, 'Nenhuma turma selecionada para fechamento.');
      return renderAdminDashboard(req, res, { type: 'error', text: 'Nenhuma turma selecionada para fechamento.' });
    }

    if (isAjaxRequest(req)) {
      const reviewed = req.body.sessionIds;
      const active = evaluationService.getActiveSessions();
      const key = (ids) => ids.map(Number).sort((a, b) => a - b).join(',');
      if (!Array.isArray(reviewed) || key(reviewed) !== key(active.map(session => session.id))
        || key(turmaIds) !== key(active.map(session => session.turma_id))) {
        return respondAdminError(req, res, 'As sessões mudaram. Abra a revisão novamente antes de fechar o semestre.', 409);
      }
    }

    const result = evaluationService.closeSemesterForTurmas(turmaIds, 'admin', { preserveSnapshots: true });

    const successCount = result.successes.length;
    const errorCount = result.errors.length;

    const messages = [];
    if (successCount) messages.push(`${successCount} turma(s) fechada(s) com sucesso.`);
    if (errorCount) messages.push(`${errorCount} erro(s): ${result.errors.map(e => `Turma ${e.turmaId}: ${e.error}`).join('; ')}`);

    // Emite eventos de sessão encerrada para as turmas que foram fechadas
    try {
      result.successes.forEach(tid => app.locals.serverEvents.emit('session', { event: 'session_closed', turmaId: Number(tid) }));
    } catch (e) {}

    if (isAjaxRequest(req)) return res.json({ ok: errorCount === 0, message: messages.join(' '), successCount, errorCount });
    return renderAdminDashboard(req, res, { type: errorCount ? 'error' : 'success', text: messages.join(' ') });
  } catch (error) {
    if (isAjaxRequest(req)) return respondAdminError(req, res, 'Não foi possível concluir o fechamento. Confira o histórico antes de tentar novamente.', 500);
    return renderAdminDashboard(req, res, { type: 'error', text: String(error.message || error) });
  }
});

// Reabrir semestre (cria nova sessão) para uma turma específica
app.post('/admin/reopen-semester', adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    const turmaId = req.body.turmaId ? parseInt(req.body.turmaId, 10) : null;
    if (!turmaId) return renderAdminDashboard(req, res, { type: 'error', text: 'Turma não informada.' });

    const code = evaluationService.reopenSemesterForTurma(turmaId, 'admin');
    try { app.locals.serverEvents.emit('session', { event: 'session_started', turmaId: Number(turmaId) }); } catch (e) {}
    renderAdminDashboard(req, res, { type: 'success', text: `Semestre reaberto. Novo código de sessão: ${code}` });
  } catch (error) {
    renderAdminDashboard(req, res, { type: 'error', text: String(error.message || error) });
  }
});

function showTemporaryTeacherAccess(req, res, access) {
  res.set('Cache-Control', 'no-store');
  if (req.xhr) return res.json({ ok: true, ...access });
  return res.render('admin-teacher-access', { access });
}

app.post('/admin/teacher/add', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { name, email } = req.body;
  const teacherName = cleanText(name, 100);
  if (!teacherName) return respondAdminError(req, res, 'Informe o nome do professor.');

  const password = String(req.body.password || '').trim();
  if (password && password !== evaluationService.DEFAULT_TEACHER_PASSWORD) {
    const error = validatePassword(password, { name: teacherName });
    if (error) return respondAdminError(req, res, error);
  }

  try {
    evaluationService.addTeacher({ name: teacherName, email, password });
  } catch (error) {
    return respondAdminError(req, res, error.message || 'Não foi possível cadastrar o professor.');
  }
  return renderAdminDashboard(req, res, { type: 'success', text: `Professor ${teacherName} cadastrado.` });
});

app.post('/admin/teacher/temporary-access', adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    return showTemporaryTeacherAccess(req, res, evaluationService.issueTemporaryTeacherAccess(Number(req.body.teacherId)));
  } catch (error) {
    return respondAdminError(req, res, error.message || 'Não foi possível gerar a credencial.');
  }
});

app.post('/admin/teacher/update', adminAuthMiddleware, requireCsrf, (req, res) => {
  const teacherId = Number.parseInt(req.body.teacherId, 10);
  const email = req.body.email;
  const password = String(req.body.password || '').trim();

  if (password) {
    const passwordError = validatePassword(password);
    if (passwordError) return respondAdminError(req, res, passwordError);
  }

  try {
    evaluationService.updateTeacherProfile(teacherId, email, password);
  } catch (error) {
    return respondAdminError(req, res, error.message || 'Não foi possível atualizar o professor.');
  }

  renderAdminDashboard(req, res, { type: 'success', text: 'Dados do professor atualizados.' });
});

app.post('/admin/teacher/reset-code', adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    const teacherId = Number.parseInt(req.body.teacherId, 10);
    if (Number(evaluationService.getTeacherById(teacherId)?.must_change_password) === 1) {
      throw new Error('O professor recebe o código por e-mail no primeiro acesso.');
    }
    const { pin, expiresAt } = evaluationService.generateResetPin(teacherId);
    const isAjax = req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest';
    if (isAjax) return res.json({ ok: true, pin, expiresAt });
    return res.redirect('/admin#professores');
  } catch (error) {
    const isAjax = req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest';
    if (isAjax) return res.status(400).json({ ok: false, message: error.message });
    return res.redirect(`/admin?type=error&message=${encodeURIComponent(error.message || 'Não foi possível gerar o código.')}`);
  }
});

// Redefinir Senha Professor
app.post('/admin/teacher/reset-password', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { teacherId, newPassword } = req.body;
  const newPasswordError = validatePassword(newPassword);
  if (newPasswordError) {
    return respondAdminError(req, res, newPasswordError);
  }
  if (!evaluationService.getTeacherById(Number(teacherId))) {
    return respondAdminError(req, res, 'Professor ativo não encontrado.');
  }
  evaluationService.resetTeacherPassword(teacherId, newPassword);

  renderAdminDashboard(req, res, { type: 'success', text: 'Senha redefinida com sucesso.' });
});

// Aceita também a ação das versões anteriores da Secretaria.
app.post(['/admin/teacher/deactivate', '/admin/teacher/delete'], adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    evaluationService.deactivateTeacher(Number(req.body.teacherId));
    return renderAdminDashboard(req, res, { type: 'success', text: 'Acesso do professor desativado. As avaliações foram preservadas.' });
  } catch (error) {
    return respondAdminError(req, res, error.message);
  }
});

// Criar Turma
app.post('/admin/turma/add', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { name, teacherId, ritmosAvaliados } = req.body;
  const turmaName = cleanText(name, 100);
  const turmaTeacherId = Number.parseInt(teacherId, 10);
  if (!turmaName) {
    return respondAdminError(req, res, 'Informe o nome da turma.');
  }
  if (!evaluationService.getTeacherById(turmaTeacherId)) {
    return respondAdminError(req, res, 'Professor responsável inválido.');
  }
  evaluationService.createTurma(turmaName, turmaTeacherId, cleanText(ritmosAvaliados, 200));

  const message = 'Turma criada com sucesso.';
  if (isAjaxRequest(req)) return renderAdminDashboard(req, res, { type: 'success', text: message });
  return res.redirect(303, `/admin?type=success&message=${encodeURIComponent(message)}#turmas`);
});

app.post('/admin/turma/ritmos', adminOrTeacherAuthMiddleware, requireCsrf, (req, res) => {
  const { turmaId, ritmosAvaliados } = req.body;
  const { isTeacher, user } = getAuthDetails(req);

  try {
    const turma = evaluationService.getTurmaById(turmaId);
    if (!turma) throw new Error('Turma não encontrada.');

    if (isTeacher && user.id !== turma.teacher_id) {
      return res.status(403).send('Acesso negado. Esta turma não pertence ao seu perfil de professor.');
    }

    evaluationService.updateTurmaRitmos(turmaId, ritmosAvaliados);
    res.redirect(`/admin/turma/${turmaId}?type=success&message=${encodeURIComponent('Ritmos atualizados com sucesso.')}#ritmos`);
  } catch (error) {
    res.redirect(`/admin/turma/${turmaId}?type=error&message=${encodeURIComponent(error.message || 'Erro ao atualizar ritmos.')}#ritmos`);
  }
});

// Adicionar Aluno (Admin)
app.post('/admin/candidate/add', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { gender, status, turmaId } = req.body;
  const name = cleanText(req.body.name, 120);
  if (!name) {
    return respondAdminError(req, res, 'Informe o nome do aluno.');
  }
  
  evaluationService.createCandidate({ 
    name, 
    gender, 
    presence: '0%',
    status,
    turma_id: turmaId ? parseInt(turmaId, 10) : null 
  });

  renderAdminDashboard(req, res, { type: 'success', text: `Aluno ${name} cadastrado com sucesso!` });
});

app.post('/admin/candidate/bulk/preview', adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    const preview = evaluationService.previewCandidatesBulk(req.body);
    return res.json({ ok: true, preview });
  } catch (error) {
    return res.status(400).json({ ok: false, message: error.message });
  }
});

app.post('/admin/candidate/bulk', adminAuthMiddleware, requireCsrf, (req, res) => {
  const isAjax = req.xhr;
  try {
    const result = evaluationService.addCandidatesBulk(req.body);
    if (result.preview) {
      if (!isAjax) return res.redirect('/admin#alunos');
      return res.status(409).json({ ok: false, message: 'A lista mudou. Confira a nova prévia antes de salvar.', preview: result.preview });
    }
    const added = result.created === 1 ? '1 aluno cadastrado.' : `${result.created} alunos cadastrados.`;
    const skipped = result.skipped.length;
    const message = added + (skipped ? ` ${skipped === 1 ? '1 nome ignorado' : `${skipped} nomes ignorados`}.` : '');
    if (isAjax) {
      const turmaId = Number(req.body.turmaId);
      const candidates = evaluationService.getCandidatesByTurma(turmaId);
      return res.json({ ok: true, message, ...result, turmaId, candidates });
    }
    return res.redirect('/admin#alunos');
  } catch (error) {
    if (isAjax) return res.status(400).json({ ok: false, message: error.message });
    return res.redirect('/admin#alunos');
  }
});

app.post('/admin/candidate/status', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { candidateId, status, turmaId } = req.body;
  try {
    evaluationService.updateCandidateStatus(candidateId, status);
    res.redirect(`/admin/turma/${turmaId}#alunos`);
  } catch (error) {
    res.redirect(`/admin/turma/${turmaId}?type=error&message=${encodeURIComponent(error.message || 'Erro ao atualizar status.')}#alunos`);
  }
});

app.get('/admin/turma/:id/students-simple', adminAuthMiddleware, (req, res) => {
  const turmaId = Number.parseInt(req.params.id, 10);
  if (!turmaId) return res.status(400).json({ ok: false, error: 'Turma inválida.' });
  res.json({ ok: true, students: evaluationService.getStudentsSimpleByTurma(turmaId) });
});

app.post('/admin/turma/candidate/remove', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { candidateId, turmaId } = req.body;
  try {
    const candidate = evaluationService.removeCandidateFromTurma(candidateId, turmaId);
    const name = candidate?.name || 'Aluno';
    res.redirect(`/admin/turma/${turmaId}?type=success&message=${encodeURIComponent(`“${name}” desvinculado da turma.`)}#alunos`);
  } catch (error) {
    res.redirect(`/admin/turma/${turmaId}?type=error&message=${encodeURIComponent(error.message || 'Erro ao desvincular aluno.')}#alunos`);
  }
});

// Vincular Alunos à Turma
app.get('/admin/turma/:id/vinculos', adminAuthMiddleware, (req, res) => {
  const turmaId = Number(req.params.id);
  if (!evaluationService.getTurmas().some(({ id }) => id === turmaId)) {
    return res.status(404).json({ message: 'A turma não está mais disponível.' });
  }
  const students = evaluationService.getCandidatesByTurma('all')
    .map(({ id, name, turma_id }) => ({ id, name, turma_id }));
  return res.json({ students });
});

app.post('/admin/turma/assign', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { turmaId, candidates, snapshot } = req.body;
  const isId = (value) => ['string', 'number'].includes(typeof value)
    && /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
  const selected = [candidates ?? []].flat();
  if (!isId(turmaId) || !selected.every(isId) || (snapshot !== undefined && typeof snapshot !== 'string')) {
    return respondAdminError(req, res, 'Confira a turma e os alunos selecionados.');
  }
  const error = evaluationService.replaceTurmaCandidates(Number(turmaId), selected.map(Number), snapshot);
  if (error) return respondAdminError(req, res, error, 409);
  renderAdminDashboard(req, res, { type: 'success', text: 'Alunos vinculados com sucesso.' });
});

// Visualizar detalhes de uma turma (lista de alunos)
app.get('/admin/turma/:id', adminOrTeacherAuthMiddleware, async (req, res) => {
  const { isAdmin, isTeacher, user } = getAuthDetails(req);
  const turmaId = parseInt(req.params.id, 10);
  const turmas = evaluationService.getTurmas();
  const turma = turmas.find(t => t.id === turmaId);
  
  if (isTeacher && turma && user.id !== turma.teacher_id) {
    return res.status(403).send('Acesso negado. Esta turma não pertence ao seu perfil de professor.');
  }
  
  if (!turma) {
    return res.status(404).send('Turma não encontrada');
  }
  
  const candidates = evaluationService.getCandidatesByTurma(turmaId);
  const attendanceView = classroomAttendanceView(turma.total_aulas, evaluationService.getAttendanceSummary(turmaId));
  
  const detailView = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'admin-turma.js'))
    ? 'admin-turma-svelte'
    : 'admin-turma-detalhes';
  res.render(detailView, {
    isAdmin,
    isTeacher,
    user,
    ...getAuthDetails(req),
    turma,
    candidates,
    attendanceView,
    message: req.query.message ? {
      type: req.query.type === 'success' ? 'success' : 'error',
      text: req.query.message,
    } : null,
  });
});

app.post('/admin/turma/:id/aulas', adminOrTeacherAuthMiddleware, requireCsrf, (req, res) => {
  const { isTeacher, user } = getAuthDetails(req);
  const turmaId = req.params.id;
  const turma = evaluationService.getTurmaById(turmaId);
  
  if (isTeacher && turma && user.id !== turma.teacher_id) {
    return res.status(403).send('Acesso negado. Esta turma não pertence ao seu perfil de professor.');
  }

  try {
    evaluationService.setAttendanceForTurma(turmaId, req.body);
    res.redirect(`/admin/turma/${turmaId}?type=success&message=${encodeURIComponent('Presença atualizada com sucesso.')}`);
  } catch (error) {
    res.redirect(`/admin/turma/${turmaId}?type=error&message=${encodeURIComponent(error.message || 'Erro ao salvar presença.')}`);
  }
});

function handleCandidateDeletion(req, res, onlyUnassigned) {
  const candidateId = Number(req.body.candidateId || req.body.id);
  const isAjax = req.xhr || req.headers.accept?.includes('application/json');
  try {
    if (!Number.isSafeInteger(candidateId) || candidateId <= 0) throw new Error('ID do aluno inválido.');
    const result = evaluationService.deleteCandidate(candidateId, { onlyUnassigned });
    if (isAjax) return res.json({ ok: true, ...result });
    return res.redirect('/admin#alunos');
  } catch (error) {
    if (isAjax) return res.status(400).json({ ok: false, error: error.message || 'Erro ao remover aluno.' });
    return res.redirect(`/admin#alunos`);
  }
}

app.post('/admin/candidate/delete', adminAuthMiddleware, requireCsrf, (req, res) => handleCandidateDeletion(req, res, false));
app.post('/admin/candidate/unassigned/delete', adminAuthMiddleware, requireCsrf, (req, res) => handleCandidateDeletion(req, res, true));

// Rota para renomear a turma (Admin)
app.post('/admin/turma/rename', adminAuthMiddleware, requireCsrf, (req, res) => {
    const { turmaId, newName } = req.body;
    try {
        evaluationService.updateTurmaName(turmaId, cleanText(newName, 100));
        // Redireciona de volta para a página de detalhes da turma com mensagem de sucesso
        res.redirect(`/admin/turma/${turmaId}?type=success&message=${encodeURIComponent('Nome da turma atualizado com sucesso.')}#configuracoes`);
    } catch (error) {
        res.redirect(`/admin/turma/${turmaId}?type=error&message=${encodeURIComponent(error.message || 'Erro ao renomear turma.')}#configuracoes`);
    }
});

// Excluir Turma
app.post('/admin/turma/delete', adminAuthMiddleware, requireCsrf, (req, res) => {
  const { turmaId } = req.body;
  if (recruitment.usesTurma(Number(turmaId))) {
    return respondAdminError(req, res, 'Esta turma está vinculada a uma seleção de bolsistas em andamento.', 409);
  }
  evaluationService.deleteTurma(turmaId);

  renderAdminDashboard(req, res, { type: 'success', text: 'Turma removida com sucesso.' });
});

// Histórico de Avaliações (Lista)
app.get('/results/history', adminAuthMiddleware, (req, res) => {
  const history = evaluationService.getEvaluationHistory();
  const historyView = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'history.js'))
    ? 'historico-svelte'
    : 'historico';
  res.render(historyView, {
    history,
    message: req.query.message ? {
      type: req.query.type === 'success' ? 'success' : 'error',
      text: req.query.message,
    } : null,
  });
});

// Excluir um evento do histórico oficial
app.post('/admin/history/delete', adminAuthMiddleware, requireCsrf, (req, res) => {
  try {
    evaluationService.deleteEvaluationHistoryEvent(req.body.eventId);
    res.redirect(`/results/history?type=success&message=${encodeURIComponent('Histórico removido com sucesso.')}`);
  } catch (error) {
    res.redirect(`/results/history?type=error&message=${encodeURIComponent(error.message || 'Erro ao remover histórico.')}`);
  }
});

app.get('/results/history/:eventId', adminAuthMiddleware, (req, res) => {
  const report = evaluationService.getEvaluationHistoryReport(req.params.eventId);
  if (!report) return res.status(404).send('Histórico não encontrado');

  const resultsView = fs.existsSync(path.join(__dirname, 'static', 'app-svelte', 'results.js'))
    ? 'resultados-svelte'
    : 'resultados';
  res.render(resultsView, {
    ...report,
    turmas: evaluationService.getTurmas(),
    selectedTurmaId: report.event.turma_id || '',
    historicalEvent: report.event,
    canExportPdf: true,
    dynamicTitle: getDynamicTitle(report),
  });
});

// --- Login por biometria (WebAuthn) ---
registerFacultyRoutes(app, { adminAuthMiddleware, requireCsrf, getAdminPayload, cleanText, showTemporaryTeacherAccess, respondAdminError });
registerWebauthnRoutes(app, {
  requireCsrf,
  getTeacherSession,
  adminAuthMiddleware,
  setTeacherCookie,
  isSecureRequest,
  isAdminAuthenticated,
  getAdminPayload,
  setAdminCookie,
});

// --- Página não encontrada e tratador de erros (nunca vaza stack trace) ---
app.use((req, res) => {
  if (req.accepts(['html', 'json']) === 'json') {
    return res.status(404).json({ ok: false, message: 'Não encontrado.' });
  }
  return res.status(404).send('Página não encontrada.');
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const status = Number(err.status || err.statusCode);
  const safeStatus = status >= 400 && status < 500 ? status : 500;
  if (safeStatus === 500) console.error('Erro não tratado:', err);

  const message = safeStatus === 500 ? 'Erro interno. Tente novamente.' : 'Requisição inválida.';
  if (req.is('application/json') || req.accepts(['html', 'json']) === 'json') {
    return res.status(safeStatus).json({ ok: false, success: false, message });
  }
  return res.status(safeStatus).send(message);
});

// Iniciar servidor
const PORT = config.port;
const HOST = config.host;

if (require.main === module) {
app.listen(PORT, HOST, (error) => {
  if (error) {
    console.error(`Falha ao iniciar o servidor em ${HOST}:${PORT} — ${error.message}`);
    process.exitCode = 1;
    return;
  }

  console.log(`\n🎯 Servidor rodando em:`);
  
  const urls = getNetworkUrls(HOST, PORT, config.publicBaseUrl);
  urls.forEach((url, index) => {
    console.log(`   ${index === 0 ? '📱' : '💻'} ${url}`);
  });
  
  // Gerar QR Code para o primeiro URL (geralmente o localhost ou URL pública)
  const primaryUrl = urls[0];
  console.log('\n📲 QR Code de acesso rápido:');
  
  QRCode.toString(primaryUrl, { type: 'terminal', small: true }, (err, qrCode) => {
    if (err) {
      console.error('Erro ao gerar QR Code:', err);
      return;
    }
    console.log(qrCode);
    console.log(`\n✨ Aponte a câmera do celular para o QR Code acima!\n`);
  });
  
  console.log('');
  socialMetrics.start();
});
}

module.exports = app;
