(function () {
  'use strict';

  const variants = {
    success: { icon: '✓', duration: 4200 },
    info: { icon: 'i', duration: 5500 },
    warning: { icon: '!', duration: 7000 },
    error: { icon: '!', duration: 0 },
  };
  const visible = [];
  const stack = document.createElement('div');
  stack.className = 'notice-stack';
  const polite = document.createElement('div');
  const urgent = document.createElement('div');
  polite.className = urgent.className = 'notice-announcement';
  polite.setAttribute('role', 'status');
  urgent.setAttribute('role', 'alert');
  stack.append(polite, urgent);
  document.body.appendChild(stack);

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('toast.css?v=1', document.currentScript.src).href;
  document.head.appendChild(stylesheet);

  function pause(notice) {
    if (notice.timer === null) return;
    clearTimeout(notice.timer);
    notice.timer = null;
    notice.remaining = Math.max(1, notice.remaining - (performance.now() - notice.started));
  }

  function remove(notice) {
    clearTimeout(notice.timer);
    visible.splice(visible.indexOf(notice), 1);
    notice.card.remove();
  }

  function resume(notice) {
    if (notice.timer !== null || !notice.remaining || notice.hovered
      || notice.card.contains(document.activeElement) || document.hidden) return;
    notice.started = performance.now();
    notice.timer = setTimeout(() => remove(notice), notice.remaining);
  }

  document.addEventListener('visibilitychange', () => {
    visible.forEach(document.hidden ? pause : resume);
  });

  function moveStackToActiveDialog() {
    const dialog = Array.from(document.querySelectorAll('dialog:modal')).at(-1);
    const parent = dialog || document.body;
    if (stack.parentNode === parent) return;
    parent.appendChild(stack);
    dialog?.addEventListener('close', moveStackToActiveDialog, { once: true });
  }

  window.showToast = function (message, type = 'success', duration) {
    const text = String(message ?? '').trim();
    if (!text) return;
    if (!Object.hasOwn(variants, type)) type = 'info';
    const variant = variants[type];
    const lifetime = Number.isFinite(duration) && duration >= 0 ? duration : variant.duration;
    moveStackToActiveDialog();

    const repeated = visible.find((notice) => notice.text === text && notice.type === type);
    if (repeated) {
      pause(repeated);
      repeated.remaining = lifetime;
      resume(repeated);
      return;
    }

    if (visible.length >= 3) {
      const removable = visible.find((notice) => notice.type !== 'error' && !notice.card.contains(document.activeElement));
      const oldest = visible.find((notice) => !notice.card.contains(document.activeElement));
      remove(removable || oldest);
    }

    const card = document.createElement('div');
    card.className = 'fenix-notice';
    card.dataset.type = type;
    const icon = document.createElement('span');
    icon.className = 'notice-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = variant.icon;
    const body = document.createElement('p');
    body.textContent = text;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'notice-close';
    close.setAttribute('aria-label', 'Fechar notificação');
    close.textContent = '×';
    const trigger = document.activeElement;
    const notice = { card, text, type, remaining: lifetime, timer: null, started: 0, hovered: false };

    close.addEventListener('click', () => {
      const restoreFocus = document.activeElement === close && trigger?.isConnected;
      remove(notice);
      if (restoreFocus) trigger.focus({ preventScroll: true });
    });
    card.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch') return;
      notice.hovered = true;
      pause(notice);
    });
    card.addEventListener('pointerleave', () => {
      notice.hovered = false;
      resume(notice);
    });
    card.addEventListener('focusin', () => pause(notice));
    card.addEventListener('focusout', () => queueMicrotask(() => {
      if (card.isConnected) resume(notice);
    }));

    card.append(icon, body, close);
    stack.appendChild(card);
    visible.push(notice);
    const announcer = type === 'error' ? urgent : polite;
    announcer.replaceChildren(document.createTextNode(text));
    resume(notice);
  };
})();
