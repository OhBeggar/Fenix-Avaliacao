<script>
  import Icon from '../shared/Icon.svelte';

  let { csrfToken, turmas, onsubmit } = $props();
  let dialog = $state();
  let searchInput = $state();
  let turma = $state();
  let students = $state([]);
  let selected = $state(new Set());
  let snapshot = $state('');
  let query = $state('');
  let onlySelected = $state(false);
  let busy = $state(false);
  let error = $state('');
  let requestId = 0;

  const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const searchTerm = $derived(normalize(query));
  const visible = $derived(students.filter((student) =>
    (!onlySelected || selected.has(student.id)) && normalize(student.name).includes(searchTerm)));
  const classNames = $derived(new Map(turmas.map(({ id, name }) => [id, name])));
  const changed = $derived([...selected].sort((a, b) => a - b).join(',') !== snapshot);

  export async function open(target) {
    const id = ++requestId;
    turma = target;
    query = '';
    onlySelected = false;
    students = [];
    selected = new Set();
    snapshot = '';
    error = '';
    busy = true;
    dialog.showModal();
    searchInput.focus();
    try {
      const response = await fetch('/admin/turma/' + target.id + '/vinculos', {
        headers: { Accept: 'application/json' },
      });
      if (response.redirected) throw new Error('Entre novamente na Secretaria.');
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Não foi possível carregar a lista de alunos.');
      if (id !== requestId) return;
      students = data.students;
      const enrolled = students.filter((student) => student.turma_id === target.id).map(({ id }) => id);
      selected = new Set(enrolled);
      snapshot = enrolled.sort((a, b) => a - b).join(',');
    } catch (failure) {
      if (id === requestId) error = failure.message;
    } finally {
      if (id === requestId) busy = false;
    }
  }

  function toggle(id, checked) {
    const next = new Set(selected);
    if (checked) next.add(id);
    else next.delete(id);
    selected = next;
  }
</script>

<dialog class="roster-dialog" bind:this={dialog} aria-labelledby="class-roster-title">
  <form action="/admin/turma/assign" method="POST" {onsubmit}>
    <header>
      <div>
        <h2 id="class-roster-title">Vincular alunos</h2>
        <p>{turma?.name ?? ''}</p>
      </div>
      <button type="button" class="ghost-link close-roster" aria-label="Fechar lista" onclick={() => dialog.close()}><Icon name="close" size={18} /></button>
    </header>

    <div class="roster-tools">
      <label>Buscar aluno<input type="search" bind:this={searchInput} bind:value={query} placeholder="Nome do aluno" /></label>
      <label>Mostrar<select bind:value={onlySelected}><option value={false}>Todos</option><option value={true}>Marcados</option></select></label>
    </div>

    {#if busy}
      <p class="roster-message" role="status">Carregando alunos…</p>
    {:else if error}
      <p class="roster-message" role="alert">{error}</p>
    {:else}
      <ul aria-label="Alunos disponíveis" class="roster-list">
        {#each visible as student (student.id)}
          <li>
            <label class="student-row">
              <input type="checkbox" checked={selected.has(student.id)} onchange={(event) => toggle(student.id, event.currentTarget.checked)} />
              <span class="student-name">{student.name}</span>
              {#if student.turma_id}
                <small>{student.turma_id === turma?.id ? 'Nesta turma' : classNames.get(student.turma_id) || 'Em outra turma'}</small>
              {/if}
            </label>
          </li>
        {:else}
          <li class="roster-message">{students.length ? 'Nenhum aluno encontrado.' : 'Nenhum aluno cadastrado.'}</li>
        {/each}
      </ul>
    {/if}

    <input type="hidden" name="_csrf" value={csrfToken} />
    <input type="hidden" name="turmaId" value={turma?.id ?? ''} />
    <input type="hidden" name="snapshot" value={snapshot} />
    {#each [...selected] as id (id)}<input type="hidden" name="candidates" value={id} />{/each}
    <footer>
      <span role="status">{selected.size} {selected.size === 1 ? 'aluno marcado' : 'alunos marcados'}</span>
      <div>
        <button type="button" class="ghost-link" onclick={() => dialog.close()}>Cancelar</button>
        <button type="submit" disabled={busy || !!error || !changed}>Salvar vínculos</button>
      </div>
    </footer>
  </form>
</dialog>

<style>
  .roster-dialog { width: min(560px, calc(100% - 24px)); max-height: calc(100dvh - 24px); margin: auto; padding: 0; background: var(--panel); color: var(--ink); overflow: auto; border: 1px solid var(--line); border-radius: 14px; }
  .roster-dialog::backdrop { background: rgb(20 12 16 / 60%); backdrop-filter: blur(3px); }
  .roster-dialog form { display: flex; flex-direction: column; max-height: calc(100dvh - 28px); margin: 0; }
  header, footer { display: flex; align-items: center; justify-content: space-between; gap: .65rem; padding: .9rem 1rem; }
  header { border-bottom: 1px solid var(--line); }
  header h2, header p { margin: 0; }
  header p, footer span, .roster-message { color: var(--muted); }
  header h2 { font-size: 1.35rem; }
  .close-roster { min-width: 42px; padding-inline: .55rem; }
  .roster-tools { padding: .75rem 1rem; display: grid; grid-template-columns: minmax(0, 1fr) minmax(6.8rem, 26%); gap: .55rem; }
  .roster-tools label { display: grid; gap: .25rem; min-width: 0; }
  .roster-tools :is(input, select) { width: 100%; min-width: 0; }
  .roster-list { max-height: min(22rem, 50dvh); min-height: 0; overflow-y: auto; list-style: none; margin: 0 .65rem .6rem; padding: 0 .35rem; }
  .roster-list li + li { border-top: 1px solid var(--line); }
  .student-row { display: grid; grid-template-columns: 1.25rem minmax(0, 1fr) minmax(0, auto); align-items: center; gap: .55rem; min-height: 2.5rem; margin: 0; padding: .38rem .4rem; color: var(--ink); font-size: .88rem; font-weight: 500; text-transform: none; letter-spacing: normal; cursor: pointer; }
  .student-row:hover, .student-row:has(:focus-visible) { background: var(--surface-2); }
  .student-row input[type="checkbox"] { appearance: auto; width: 17px; height: 17px; min-height: 0; margin: 0; padding: 0; accent-color: var(--accent); }
  .student-name { overflow-wrap: anywhere; }
  .student-row small { max-width: 8.5rem; color: var(--muted); text-align: right; overflow-wrap: anywhere; }
  .roster-message { padding: .75rem 1rem; margin: 0; }
  footer { border-top: 1px solid var(--line); flex-wrap: wrap; }
  footer span { font-size: .85rem; }
  footer div { display: flex; flex-wrap: wrap; gap: .4rem; margin-inline-start: auto; }
  @media (max-width: 480px) {
    .student-row { grid-template-columns: 1.25rem minmax(0, 1fr); gap: .05rem .55rem; }
    .student-row small { grid-column: 2; max-width: none; text-align: start; }
  }
</style>
