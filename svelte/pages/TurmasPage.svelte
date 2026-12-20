<script>
  import { onMount, tick, untrack } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  import AuditionCenter from '../shared/AuditionCenter.svelte';
  import Icon from '../shared/Icon.svelte';

  let { data } = $props();
  const page = untrack(() => data);
  let turmas = $state((page.turmas || []).map((turma) => ({ ...turma })));
  const displayTurmas = $derived([...turmas].sort((a, b) => Number(b.isResponsible) - Number(a.isResponsible)));
  let connected = $state(true);
  let canRetry = $state(false);
  let events;
  let activeTurmas = $derived(connected ? turmas.filter((turma) => turma.hasActiveEvaluation) : []);
  let releaseVersion = $state(0);
  let liveAnnouncement = $state('');
  let pinDialog = $state();
  let pinForSpecificTurma = $state(false);
  let selectedTurmaId = $state('');
  let selectedTurma = $derived(activeTurmas.find((turma) => String(turma.id) === selectedTurmaId));
  let pin = $state('');
  let pinError = $state('');
  let pinRequest = $state(null);
  let pinInput = $state();
  let pinPointerStartedOutside = false;
  const initial = String(page.evaluatorName || '?').trim().charAt(0).toUpperCase() || '?';
  const roomHref = (turma) => `/turmas/${encodeURIComponent(page.evaluatorName)}/${turma.id}`;

  async function openPinModal(turmaId) {
    if (!activeTurmas.length || pinDialog.open) return;
    if (turmaId != null && !activeTurmas.some((turma) => String(turma.id) === String(turmaId))) return;
    pinForSpecificTurma = turmaId != null;
    selectedTurmaId = String(turmaId ?? (activeTurmas.length === 1 ? activeTurmas[0].id : ''));
    pin = '';
    pinError = '';
    pinPointerStartedOutside = false;
    await tick();
    pinDialog.showModal();
    if (selectedTurma) pinInput.focus();
  }

  function resetPinModal() {
    pinRequest?.abort();
    pinRequest = null;
    pin = '';
    pinError = '';
  }

  async function enterEvaluation(event) {
    event.preventDefault();
    if (pinRequest || !selectedTurma) return;
    if (!/^\d{4}$/.test(pin.trim())) {
      pinError = 'Digite o PIN com 4 dígitos.';
      return;
    }
    const request = new AbortController();
    pinRequest = request;
    pinError = '';
    try {
      const response = await fetch('/turmas/evaluate-access', {
        method: 'POST',
        credentials: 'same-origin',
        signal: request.signal,
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': data.csrfToken },
        body: JSON.stringify({ evaluatorName: data.evaluatorName, turmaId: selectedTurmaId, code: pin.trim() }),
      });
      const result = await response.json();
      if (request.signal.aborted || !pinDialog.open) return;
      if (result.success) {
        window.location.assign(result.redirectUrl);
        return;
      }
      pinError = result.message || 'PIN inválido ou expirado.';
      pin = '';
      pinInput.focus();
    } catch {
      if (!request.signal.aborted) pinError = 'Erro de conexão com o servidor. Tente novamente.';
    } finally {
      if (pinRequest === request) pinRequest = null;
    }
  }

  function connectAuditions() {
    if (!window.EventSource) {
      connected = false;
      return;
    }
    events?.close();
    canRetry = false;
    const stream = new EventSource('/events?auditions=1');
    events = stream;
    stream.onerror = () => {
      connected = false;
      canRetry = stream.readyState === EventSource.CLOSED;
      liveAnnouncement = 'Conexão indisponível. Não foi possível verificar as audições.';
    };
    stream.addEventListener('auditions_status', ({ data: raw }) => {
      try {
        const updatedTurmas = JSON.parse(raw);
        const previouslyActive = new Set(turmas.filter((turma) => turma.hasActiveEvaluation).map((turma) => turma.id));
        const released = updatedTurmas.filter((turma) => turma.hasActiveEvaluation && !previouslyActive.has(turma.id));
        if (released.length) {
          releaseVersion += 1;
          liveAnnouncement = released.length === 1
            ? `Audição liberada para ${released[0].name}.`
            : `${released.length} novas audições disponíveis.`;
        } else {
          liveAnnouncement = connected ? '' : 'Conexão restabelecida. Audições atualizadas.';
        }
        turmas = updatedTurmas;
        connected = true;
        canRetry = false;
      } catch (error) {
        connected = false;
        liveAnnouncement = 'Não foi possível atualizar o status das audições.';
        console.warn('Não foi possível interpretar a atualização das turmas.', error);
      }
    });
  }

  onMount(() => {
    const url = new URL(window.location.href);
    const turmaId = url.searchParams.get('avaliar');
    if (turmaId !== null) {
      url.searchParams.delete('avaliar');
      window.history.replaceState(window.history.state, '', url);
      if (activeTurmas.some((turma) => String(turma.id) === turmaId)) openPinModal(turmaId);
    }
    connectAuditions();
    return () => { events?.close(); pinRequest?.abort(); };
  });
</script>

<svelte:head><title>Turmas | Fênix Dança</title></svelte:head>

<header class="turmas-portal-header">
    <div class="turmas-portal-bar">
      <div class="turmas-portal-brand">
        <img src="/assets/marca/fenix-app.png?v=2" width="34" height="34" alt="Centro de Danças Fênix" />
        <span class="turmas-portal-wordmark" aria-label="Avali">avali<span aria-hidden="true">.</span></span>
      </div>
      <button type="button" id="globalEvaluationButton" class="global-evaluation-button" class:is-idle={!activeTurmas.length && !canRetry} disabled={!activeTurmas.length && !canRetry} onclick={() => canRetry ? connectAuditions() : openPinModal()}>
        <span>{canRetry ? 'Reconectar audições' : !connected ? 'Conexão indisponível' : activeTurmas.length ? 'Entrar na avaliação' : 'Aguardando avaliação'}</span>
        {#if activeTurmas.length}<strong>{activeTurmas.length}</strong>{/if}
      </button>
      <div class="turmas-portal-actions">
        <ThemeSwitch />
        <AuditionCenter sessions={activeTurmas} {connected} {releaseVersion} onSelect={openPinModal} retry={canRetry ? connectAuditions : null} />
        <div class="profile" id="profileRoot" data-teacher-id={data.evaluatorId || ''} data-initial={initial} data-has-email={data.hasEmail ? '1' : '0'} data-needs-email={data.needsEmailPrompt ? '1' : '0'} data-csrf={data.csrfToken}>
          <button type="button" class="turmas-profile-trigger" id="profileButton" aria-expanded="false" aria-controls="profileMenu" aria-label={`Perfil de ${data.evaluatorName}`}>
            <span class="profile-avatar" aria-hidden="true">{#if data.photoVersion}<img src={`/teacher/foto/${data.evaluatorId}?v=${encodeURIComponent(data.photoVersion)}`} alt="" />{:else}<span>{initial}</span>{/if}</span>
            <span class="turmas-profile-name">{data.evaluatorName}</span>
            <span class="turmas-profile-chevron" aria-hidden="true"></span>
          </button>
          <div class="profile-menu" id="profileMenu" hidden>
            <button type="button" id="profileChoose"><Icon name="camera" size={16} /> <span>{data.photoVersion ? 'Trocar foto' : 'Adicionar foto'}</span></button>
            <button type="button" id="profileRemove" class="danger" hidden={!data.photoVersion}><Icon name="trash" size={16} /> Remover foto</button>
            <button type="button" id="profileEmail">{data.hasEmail ? 'Alterar e-mail de recuperação' : 'Cadastrar e-mail de recuperação'}</button>
          </div>
          <input type="file" id="profileFile" accept="image/jpeg,image/png,image/webp" hidden />
        </div>
        <form class="turmas-logout" action="/teacher/logout" method="POST">
          <input type="hidden" name="_csrf" value={data.csrfToken} />
          <button type="submit" class="fenix-logout"><span>Sair</span></button>
        </form>
      </div>
    </div>
</header>
<div class="sr-only" role="status" aria-atomic="true">{liveAnnouncement}</div>

<main class="turmas-container turmas-svelte">
  <div class="turmas-overview">
  <div class="turmas-header">
    <div class="turmas-head">
      <div class="turmas-head-text"><span class="eyebrow">Bem-vindo, {data.evaluatorName}</span><h1>Selecione a Turma</h1></div>
    </div>
    <p class="intro">
      Acesse a sala da turma para ver os alunos.
      <span class="turmas-desktop-instruction">Use “Entrar na avaliação” com o PIN da Secretaria.</span>
      <span class="turmas-mobile-instruction">Use o sino para consultar as audições liberadas.</span>
    </p>
  </div>

  {#if data.message}<div class="message error" role="alert">{data.message}</div>{/if}
  </div>
  {#if turmas.length}
    <section class="turmas-grid" aria-label="Turmas">
      {#each displayTurmas as turma (turma.id)}
        {@const released = connected && turma.hasActiveEvaluation}
        <article class="turma-card">
          <div>
            <h3>
              <a class="turma-room-link" href={roomHref(turma)} aria-label={`Abrir sala de ${turma.name}`}>
                {turma.name}
              </a>
            </h3>
            <p>Responsável: {turma.teacher_name || 'Não definido'}</p>
          </div>
          <div class="turma-card-footer">
            <span class="turma-badge" class:is-active={released}>{released ? 'Audição liberada' : 'Disponível'}</span>
          </div>
        </article>
      {/each}
    </section>
  {:else}
    <section class="empty-state"><p>Nenhuma turma cadastrada no momento.<br />Contate o administrador.</p></section>
  {/if}

  {#if data.webauthn?.enabled}
    <p class="bio-footer" id="bioFooter" hidden><button type="button" class="bio-manage-link" id="bioManageLink">Gerenciar biometria</button></p>
    <div class="modal-backdrop" id="bioModal" aria-hidden="true">
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="bioTitle"><h3 id="bioTitle">Biometria</h3><p id="bioText"></p><ul class="bio-device-list" id="bioDeviceList"></ul><div class="modal-actions" id="bioActions"></div><button type="button" class="bio-never" id="bioNever" hidden>Não perguntar mais neste aparelho</button></div>
    </div>
  {/if}
</main>

<dialog
  bind:this={pinDialog}
  class="modal-card ui-dialog pin-dialog"
  aria-labelledby="pin-modal-title"
  aria-describedby="pin-modal-description"
  onclose={resetPinModal}
  onpointerdown={(event) => pinPointerStartedOutside = event.target === pinDialog}
  onclick={(event) => { if (pinPointerStartedOutside && event.target === pinDialog) pinDialog.close(); }}
>
    <div class="pin-dialog-content">
      <h2 id="pin-modal-title">Entrar na avaliação</h2>
      {#if !connected}
        <p id="pin-modal-description" role="status">Conexão indisponível. Aguarde a atualização para confirmar o PIN.</p>
      {:else if (pinForSpecificTurma && !selectedTurma) || !activeTurmas.length}
        <p id="pin-modal-description" role="status">Esta audição já foi encerrada.</p>
      {:else if !pinForSpecificTurma && (activeTurmas.length > 1 || !selectedTurma)}
        <p id="pin-modal-description">Selecione a turma liberada e informe o PIN.</p>
        <div class="evaluation-turma-list">
          {#each activeTurmas as turma (turma.id)}
            <button type="button" class="evaluation-turma-option {selectedTurmaId === String(turma.id) ? 'is-selected' : ''}" aria-pressed={selectedTurmaId === String(turma.id)} onclick={() => selectedTurmaId = String(turma.id)}><strong>{turma.name}</strong><span>Responsável: {turma.teacher_name || 'Não definido'}</span></button>
          {/each}
        </div>
      {:else}
        <p id="pin-modal-description">Turma: <strong>{selectedTurma.name}</strong></p>
      {/if}
      <form onsubmit={enterEvaluation}>
        <label class="sr-only" for="evaluationPinInput">PIN da avaliação</label>
        <input bind:this={pinInput} bind:value={pin} type="text" id="evaluationPinInput" class="pin-input" maxlength="4" inputmode="numeric" placeholder="0000" autocomplete="one-time-code" disabled={!selectedTurma} />
        {#if pinError}<p class="modal-error" role="alert">{pinError}</p>{/if}
        <div class="modal-actions"><button type="button" class="btn-cancel" onclick={() => pinDialog.close()}>Cancelar</button><button type="submit" class="ui-action" disabled={Boolean(pinRequest) || !selectedTurma}><Icon name={pinRequest ? 'loader' : 'check'} size={16} /> {pinRequest ? 'Conferindo…' : 'Confirmar PIN'}</button></div>
      </form>
    </div>
</dialog>

<style>
  .turmas-head-text h1 { margin: 4px 0 0; }
  .turma-room-link { color: inherit; text-decoration: none; }
  .turma-room-link::after { content: ''; position: absolute; inset: 0; z-index: 1; border-radius: inherit; }
  .turma-room-link:focus-visible::after { outline: 2px solid var(--accent); outline-offset: -3px; }
  .turmas-svelte .bio-footer { text-align: center; margin: 8px 0; }
  .turmas-svelte .bio-manage-link { padding: 6px 10px; color: var(--muted); font-size: .85rem; text-decoration: underline; background: transparent; box-shadow: none; }
  .bio-device-list { list-style: none; margin: 0 0 16px; padding: 0; display: grid; gap: 8px; }
  :global(.bio-device-list li) { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; }
  :global(.bio-device-list small) { display: block; color: var(--muted); }
  .bio-never { display: block; margin: 12px auto 0; color: var(--muted); }
  .evaluation-turma-option { display: grid; text-align: left; gap: 4px; }
  .evaluation-turma-option span { color: var(--muted); font-size: .88rem; }
  .evaluation-turma-option.is-selected { outline: 2px solid var(--primary); }
  .modal-error { margin: 8px 0 0; color: var(--danger, #bd293b); }
  .pin-dialog {
    position: fixed;
    inset: 0 var(--turmas-sheet-right, 0px) var(--turmas-sheet-bottom, 0px) 0;
    width: min(420px, calc(var(--turmas-left-pane, 100vw) - 32px));
    max-height: calc(var(--turmas-sheet-height, 100dvh) - 24px);
    margin: auto;
    padding: 0;
    color: var(--ink);
    transform: none;
  }
  .pin-dialog::backdrop { background: rgb(30 15 18 / 55%); }
  .pin-dialog-content { padding: clamp(16px, 5vw, 32px); }
  .pin-dialog-content h2 { margin: 0 0 8px; font-size: 1.25rem; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
</style>
