<script lang="ts">
  import { onDestroy } from 'svelte';
  import Icon from '../shared/Icon.svelte';

  let { pin, disabled }: { pin: string; disabled: boolean } = $props();
  let visible = $state(false);
  let feedback = $state('');
  let hideTimer: ReturnType<typeof setTimeout>;

  function hide() {
    clearTimeout(hideTimer);
    visible = false;
  }

  function toggle() {
    if (visible) return hide();
    visible = true;
    hideTimer = setTimeout(hide, 20_000);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(pin);
      feedback = 'PIN copiado.';
    } catch {
      feedback = 'Não foi possível copiar. Mostre o PIN para copiá-lo manualmente.';
    }
  }

  onDestroy(hide);
</script>

<svelte:document onvisibilitychange={() => { if (document.hidden) hide(); }} />

<div class="session-pin">
  <div>
    <span class="session-pin-label">PIN de acesso</span>
    <strong class="session-pin-value" aria-label={visible && !disabled ? undefined : 'PIN oculto'}>{visible && !disabled ? pin : '••••'}</strong>
  </div>
  <div class="session-pin-tools">
    <button type="button" class="control-icon" aria-label={visible ? 'Ocultar PIN' : 'Mostrar PIN'} onclick={toggle} {disabled}>
      <Icon name={visible ? 'eyeOff' : 'eye'} />
    </button>
    <button type="button" class="control-icon" aria-label="Copiar PIN" onclick={copy} {disabled}><Icon name="copy" /></button>
  </div>
  <p class="session-pin-feedback" role="status">{feedback}</p>
</div>
