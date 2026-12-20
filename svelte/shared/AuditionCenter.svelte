<script>
  import { tick } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fly, scale } from 'svelte/transition';
  import Icon from './Icon.svelte';

  let { sessions, connected, releaseVersion, onSelect, retry = null } = $props();
  const id = $props.id();
  let trigger = $state();
  let dialog = $state();
  let closeButton = $state();
  let opened = $state(false);
  let pointerStartedOutside = false;
  let count = $derived(connected ? sessions.length : 0);
  let availability = $derived(!connected ? 'Conexão indisponível'
    : count === 1 ? '1 audição disponível' : `${count} audições disponíveis`);

  async function open() {
    if (opened) return;
    pointerStartedOutside = false;
    trigger.focus({ preventScroll: true });
    opened = true;
    await tick();
    dialog.showModal();
    closeButton.focus();
  }

  function select(session) {
    dialog.close();
    onSelect(session.id);
  }

  $effect(() => {
    if (opened) {
      sessions.length;
      tick().then(() => {
        if (dialog.open && !dialog.contains(document.activeElement)) closeButton.focus();
      });
    }
  });
</script>

<button
  type="button"
  bind:this={trigger}
  class="audition-center-trigger"
  class:has-auditions={count > 0}
  class:is-offline={!connected}
  aria-label={`Central de audições. ${availability}`}
  aria-haspopup="dialog"
  aria-expanded={opened}
  aria-controls={id}
  onclick={open}
>
  {#key releaseVersion}
    <span class="bell" class:ring={releaseVersion > 0}><Icon name="bell" size={22} /></span>
  {/key}
  {#if count}
    {#key count}
      <span class="count" aria-hidden="true" in:scale={{ start: .75, duration: prefersReducedMotion.current ? 0 : 170 }}>{count}</span>
    {/key}
  {/if}
</button>

<dialog
  bind:this={dialog}
  {id}
  class="audition-sheet"
  aria-labelledby={`${id}-title`}
  aria-describedby={`${id}-summary`}
  onclose={() => opened = false}
  onpointerdown={(event) => pointerStartedOutside = event.target === dialog}
  onclick={(event) => { if (pointerStartedOutside && event.target === dialog) dialog.close(); }}
>
  {#if opened}
    <div class="sheet-content" in:fly={{ y: 24, duration: prefersReducedMotion.current ? 0 : 210 }}>
      <header class="sheet-header">
        <div>
          <h2 id={`${id}-title`}>Central de audições</h2>
          <p id={`${id}-summary`} role="status">{availability}</p>
        </div>
        <button type="button" bind:this={closeButton} class="close-button" aria-label="Fechar central de audições" onclick={() => dialog.close()}>
          <Icon name="close" size={20} />
        </button>
      </header>
      {#if !connected}
        <p class="sheet-message">Não foi possível verificar as audições.</p>
        {#if retry}
          <button type="button" class="session-action" onclick={retry}>Tentar novamente</button>
        {:else}
          <p class="sheet-message">Aguardando a reconexão com o servidor.</p>
        {/if}
      {:else if !count}
        <p class="sheet-message">Aguardando a Secretaria liberar uma audição.</p>
      {:else}
        <ul class="sessions" aria-label="Turmas com audição liberada">
          {#each sessions as session (session.id)}
            <li>
              <h3>{session.name}</h3>
              <button type="button" class="session-action" aria-label={`Entrar na avaliação de ${session.name}`} onclick={() => select(session)}>
                Entrar na avaliação
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  button.audition-center-trigger,
  button.close-button {
    position: relative;
    display: grid;
    place-items: center;
    flex: 0 0 44px;
    width: 44px;
    height: 44px;
    min-height: 44px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 50%;
    background: transparent;
    color: var(--muted);
    box-shadow: none;
    transform: none;
    animation: none;
  }

  button.audition-center-trigger { display: none; }
  @media (width < 600px), (max-height: 480px) and (pointer: coarse), (horizontal-viewport-segments: 2), (vertical-viewport-segments: 2) {
    button.audition-center-trigger { display: grid; }
  }

  button.audition-center-trigger.has-auditions {
    background: var(--primary-light);
    border-color: color-mix(in srgb, var(--accent) 32%, transparent);
    color: var(--accent);
    box-shadow: 0 0 12px color-mix(in srgb, var(--accent) 18%, transparent);
  }

  button.audition-center-trigger:is(:hover, :focus-visible),
  button.close-button:is(:hover, :focus-visible) { background: var(--primary-light); }
  .audition-center-trigger:focus-visible,
  .close-button:focus-visible,
  .session-action:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

  .bell { display: inline-grid; place-items: center; transform-origin: 50% 15%; }
  .count,
  .is-offline::after {
    position: absolute;
    inset: 0 0 auto auto;
    border: 1px solid var(--panel);
    border-radius: 999px;
  }
  .count {
    display: grid;
    place-items: center;
    min-width: 18px;
    min-height: 18px;
    padding: 1px 4px;
    background: #98233b;
    color: #fff;
    font-size: .7rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }
  .is-offline::after {
    content: '';
    width: 9px;
    height: 9px;
    margin: 5px;
    background: var(--warning);
  }
  @media (prefers-reduced-motion: no-preference) {
    .bell.ring { animation: audition-ring .55s ease-out; }
  }
  @keyframes audition-ring {
    18%, 60% { rotate: 14deg; }
    38%, 78% { rotate: -11deg; }
    100% { rotate: 0deg; }
  }

  .audition-sheet {
    position: fixed;
    inset: auto var(--turmas-sheet-right, 0px) var(--turmas-sheet-bottom, 0px) 0;
    width: min(100%, var(--turmas-left-pane, 37rem));
    max-width: none;
    max-height: min(84dvh, calc(var(--turmas-sheet-height, 100dvh) - 12px));
    margin: 0 auto;
    padding: 0;
    border: 0;
    border-radius: 22px 22px 0 0;
    background: transparent;
    color: var(--ink);
    overflow: hidden;
  }
  .audition-sheet::backdrop { background: rgb(15 8 10 / 61%); }
  .sheet-content {
    max-height: inherit;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 14px max(16px, env(safe-area-inset-right)) calc(20px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
    border: 1px solid var(--line);
    border-bottom: 0;
    border-radius: inherit;
    background: var(--panel);
  }
  .sheet-content::before {
    display: block;
    content: '';
    width: 38px;
    height: 4px;
    margin: 0 auto 10px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--muted) 52%, transparent);
  }
  .sheet-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }
  .sheet-header h2 { margin: 0; font-size: clamp(1.25rem, 6vw, 1.6rem); line-height: 1.2; }
  .sheet-header p,
  .sheet-message { color: var(--muted); }
  .sheet-header p { margin: 4px 0 0; }
  .sheet-message { margin: 14px 0 8px; }
  button.close-button { border-color: var(--line); }
  .sessions { display: grid; gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
  .sessions li {
    padding: 12px;
    border: 1px solid var(--turmas-evaluation-border, var(--line));
    border-radius: 12px;
    background: var(--bg);
  }
  .sessions h3 { margin: 0 0 10px; font: 700 1rem/1.3 var(--font-ui); overflow-wrap: anywhere; }
  button.session-action {
    width: 100%;
    min-height: 44px;
    padding: 7px 12px;
    border-radius: 8px;
    background: #98233b;
    color: #fff;
    font-weight: 700;
    letter-spacing: normal;
    text-transform: none;
    box-shadow: none;
    animation: none;
  }
  button.session-action:hover { background: #801a30; }
  @media (prefers-reduced-motion: reduce) {
    .audition-center-trigger, .close-button, .session-action { transition: none; }
  }
</style>
