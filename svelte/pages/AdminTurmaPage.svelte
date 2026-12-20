<script>
  import { untrack } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  import Icon from '../shared/Icon.svelte';
  import ClassroomWorkspace from '../shared/ClassroomWorkspace.svelte';
  import ClassroomAttendance from '../shared/ClassroomAttendance.svelte';
  import ClassroomRhythms from '../shared/ClassroomRhythms.svelte';

  let { data } = $props();
  const page = untrack(() => data);
  const candidates = page.candidates || [];
  const { rows, riskCount } = page.attendanceView;
  const tabs = [
    { id: 'frequencia', label: 'Frequência' },
    { id: 'alunos', label: 'Alunos' },
    { id: 'ritmos', label: 'Ritmos' },
    ...(page.isAdmin ? [{ id: 'configuracoes', label: 'Configurações' }] : []),
  ];
  const searchKey = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();

  let query = $state('');
  let renameDialog = $state();
  const filtered = $derived(candidates.filter(candidate =>
    searchKey(`${candidate.name} ${candidate.gender} ${candidate.status}`).includes(searchKey(query))
  ));

  function confirmRemoval(event, candidate) {
    if (!window.confirm(`Desvincular ${candidate.name} desta turma? O aluno continuará cadastrado.`)) event.preventDefault();
  }
</script>

<svelte:head><title>{page.turma.name} | Fênix Dança</title></svelte:head>

<main class="admin-shell classroom-page">
  <header class="admin-header classroom-header">
    <div class="classroom-heading">
      <img src="/assets/marca/fenix-app.png?v=2" alt="Fênix Dança" />
      <div>
        <h1>{page.turma.name}</h1>
        <p>Responsável: {page.turma.teacher_name || 'Não definido'}</p>
      </div>
    </div>
    <div class="classroom-header-actions">
      <ThemeSwitch />
      <a href={page.isAdmin ? '/admin#turmas' : '/turmas'} class="ghost-link nav-action back ui-action fenix-back"><Icon name="arrowLeft" size={16} /> Voltar</a>
    </div>
  </header>

  <ClassroomWorkspace {tabs} attendance={page.attendanceView} studentCount={candidates.length} message={page.message}>
    {#snippet children(active)}
      <section class="panel classroom-pane" hidden={active !== 'frequencia'}>
        <ClassroomAttendance {candidates} attendance={page.attendanceView} total={page.turma.total_aulas}
          action={candidates.length ? `/admin/turma/${page.turma.id}/aulas` : undefined} csrfToken={page.csrfToken} />
      </section>

      <section class="panel classroom-pane" hidden={active !== 'alunos'}>
        <h2>Alunos da turma</h2>
        {#if candidates.length}
          <label class="classroom-student-search">Buscar aluno<input type="search" bind:value={query} placeholder="Digite o nome" /></label>
          <p role="status" class="panel-copy">
            {filtered.length} {filtered.length === 1 ? 'aluno exibido' : 'alunos exibidos'}
            {#if riskCount !== '—'} · {riskCount} abaixo da frequência mínima na turma{/if}
          </p>
          {#if filtered.length}
            <ul class="classroom-student-list">
              {#each filtered as candidate (candidate.id)}
                {@const summary = rows[candidate.id]}
                <li>
                  <div class="classroom-student-name">
                    <strong>{candidate.name}</strong>
                    <small>{candidate.gender === 'male' ? 'Cavalheiro' : 'Dama'} · {candidate.status}</small>
                  </div>
                  <div class="classroom-student-status">
                    <span class="status-chip {summary.state === 'sufficient' ? 'present' : summary.state === 'insufficient' ? 'absent' : 'pending'}">{summary.label}</span>
                    <small>{summary.detail}</small>
                  </div>
                  {#if page.isAdmin}
                    <details class="classroom-student-actions">
                      <summary aria-label={`Ações de ${candidate.name}`}>Ações</summary>
                      <form action="/admin/candidate/status" method="POST">
                        <input type="hidden" name="_csrf" value={page.csrfToken} />
                        <input type="hidden" name="candidateId" value={candidate.id} />
                        <input type="hidden" name="turmaId" value={page.turma.id} />
                        <label>Status
                          <select name="status" value={candidate.status} onchange={(event) => event.currentTarget.form.requestSubmit()}>
                            <option>Bolsista</option><option>Auxiliar</option>
                          </select>
                        </label>
                      </form>
                      <form action="/admin/turma/candidate/remove" method="POST" onsubmit={(event) => confirmRemoval(event, candidate)}>
                        <input type="hidden" name="_csrf" value={page.csrfToken} />
                        <input type="hidden" name="candidateId" value={candidate.id} />
                        <input type="hidden" name="turmaId" value={page.turma.id} />
                        <button type="submit" class="danger ghost-danger">Remover aluno</button>
                      </form>
                    </details>
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <p>Nenhum aluno corresponde à busca.</p>
          {/if}
        {:else}
          <p>Esta turma ainda não tem alunos vinculados.</p>
        {/if}
      </section>

      <section class="panel classroom-pane" hidden={active !== 'ritmos'}>
        <ClassroomRhythms existing={page.turma.ritmos_avaliados} action="/admin/turma/ritmos"
          csrfToken={page.csrfToken} classId={page.turma.id} />
      </section>

      {#if page.isAdmin}
        <section class="panel classroom-pane" hidden={active !== 'configuracoes'}>
          <h2>Configurações da turma</h2>
          <p>Nome atual <strong>{page.turma.name}</strong></p>
          <button type="button" class="ghost-link ui-action" onclick={() => renameDialog?.showModal()}><Icon name="edit" size={16} /> Editar nome</button>
        </section>
      {/if}
    {/snippet}
  </ClassroomWorkspace>
</main>

{#if page.isAdmin}
  <dialog bind:this={renameDialog} aria-labelledby="rename-classroom-title" class="rename-dialog ui-dialog">
    <form action="/admin/turma/rename" method="POST">
      <input type="hidden" name="_csrf" value={page.csrfToken} />
      <input type="hidden" name="turmaId" value={page.turma.id} />
      <h2 id="rename-classroom-title">Renomear turma</h2>
      <p>O novo nome também aparecerá no título do PDF.</p>
      <label>Novo nome<input type="text" name="newName" value={page.turma.name} required maxlength="100" /></label>
      <div class="modal-actions">
        <button type="button" class="btn-cancel" onclick={() => renameDialog?.close()}>Cancelar</button>
        <button type="submit" class="btn-primary">Salvar alterações</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  .classroom-student-search { display: grid; gap: 4px; max-width: 320px; margin-block: 10px; }
  .classroom-student-list { list-style: none; padding: 0; margin: 8px 0 0; }
  .classroom-student-list li {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(96px, .55fr);
    gap: 6px 12px; align-items: center; border-bottom: 1px solid var(--line); padding: 9px 0;
  }
  .classroom-student-list small { display: block; color: var(--muted); }
  .classroom-student-name, .classroom-student-status { overflow-wrap: anywhere; }
  .classroom-student-actions { grid-column: 1 / -1; }
  .classroom-student-actions summary { width: fit-content; cursor: pointer; color: var(--muted); padding-block: 4px; }
  .classroom-student-actions form { margin-block: 6px; display: inline-block; vertical-align: bottom; }
  .classroom-student-actions label { display: grid; gap: 3px; }
  .rename-dialog { width: min(480px, calc(100% - 24px)); padding: 22px; border: 1px solid var(--line); border-radius: 16px; color: var(--ink); background: var(--panel); }
  .rename-dialog::backdrop { background: rgb(20 12 16 / 55%); }
  .rename-dialog form, .rename-dialog label { display: grid; gap: 8px; }
  .rename-dialog h2, .rename-dialog p { margin: 0; }
  .rename-dialog .modal-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
</style>
