<script>
  import { onMount } from 'svelte';

  let dark = $state(false);

  function applyTheme(value, persist = true) {
    dark = value;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (persist) {
      try {
        localStorage.setItem('fenix-theme', dark ? 'dark' : 'light');
      } catch {}
    }
  }

  function toggleTheme() {
    applyTheme(!dark);
  }

  onMount(() => {
    let preferred = null;
    try {
      preferred = localStorage.getItem('fenix-theme');
    } catch {}

    if (preferred !== 'light' && preferred !== 'dark') {
      preferred = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    applyTheme(preferred === 'dark', false);
  });
</script>

<button
  class="stage-theme-switch"
  type="button"
  role="switch"
  aria-checked={dark}
  aria-label="Alternar tema claro e escuro"
  title={dark ? 'Ativar tema claro' : 'Ativar tema noir'}
  onclick={toggleTheme}
>
  <span class="stage-theme-knob"></span>
  <span class="stage-theme-icon stage-theme-icon--spot" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="11.1" y="0.7" width="1.8" height="2.2" rx="0.6" fill="currentColor" />
      <path d="M7.6 2.7h8.8a1 1 0 0 1 .96 1.28l-1.2 4.2a1 1 0 0 1-.96.72H8.8a1 1 0 0 1-.96-.72l-1.2-4.2A1 1 0 0 1 7.6 2.7Z" fill="currentColor" />
      <path d="M9 9 4.6 20.6a1.1 1.1 0 0 0 1.05 1.4h12.7a1.1 1.1 0 0 0 1.05-1.4L15 9Z" fill="currentColor" fill-opacity=".34" />
      <path d="M10.3 9 7.4 20.8a.85.85 0 0 0 .82 1.05h7.56a.85.85 0 0 0 .82-1.05L13.7 9Z" fill="currentColor" fill-opacity=".58" />
    </svg>
  </span>
  <span class="stage-theme-icon stage-theme-icon--moon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M9.5 3.5A8.5 8.5 0 1 0 9.5 20.5 12 12 0 0 1 9.5 3.5Z" fill="currentColor" />
      <path d="M17.9 3.4c.9 2.8 3.2 4.9 3.2 9.2 0 3.9-1.4 6.8-3.4 6.8s-3.4-2.9-3.4-6.8c0-2.2.9-3.9 2-5.6.2 1.8.9 2.9 1.8 3.5-.5-2.2-.6-4.8-.2-7.1Z" fill="currentColor" />
    </svg>
  </span>
</button>

<style>
  .stage-theme-switch {
    --switch-width: 88px;
    --switch-height: 44px;
    --switch-pad: 4px;
    --switch-knob: 36px;
    --switch-travel: 44px;
    position: relative;
    display: inline-block;
    flex: 0 0 auto;
    width: var(--switch-width);
    height: var(--switch-height);
    padding: 0;
    border: 0;
    border-radius: 999px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    user-select: none;
    background: linear-gradient(100deg, #f9cb4c 0%, #f9a98f 46%, #f472b6 100%);
    box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 50%), inset 0 2px 8px rgb(120 60 0 / 20%), 0 8px 22px -8px rgb(244 114 182 / 60%);
    transition: background .55s ease, box-shadow .55s ease;
  }

  .stage-theme-switch:focus-visible {
    outline: 2px solid #ff7ab8;
    outline-offset: 4px;
  }

  .stage-theme-knob {
    position: absolute;
    z-index: 1;
    top: var(--switch-pad);
    left: var(--switch-pad);
    width: var(--switch-knob);
    height: var(--switch-knob);
    border-radius: 50%;
    background: radial-gradient(circle at 32% 26%, #fffdf8, #ffeacb 58%, #ffd79c);
    box-shadow: 0 2px 6px rgb(140 70 0 / 35%), inset 0 -1px 2px rgb(180 110 0 / 22%);
    transition: transform .46s cubic-bezier(.34, 1.5, .5, 1), background .55s ease, box-shadow .55s ease;
  }

  .stage-theme-icon {
    position: absolute;
    z-index: 2;
    top: var(--switch-pad);
    display: grid;
    place-items: center;
    width: var(--switch-knob);
    height: var(--switch-knob);
    pointer-events: none;
    transition: color .45s ease, opacity .45s ease, filter .45s ease, transform .45s ease;
  }

  .stage-theme-icon svg { width: 22px; height: 22px; display: block; }
  .stage-theme-icon--spot { left: var(--switch-pad); color: #a8600a; }
  .stage-theme-icon--moon { left: calc(var(--switch-pad) + var(--switch-knob) + 8px); color: rgb(96 40 22 / 38%); opacity: .8; transform: scale(.86); }

  :global(html[data-theme="dark"]) .stage-theme-switch {
    background: linear-gradient(100deg, #0c0911 0%, #120b17 55%, #1b0d19 100%);
    box-shadow: inset 0 0 0 1.5px rgb(255 122 184 / 72%), inset 0 2px 7px rgb(0 0 0 / 95%), 0 0 18px rgb(255 122 184 / 22%), 0 8px 24px -10px rgb(255 80 160 / 45%);
  }

  :global(html[data-theme="dark"]) .stage-theme-knob {
    transform: translateX(var(--switch-travel));
    background: radial-gradient(circle at 34% 28%, #2b1830, #160d1d 62%, #0b0610);
    box-shadow: 0 0 16px 3px rgb(255 122 184 / 50%), 0 0 38px 9px rgb(255 122 184 / 20%), inset 0 1px 1px rgb(255 255 255 / 12%);
  }

  :global(html[data-theme="dark"]) .stage-theme-icon--spot { color: rgb(255 255 255 / 22%); transform: scale(.86); }
  :global(html[data-theme="dark"]) .stage-theme-icon--moon { color: #ff9ecb; opacity: 1; transform: scale(1); filter: drop-shadow(0 0 5px rgb(255 122 184 / 85%)); }

  @media (prefers-reduced-motion: reduce) {
    .stage-theme-switch, .stage-theme-knob, .stage-theme-icon { transition-duration: .01ms; }
  }
</style>
