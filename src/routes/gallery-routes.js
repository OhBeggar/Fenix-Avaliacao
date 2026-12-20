const express = require('express');
const gallery = require('../services/gallery-service');
const { compareAlbumDates, galleryOrder } = require('../../static/gallery-order.mjs');

function registerGalleryRoutes(app, { adminAuthMiddleware, requireCsrf }) {
  const admin = '/admin/galerias';
  const rawPhoto = express.raw({ type: 'application/octet-stream', limit: gallery.maxUploadBytes });
  const positiveId = (value) => {
    const id = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(id) || id < 1) throw new gallery.GalleryError('Identificador inválido.');
    return id;
  };

  function withGalleryMedia(res) {
    const policy = String(res.getHeader('Content-Security-Policy'));
    res.set('Content-Security-Policy', policy.replace("img-src 'self' data:", "img-src 'self' data: https://i.ytimg.com")
      + '; frame-src https://www.youtube-nocookie.com');
    res.set('Cache-Control', 'no-cache');
  }

  app.get('/galeria', (req, res) => {
    withGalleryMedia(res);
    const order = galleryOrder(req.query.ordem);
    const albums = gallery.readAlbums(false).sort((a, b) => compareAlbumDates(a.dateKey, b.dateKey, order));
    res.render('gallery', { albums, album: null, order });
  });
  app.get('/galeria/:slug', (req, res, next) => {
    const album = gallery.readAlbums(false).find(item => item.slug === req.params.slug);
    if (!album) return next();
    withGalleryMedia(res);
    res.removeHeader('X-Robots-Tag');
    return res.render('gallery', { album, order: galleryOrder(req.query.ordem) });
  });

  function photo(admin) {
    return (req, res, next) => {
      const file = gallery.readPhoto(Number(req.params.id), req.path.endsWith('/miniatura'), admin);
      res.set('Cache-Control', admin ? 'no-store' : 'no-cache');
      if (!file) return res.status(404).end();
      return res.type(file.type).sendFile(file.path, { cacheControl: false }, (error) => {
        if (!error) return;
        if (!res.headersSent && (error.status === 404 || error.code === 'ENOENT')) return res.status(404).end();
        return next(error);
      });
    };
  }

  for (const suffix of ['', '/miniatura']) {
    app.get('/galeria/foto/:id' + suffix, photo(false));
    app.get(admin + '/foto/:id' + suffix, adminAuthMiddleware, photo(true));
  }

  function adminData() {
    return { albums: gallery.readAlbums(true), videos: gallery.readLibrary() };
  }

  function change(action) {
    return (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      try {
        const id = action(req);
        return res.json({ ...adminData(), id });
      } catch (error) {
        if (error instanceof gallery.GalleryError) return res.status(error.status).json({ message: error.message });
        return next(error);
      }
    };
  }

  app.get(admin + '/api', adminAuthMiddleware, (_req, res) => res.set('Cache-Control', 'no-store').json(adminData()));
  app.post(admin + '/album', adminAuthMiddleware, requireCsrf, change(req => gallery.saveAlbum(req.body ?? {})));
  app.post(admin + '/album/:id', adminAuthMiddleware, requireCsrf, change(req => gallery.saveAlbum(req.body ?? {}, positiveId(req.params.id))));
  app.post(admin + '/album/:albumId/apresentacao', adminAuthMiddleware, requireCsrf,
    change(req => gallery.saveEntry(positiveId(req.params.albumId), req.body ?? {})));
  app.post(admin + '/album/:albumId/apresentacao/:id', adminAuthMiddleware, requireCsrf,
    change(req => gallery.saveEntry(positiveId(req.params.albumId), req.body ?? {}, positiveId(req.params.id))));
  app.post(admin + '/video', adminAuthMiddleware, requireCsrf, change(req => gallery.saveVideo(req.body ?? {})));
  app.post(admin + '/video/:id', adminAuthMiddleware, requireCsrf, change(req => gallery.saveVideo(req.body ?? {}, positiveId(req.params.id))));
  app.post(admin + '/apresentacao/:id/foto', adminAuthMiddleware, requireCsrf, rawPhoto,
    change(req => gallery.addPhoto(Number(req.params.id), req.body)));
  app.post(admin + '/foto/:id', adminAuthMiddleware, requireCsrf,
    change(req => gallery.setPhotoAlt(Number(req.params.id), req.body?.alt)));

  for (const [route, table] of [['foto', 'gallery_photos'], ['video', 'gallery_videos'], ['apresentacao', 'gallery_entries'], ['album', 'gallery_albums']]) {
    app.delete(admin + '/' + route + '/:id', adminAuthMiddleware, requireCsrf,
      change(req => gallery.remove(table, Number(req.params.id))));
  }
}

module.exports = { registerGalleryRoutes };
