const { runInTransaction } = require('../db');
const profiles = require('../services/faculty-service');
const accounts = require('../services/evaluation-service');
const webauthn = require('../services/webauthn-service');
const { validatePassword } = require('../utils/security');

function registerFacultyRoutes(app, { adminAuthMiddleware, requireCsrf, getAdminPayload, cleanText, showTemporaryTeacherAccess, respondAdminError }) {
  function noStore(_req, res, next) {
    res.set('Cache-Control', 'no-store');
    next();
  }

  app.get('/admin/faculty', adminAuthMiddleware, noStore, (_req, res) => {
    res.json({ teachers: accounts.getTeacherList(), credentialCounts: webauthn.countByTeacher() });
  });

  app.get('/admin/faculty/:id/profile', adminAuthMiddleware, noStore, (req, res) => {
    try {
      res.json(profiles.getProfile(Number(req.params.id)));
    } catch (error) {
      res.status(404).json({ message: error.message });
    }
  });

  app.post('/admin/faculty/register', adminAuthMiddleware, requireCsrf, noStore, (req, res) => {
    try {
      const name = cleanText(req.body.name, 100);
      if (!name) throw new Error('Informe o nome do professor.');
      const access = runInTransaction(() => {
        const account = accounts.registerTeacherWithTemporaryAccess(name, req.body.email);
        profiles.record(account.teacherId, 'conta.cadastrar', getAdminPayload(req));
        return account;
      });
      if (!req.is('application/json')) return showTemporaryTeacherAccess(req, res, access);
      return res.status(201).json({ access });
    } catch (error) {
      if (!req.is('application/json')) return respondAdminError(req, res, error.message);
      return res.status(400).json({ message: error.message });
    }
  });

  app.post('/admin/faculty/:id/:action', adminAuthMiddleware, requireCsrf, noStore, (req, res) => {
    const id = Number(req.params.id);
    const action = req.params.action;
    const session = getAdminPayload(req);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ message: 'Professor inválido.' });

    try {
      if (action === 'draft') return res.json(profiles.saveDraft(id, req.body, session));
      if (action === 'publish' || action === 'unpublish') {
        if (req.body.confirmed !== true) throw new Error('Confirme a alteração de publicação.');
        return res.json(profiles.changePublication(id, action, req.body.revision, session));
      }
      const result = runInTransaction(() => {
        const teacher = accounts.getTeacherById(id);
        if (!teacher && action !== 'temporary' && action !== 'delete') throw new Error('Professor ativo não encontrado.');
        let result = {};
        switch (action) {
          case 'contact':
            accounts.updateTeacherProfile(id, req.body.email, '', { emailRequired: false });
            break;
          case 'temporary':
            if (req.body.confirmed !== true) throw new Error('Confirme a emissão da credencial.');
            result.access = accounts.issueTemporaryTeacherAccess(id);
            break;
          case 'reset-code':
            if (teacher.must_change_password) throw new Error('Emita uma nova credencial para concluir o primeiro acesso.');
            result.access = { name: teacher.name, ...accounts.generateResetPin(id) };
            break;
          case 'password': {
            if (teacher.must_change_password) throw new Error('Emita uma nova credencial para concluir o primeiro acesso.');
            if (req.body.confirmed !== true) throw new Error('Confirme a redefinição da senha.');
            const error = validatePassword(req.body.password, { name: teacher.name });
            if (error || String(req.body.password).trim() === accounts.DEFAULT_TEACHER_PASSWORD) {
              throw new Error(error || 'Escolha uma senha diferente da credencial antiga da escola.');
            }
            accounts.resetTeacherPassword(id, req.body.password);
            break;
          }
          case 'revoke':
            if (req.body.confirmed !== true) throw new Error('Confirme a revogação das chaves.');
            webauthn.revokeAll(id);
            break;
          case 'deactivate':
            if (req.body.confirmed !== true) throw new Error('Confirme a desativação da conta.');
            accounts.deactivateTeacher(id);
            break;
          case 'delete':
            if (req.body.confirmed !== true) throw new Error('Confirme a exclusão do professor.');
            profiles.removeProfile(id);
            accounts.deleteTeacher(id);
            break;
          default:
            return null;
        }
        profiles.record(id, `conta.${action}`, session);
        return result;
      });
      return result ? res.json(result) : res.status(404).json({ message: 'Operação desconhecida.' });
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
  });

  app.get('/equipe', noStore, (_req, res) => {
    res.render('faculty-public', { profiles: profiles.listPublished(), profile: null, missing: false });
  });

  app.get('/equipe/:slug', noStore, (req, res) => {
    const profile = profiles.getPublished(req.params.slug);
    return res.status(profile ? 200 : 404).render('faculty-public', { profile, missing: !profile });
  });

  app.get('/api/equipe/:slug', noStore, (req, res) => {
    const profile = profiles.getPublished(req.params.slug);
    return profile ? res.json(profile) : res.status(404).json({ message: 'Perfil não encontrado.' });
  });

  app.get('/api/equipe/:slug/foto', noStore, (req, res) => {
    const photo = profiles.getPublishedPortrait(req.params.slug);
    return photo ? res.type('jpeg').send(photo) : res.status(404).end();
  });
}

module.exports = { registerFacultyRoutes };
