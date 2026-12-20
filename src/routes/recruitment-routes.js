const { randomBytes } = require('node:crypto');
const QRCode = require('qrcode');
const recruitment = require('../services/recruitment-service');
const { sendRecruitmentReceipt } = require('../services/mail-service');
const { safeEqual } = require('../utils/security');
const { requestLimiter } = require('../utils/rate-limit');
const { selectionView } = require('../utils/recruitment-public');
const { posterOptions, resultSettings, editionPath, officialPage, createPoster, exportPoster } = require('../services/recruitment-poster');
const { whatsappUrl } = require('../data/site-contact.mjs');

const publicPath = '/seja-bolsista';
const adminPath = '/admin/bolsistas';
const csrfCookie = 'fenix_bolsistas_csrf';
const limited = requestLimiter({ windowMs: 60_000, max: 20 });
const privateLookupLimit = requestLimiter({ windowMs: 60_000, max: 12 });
const previewLimit = requestLimiter({ windowMs: 60_000, max: 90 });
const exportLimit = requestLimiter({ windowMs: 60_000, max: 18 });
const mediaTypes = { png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', zip: 'application/zip' };

function id(value) {
  const number = Number(value);
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
    throw new recruitment.RecruitmentError('Identificador inválido.');
  }
  return number;
}

function render(res, edition, options = {}) {
  res.set('Cache-Control', 'no-store');
  return res.render('recruitment', {
    edition, days: recruitment.days, selection: selectionView(edition, options.receipt), whatsappUrl,
    resultConsultationDays: recruitment.RESULT_CONSULTATION_DAYS,
    form: {}, token: '', error: '', receipt: null, resultFeedback: '', ...options,
  });
}

function registerRecruitmentRoutes(app, { adminAuthMiddleware, requireCsrf, isSecureRequest }) {
  app.get('/em-breve', (req, res) => res.redirect(publicPath));

  app.get(publicPath, (req, res) => {
    let edition;
    try {
      edition = recruitment.publicEdition(req.query.edicao === undefined ? null : id(req.query.edicao));
    } catch (error) {
      if (!(error instanceof recruitment.RecruitmentError)) throw error;
      return render(res.status(error.status), null, { error: error.message });
    }
    if (!edition && req.query.edicao !== undefined) {
      return render(res.status(404), null, { error: 'Edição indisponível.' });
    }
    let token = req.cookies[csrfCookie];
    if ((edition?.open || edition?.results?.total) && !/^[a-f0-9]{48}$/.test(token || '')) {
      token = randomBytes(24).toString('hex');
      res.cookie(csrfCookie, token, { httpOnly: true, sameSite: 'strict', secure: isSecureRequest(req), path: publicPath });
    }
    return render(res, edition, { token });
  });

  app.post(`${publicPath}/:id/inscricao`, limited, async (req, res) => {
    const token = req.cookies[csrfCookie];
    const form = req.body || {};
    let editionId;
    try {
      editionId = id(req.params.id);
      if (!token || typeof form._csrf !== 'string' || !safeEqual(form._csrf, token)) {
        throw new recruitment.RecruitmentError('Atualize a página da edição antes de enviar a inscrição.', 403);
      }
      const registration = recruitment.register(editionId, form);
      const qr = await QRCode.toBuffer(registration.qrToken, { width: 320, errorCorrectionLevel: 'M' });
      let emailStatus = '';
      if (registration.email) {
        try {
          await sendRecruitmentReceipt(registration, qr);
          emailStatus = 'sent';
        } catch {
          emailStatus = 'unavailable';
        }
      }
      return render(res.status(201), registration.edition, { receipt: {
        protocol: registration.protocol, qr: `data:image/png;base64,${qr.toString('base64')}`, emailStatus,
        resultKey: registration.resultKey,
        text: 'data:text/plain;charset=utf-8,' + encodeURIComponent([
          'Centro de Danças Fênix · Comprovante de inscrição', registration.edition.title,
          'Número de inscrição: ' + registration.protocol, 'Chave privada do resultado: ' + registration.resultKey,
          'Consulta: ' + (officialPage(editionId, 'results')?.href || editionPath(editionId, 'results')),
          'Guarde este arquivo e não compartilhe a chave privada.',
        ].join('\n')),
      } });
    } catch (error) {
      if (!(error instanceof recruitment.RecruitmentError)) throw error;
      const edition = editionId ? recruitment.publicEdition(editionId) : null;
      return render(res.status(error.status), edition, { token: token || '', form, error: error.message });
    }
  });

  app.post(`${publicPath}/:id/resultado`, privateLookupLimit, (req, res) => {
    let edition;
    const token = req.cookies[csrfCookie];
    try {
      const editionId = id(req.params.id);
      edition = recruitment.publicEdition(editionId);
      if (!edition) throw new recruitment.RecruitmentError('Edição indisponível.', 404);
      if (!token || typeof req.body?._csrf !== 'string' || !safeEqual(token, req.body._csrf)) {
        throw new recruitment.RecruitmentError('Atualize a página antes de consultar o resultado.', 403);
      }
      const matched = recruitment.lookupPrivateResult(editionId, req.body?.key);
      return render(res, edition, {
        token, resultFeedback: matched
          ? 'Sua seleção está confirmada. Confira as orientações da edição ou fale com a Secretaria.'
          : 'A chave não confirmou uma seleção nesta edição. Confira o comprovante ou fale com a Secretaria.',
      });
    } catch (error) {
      if (!(error instanceof recruitment.RecruitmentError)) throw error;
      return render(res.status(error.status), edition, { token, error: error.message });
    }
  });

  const sendMedia = (res, data, type, name) => res.set('Cache-Control', 'no-store')
    .attachment(name + '.' + type).type(mediaTypes[type]).send(data);
  const publicationAction = (action) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      return await action(req, res);
    } catch (error) {
      if (!(error instanceof recruitment.RecruitmentError)) throw error;
      return res.status(error.status).json({ message: error.message });
    }
  };
  const api = `${adminPath}/api`;
  const handle = (action) => (req, res) => {
    try {
      res.json(action(req));
    } catch (error) {
      if (!(error instanceof recruitment.RecruitmentError)) throw error;
      res.status(error.status).json({ message: error.message });
    }
  };
  app.get(api, adminAuthMiddleware, handle(() => ({ editions: recruitment.listEditions(), days: recruitment.days })));
  app.get(`${api}/:id`, adminAuthMiddleware, handle((req) => recruitment.panel(id(req.params.id))));
  app.post(api, adminAuthMiddleware, requireCsrf, handle((req) => ({ edition: recruitment.saveEdition(req.body || {}) })));
  app.post(`${api}/:id/etapa`, adminAuthMiddleware, requireCsrf, handle((req) => recruitment.advance(id(req.params.id), req.body?.phase)));
  app.post(`${api}/:id/qr`, adminAuthMiddleware, requireCsrf, handle((req) => recruitment.resolveQr(id(req.params.id), req.body?.token)));
  app.post(`${api}/:id/inscricoes/:person`, adminAuthMiddleware, requireCsrf,
    handle((req) => recruitment.updateApplication(id(req.params.id), id(req.params.person), req.body || {})));
  app.post(`${api}/:id/inscricoes/:person/autorizacao`, adminAuthMiddleware, requireCsrf,
    publicationAction((req, res) => res.json(recruitment.updateNamePermission(
      id(req.params.id), id(req.params.person), req.body || {}))));
  app.post(`${api}/:id/encerrar`, adminAuthMiddleware, requireCsrf,
    handle((req) => recruitment.finalize(id(req.params.id), req.body?.pending)));

  const materials = `${api}/:id/materiais`;
  app.get(materials, adminAuthMiddleware, publicationAction((req, res) => {
    const model = recruitment.publication(id(req.params.id));
    return res.json({
      released: Boolean(model.results), count: model.results?.total ?? null,
      names: model.results?.names.length ?? null, official: model.options,
    });
  }));
  app.post(materials + '/previa', adminAuthMiddleware, requireCsrf, previewLimit, publicationAction(async (req, res) => {
    const model = recruitment.publication(id(req.params.id));
    const options = posterOptions(req.body || {});
    const poster = await createPoster(model, options, true);
    const page = Math.max(0, Math.min(poster.pages - 1, Math.trunc(Number(req.body?.page)) || 0));
    const thumbnails = [];
    if (req.body?.thumbnails === true && poster.pages > 1) {
      for (let index = 0; index < poster.pages; index += 1) {
        thumbnails.push('data:image/webp;base64,' + (await poster.image(index, 'webp', .12)).toString('base64'));
      }
    }
    const image = await poster.image(page);
    return res.json({ pages: poster.pages, page, width: poster.width, height: poster.height,
      released: Boolean(model.results), draft: model.edition.phase === 'draft',
      url: officialPage(model.edition.id, options.kind)?.href || null,
      thumbnails, image: 'data:image/png;base64,' + image.toString('base64') });
  }));
  app.post(materials + '/exportar', adminAuthMiddleware, requireCsrf, exportLimit, publicationAction(async (req, res) => {
    const model = recruitment.publication(id(req.params.id));
    const options = posterOptions(req.body || {});
    if (options.kind === 'announcement' && model.edition.phase === 'draft') {
      throw new recruitment.RecruitmentError('Publique a edição antes de exportar o cartaz com o link público.', 409);
    }
    if (options.kind === 'results' && !model.results) {
      throw new recruitment.RecruitmentError('A exportação do resultado depende da finalização e do horário oficial.', 409);
    }
    const type = typeof req.body?.fileType === 'string' ? req.body.fileType : '';
    if (!Object.hasOwn(mediaTypes, type)) throw new recruitment.RecruitmentError('Formato de arquivo inválido.');
    const poster = await createPoster(model, options, false);
    const page = Number(req.body?.page ?? 0);
    const suffix = type === 'png' || type === 'webp' ? '-pagina-' + (page + 1) : '';
    const data = await exportPoster(poster, type, page, req.body?.scope !== 'current');
    if (options.kind === 'results' && JSON.stringify(model.results) !== JSON.stringify(recruitment.publication(model.edition.id).results)) {
      throw new recruitment.RecruitmentError('A lista de nomes mudou. Atualize a prévia antes de exportar.', 409);
    }
    return sendMedia(res, data, type, 'fenix-' + model.edition.id + suffix);
  }));
  app.post(materials + '/configuracao', adminAuthMiddleware, requireCsrf, publicationAction((req, res) => {
    const editionId = id(req.params.id);
    const options = resultSettings(req.body);
    recruitment.savePublication(editionId, options);
    return res.json({ official: options });
  }));
}

module.exports = { registerRecruitmentRoutes };
