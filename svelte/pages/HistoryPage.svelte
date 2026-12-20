<script>
  import { untrack } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  import Icon from '../shared/Icon.svelte';

  let { data } = $props();
  const page = untrack(() => data);
  let dialog = $state();
  let selectedEvent = $state(null);
  let query = $state('');
  const events = page.history || [];
  const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const closedDate = (event) => new Date(event.closed_at).toLocaleDateString('pt-BR');
  const filteredEvents = $derived(events.filter((event) => normalize(`${event.turma_name || ''} ${event.title || ''} ${closedDate(event)}`).includes(normalize(query))));

  function openDelete(event) {
    selectedEvent = event;
    dialog?.showModal();
  }

  function closeDelete() {
    dialog?.close();
    selectedEvent = null;
  }
</script>

<svelte:head><title>Histórico Oficial | Fênix Dança</title></svelte:head>

<main class="historico-shell history-svelte">
  <header class="historico-header ui-enter">
    <div class="historico-header-top">
      <img src="/assets/marca/fenix-app.png?v=2" alt="" />
      <div class="header-text"><span class="eyebrow">Secretaria</span><h1>Histórico oficial de avaliações</h1></div>
      <div class="history-nav">
        <ThemeSwitch />
        <a href="/admin#historico" class="ghost-link nav-action back ui-action fenix-back" aria-label="Voltar à secretaria"><Icon name="arrowLeft" size={16} /> Voltar</a>
      </div>
    </div>
    <p class="placeholder-text">Consulte os resultados arquivados das audições encerradas e baixe os relatórios em PDF ou Excel.</p>
  </header>

  {#if data.message}<div class="history-message {data.message.type === 'success' ? 'success' : 'error'}" role="status">{data.message.text}</div>{/if}

  {#if events.length}
    <div class="historico-actions">
      <label class="history-search"><Icon name="search" size={16} /><input type="search" aria-label="Buscar no histórico" placeholder="Buscar por turma ou data" bind:value={query} /></label>
      <p role="status">{filteredEvents.length === 1 ? '1 registro' : `${filteredEvents.length} registros`}</p>
    </div>
    {#if filteredEvents.length}
      <section class="historico-grid" aria-label="Avaliações encerradas">
        {#each filteredEvents as event (event.id)}
          <article class="historico-card">
            <div class="history-card-heading">
              <div>
                <p class="history-card-date">Encerrada em <time datetime={event.closed_at}>{closedDate(event)}</time></p>
                <h2>{event.turma_name || event.title}</h2>
              </div>
              <button type="button" class="delete-history-btn ui-action" aria-label={`Excluir ${event.title}`} onclick={() => openDelete(event)}><Icon name="trash" size={16} /> Excluir</button>
            </div>
            <p>{event.num_evaluators === 1 ? '1 avaliador' : `${event.num_evaluators} avaliadores`}</p>
            <div class="history-card-actions">
              <a href={`/results/history/${event.id}`} class="btn-view ui-action"><Icon name="file" size={16} /> Ver detalhes</a>
              <a href={`/export_pdf/history/${event.id}`} class="history-export ui-action" aria-label={`Baixar PDF de ${event.title}`}><Icon name="download" size={16} /> PDF</a>
              <a href={`/export_excel/history/${event.id}`} class="history-export ui-action" aria-label={`Baixar Excel de ${event.title}`}><Icon name="download" size={16} /> Excel</a>
            </div>
          </article>
        {/each}
      </section>
    {:else}
      <p class="empty-state">Nenhuma avaliação corresponde à busca.</p>
    {/if}
  {:else}
    <section class="empty-state"><p>Nenhuma avaliação fechada ainda.</p><p>Feche uma sessão de avaliação para vê-la aqui.</p></section>
  {/if}
</main>

<dialog bind:this={dialog} class="admin-modal history-delete-dialog ui-dialog" aria-labelledby="delete-history-title" onclose={() => selectedEvent = null}>
  <form method="POST" action="/admin/history/delete">
    <input type="hidden" name="_csrf" value={data.csrfToken} />
    <input type="hidden" name="eventId" value={selectedEvent?.id || ''} />
    <div class="modal-header danger"><h2 id="delete-history-title">Excluir histórico</h2><button type="button" class="modal-close" aria-label="Fechar" onclick={closeDelete}><Icon name="close" /></button></div>
    <div class="modal-body">
      <p class="modal-lead">Esta ação é <strong>permanente</strong>. O registro oficial será removido e não poderá ser recuperado pelo sistema.</p>
      <div class="modal-turmas"><span class="modal-label">Registro a excluir</span><p class="selected-event-title">{selectedEvent?.title || ''}</p></div>
      <p class="modal-warning">Só confirme se tiver certeza. PDFs e planilhas já baixados não são afetados.</p>
    </div>
    <div class="modal-footer"><button type="button" class="btn-cancel" onclick={closeDelete}>Cancelar</button><button type="submit" class="btn-danger-confirm">Excluir definitivamente</button></div>
  </form>
</dialog>

<style>
  .history-svelte { width: min(1240px, calc(100% - 24px)); margin: 20px auto 40px; }
  .history-svelte .historico-header { padding: 18px; margin-bottom: 16px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); }
  .history-svelte .historico-header-top { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px; margin: 0; }
  .history-svelte .historico-header-top img { height: 42px; width: auto; }
  .history-svelte .historico-header-top .header-text, .history-svelte .historico-header-top h1 { text-align: left; margin: 0; }
  .history-svelte .historico-header-top h1 { font-size: clamp(1.25rem, 3vw, 2rem); overflow-wrap: anywhere; }
  .history-nav { display: flex; align-items: center; gap: 8px; }
  .history-nav .ghost-link { white-space: nowrap; }
  .history-svelte .placeholder-text { color: var(--muted); text-align: left; max-width: none; margin: 10px 0 0; line-height: 1.45; }
  .historico-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 16px; margin-bottom: 16px; }
  .history-search { position: relative; display: flex; align-items: center; flex: 1; min-width: min(180px, 100%); max-width: 460px; color: var(--accent-hover); }
  .history-search > :global(.ui-icon) { position: absolute; left: 12px; pointer-events: none; }
  .history-search input { width: 100%; padding-left: 36px; }
  .historico-actions p { margin: 0; color: var(--muted); }
  .historico-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(350px, 100%), 1fr)); gap: 16px; }
  .historico-card { position: relative; padding: 22px; border: 1px solid var(--line); border-radius: 16px; background: var(--panel); transition: transform .2s ease, box-shadow .2s ease; }
  .historico-card:hover { transform: translateY(-2px); box-shadow: 0 8px 20px rgb(0 0 0 / 8%); }
  .history-card-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .historico-card h2 { margin: 0; font-size: 1.25rem; overflow-wrap: anywhere; }
  .historico-card p { margin: 5px 0; color: var(--muted); font-size: .92rem; }
  .historico-card .history-card-date { margin: 0 0 4px; font-size: .83rem; }
  .history-card-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  .history-card-actions a { display: inline-flex; align-items: center; justify-content: center; min-height: 42px; padding: 7px 12px; border-radius: var(--radius-sm); font-weight: 650; text-decoration: none; }
  .history-card-actions .btn-view { background: var(--primary); color: #fff; }
  .history-card-actions .btn-view:hover { background: var(--primary-dark); }
  .history-card-actions .history-export { border: 1px solid var(--line); background: var(--surface); color: var(--ink); }
  .history-card-actions .history-export:hover { background: var(--surface-2); }
  .historico-card .delete-history-btn { position: static; flex: none; width: auto; min-height: 38px; height: auto; padding: 5px 8px; border: 0; border-radius: var(--radius-sm); background: transparent; box-shadow: none; color: var(--muted); font-size: .82rem; font-weight: 600; letter-spacing: normal; }
  .historico-card .delete-history-btn:hover { color: var(--danger); background: var(--danger-light); }
  .empty-state { padding: 60px 20px; border: 2px dashed var(--line); border-radius: 16px; background: var(--panel); color: var(--muted); text-align: center; }
  .empty-state p { margin: 6px; }.empty-state p:first-child { font-size: 1.1rem; }
  .history-message { margin: 0 0 16px; padding: 12px 16px; border-radius: 10px; }.history-message.success { color: #17673c; background: #e9f8ee; }.history-message.error { color: #9c2030; background: #fff0f1; }
  .history-delete-dialog { width: min(540px, calc(100% - 32px)); padding: 0; color: var(--ink); background: var(--panel); border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 20px 70px rgb(0 0 0 / 25%); }
  .history-delete-dialog::backdrop { background: rgb(20 12 16 / 55%); backdrop-filter: blur(3px); }
  .history-delete-dialog form { margin: 0; }.history-delete-dialog .modal-header, .history-delete-dialog .modal-body, .history-delete-dialog .modal-footer { padding: 16px 20px; }
  .history-delete-dialog .modal-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--line); }.history-delete-dialog h2 { margin: 0; font-size: 1.15rem; }
  .history-delete-dialog .modal-body p { line-height: 1.55; }.selected-event-title { margin: 6px 0; font-weight: 700; }
  .history-delete-dialog .modal-warning { color: var(--muted); font-size: .9rem; }
  .history-delete-dialog .modal-footer { display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--line); }
  @media (max-width: 520px) {
    .history-svelte .historico-header, .historico-card { padding: 14px; }
    .history-svelte .historico-header-top { gap: 8px; }
    .history-svelte .historico-header-top img { height: 32px; }
    .history-nav { gap: 4px; }
    .history-nav .ghost-link { padding-inline: 8px; }
  }
</style>
