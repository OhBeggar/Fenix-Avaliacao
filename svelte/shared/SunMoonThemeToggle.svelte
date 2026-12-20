<script module>
  let nextInstance = 0;
</script>

<script>
  import { onMount, tick } from 'svelte';

  let { transitionTheme, sidebar = false, onfocus, onblur, onpointerenter, onpointerleave } = $props();
  let dark = $state(false);
  const instance = ++nextInstance;
  const inputId = `themeToggle-${instance}`;
  const maskId = `moon-mask-${instance}`;

  function applyTheme(value, persist = true) {
    dark = value;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (persist) {
      try {
        localStorage.setItem('fenix-theme', dark ? 'dark' : 'light');
      } catch {}
    }
  }

  function toggleTheme(event) {
    const checked = event.currentTarget.checked;
    if (!transitionTheme) {
      applyTheme(checked);
      return;
    }

    transitionTheme(checked ? 'dark' : 'light', () => {
      applyTheme(checked);
      return tick();
    });
  }

  onMount(() => {
    const current = document.documentElement.getAttribute('data-theme');
    if (sidebar && (current === 'light' || current === 'dark')) {
      applyTheme(current === 'dark', false);
      return;
    }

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

<label
  for={inputId}
  class="themeToggle st-sunMoonThemeToggleBtn stage-theme-switch"
  class:sidebar-appearance={sidebar}
  title={sidebar ? undefined : dark ? 'Ativar tema claro' : 'Ativar tema escuro'}
>
  <input
    type="checkbox"
    id={inputId}
    class="themeToggleInput"
    role="switch"
    aria-label={sidebar ? 'Aparência' : 'Alternar tema claro e escuro'}
    aria-checked={dark}
    checked={dark}
    onchange={toggleTheme}
    {onfocus}
    {onblur}
    {onpointerenter}
    {onpointerleave}
  />
  <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" stroke="none" aria-hidden="true">
    <mask id={maskId}>
      <rect x="0" y="0" width="20" height="20" fill="white"></rect>
      <circle class="moon-mask" cx="11" cy="3" r="8" fill="black"></circle>
    </mask>
    <circle class="sunMoon" cx="10" cy="10" r="8" mask={`url(#${maskId})`}></circle>
    <g>
      <circle class="sunRay sunRay1" cx="18" cy="10" r="1.5"></circle>
      <circle class="sunRay sunRay2" cx="14" cy="16.928" r="1.5"></circle>
      <circle class="sunRay sunRay3" cx="6" cy="16.928" r="1.5"></circle>
      <circle class="sunRay sunRay4" cx="2" cy="10" r="1.5"></circle>
      <circle class="sunRay sunRay5" cx="6" cy="3.1718" r="1.5"></circle>
      <circle class="sunRay sunRay6" cx="14" cy="3.1718" r="1.5"></circle>
    </g>
  </svg>
  {#if sidebar}
    <span class="control-nav-label"><strong>Aparência</strong><small>{dark ? 'Tema Noir' : 'Tema claro'}</small></span>
  {/if}
</label>

<style>
  .themeToggle {
    position: relative;
    display: inline-flex;
    flex: 0 0 auto;
    width: 3em;
    height: 3em;
    align-items: center;
    justify-content: center;
    color: #bbb;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .st-sunMoonThemeToggleBtn .themeToggleInput {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    height: 100%;
    margin: 0;
    aspect-ratio: 1;
    opacity: 0;
    cursor: pointer;
  }

  .st-sunMoonThemeToggleBtn svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    transition: transform .4s ease;
    transform: rotate(40deg);
    pointer-events: none;
  }

  .st-sunMoonThemeToggleBtn .themeToggleInput:focus-visible + svg {
    outline: 2px solid currentColor;
    outline-offset: 3px;
    border-radius: 50%;
  }

  .st-sunMoonThemeToggleBtn svg .sunMoon {
    transform-origin: center;
    transition: transform .4s ease;
    transform: scale(1);
  }

  .st-sunMoonThemeToggleBtn svg .sunRay {
    transform-origin: center;
    transform: scale(0);
  }

  .st-sunMoonThemeToggleBtn svg .moon-mask {
    transition: transform .64s cubic-bezier(.41, .64, .32, 1.575);
    transform: translate(0, 0);
  }

  .st-sunMoonThemeToggleBtn svg .sunRay2 { animation-delay: .05s !important; }
  .st-sunMoonThemeToggleBtn svg .sunRay3 { animation-delay: .1s !important; }
  .st-sunMoonThemeToggleBtn svg .sunRay4 { animation-delay: .17s !important; }
  .st-sunMoonThemeToggleBtn svg .sunRay5 { animation-delay: .25s !important; }
  .st-sunMoonThemeToggleBtn svg .sunRay6 { animation-delay: .29s !important; }

  .st-sunMoonThemeToggleBtn .themeToggleInput:checked + svg { transform: rotate(90deg); }
  .st-sunMoonThemeToggleBtn .themeToggleInput:checked + svg .moon-mask { transform: translate(16px, -3px); }
  .st-sunMoonThemeToggleBtn .themeToggleInput:checked + svg .sunMoon { transform: scale(.55); }
  .st-sunMoonThemeToggleBtn .themeToggleInput:checked + svg .sunRay { animation: showSunRays .4s ease 0s 1 forwards; }

  @keyframes showSunRays {
    from { transform: scale(0); }
    to { transform: scale(1); }
  }

  @media (prefers-reduced-motion: reduce) {
    .st-sunMoonThemeToggleBtn svg,
    .st-sunMoonThemeToggleBtn .sunMoon,
    .st-sunMoonThemeToggleBtn .moon-mask { transition-duration: .01ms; }
    .st-sunMoonThemeToggleBtn .themeToggleInput:checked + svg .sunRay { animation-duration: .01ms; }
  }
</style>
