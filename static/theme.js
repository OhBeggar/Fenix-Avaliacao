/**
 * Adiciona a camada de iluminacao (varredura do refletor) ao switch de tema.
 * A varredura toca ao TROCAR de tema, nunca na carga da pagina.
 */
(function () {
  const KEY = 'fenix-theme';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const enableFlash = document.currentScript?.dataset.themeEffect !== 'soft';

  function getPreferred() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) {}
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  // A camada de luz: dois flashes sobrepostos, um para cada direcao.
  function garantirCamada() {
    if (document.getElementById('lightLayer')) return;
    const camada = document.createElement('div');
    camada.className = 'light-layer';
    camada.id = 'lightLayer';
    camada.setAttribute('aria-hidden', 'true');
    camada.innerHTML = '<div class="flash flash--light" id="flashLight"></div><div class="flash flash--dark" id="flashDark"></div>';
    document.body.appendChild(camada);
  }

  function tocarFlash(theme) {
    if (!enableFlash || reduceMotion) return;
    garantirCamada();
    const alvo = document.getElementById(theme === 'dark' ? 'flashDark' : 'flashLight');
    const outro = document.getElementById(theme === 'dark' ? 'flashLight' : 'flashDark');
    if (!alvo) return;
    outro.classList.remove('go');
    alvo.classList.remove('go');
    void alvo.offsetWidth;           // forca reflow para reiniciar a animacao
    alvo.classList.add('go');
    alvo.addEventListener('animationend', function () {
      alvo.classList.remove('go');
    }, { once: true });
  }

  function apply(theme, animar) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(KEY, theme); } catch (e) {}
    document.querySelectorAll('.theme-switch-input').forEach(function (input) {
      input.checked = theme === 'dark';
    });
    if (animar) tocarFlash(theme);
  }

  apply(getPreferred(), false);

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.theme-switch-input').forEach(function (input) {
      input.checked = document.documentElement.getAttribute('data-theme') === 'dark';
      input.addEventListener('change', function () {
        apply(this.checked ? 'dark' : 'light', true);
      });
    });
  });
})();
