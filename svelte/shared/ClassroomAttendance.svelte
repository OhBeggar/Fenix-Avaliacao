<script>
  import { untrack } from 'svelte';
  import { calculateAttendance, minimumAttendance } from '../../src/utils/attendance-math.mjs';
  import Icon from './Icon.svelte';

  let { candidates, attendance, total, csrfToken, action } = $props();
  const savedTotal = String(untrack(() => total) || 0);
  const saved = Object.fromEntries(untrack(() => candidates).map(student => [student.id, String(student.aulas_presentes || 0)]));
  const validNumber = value => /^\d{1,4}$/.test(value);
  const searchKey = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();

  let query = $state('');
  let draftTotal = $state(savedTotal);
  let presences = $state({ ...saved });
  let submitting = $state(false);

  const needle = $derived(searchKey(query));
  const visible = $derived(new Set(candidates.filter(student => searchKey(student.name).includes(needle)).map(student => student.id)));
  const dirty = $derived(draftTotal !== savedTotal || candidates.some(student => presences[student.id] !== saved[student.id]));
  const invalid = $derived(!validNumber(draftTotal) || candidates.some(student => !validNumber(presences[student.id])));
  const adjusted = $derived(!invalid && candidates.some(student => Number(presences[student.id]) > Number(draftTotal)));

  function statusFor(student) {
    const original = attendance.rows[student.id];
    if (!action) return original;
    const value = presences[student.id];
    if (!validNumber(draftTotal) || !validNumber(value)) return { state: 'pending', label: '—', detail: 'Preenchimento obrigatório' };
    if (draftTotal === savedTotal && value === saved[student.id]) return original;
    const totalClasses = Number(draftTotal);
    if (!totalClasses) {
      return Number(savedTotal) === 0 && original.state === 'manual'
        ? original
        : { state: 'pending', label: '—', detail: 'Sem aulas contabilizadas' };
    }
    const { percentage, label } = calculateAttendance(Number(value), totalClasses);
    const eligible = percentage >= minimumAttendance;
    return { label, state: eligible ? 'sufficient' : 'insufficient', detail: eligible ? 'Frequência suficiente' : 'Abaixo do mínimo' };
  }

  function restore() {
    draftTotal = savedTotal;
    presences = { ...saved };
  }

  function warnUnsaved(event) {
    if (dirty && !submitting) event.preventDefault();
  }
</script>

<svelte:window onbeforeunload={warnUnsaved} onpageshow={() => submitting = false} />

{#snippet roster()}
  <div class="classroom-attendance-tools">
    <label>Buscar aluno<input type="search" bind:value={query} placeholder="Digite o nome" /></label>
    {#if action}
      <label class="classroom-total">Total de aulas
        <input type="text" inputmode="numeric" maxlength="4" name="total_aulas" bind:value={draftTotal}
          aria-invalid={!validNumber(draftTotal)} />
      </label>
    {:else}
      <p>Total de aulas <strong>{total || 0}</strong></p>
    {/if}
  </div>
  {#if candidates.length}
    <p class="classroom-result-count" role="status">
      {#if needle}{visible.size} de {/if}{candidates.length} {candidates.length === 1 ? 'aluno' : 'alunos'}
    </p>
    <table class="classroom-attendance-table" hidden={!visible.size}>
      <thead><tr><th scope="col">Aluno</th><th scope="col">Presenças</th><th scope="col">Frequência</th></tr></thead>
      <tbody>
        {#each candidates as student (student.id)}
          {@const summary = statusFor(student)}
          <tr hidden={!visible.has(student.id)}>
            <th scope="row"><strong>{student.name}</strong>{#if student.status}<small>{student.status}</small>{/if}</th>
            <td>
              {#if action}
                <input type="text" inputmode="numeric" maxlength="4" aria-label={`Aulas presentes de ${student.name}`}
                  name={`aulas_${student.id}`} bind:value={presences[student.id]} aria-invalid={!validNumber(presences[student.id])} />
              {:else}
                {total > 0 ? Math.min(Number(student.aulas_presentes) || 0, total) : '—'}
              {/if}
            </td>
            <td>
              <span class="status-chip {summary.state === 'sufficient' ? 'present' : summary.state === 'insufficient' ? 'absent' : 'pending'}">{summary.label}</span>
              <small>
                {#if summary.state === 'sufficient'}Frequência suficiente
                {:else if summary.state === 'insufficient'}Abaixo do mínimo
                {:else}{summary.detail}{/if}
              </small>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if !visible.size}<p>Nenhum aluno corresponde à busca.</p>{/if}
  {:else}
    <p>Esta turma ainda não tem alunos vinculados.</p>
  {/if}
{/snippet}

<h2>Frequência da turma</h2>
<p class="panel-copy">A audição exige frequência mínima de {minimumAttendance}%.</p>
{#if action}
  <form action={action} method="POST" onsubmit={(event) => {
    if (!dirty || invalid) event.preventDefault();
    else submitting = true;
  }}>
    <input type="hidden" name="_csrf" value={csrfToken} />
    {@render roster()}
    {#if dirty}
      <div class="classroom-save">
        <div>
          <strong role="status">Alterações de frequência não salvas</strong>
          {#if invalid}<small>Preencha todos os campos com números inteiros de 0 a 9999. Limpe a busca para revisar todas as linhas.</small>
          {:else if adjusted}<small>Ao salvar, as presenças acima do total serão ajustadas para o número de aulas.</small>{/if}
        </div>
        <div class="classroom-save-actions">
          <button type="button" class="ghost-link ui-action" onclick={restore}>Restaurar</button>
          <button type="submit" class="ui-action" disabled={invalid || submitting}><Icon name="save" size={16} /> Salvar presença</button>
        </div>
      </div>
    {/if}
  </form>
{:else}
  {@render roster()}
{/if}
