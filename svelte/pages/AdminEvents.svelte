<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import LandingEvents from './LandingEvents.svelte';
  import EventPosterUploader from './EventPosterUploader.svelte';
  import { formatEventDate, formatEventPrice, nextBallDate, schoolDate } from '../../src/utils/event-calendar.mjs';

  type EventRecord = {
    id: number | null; title: string; date: string; time: string; venue: string;
    price: string; description: string; note: string; published: number; revision: number;
    hasPoster: boolean | number; posterType?: string | null; posterBytes?: number | null;
  };
  type SelectedPoster = { file: File; url: string; width: number; height: number };
  type View = 'todos' | 'proximos' | 'publicados' | 'rascunhos' | 'arquivo';
  type Intent = 'draft' | 'publish' | 'withdraw';
  type Listing = {
    events: EventRecord[]; page: number; totalPages: number; total: number;
    years: string[]; today: string; counts: Record<View, number>;
  };

  let { csrfToken }: { csrfToken: string } = $props();
  const endpoint = '/admin/site-eventos';
  const views = [
    { id: 'todos', label: 'Todos', icon: 'rooms' },
    { id: 'proximos', label: 'Próximos', icon: 'calendar' },
    { id: 'publicados', label: 'Publicados', icon: 'external' },
    { id: 'rascunhos', label: 'Rascunhos', icon: 'edit' },
    { id: 'arquivo', label: 'Arquivo', icon: 'file' },
  ] as const;
  const fields = ['title', 'date', 'time', 'venue', 'price', 'note', 'description'] as const;
  const posterPath = (event: EventRecord) => event.hasPoster ? endpoint + '/' + event.id + '/cartaz?v=' + event.revision : '';
  const messageOf = (failure: unknown) => failure instanceof Error ? failure.message : 'Não foi possível concluir a operação.';
  const blank = (): EventRecord => ({
    id: null, title: '', date: nextBallDate(), time: '', venue: '', price: '', description: '', note: '',
    published: 0, revision: 0, hasPoster: false,
  });

  let view = $state<View>('todos');
  let search = $state('');
  let debouncedSearch = $state('');
  let year = $state('');
  let editorial = $state('');
  let page = $state(1);
  let refresh = $state(0);
  let listing = $state<Listing>();
  let loading = $state(true);
  let listError = $state('');
  let notification = $state('');
  let firstRecord = $state<EventRecord>();
  let record = $state<EventRecord>();
  let poster = $state<SelectedPoster>();
  let removePoster = $state(false);
  let reading = $state(false);
  let busy = $state(false);
  let saveError = $state('');
  let pane = $state<'editor' | 'preview'>('editor');
  let previewLayout = $state<'desktop' | 'mobile'>('desktop');
  let titleInput = $state<HTMLInputElement>();
  let previewTitle = $state<HTMLHeadingElement>();
  let form = $state<HTMLFormElement>();
  let review = $state<HTMLDialogElement>();
  let confirmingBack = $state(false);
  let backButton = $state<HTMLButtonElement>();
  let continueEditing = $state<HTMLButtonElement>();
  let reviewIntent = $state<'publish' | 'withdraw'>('publish');
  let returnFocus = '';
  let listScrollTop = 0;
  let searchTimer: ReturnType<typeof setTimeout>;

  const dirty = $derived(Boolean(record && firstRecord &&
    (poster || removePoster || fields.some(key => record?.[key] !== firstRecord?.[key]))));
  const posterUrl = $derived(poster?.url || (record && !removePoster ? posterPath(record) : ''));
  const previewDate = $derived(record && /^\d{4}-\d{2}-\d{2}$/.test(record.date) ? record.date : '');
  const today = $derived(listing?.today ?? schoolDate());
  const awaitingSearch = $derived(search.trim() !== debouncedSearch);

  async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers: {
      Accept: 'application/json', ...options.headers,
    } });
    if (response.redirected) throw new Error('A sessão da Secretaria expirou. Entre novamente no painel.');
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.message || 'Não foi possível acessar a agenda.');
    return data;
  }

  $effect(() => {
    const params = new URLSearchParams({ visao: view, busca: debouncedSearch, ano: year, situacao: editorial, pagina: String(page) });
    if (refresh) params.set('_', String(refresh));
    const controller = new AbortController();
    loading = true;
    listError = '';
    request<Listing>(endpoint + '?' + params, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) listing = result;
    }).catch(failure => {
      if (!controller.signal.aborted) listError = messageOf(failure);
    }).finally(() => {
      if (!controller.signal.aborted) loading = false;
    });
    return () => controller.abort();
  });

  function searchEvents(value: string) {
    search = value;
    clearTimeout(searchTimer);
    if (value.trim() === debouncedSearch) return;
    searchTimer = setTimeout(() => {
      page = 1;
      debouncedSearch = search.trim();
    }, 220);
  }

  function filterView(value: View) {
    if (view === value) return;
    view = value;
    page = 1;
    editorial = '';
    if (value === 'arquivo') year = '';
  }

  async function openEditor(item?: EventRecord) {
    returnFocus = item ? 'edit-event-' + item.id : 'new-event';
    listScrollTop = window.scrollY;
    notification = '';
    saveError = '';
    firstRecord = { ...(item ?? blank()) };
    firstRecord.price = formatEventPrice(firstRecord.price);
    record = { ...firstRecord };
    pane = 'editor';
    previewLayout = 'desktop';
    await tick();
    window.scrollTo({ top: 0, behavior: 'instant' });
    titleInput?.focus({ preventScroll: true });
  }

  async function closeEditor() {
    record = undefined;
    firstRecord = undefined;
    poster = undefined;
    removePoster = false;
    reading = false;
    confirmingBack = false;
    saveError = '';
    await tick();
    window.scrollTo({ top: listScrollTop, behavior: 'instant' });
    (document.getElementById(returnFocus) ?? document.getElementById('new-event'))?.focus({ preventScroll: true });
  }

  async function returnToList() {
    if (busy) return;
    if (!dirty && !reading) {
      await closeEditor();
      return;
    }
    confirmingBack = true;
    await tick();
    continueEditing?.focus();
  }

  async function keepEditing() {
    confirmingBack = false;
    await tick();
    backButton?.focus();
  }

  export function canLeave() {
    if (busy) return false;
    return (!dirty && !reading) || window.confirm('Sair do editor e descartar as alterações não salvas?');
  }

  $effect(() => {
    if (!dirty && !reading && !busy) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  });

  $effect(() => () => clearTimeout(searchTimer));

  async function showPane(value: typeof pane) {
    pane = value;
    await tick();
    if (value === 'preview') previewTitle?.focus();
    else titleInput?.focus();
  }

  function removeSelectedPoster() {
    poster = undefined;
    removePoster = Boolean(record?.hasPoster);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!record || busy || reading) return;
    const submitter = event.submitter as HTMLButtonElement | null;
    const intent = submitter?.value || (record.published ? 'publish' : 'draft');
    saveError = '';
    if (!record.title.trim()) {
      saveError = 'Informe o nome do evento.';
      titleInput?.focus();
      return;
    }
    if (intent === 'draft') {
      void saveEvent('draft');
      return;
    }
    if (record.date < today || !record.time || !record.venue.trim() || !posterUrl) {
      saveError = 'Para publicar, informe uma data de hoje em diante, horário, local e cartaz.';
      return;
    }
    reviewIntent = 'publish';
    review?.showModal();
  }

  async function saveEvent(intent: Intent) {
    if (!record || busy || reading) return;
    if (intent === 'publish' && !form?.reportValidity()) return;
    const body = new FormData();
    body.set('id', String(record.id ?? ''));
    body.set('revision', String(record.revision));
    body.set('intent', intent);
    if (intent !== 'withdraw') {
      for (const key of fields) body.set(key, record[key]);
      body.set('price', formatEventPrice(record.price));
      if (poster) body.set('poster', poster.file);
      if (removePoster) body.set('removePoster', '1');
    }
    if (review?.open) review.close();
    confirmingBack = false;
    busy = true;
    saveError = '';
    try {
      await request<{ ok: boolean }>(endpoint, { method: 'POST', headers: { 'X-CSRF-Token': csrfToken }, body });
      notification = {
        draft: 'Rascunho salvo.', publish: 'Evento publicado na agenda.',
        withdraw: 'Publicação retirada. O evento voltou a ser um rascunho.',
      }[intent];
      refresh += 1;
      await closeEditor();
    } catch (failure) {
      saveError = messageOf(failure);
    } finally {
      busy = false;
    }
  }
</script>

<section class="event-studio" aria-label="Gerenciamento de eventos">
  {#if !record}
    <div class="studio-list">
      <div class="studio-toolbar">
        <div><h2>Central de eventos</h2><p class="panel-copy">Acompanhe a agenda pública e organize seus rascunhos.</p></div>
        <button type="button" id="new-event" class="btn-primary ui-action" onclick={() => openEditor()}><Icon name="add" size={17} /> Novo evento</button>
      </div>
      {#if notification}<p class="studio-feedback" role="status">{notification}</p>{/if}
      <div class="studio-views" role="group" aria-label="Visualizações de eventos">
        {#each views as option (option.id)}
          <button type="button" class="ghost-link studio-view" aria-pressed={view === option.id} onclick={() => filterView(option.id)}>
            <span><Icon name={option.icon} size={15} /> {option.label}</span>
            <strong>{listing?.counts[option.id] ?? '—'}</strong>
          </button>
        {/each}
      </div>
      <div class="studio-filters">
        <label class="studio-search">Buscar eventos
          <span><Icon name="search" size={16} /><input type="search" maxlength="120" placeholder="Nome ou local" value={search} oninput={(event) => searchEvents(event.currentTarget.value)} /></span>
        </label>
        <label>Ano
          <select value={year} onchange={(event) => { year = event.currentTarget.value; page = 1; }}>
            <option value="">Todos os anos</option>
            {#if year && !listing?.years.includes(year)}<option value={year}>{year}</option>{/if}
            {#each listing?.years ?? [] as option (option)}<option value={option}>{option}</option>{/each}
          </select>
        </label>
        {#if view !== 'publicados' && view !== 'rascunhos'}
          <label>Situação editorial
            <select value={editorial} onchange={(event) => { editorial = event.currentTarget.value; page = 1; }}>
              <option value="">Todas</option><option value="publicado">Publicado</option><option value="rascunho">Rascunho</option>
            </select>
          </label>
        {/if}
      </div>

      <div class="studio-results" aria-busy={loading || awaitingSearch}>
        {#if listError}
          <p class="studio-error" role="alert">{listError}</p>
          <button type="button" class="ghost-link ui-action" onclick={() => refresh += 1}>Tentar novamente</button>
        {:else if loading || awaitingSearch}
          <p class="panel-copy" role="status">Carregando eventos…</p>
        {:else if listing?.events.length}
          <ul class="studio-items">
            {#each listing.events as item (item.id)}
              <li class="panel studio-row">
                {#if item.hasPoster}
                  <img class="event-thumb" src={posterPath(item)} alt="" loading="lazy" />
                {:else}
                  <span class="event-date-tile" aria-hidden="true"><strong>{item.date.slice(-2)}</strong>{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' }).format(new Date(item.date + 'T12:00:00Z')).replace('.', '')}</span>
                {/if}
                <div class="row-info">
                  <h3>{item.title}</h3>
                  <p><time datetime={item.date}>{formatEventDate(item.date)} de {item.date.slice(0, 4)}</time>{item.time ? ' · ' + item.time : ''}</p>
                  <div class="row-status"><span class="editorial-status" class:published={item.published}>{item.published ? 'Publicado' : 'Rascunho'}</span><span>{item.date < today ? 'Evento passado' : item.date === today ? 'Hoje' : 'Próximo evento'}</span></div>
                </div>
                <button type="button" id={'edit-event-' + item.id} class="ghost-link ui-action" aria-label={'Editar ' + item.title} onclick={() => openEditor(item)}><Icon name="edit" size={15} /> Editar</button>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="panel studio-empty">
            <Icon name="calendar" size={24} />
            <h3>{search || year || editorial ? 'Nenhum evento corresponde aos filtros' : 'Nenhum evento nesta visualização'}</h3>
          </div>
        {/if}
        {#if listing && listing.totalPages > 1 && !listError}
          <nav class="studio-pagination" aria-label={view === 'arquivo' ? 'Páginas do arquivo de eventos' : 'Páginas dos eventos'}>
            <button type="button" class="ghost-link ui-action" disabled={loading || awaitingSearch || listing.page === 1} onclick={() => page = listing!.page - 1}><Icon name="chevronLeft" size={15} /> Anterior</button>
            <span role="status">Página {listing.page} de {listing.totalPages} · {listing.total} eventos</span>
            <button type="button" class="ghost-link ui-action" disabled={loading || awaitingSearch || listing.page === listing.totalPages} onclick={() => page = listing!.page + 1}>Próxima <Icon name="chevronRight" size={15} /></button>
          </nav>
        {/if}
      </div>
    </div>
  {:else}
    <div class="studio-editor" class:show-preview={pane === 'preview'}>
      <div class="studio-toolbar editor-toolbar">
        <div><h2>{record.id ? 'Editar evento' : 'Novo evento'}</h2><p class="panel-copy" role="status">{busy ? 'Salvando evento…' : dirty || reading ? 'Alterações não salvas' : record.published ? 'Publicado' : record.id ? 'Rascunho' : 'Novo rascunho'}</p></div>
        <button type="button" class="ghost-link ui-action" bind:this={backButton} disabled={busy} aria-expanded={dirty || reading ? confirmingBack : undefined} onclick={returnToList}><Icon name="arrowLeft" size={16} /> Voltar à lista</button>
      </div>
      {#if confirmingBack}
        <section class="panel studio-discard" aria-labelledby="event-discard-title">
          <div><h3 id="event-discard-title">Descartar alterações?</h3><p class="panel-copy">As alterações desde o último salvamento serão perdidas.</p></div>
          <div class="studio-actions">
            <button type="button" class="ghost-link ui-action" bind:this={continueEditing} onclick={keepEditing}>Continuar editando</button>
            <button type="button" class="btn-primary ui-action" onclick={closeEditor}>Descartar e voltar</button>
          </div>
        </section>
      {/if}
      <div class="editor-switch" role="group" aria-label="Visualização do editor">
        <button type="button" class="ghost-link ui-action" aria-pressed={pane === 'editor'} onclick={() => showPane('editor')}>Editor</button>
        <button type="button" class="ghost-link ui-action" aria-pressed={pane === 'preview'} onclick={() => showPane('preview')}><Icon name="eye" size={16} /> Prévia</button>
      </div>
      <div class="studio-workspace">
        <form class="panel studio-form" bind:this={form} onsubmit={submit}>
          <fieldset disabled={busy}>
            <legend>Detalhes do evento</legend>
            <label class="full">Nome do evento<input name="title" bind:this={titleInput} bind:value={record.title} required maxlength="120" placeholder="Ex.: Baile da Fênix" /></label>
            <label>Data<input name="date" type="date" max="9999-12-31" bind:value={record.date} required aria-describedby={record.id ? undefined : 'event-date-hint'} /></label>
            <label>Horário<input name="time" type="time" bind:value={record.time} /></label>
            {#if !record.id}<p id="event-date-hint" class="panel-copy full">Sugerimos o último sábado do mês. Você pode alterar a data.</p>{/if}
            <label class="full">Local<textarea name="venue" rows="2" bind:value={record.venue} maxlength="220" placeholder="Nome do local e endereço"></textarea></label>
            <label>Valor da entrada<input name="price" bind:value={record.price} onblur={() => { if (record) record.price = formatEventPrice(record.price); }} maxlength="50" placeholder="Ex.: R$ 30,00 ou Gratuito" /></label>
            <label>Observações<input name="note" bind:value={record.note} maxlength="180" placeholder="Ex.: Traje livre" /></label>
            <label class="full">Descrição<textarea name="description" rows="3" bind:value={record.description} maxlength="400" placeholder="Conte um pouco sobre o evento"></textarea></label>
          </fieldset>
          <EventPosterUploader {poster} {posterUrl} posterType={record.posterType} posterBytes={record.posterBytes} disabled={busy}
            onReading={(value) => reading = value} onSelect={(value) => { poster = value; removePoster = false; }}
            onRemove={removeSelectedPoster} />
          {#if record.hasPoster && (poster || removePoster)}
            <button type="button" class="ghost-link ui-action restore-poster" disabled={busy || reading} onclick={() => { poster = undefined; removePoster = false; }}>Manter cartaz cadastrado</button>
          {/if}
          {#if saveError}<p class="studio-error" role="alert">{saveError}</p>{/if}
          {#if busy}<p class="panel-copy" role="status">Salvando evento…</p>{/if}
          <div class="studio-actions">
            <button type="button" class="ghost-link ui-action editor-preview-action" onclick={() => showPane('preview')}><Icon name="eye" size={16} /> Ver prévia</button>
            {#if record.published}
              <button type="button" class="ghost-link ui-action" disabled={busy || reading} onclick={() => { reviewIntent = 'withdraw'; review?.showModal(); }}>Retirar publicação</button>
            {:else}
              <button type="submit" class="ghost-link ui-action" value="draft" disabled={busy || reading}><Icon name="save" size={16} /> Salvar rascunho</button>
            {/if}
            <button type="submit" class="btn-primary ui-action" value="publish" disabled={busy || reading}><Icon name="check" size={16} /> {record.published ? 'Publicar alterações' : 'Publicar evento'}</button>
          </div>
        </form>
        <section class="panel studio-preview" aria-labelledby="event-live-preview">
          <div class="preview-tools">
            <h3 id="event-live-preview" tabindex="-1" bind:this={previewTitle}>Prévia da Home</h3>
            <div class="preview-options" role="group" aria-label="Tamanho da prévia">
              <button type="button" class="ghost-link ui-action" aria-pressed={previewLayout === 'desktop'} onclick={() => previewLayout = 'desktop'}>Desktop</button>
              <button type="button" class="ghost-link ui-action" aria-pressed={previewLayout === 'mobile'} onclick={() => previewLayout = 'mobile'}>Mobile</button>
            </div>
          </div>
          {#if previewDate && previewDate < today}<p class="panel-copy">Eventos passados não aparecem no destaque da Home.</p>{/if}
          <div class="preview-frame" class:mobile-frame={previewLayout === 'mobile'}>
            <LandingEvents editorPreview editorLayout={previewLayout} event={{ ...record, date: previewDate, id: null, posterUrl }} />
          </div>
        </section>
      </div>

      <dialog class="studio-dialog" aria-labelledby="event-review-title" bind:this={review}>
        <h3 id="event-review-title">{reviewIntent === 'publish' ? 'Revisar publicação' : 'Retirar publicação?'}</h3>
        {#if reviewIntent === 'publish'}
          <p>Ao confirmar, estas informações ficam públicas na agenda da Fênix. A Home destaca o próximo evento publicado.</p>
          <dl class="review-details"><div><dt>Evento</dt><dd>{record.title.trim()}</dd></div><div><dt>Data e horário</dt><dd>{formatEventDate(record.date)} de {record.date.slice(0, 4)} · {record.time}</dd></div><div><dt>Local</dt><dd>{record.venue.trim()}</dd></div><div><dt>Cartaz</dt><dd>{poster?.file.name ?? 'Cartaz já cadastrado'}</dd></div></dl>
        {:else}
          <p>O evento deixa a agenda pública e volta a ser rascunho.{dirty ? ' As alterações deste editor serão descartadas.' : ''}</p>
        {/if}
        <div class="studio-actions"><button class="ghost-link ui-action" type="button" onclick={() => review?.close()}>Cancelar</button><button type="button" class="btn-primary ui-action" disabled={busy} onclick={() => saveEvent(reviewIntent)}>{reviewIntent === 'publish' ? 'Confirmar publicação' : 'Confirmar retirada'}</button></div>
      </dialog>
    </div>
  {/if}
</section>

<style>
  :global(html:has(.studio-editor)) {
    scroll-behavior: auto;
    scroll-padding-block-start: calc(82px + env(safe-area-inset-top, 0px));
  }
  .event-studio { container: event-studio / inline-size; min-width: 0; }
  .studio-list, .studio-editor, .studio-results, .studio-items, .studio-workspace { display: grid; gap: 14px; min-width: 0; }
  .studio-toolbar, .preview-tools { display: flex; justify-content: space-between; align-items: center; gap: 10px 16px; flex-wrap: wrap; }
  .studio-toolbar h2, .preview-tools h3, .studio-empty h3, .studio-dialog h3 { margin: 0; font-family: var(--font-display, Georgia); letter-spacing: normal; text-transform: none; }
  .studio-toolbar h2 { font-size: clamp(1.45rem, 3cqi, 2rem); }
  .studio-toolbar p { margin: 2px 0 0; }
  .studio-views { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.25rem), 1fr)); gap: 8px; }
  .studio-view { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; text-align: start; background: var(--control-card, var(--panel)); padding: 9px 12px; min-height: 52px; }
  .studio-view span { display: inline-flex; align-items: center; gap: 6px; }
  .studio-view strong { font-size: 1.25rem; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .studio-view[aria-pressed=true], .editor-switch button[aria-pressed=true], .preview-options button[aria-pressed=true] { border-color: var(--accent); background: var(--control-accent-wash, var(--panel)); color: var(--accent); }
  .studio-filters { display: grid; grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr)); align-items: end; gap: 10px; }
  .studio-filters label { min-width: 0; }
  .studio-filters select, .studio-filters input, .studio-form :is(input, textarea) { display: block; margin-top: 4px; width: 100%; }
  .studio-search > span { display: block; position: relative; }
  .studio-search > span :global(svg) { position: absolute; top: 50%; inset-inline-start: 11px; transform: translateY(-50%); pointer-events: none; }
  .studio-search input { padding-inline-start: 35px; }
  .studio-items { list-style: none; padding: 0; margin: 0; gap: 8px; }
  .studio-row.panel { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 11px; padding: 10px; margin: 0; }
  .event-thumb, .event-date-tile { width: 54px; height: 62px; border-radius: 7px; }
  .event-thumb { object-fit: contain; background: var(--control-bg, var(--panel)); border: 1px solid var(--line); }
  .event-date-tile { display: grid; align-content: center; justify-items: center; gap: 2px; background: color-mix(in srgb, var(--accent) 11%, var(--panel)); color: var(--accent); font-size: .72rem; text-transform: uppercase; }
  .event-date-tile strong { font-size: 1.25rem; line-height: 1; font-variant-numeric: tabular-nums; }
  .row-info { min-width: 0; overflow-wrap: anywhere; }
  .row-info h3 { margin: 0; font: 700 1rem/1.35 var(--font-ui, inherit); }
  .row-info p, .row-status { margin: 3px 0 0; font-size: .83rem; color: var(--muted); }
  .row-status { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 9px; }
  .editorial-status { border: 1px solid var(--line); border-radius: 999px; padding: 2px 7px; font-weight: 700; }
  .editorial-status.published { color: var(--success); border-color: currentColor; }
  .studio-pagination, .studio-actions, .editor-switch, .preview-options { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
  .studio-pagination { justify-content: space-between; }
  .studio-pagination span { color: var(--muted); font-size: .86rem; }
  .studio-empty { display: grid; justify-items: center; gap: 9px; padding: 26px 12px; text-align: center; }
  .studio-feedback, .studio-error { margin: 0; font-weight: 700; }
  .studio-feedback { color: var(--success); }
  .studio-error { color: var(--danger); }
  .studio-workspace { align-items: start; }
  .studio-form.panel, .studio-preview.panel { margin: 0; min-width: 0; padding: clamp(12px, 2cqi, 20px); }
  .studio-form, .studio-preview { display: grid; gap: 15px; }
  .studio-form fieldset { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 0; padding: 0; border: 0; }
  .studio-form legend { float: left; grid-column: 1/-1; margin: 0 0 10px; padding: 0; font: 600 1.22rem var(--font-display, Georgia); }
  .studio-form textarea { resize: vertical; }
  .studio-form .full { grid-column: 1/-1; }
  .studio-form p, .studio-preview p { margin: 0; }
  .studio-actions { justify-content: flex-end; }
  .studio-discard.panel { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 18px; margin: 0; padding: 12px; }
  .studio-discard h3, .studio-discard p { margin: 0; }
  .studio-discard h3 { font: 600 1.18rem var(--font-display, Georgia); }
  .restore-poster { justify-self: start; }
  .event-studio :is(button, input, select) { min-height: 44px; }
  .event-studio button { max-width: 100%; }
  .preview-frame { min-width: 0; width: 100%; margin-inline: auto; }
  .mobile-frame { max-width: 355px; }
  .studio-editor:not(.show-preview) .studio-preview, .show-preview .studio-form { display: none; }
  .studio-dialog { width: min(510px, calc(100% - 24px)); max-height: calc(100dvh - 24px); overflow: auto; padding: 18px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); color: var(--ink); }
  .studio-dialog::backdrop { background: #140c0dbf; }
  .review-details { display: grid; gap: 8px; padding: 10px 0; border-block: 1px solid var(--line); }
  .review-details div { display: grid; grid-template-columns: minmax(75px, 1fr) minmax(0, 2.5fr); gap: 8px; }
  .review-details dt { color: var(--muted); }
  .review-details dd { margin: 0; overflow-wrap: anywhere; white-space: pre-line; }

  @container event-studio (min-width: 800px) {
    .studio-workspace { grid-template-columns: minmax(0, 1.1fr) minmax(0, .9fr); }
    .studio-editor .studio-workspace .studio-preview, .studio-editor .studio-workspace .studio-form { display: grid; }
    .editor-switch, .editor-preview-action { display: none; }
  }
  @container event-studio (max-width: 470px) {
    .studio-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .studio-search { grid-column: 1/-1; }
    .studio-views { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .studio-view { padding-inline: 6px; }
    .studio-view :global(svg) { display: none; }
    .studio-row.panel { grid-template-columns: 45px minmax(0, 1fr); }
    .studio-row button { grid-column: 2; justify-self: start; }
    .event-thumb, .event-date-tile { width: 45px; height: 54px; }
    .studio-form fieldset { grid-template-columns: minmax(0, 1fr); }
    .studio-actions > button { flex: 1 1 auto; justify-content: center; }
  }
  @media (horizontal-viewport-segments: 2) {
    :global(#admin-app .is-dual-pane:has(.studio-editor) .admin-sidebar) { visibility: hidden; }
    :global(#admin-app .is-dual-pane) .studio-editor .studio-preview {
      display: grid;
      position: fixed;
      z-index: 8;
      inset: env(viewport-segment-top 0 0, 0px) auto auto env(viewport-segment-left 0 0, 0px);
      width: env(viewport-segment-width 0 0, 50vw);
      max-block-size: min(100dvh, env(viewport-segment-height 0 0, 100dvh));
      align-content: start;
      padding: clamp(10px, 2vw, 17px);
      border-radius: 0;
      overflow: auto;
    }
    :global(#admin-app .is-dual-pane) .studio-editor .studio-form { display: grid; }
    :global(#admin-app .is-dual-pane) :is(.editor-switch, .editor-preview-action) { display: none; }
  }
</style>

