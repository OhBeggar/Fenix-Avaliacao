<script>
  import { onMount, tick } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import { enrollmentDays, week } from '../../src/data/november-classes.mjs';

  let { csrfToken } = $props();
  const endpoint = '/admin/grade-publica';
  const statuses = {
    open: 'Matrículas abertas',
    module: 'Novo módulo · matrículas abertas',
    closed: 'Matrículas fechadas',
    upcoming: 'Aguardando início',
  };
  const blank = () => ({
    number: undefined, rhythm: '', room: '', teachers: '', day: '',
    startTime: '', endTime: '', startDate: '', status: 'open',
  });

  let records = $state([]);
  let record = $state(null);
  let showArchive = $state(false);
  let filter = $state('');
  let loading = $state(true);
  let ready = $state(false);
  let busy = $state(false);
  let feedback = $state(null);
  let numberInput = $state();
  let newButton = $state();
  const archivedCount = $derived(records.filter(item => item.archived).length);
  const visibleRecords = $derived(records.filter(item =>
    Boolean(item.archived) === showArchive &&
    `${item.number} ${item.rhythm} ${item.teachers}`.toLocaleLowerCase('pt-BR').includes(filter.trim().toLocaleLowerCase('pt-BR')),
  ));

  async function request(url = endpoint, body) {
    const options = { headers: { Accept: 'application/json' } };
    if (body) {
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.headers['X-CSRF-Token'] = csrfToken;
      options.body = JSON.stringify(body);
    }
    const response = await fetch(url, options);
    if (response.redirected) throw new Error('A sessão da Secretaria expirou. Entre novamente no painel.');
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(result.records)) {
      throw new Error(result.message || 'Não foi possível acessar a grade pública.');
    }
    records = result.records;
    return result;
  }

  async function load() {
    feedback = null;
    loading = true;
    try {
      await request();
      ready = true;
    } catch (error) {
      feedback = { message: error.message, failed: true };
    } finally {
      loading = false;
    }
  }

  onMount(() => { load(); });

  async function edit(item = blank()) {
    feedback = null;
    record = { ...item };
    await tick();
    numberInput?.focus();
  }

  function closeEditor() {
    record = null;
    newButton?.focus();
  }

  async function change(url, body, success, afterSave) {
    busy = true;
    feedback = null;
    try {
      const result = await request(url, body);
      afterSave?.(result);
      feedback = { message: success };
    } catch (error) {
      feedback = { message: error.message, failed: true };
    } finally {
      busy = false;
    }
  }

  function save(event) {
    event.preventDefault();
    if (busy) return;
    const message = record.recordId ? 'Alterações salvas na grade pública.' : 'Turma adicionada à grade pública.';
    change(endpoint, record, message, ({ recordId }) => {
      record = { ...records.find(item => item.recordId === recordId) };
      showArchive = false;
      filter = '';
    });
  }

  function toggleArchive(item) {
    const archived = !item.archived;
    const message = archived ? `Turma ${item.number} arquivada e removida da grade pública.` :
      `Turma ${item.number} restaurada à grade.`;
    change(`${endpoint}/${item.recordId}/arquivo`, { archived, revision: item.revision }, message, () => {
      if (record?.recordId === item.recordId) closeEditor();
    });
  }
</script>

<section class="panel admin-module grade-module" aria-labelledby="grade-title">
  <div class="section-heading">
    <div>
      <h2 id="grade-title">Turmas e horários do site</h2>
      <p class="panel-copy">Turmas novas e novos módulos aceitam matrículas e aparecem na página inicial nos primeiros {enrollmentDays} dias após o início. Depois, ficam na grade com as matrículas fechadas até serem arquivados.</p>
    </div>
    <div class="grade-actions">
      <a class="ghost-link ui-action" href="/horarios/" target="_blank" rel="noopener">Ver horários <Icon name="eye" size={16} /></a>
      {#if ready}
        <button type="button" class="ui-action" bind:this={newButton} disabled={busy} onclick={() => edit()}>
          <Icon name="add" size={16} /> Nova turma
        </button>
      {/if}
    </div>
  </div>

  {#if loading}
    <p role="status">Carregando a grade…</p>
  {:else if !ready}
    <button type="button" class="ghost-link ui-action" onclick={load}>Tentar novamente</button>
  {/if}

  {#if record}
    <form class="form-card grade-form" onsubmit={save}>
      <h3>{record.recordId ? `Editar turma ${record.number}` : 'Nova turma'}</h3>
      <fieldset disabled={busy} class="grade-fields">
        <label>Número da turma<input type="number" name="number" min="1" step="1" bind:this={numberInput} bind:value={record.number} required /></label>
        <label>Ritmo e nível<input name="rhythm" bind:value={record.rhythm} placeholder="Ex.: Forró I e Bolero I" maxlength="100" required /></label>
        <label>Sala<input name="room" bind:value={record.room} placeholder="Ex.: 2" maxlength="32" required /></label>
        <label>Dupla de professores<input name="teachers" bind:value={record.teachers} placeholder="Ex.: João e Danielle" maxlength="120" required /></label>
        <label>Dia da semana
          <select name="day" bind:value={record.day} required>
            <option value="" disabled>Selecione o dia</option>
            {#each week as day (day)}<option value={day}>{day}</option>{/each}
          </select>
        </label>
        <label>Data de início {record.status === 'module' ? 'do módulo' : 'da turma'}<input type="date" name="startDate" bind:value={record.startDate} required /></label>
        <label>Horário de início<input type="time" name="startTime" bind:value={record.startTime} required /></label>
        <label>Horário de fim<input type="time" name="endTime" bind:value={record.endTime} required /></label>
        <label>Situação
          <select name="status" bind:value={record.status}>
            <option value="open">Turma nova · {enrollmentDays} dias de matrícula</option>
            <option value="module">Novo módulo · {enrollmentDays} dias de matrícula</option>
            <option value="closed">Matrículas fechadas</option>
          </select>
        </label>
      </fieldset>
      <div class="grade-actions">
        <button type="button" class="ghost-link ui-action" disabled={busy} onclick={closeEditor}>Fechar formulário</button>
        <button type="submit" class="ui-action" disabled={busy}>{busy ? 'Salvando…' : 'Salvar turma'}</button>
      </div>
    </form>
  {/if}

  {#if feedback}<p class="grade-feedback" class:failed={feedback.failed} role={feedback.failed ? 'alert' : 'status'}>{feedback.message}</p>{/if}

  {#if ready}
    <div class="grade-toolbar">
      <div class="grade-actions" role="group" aria-label="Exibição da grade">
        <button type="button" class="ui-action" class:ghost-link={showArchive} aria-pressed={!showArchive} onclick={() => { showArchive = false; }}>
          Na grade ({records.length - archivedCount})
        </button>
        <button type="button" class="ui-action" class:ghost-link={!showArchive} aria-pressed={showArchive} onclick={() => { showArchive = true; }}>
          Arquivadas ({archivedCount})
        </button>
      </div>
      <label class="grade-search">Buscar turma<input type="search" bind:value={filter} placeholder="Número, ritmo ou professor" /></label>
    </div>
    {#if visibleRecords.length}
      <ul class="grade-list">
        {#each visibleRecords as item (item.recordId)}
          <li>
            <div>
              <strong>Turma {item.number} · {item.rhythm}</strong>
              <small>{item.day} · {item.startTime}–{item.endTime} · Sala {item.room} · {item.teachers}</small>
            </div>
            {#if !item.archived}<span class="grade-status">{statuses[item.publicStatus]}</span>{/if}
            <div class="grade-actions">
              {#if !item.archived}
                <button type="button" class="ghost-link ui-action" aria-label={`Editar turma ${item.number}`} disabled={busy} onclick={() => edit(item)}>Editar</button>
              {/if}
              <button type="button" class="ghost-link ui-action" aria-label={`${item.archived ? 'Restaurar' : 'Arquivar'} turma ${item.number}`} disabled={busy} onclick={() => toggleArchive(item)}>
                {item.archived ? 'Restaurar' : 'Arquivar'}
              </button>
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="panel-copy">{filter.trim() ? 'Nenhuma turma encontrada.' : (showArchive ? 'Nenhuma turma arquivada.' : 'Nenhuma turma na grade.')}</p>
    {/if}
  {/if}
</section>

<style>
  .grade-module, .grade-form { display: grid; gap: 1rem; }
  .grade-module :is(h2, h3, p) { margin-block: 0; }
  .grade-module .section-heading, .grade-toolbar, .grade-actions {
    display: flex; flex-wrap: wrap; align-items: center; gap: .5rem;
  }
  .grade-module .section-heading, .grade-toolbar { justify-content: space-between; row-gap: .9rem; }
  .grade-module .section-heading > div:first-child { max-width: 65ch; }
  .grade-module .panel-copy { margin-top: .4rem; }
  .grade-fields {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    gap: .75rem; border: 0; margin: 0; padding: 0; min-width: 0;
  }
  .grade-fields label, .grade-search { display: grid; gap: .25rem; min-width: 0; }
  .grade-fields :is(input, select), .grade-search input { width: 100%; min-width: 0; min-height: 44px; }
  .grade-actions :is(button, a) { min-height: 44px; }
  .grade-toolbar { align-items: end; }
  .grade-list { list-style: none; padding: 0; margin: 0; border-top: 1px solid var(--line); }
  .grade-list li {
    display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center;
    gap: .5rem 1rem; padding: .6rem 0; border-bottom: 1px solid var(--line);
  }
  .grade-list li > .grade-actions { grid-column: -2 / -1; }
  .grade-list strong, .grade-list small { display: block; overflow-wrap: anywhere; }
  .grade-list small, .grade-status { color: var(--muted); font-size: .85rem; }
  .grade-feedback { font-weight: 700; color: var(--success); }
  .grade-feedback.failed { color: var(--danger); }
  @media (max-width: 620px) {
    .grade-list li { grid-template-columns: minmax(0, 1fr); }
    .grade-search { width: 100%; }
  }
</style>
