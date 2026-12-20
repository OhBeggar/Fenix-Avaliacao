const { isAdminAuthenticated } = require('../utils/admin-auth');
const evaluations = require('../services/evaluation-service');
const recruitment = require('../services/recruitment-service');
const { getCriteriaFor } = require('../constants');
const { runInTransaction } = require('../db');

const root = '/api/audicao-offline';
const scorePattern = /^(?:[1-9]|10)?$/;

function registerOfflineAuditionRoutes(app, { getTeacherSession, hasEvaluationAccess, requireCsrf }) {
  function evaluationContext(req, res, next) {
    const teacher = getTeacherSession(req);
    if (!teacher) return res.status(401).json({ message: 'Entre novamente na Área do professor.' });
    const turmaId = Number(req.params.id);
    const session = evaluations.getOpenEvaluationSessionForTurma(turmaId);
    if (!session || !hasEvaluationAccess(req, turmaId, teacher.name)) {
      return res.status(409).json({ message: 'A avaliação está encerrada ou o PIN precisa ser validado novamente.' });
    }
    req.offlineEvaluation = { turmaId, session, teacher };
    next();
  }

  app.get(root + '/notas/:id', evaluationContext, (req, res) => {
    const { turmaId, session, teacher } = req.offlineEvaluation;
    const evaluator = evaluations.getOrCreateEvaluator(teacher.name);
    const scores = evaluations.getEvaluatorScores(evaluator.id, turmaId);
    const candidates = evaluations.getCandidatesByTurma(turmaId).map(({ id, name, gender }) => ({
      id,
      name: name.trim().split(/\s+/).slice(0, 2).join(' '),
      criteria: getCriteriaFor(gender),
      scores: scores[id] || {},
    }));
    res.json({
      csrf: res.locals.csrfToken,
      workspace: {
        owner: teacher.id, session: session.id, title: evaluations.getTurmaById(turmaId).name,
        expiresAt: Math.min(Date.now() + 12 * 60 * 60 * 1000, Date.parse(session.expires_at) || Infinity),
        candidates,
      },
    });
  });

  app.post(root + '/notas/:id', evaluationContext, requireCsrf, (req, res) => {
    const { turmaId, session, teacher } = req.offlineEvaluation;
    const { owner, session: originalSession, changes } = req.body || {};
    if (owner !== teacher.id || originalSession !== session.id) {
      return res.status(409).json({ message: 'Esta fila pertence a outro professor ou a outra sessão.' });
    }
    if (!Array.isArray(changes) || !changes.length || changes.length > 150) {
      return res.status(400).json({ message: 'Envie de 1 a 150 notas por lote.' });
    }
    const criteria = new Map(evaluations.getCandidatesByTurma(turmaId)
      .map(({ id, gender }) => [id, getCriteriaFor(gender)]));
    const keys = new Set();
    for (const change of changes) {
      const { id, criterion, base, value } = change || {};
      const key = id + '_' + criterion;
      if (!criteria.get(id)?.includes(criterion) || keys.has(key)
        || typeof base !== 'string' || typeof value !== 'string'
        || !scorePattern.test(base) || !scorePattern.test(value)) {
        return res.status(400).json({ message: 'O lote contém uma nota ou um candidato inválido.' });
      }
      keys.add(key);
    }

    const conflicts = runInTransaction(() => {
      const evaluator = evaluations.getOrCreateEvaluator(teacher.name);
      const scores = evaluations.getEvaluatorScores(evaluator.id, turmaId);
      const found = [];
      const updates = Object.create(null);
      for (const { id, criterion, base, value } of changes) {
        const current = String(scores[id]?.[criterion] ?? '');
        if (current === value) continue;
        if (current === base) updates[id + '_' + criterion] = value;
        else found.push({ id, criterion, current });
      }
      if (Object.keys(updates).length) evaluations.saveScores(evaluator.id, updates, turmaId);
      evaluations.touchEvaluatorForSession(evaluator.id, turmaId);
      return found;
    });
    return res.json({ conflicts });
  });

  function receptionContext(req, res, next) {
    if (!isAdminAuthenticated(req)) return res.status(401).json({ message: 'Entre novamente na Secretaria.' });
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ message: 'Edição inválida.' });
    try {
      nextForReception(req, res, id);
    } catch (error) {
      if (!(error instanceof recruitment.RecruitmentError)) return next(error);
      return res.status(error.status).json({ message: error.message });
    }
  }

  function nextForReception(req, res, id) {
    if (req.method === 'GET') {
      return res.json({ csrf: res.locals.csrfToken, workspace: recruitment.offlineReception(id) });
    }
    const { arrivals } = req.body || {};
    if (!Array.isArray(arrivals) || !arrivals.length || arrivals.length > 150
      || !arrivals.every(item => Number.isSafeInteger(item?.id) && item.id > 0 && Number.isSafeInteger(item.capturedAt))) {
      return res.status(400).json({ message: 'Envie de 1 a 150 inscrições válidas por lote.' });
    }
    return res.json({ rejected: recruitment.syncOfflineArrivals(id, arrivals) });
  }

  app.get(root + '/recepcao/:id', receptionContext);
  app.post(root + '/recepcao/:id', requireCsrf, receptionContext);
}

module.exports = { registerOfflineAuditionRoutes };
