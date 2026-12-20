<script lang="ts">
  import { onDestroy } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import AuditionPin from './AuditionPin.svelte';
  import './admin-audition.css';

  type Session = { id: number; turma_id: number; turma_name: string; code: string };
  type Turma = { id: number; name: string; teacher_name?: string };
  type Review = {
    sessionId: number; turmaId: number; turmaName: string; presenceRecords: number;
    evaluators: number; results: number | null; completed: number | null; pending: number | null;
    blockedReason: string | null;
  };
  let { sessions, turmas, csrfToken, sync, refresh } : {
    sessions: Session[]; turmas: Turma[]; csrfToken: string;
    sync: 'ready' | 'loading' | 'error'; refresh: () => Promise<void> | void;
  } = $props();

  let selectedId = $state(0);
  let turmaId = $state(0);
  const current = $derived(sessions.find(session => session.id === selectedId) ?? sessions[0]);
  const replacing = $derived(sessions.some(session => session.turma_id === turmaId));
  const turmaName = $derived(turmas.find(turma => turma.id === turmaId)?.name ?? '');
  let operation = $state('');
  let notice = $state<{ text: string; error: boolean }>();
  const disabled = $derived(sync !== 'ready' || Boolean(operation));
  const statusLabel = $derived(sync === 'error' ? 'Conexão interrompida' : sync === 'loading' ? 'Atualizando' : sessions.length ? 'Em andamento' : 'Sem sessão ativa');

  let reviewDialog: HTMLDialogElement;
  let reviewRequest: AbortController | undefined;
  let review = $state<Review[] | null>(null);
  let reviewError = $state('');
  let reviewed = $state(false);
  const reviewChanged = $derived(Boolean(review) && (
    review?.length !== sessions.length || review?.some(row => !sessions.some(session => session.id === row.sessionId))
  ));
  const canConfirm = $derived(!disabled && reviewed && !reviewChanged && Boolean(review?.some(row => !row.blockedReason)));

  async function write(path: string, payload: Record<string, number | number[]> = {}) {
    const response = await fetch(path, {
      method: 'POST', credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(payload),
    }).catch(() => {
      throw new Error('A conexão caiu antes da confirmação. Confira o estado da operação antes de tentar novamente.');
    });
    if (response.redirected) throw new Error('A sessão administrativa expirou. Entre novamente no painel.');
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.message || 'Não foi possível confirmar a operação com o servidor.');
    return result;
  }

  async function update(path: string, payload: Record<string, number>, pending: string, success: string) {
    if (disabled) return;
    operation = pending;
    notice = undefined;
    try {
      await write(path, payload);
      notice = { text: success, error: false };
    } catch (error) {
      notice = { text: error instanceof Error ? error.message : 'Falha de conexão.', error: true };
    } finally {
      await refresh();
      operation = '';
    }
  }

  function generate(event: SubmitEvent) {
    event.preventDefault();
    if (disabled || !turmaId) return;
    if (replacing && !window.confirm(`Substituir a sessão de ${turmaName}? O PIN anterior perderá a validade.`)) return;
    update('/admin/generate-code', { turmaId }, 'Gerando PIN…', replacing ? 'Sessão substituída. O novo PIN está disponível.' : 'Sessão iniciada. O PIN está disponível.');
  }

  function end(session?: Session) {
    if (disabled || !window.confirm('Confirme com os avaliadores se as filas de notas estão zeradas. ' + (session ? `Encerrar somente a sessão de ${session.turma_name}?` : 'Encerrar todas as sessões ativas?'))) return;
    update('/admin/end-session', session ? { turmaId: session.turma_id, sessionId: session.id } : {},
      'Encerrando sessão…', session ? 'Sessão encerrada.' : 'Sessões encerradas.');
  }

  async function loadReview() {
    reviewRequest?.abort();
    const request = new AbortController();
    reviewRequest = request;
    reviewed = false;
    review = null;
    reviewError = '';
    try {
      const response = await fetch('/admin/semester-preflight', { headers: { Accept: 'application/json' }, signal: request.signal });
      if (!response.ok || response.redirected) throw new Error();
      const data = await response.json();
      if (!request.signal.aborted) review = data.sessions;
    } catch {
      if (!request.signal.aborted) reviewError = 'Não foi possível consultar os dados para a revisão.';
    }
  }

  function openReview() {
    reviewDialog.showModal();
    loadReview();
  }

  function closeReview(event?: Event) {
    if (operation) { event?.preventDefault(); return; }
    reviewRequest?.abort();
    reviewDialog.close();
  }

  async function closeSemester(event: SubmitEvent) {
    event.preventDefault();
    if (!canConfirm || !review) return;
    operation = 'Fechando semestre…';
    try {
      const result = await write('/admin/close-semester', {
        turmaIds: review.map(row => row.turmaId), sessionIds: review.map(row => row.sessionId),
      });
      const done = result.successCount === 1 ? '1 turma fechada.' : `${result.successCount} turmas fechadas.`;
      const failed = result.errorCount === 1 ? '1 turma ficou pendente.' : `${result.errorCount} turmas ficaram pendentes.`;
      const params = new URLSearchParams({ type: result.ok ? 'success' : 'error', message: result.ok ? done : `${done} ${failed} Confira o histórico antes de tentar novamente.` });
      window.location.assign(`/admin?${params}#audicao`);
    } catch (error) {
      review = null;
      reviewError = error instanceof Error ? error.message : 'Não foi possível confirmar o fechamento. Confira o histórico antes de tentar novamente.';
      await refresh();
      operation = '';
    }
  }

  onDestroy(() => reviewRequest?.abort());
</script>

<div class="audition-control">
  {#if sync === 'error'}
    <div class="session-notice is-attention" role="status">
      <span>Não foi possível atualizar as sessões.</span>
      <button class="session-button" type="button" onclick={refresh}>Reconectar</button>
    </div>
  {/if}
  {#if notice || operation}
    <p class="session-notice" class:is-attention={notice?.error} role="status">{operation || notice?.text}</p>
  {/if}

  <div class="audition-grid">
    <section class="panel audition-section audition-current" aria-labelledby="audition-current" class:is-live={Boolean(current) && sync === 'ready'}>
      <header class="session-section-header">
        <h2 id="audition-current">Sessão atual</h2>
        <span class="session-state" class:is-live={Boolean(current) && sync === 'ready'} role="status">{statusLabel}</span>
      </header>
      {#if sessions.length > 1}
        <label class="session-field">Sessão para acompanhar
          <select value={current?.id} onchange={(event) => selectedId = Number(event.currentTarget.value)}>
            {#each sessions as session (session.id)}<option value={session.id}>{session.turma_name}</option>{/each}
          </select>
        </label>
      {/if}
      {#if current}
        <h3>{current.turma_name}</h3>
        {#key current.id}<AuditionPin pin={current.code} {disabled} />{/key}
        <div class="session-actions">
          {#if sync === 'ready'}<a class="session-button session-live-link" href={`/results?turmaId=${current.turma_id}`}><Icon name="audition" /> Resultados ao vivo</a>{/if}
          <button class="session-button session-secondary" type="button" {disabled} onclick={() => end(current)}><Icon name="close" size={16} /> Encerrar esta sessão</button>
        </div>
      {:else}
        <p>{sync === 'ready' ? 'Selecione uma turma para iniciar uma avaliação.' : 'Aguardando a confirmação do estado das sessões.'}</p>
      {/if}
    </section>

    <section class="panel audition-section audition-manage" aria-labelledby="audition-manage">
      <h2 id="audition-manage">Gerenciamento de sessões</h2>
      <form class="session-create" onsubmit={generate}>
        <label class="session-field">Turma da sessão
          <select bind:value={turmaId} required>
            <option value={0} disabled>Selecione uma turma…</option>
            {#each turmas as turma (turma.id)}<option value={turma.id}>{turma.name}{turma.teacher_name ? ` (Prof. ${turma.teacher_name})` : ''}</option>{/each}
          </select>
        </label>
        {#if replacing}
          <p class="session-attention">Confira as filas de notas antes de gerar outro PIN. O novo PIN encerra a sessão anterior desta turma.</p>
        {:else if sessions.length}
          <p>As sessões de outras turmas continuam ativas.</p>
        {/if}
        <button class="session-button" class:session-primary={!replacing} class:session-secondary={replacing} type="submit" disabled={disabled || !turmaId}><Icon name="key" size={16} /> {replacing ? 'Substituir sessão e gerar PIN' : 'Gerar PIN e iniciar sessão'}</button>
      </form>
      {#if sessions.length > 1}
        <div class="session-all"><button class="session-button session-secondary" type="button" {disabled} onclick={() => end()}>Encerrar todas as sessões</button></div>
      {/if}
    </section>

    <section class="panel audition-section audition-critical" aria-labelledby="audition-critical">
      <div>
        <h2 id="audition-critical">Encerramento oficial</h2>
        <p>Confira se os avaliadores sincronizaram as notas antes de arquivar os resultados e encerrar as sessões. O fechamento redefine as presenças e notas de trabalho das turmas fechadas.</p>
        {#if !sessions.length && sync === 'ready'}<small>Disponível quando houver uma sessão ativa.</small>{/if}
      </div>
      <button class="session-button session-danger" type="button" aria-haspopup="dialog" disabled={disabled || !sessions.length} onclick={openReview}><Icon name="file" size={17} /> Revisar fechamento do semestre</button>
    </section>
  </div>
</div>

<dialog bind:this={reviewDialog} class="control-dialog semester-review" aria-labelledby="semester-review-title" oncancel={closeReview} onclose={() => reviewRequest?.abort()}>
  <div class="control-dialog-heading">
    <h2 id="semester-review-title">Revisão do semestre</h2>
    <button type="button" class="control-icon" aria-label="Fechar revisão" disabled={Boolean(operation)} onclick={() => closeReview()}><Icon name="close" /></button>
  </div>
  <form onsubmit={closeSemester}>
    {#if reviewError || reviewChanged}
      <p class="session-attention" role="status">{reviewError || 'As sessões mudaram desde a consulta. Atualize a revisão.'}</p>
      <button type="button" class="session-button" onclick={() => { refresh(); loadReview(); }}>Atualizar revisão</button>
    {:else if !review}
      <p role="status">Consultando dados do fechamento…</p>
    {:else if !review.length}
      <p role="status">Nenhuma sessão está disponível para fechamento.</p>
    {:else}
      <p>{review.length === 1 ? '1 sessão ativa na revisão' : `${review.length} sessões ativas na revisão`}</p>
      <ul class="semester-classes">
        {#each review as row (row.sessionId)}
          <li>
            <h3>{row.turmaName}</h3>
            {#if row.blockedReason}<p class="session-attention">{row.blockedReason}</p>{/if}
            <dl>
              <div><dt>Avaliadores online</dt><dd>{row.evaluators}</dd></div>
              <div><dt>Resultados a arquivar</dt><dd>{row.results ?? '—'}</dd></div>
              <div><dt>Pareceres calculados</dt><dd>{row.completed ?? '—'}</dd></div>
              <div><dt>Pareceres pendentes</dt><dd>{row.pending ?? '—'}</dd></div>
              <div><dt>Registros de presença</dt><dd>{row.presenceRecords}</dd></div>
            </dl>
          </li>
        {/each}
      </ul>
      <p class="semester-explanation">Os pareceres refletem o cálculo oficial para a banca online no momento da consulta. Confira a consolidação das notas antes de continuar.</p>
      <p class="session-notice is-attention">O servidor processa cada turma separadamente. As turmas fechadas têm o total de aulas, as presenças e as notas de trabalho reiniciados.</p>
      <label class="session-confirm"><input type="checkbox" bind:checked={reviewed} disabled={Boolean(operation)} /> Revisei os resultados e entendo as consequências do fechamento.</label>
    {/if}
    {#if operation}<p role="status">{operation}</p>{/if}
    <footer class="session-actions">
      <button class="session-button" type="button" disabled={Boolean(operation)} onclick={() => closeReview()}>Cancelar</button>
      <button class="session-button session-danger" type="submit" disabled={!canConfirm}>Confirmar fechamento</button>
    </footer>
  </form>
</dialog>
