(() => {
  const viewport = window.visualViewport;
  if (!viewport) return;

  // Alguns navegadores móveis reduzem apenas a viewport visual ao abrir o teclado.
  function fitLogin() {
    const editing = document.activeElement?.id === 'adminPassword';
    const keyboardOpen = editing && Math.abs(viewport.scale - 1) < .01
      && window.innerHeight - viewport.height > 80;
    document.body.toggleAttribute('data-virtual-keyboard', keyboardOpen);
    if (keyboardOpen) {
      document.body.style.setProperty('--secure-keyboard-height', `${Math.floor(viewport.height)}px`);
    } else {
      document.body.style.removeProperty('--secure-keyboard-height');
    }
  }

  viewport.addEventListener('resize', fitLogin);
  document.addEventListener('focusin', fitLogin);
  document.addEventListener('focusout', () => requestAnimationFrame(fitLogin));
})();
