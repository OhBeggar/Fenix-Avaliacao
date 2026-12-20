<script lang="ts">
  import Icon from '../shared/Icon.svelte';
  let { compact, rail, collapsed, preview, moduleLabel, openNavigation, openSearch, csrfToken, rememberTab }: {
    compact: boolean; rail: boolean; collapsed: boolean; preview: boolean; moduleLabel: string;
    openNavigation: () => void; openSearch: (trigger: HTMLElement) => void; csrfToken: string; rememberTab: () => void;
  } = $props();
</script>

<header class="admin-topbar control-topbar">
  {#if !rail}
    <button type="button" class="control-icon control-nav-toggle" aria-label={compact ? 'Abrir menu' : collapsed ? (preview ? 'Fixar menu aberto' : 'Expandir menu') : 'Recolher menu'}
      aria-controls="admin-sidebar" aria-haspopup={compact ? 'dialog' : undefined} aria-expanded={compact ? undefined : !collapsed || preview} data-pinned={!compact && !collapsed}
      onclick={openNavigation}>
      <span class="nav-toggle-icon" aria-hidden="true"><span></span><span></span><span></span></span>
    </button>
  {/if}
  {#if rail}
    <span class="control-context" aria-hidden="true">{moduleLabel}</span>
  {:else if compact}
    <div class="control-mobile-brand"><strong>avali<span>.</span></strong><small>Secretaria</small></div>
  {/if}
  <button type="button" class="control-search-trigger" aria-label="Busca global" aria-keyshortcuts="Control+K Meta+K" aria-haspopup="dialog" onclick={(event) => openSearch(event.currentTarget)}>
    <Icon name="search" size={20} /><span>Buscar no painel</span><kbd>Ctrl K</kbd>
  </button>
  <form action="/admin/logout" method="POST" class="control-logout" onsubmit={rememberTab}>
    <input type="hidden" name="_csrf" value={csrfToken} />
    <button type="submit" class="danger nav-action exit ui-action fenix-logout" aria-label="Sair"><span>Sair</span></button>
  </form>
</header>

<style>
  /*!
   * Adapted from https://uiverse.io/dugepard/itchy-seahorse-44
   * Copyright (c) 2026 dugepard
   * Copyright (c) 2026 JkHuger — https://uiverse.io/JkHuger/curvy-liger-67
   * MIT License
   *
   * Permission is hereby granted, free of charge, to any person obtaining a copy
   * of this software and associated documentation files (the "Software"), to deal
   * in the Software without restriction, including without limitation the rights
   * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   * copies of the Software, and to permit persons to whom the Software is
   * furnished to do so, subject to the following conditions:
   *
   * The above copyright notice and this permission notice shall be included in all
   * copies or substantial portions of the Software.
   *
   * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   * SOFTWARE.
   */
  .nav-toggle-icon {
    position: relative;
    width: 22px;
    height: 16px;
  }

  .nav-toggle-icon > span {
    position: absolute;
    inset-inline-start: 0;
    height: 3px;
    width: calc(22px - 10px * var(--nav-arrow, 0));
    border-radius: calc(1px + 1px * var(--nav-arrow, 0));
    background: currentColor;
    transition: width .4s, transform .4s, border-radius .4s;
  }

  .nav-toggle-icon > span:nth-child(1) { top: 0; }
  .nav-toggle-icon > span:nth-child(2) { top: 6.5px; }
  .nav-toggle-icon > span:nth-child(3) { top: 13px; }

  .control-nav-toggle {
    --arrow-tip: 10px;
    --arrow-tail: 0px;
    --arrow-angle: 35deg;
  }

  .control-nav-toggle[data-pinned='true'] {
    --arrow-tip: 0px;
    --arrow-tail: 10px;
    --arrow-angle: -35deg;
  }

  @media (hover: hover) {
    .control-nav-toggle:hover .nav-toggle-icon { --nav-arrow: 1; }
  }

  .control-nav-toggle:focus-visible .nav-toggle-icon { --nav-arrow: 1; }

  .nav-toggle-icon > span:nth-child(1) {
    transform: translate(calc(var(--arrow-tip) * var(--nav-arrow, 0)), calc(3.8px * var(--nav-arrow, 0)))
      rotate(calc(var(--arrow-angle) * var(--nav-arrow, 0)));
  }

  .nav-toggle-icon > span:nth-child(2) {
    transform: translateX(calc(var(--arrow-tail) * var(--nav-arrow, 0)));
  }

  .nav-toggle-icon > span:nth-child(3) {
    transform: translate(calc(var(--arrow-tip) * var(--nav-arrow, 0)), calc(-3.8px * var(--nav-arrow, 0)))
      rotate(calc(-1 * var(--arrow-angle) * var(--nav-arrow, 0)));
  }

  @media (prefers-reduced-motion: reduce) {
    .nav-toggle-icon > span { transition: none; }
  }
</style>
