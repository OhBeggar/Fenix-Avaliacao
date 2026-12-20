(() => {
  const shareButton = document.querySelector('[data-event-share]');
  const shareStatus = document.querySelector('[data-event-share-status]');
  const shareLink = document.querySelector('[data-event-share-link]');
  const shareInput = shareLink.querySelector('input');
  const shareUrl = new URL(window.location.pathname, window.location.origin).href;
  const title = document.querySelector('.site-event-detail h1').textContent.trim();

  shareButton.hidden = false;
  shareButton.addEventListener('click', async () => {
    shareStatus.textContent = '';
    shareLink.hidden = true;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      shareStatus.textContent = 'Link copiado.';
    } catch {
      shareInput.value = shareUrl;
      shareLink.hidden = false;
      shareInput.focus();
      shareInput.select();
      shareStatus.textContent = 'Copie o link para compartilhar.';
    }
  });

  const countdown = document.querySelector('[data-event-countdown]');
  if (countdown) {
    const startsAt = Date.parse(countdown.dataset.eventCountdown);
    const update = () => {
      const remaining = Math.ceil((startsAt - Date.now()) / 60000);
      countdown.hidden = remaining <= 0;
      if (countdown.hidden) return;
      const days = Math.floor(remaining / 1440);
      const hours = Math.floor(remaining % 1440 / 60);
      const minutes = remaining % 60;
      const parts = [];
      if (days) parts.push(days === 1 ? '1 dia' : `${days} dias`);
      if (hours) parts.push(`${hours} h`);
      if (!days && minutes) parts.push(`${minutes} min`);
      countdown.textContent = `Começa em ${parts.join(' e ')}`;
    };
    update();
    window.addEventListener('focus', update);
    window.setInterval(update, 60000);
  }

  const trigger = document.querySelector('[data-event-poster]');
  const viewer = document.querySelector('.event-poster-viewer');
  if (!trigger || typeof viewer?.showModal !== 'function') return;
  const close = viewer.querySelector('[data-close-poster]');
  trigger.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    viewer.querySelector('[data-full-poster]').src = trigger.href;
    viewer.showModal();
    close.focus();
  });
  close.addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => trigger.focus({ preventScroll: true }));
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
})();
