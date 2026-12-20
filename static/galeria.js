(function () {
  const viewer = document.querySelector('.gallery-viewer');
  const pictures = Array.from(document.querySelectorAll('.gallery-picture'));
  if (!viewer || !pictures.length || typeof viewer.showModal !== 'function') return;

  const image = viewer.querySelector('[data-gallery-image]');
  const caption = viewer.querySelector('#photo-caption');
  const count = viewer.querySelector('[data-gallery-count]');
  const close = viewer.querySelector('[data-gallery-close]');
  const previous = viewer.querySelector('[data-gallery-prev]');
  const next = viewer.querySelector('[data-gallery-next]');
  const strip = viewer.querySelector('[data-gallery-strip]');
  const original = viewer.querySelector('[data-gallery-original]');
  const search = document.querySelector('#gallery-search');
  const filter = search.closest('.gallery-filter');
  const total = filter.querySelector('[data-gallery-total]');
  const empty = document.querySelector('[data-gallery-empty]');
  const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const entries = pictures.map(picture => ({
    picture,
    card: picture.closest('[data-gallery-entry]'),
    searchText: normalize(picture.dataset.title),
  }));
  let shown = entries;
  let current = 0;
  let trigger;
  let startTouch;

  function isPlainClick(event) {
    return !event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  }

  function filterPhotos() {
    const terms = normalize(search.value).trim().split(/\s+/);
    shown = entries.filter(entry => {
      entry.card.hidden = !terms.every(term => entry.searchText.includes(term));
      return !entry.card.hidden;
    });
    shown.forEach(({ picture }, index) => {
      picture.setAttribute('aria-label', `Ampliar foto de ${picture.dataset.title} · ${index + 1} de ${shown.length}`);
    });
    total.textContent = shown.length === 1 ? '1 foto' : `${shown.length} fotos`;
    empty.hidden = shown.length !== 0;
  }

  function showPhoto(index) {
    current = (index + shown.length) % shown.length;
    const { picture } = shown[current];
    image.src = picture.href;
    image.alt = picture.querySelector('img').alt;
    original.href = picture.href;
    caption.textContent = picture.dataset.title;
    count.textContent = `${current + 1} de ${shown.length}`;

    strip.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const thumbnail = strip.children[current];
    thumbnail?.setAttribute('aria-current', 'true');
    if (thumbnail && !thumbnail.matches(':focus-visible') &&
        (thumbnail.offsetLeft < strip.scrollLeft || thumbnail.offsetLeft + thumbnail.offsetWidth > strip.scrollLeft + strip.clientWidth)) {
      strip.scrollLeft = thumbnail.offsetLeft - (strip.clientWidth - thumbnail.offsetWidth) / 2;
    }
  }

  function buildStrip() {
    const thumbnails = shown.map(({ picture }, index) => {
      const button = document.createElement('button');
      const thumbnail = document.createElement('img');
      button.type = 'button';
      button.setAttribute('aria-label', `Foto ${index + 1}: ${picture.dataset.title}`);
      thumbnail.src = picture.href;
      thumbnail.alt = '';
      thumbnail.loading = 'lazy';
      thumbnail.decoding = 'async';
      button.append(thumbnail);
      button.addEventListener('click', () => showPhoto(index));
      return button;
    });
    strip.replaceChildren(...thumbnails);
    strip.hidden = shown.length < 2;
    previous.disabled = next.disabled = shown.length < 2;
  }

  entries.forEach(entry => entry.picture.addEventListener('click', event => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    trigger = entry.picture;
    buildStrip();
    viewer.showModal();
    showPhoto(shown.indexOf(entry));
    close.focus();
  }));

  search.addEventListener('input', filterPhotos);
  filter.hidden = false;
  filterPhotos();

  previous.addEventListener('click', () => showPhoto(current - 1));
  next.addEventListener('click', () => showPhoto(current + 1));
  close.addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => trigger?.focus({ preventScroll: true }));
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  viewer.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    if (shown.length > 1) showPhoto(current + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  image.addEventListener('touchstart', event => {
    startTouch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  image.addEventListener('touchcancel', () => { startTouch = null; });
  image.addEventListener('touchend', event => {
    const end = event.changedTouches[0];
    if (!startTouch || !end || event.touches.length) return;
    const dx = end.clientX - startTouch.clientX;
    const dy = end.clientY - startTouch.clientY;
    startTouch = null;
    if (shown.length > 1 && Math.abs(dx) > Math.max(45, Math.abs(dy) * 1.5)) {
      showPhoto(current + (dx < 0 ? 1 : -1));
    }
  }, { passive: true });

  const videoViewer = document.querySelector('.gallery-video-viewer');
  if (!videoViewer) return;

  const player = videoViewer.querySelector('iframe');
  const videoCaption = videoViewer.querySelector('#video-caption');
  const videoExternal = videoViewer.querySelector('[data-video-external]');
  const closeVideo = videoViewer.querySelector('[data-video-close]');
  let videoTrigger;

  for (const link of document.querySelectorAll('[data-gallery-video]')) {
    const { galleryVideo, title } = link.dataset;
    link.textContent = 'Assistir aqui';
    link.setAttribute('aria-label', `Assistir a ${title} aqui`);
    link.addEventListener('click', event => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      videoTrigger = link;
      videoCaption.textContent = title;
      player.title = title;
      videoExternal.href = link.href;
      player.src = `https://www.youtube-nocookie.com/embed/${galleryVideo}?autoplay=1&playsinline=1&rel=0`;
      videoViewer.showModal();
      closeVideo.focus();
    });
  }

  closeVideo.addEventListener('click', () => videoViewer.close());
  videoViewer.addEventListener('close', () => {
    player.removeAttribute('src');
    videoTrigger?.focus();
  });
  videoViewer.addEventListener('click', event => { if (event.target === videoViewer) videoViewer.close(); });
})();
