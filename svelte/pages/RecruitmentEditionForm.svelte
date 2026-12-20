<script lang="ts">
  import { tick, untrack } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import WeeklyAvailability from './WeeklyAvailability.svelte';
  import { formatSelectionDate, type EditionDraft, type Turma } from './recruitment';

  let { draft = $bindable(), turmas, days, busy, canPublish, onsave, onpublish, oncancel }: {
    draft: EditionDraft; turmas: Turma[]; days: string[]; busy: boolean; canPublish: boolean;
    onsave: () => void; onpublish: () => void; oncancel: () => void;
  } = $props();
  const steps = ['Identificação', 'Cronograma', 'Requisitos e disponibilidade', 'Revisão e publicação'];
  const dates = [
    ['opensAt', 'Abertura das inscrições'],
    ['closesAt', 'Encerramento das inscrições'],
    ['auditionAt', 'Seleção presencial'],
    ['resultsAt', 'Divulgação do resultado'],
  ] as const;
  let step = $state(0);
  let feedback = $state('');
  let form = $state<HTMLFormElement>();
  let heading = $state<HTMLHeadingElement>();
  let confirmingExit = $state(false);
  let confirmExitButton = $state<HTMLButtonElement>();
  const initial = untrack(() => JSON.stringify($state.snapshot(draft)));
  const dirty = $derived(JSON.stringify(draft) !== initial);

  function validate() {
    if (!form?.reportValidity()) return false;
    if (step === 0 && (!draft.title.trim() || !draft.venue.trim())) {
      feedback = 'Informe o nome e o local da seleção.';
    }
    if (step === 1 && !(draft.opensAt < draft.closesAt && draft.closesAt <= draft.auditionAt && draft.auditionAt < draft.resultsAt)) {
      feedback = 'A abertura deve vir antes do encerramento, a seleção pode ocorrer a partir do encerramento e o resultado deve vir depois da seleção.';
    }
    if (step === 2) {
      if (draft.minAge != null && draft.maxAge != null && draft.minAge > draft.maxAge) {
        feedback = 'A idade máxima deve ser igual ou superior à mínima.';
      } else if (!draft.schedule.some(slot => slot.kind === 'required') ||
        draft.schedule.filter(slot => slot.kind === 'extra').length < (draft.minExtra ?? 0)) {
        feedback = 'Defina pelo menos um dia obrigatório e ofereça os dias adicionais exigidos.';
      } else {
        const slot = draft.schedule.find(slot => slot.kind !== 'off' && slot.start >= slot.end);
        if (slot) feedback = days[slot.day] + ' precisa terminar depois do horário de início.';
      }
    }
    return !feedback;
  }

  async function goTo(next: number) {
    feedback = '';
    if (next > step && !validate()) return;
    step = next;
    await tick();
    heading?.focus();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (step < steps.length - 1) void goTo(step + 1);
    else {
      const submitter = event.submitter as HTMLButtonElement | null;
      if (submitter?.value === 'publish' && canPublish) onpublish();
      else onsave();
    }
  }

  async function returnToCenter() {
    if (!dirty) { oncancel(); return; }
    confirmingExit = true;
    await tick();
    confirmExitButton?.focus();
  }
</script>

<div class="edition-workspace">
  <div class="edition-guide panel">
    <h3>Etapas do editor</h3>
    <ol aria-label="Etapas do editor">
      {#each steps as title, index (title)}
        <li><button type="button" class="ghost-link ui-action" disabled={index > step || busy} aria-current={index === step ? 'step' : undefined}
          onclick={() => goTo(index)}><span>{index + 1}</span>{title}</button></li>
      {/each}
    </ol>
  </div>
  <form class="edition-editor panel" bind:this={form} onsubmit={submit}>
    <div class="editor-heading">
      <div><p class="panel-copy">Etapa {step + 1} de {steps.length}</p><h3 tabindex="-1" bind:this={heading}>{steps[step]}</h3></div>
      <button class="ghost-link ui-action" type="button" disabled={busy} onclick={returnToCenter}><Icon name="arrowLeft" size={16} /> Voltar à central</button>
    </div>
    {#if confirmingExit}
      <div class="leave-note" role="group" aria-label="Alterações não salvas">
        <p>As alterações atuais serão descartadas ao voltar.</p>
        <button bind:this={confirmExitButton} class="ghost-link ui-action" type="button" onclick={() => confirmingExit = false}>Continuar editando</button>
        <button class="ghost-link ui-action" type="button" onclick={oncancel}>Descartar e voltar</button>
      </div>
    {/if}

    {#if step === 0}
      <div class="fields">
        <label>Nome da edição<input bind:value={draft.title} maxlength="100" placeholder="Ex.: Seleção de bolsistas · 2027.1" required /></label>
        <label>Turma de destino<select bind:value={draft.turmaId} required><option value="">Selecione uma turma</option>
          {#each turmas as turma (turma.id)}<option value={turma.id}>{turma.name}</option>{/each}
        </select></label>
        <label class="wide">Local da seleção<input bind:value={draft.venue} maxlength="200" required /></label>
      </div>
      {#if !turmas.length}<p class="panel-copy">Cadastre uma turma no módulo Turmas para continuar.</p>{/if}
    {:else if step === 1}
      <p class="panel-copy">Todos os horários seguem o fuso de Rio Branco (AC).</p>
      <div class="fields">
        {#each dates as [field, label] (field)}
          <label>{label}<input type="datetime-local" bind:value={draft[field]} min="0001-01-01T00:00" max="9999-12-31T23:59" required /></label>
        {/each}
      </div>
    {:else if step === 2}
      <div class="fields">
        <label>Idade mínima (opcional)<input type="number" min="1" max="120" bind:value={draft.minAge} /></label>
        <label>Idade máxima (opcional)<input type="number" min="1" max="120" bind:value={draft.maxAge} /></label>
        <label>Vagas (opcional)<input type="number" min="1" max="10000" bind:value={draft.vacancies} /></label>
        <label>Mínimo de dias adicionais<input type="number" min="0" max="6" bind:value={draft.minExtra} required /></label>
      </div>
      <WeeklyAvailability bind:schedule={draft.schedule} {days} minimum={draft.minExtra} />
    {:else}
      <dl class="review-fields">
        <div><dt>Edição</dt><dd>{draft.title}</dd></div>
        <div><dt>Turma de destino</dt><dd>{turmas.find(turma => turma.id === draft.turmaId)?.name}</dd></div>
        <div><dt>Local da seleção</dt><dd>{draft.venue}</dd></div>
        {#each dates as [field, label] (field)}
          <div><dt>{label}</dt><dd>{formatSelectionDate(draft[field])}</dd></div>
        {/each}
        <div><dt>Idades</dt><dd>{draft.minAge ?? 'Sem mínimo'} · {draft.maxAge ?? 'Sem máximo'}</dd></div>
        <div><dt>Vagas</dt><dd>{draft.vacancies ?? 'Sem limite'}</dd></div>
        <div><dt>Mínimo de dias adicionais</dt><dd>{draft.minExtra}</dd></div>
        {#each draft.schedule.filter(slot => slot.kind !== 'off') as slot (slot.day)}
          <div><dt>{days[slot.day]}</dt><dd>{slot.kind === 'required' ? 'Obrigatório' : 'Adicional'} · {slot.start}–{slot.end}</dd></div>
        {/each}
      </dl>
      <p class="panel-copy">O rascunho é privado. A publicação libera a página da edição e as inscrições seguem o cronograma.</p>
    {/if}
    {#if feedback}<p class="editor-warning" role="alert">{feedback}</p>{/if}
    <div class="editor-actions">
      {#if step > 0}<button type="button" class="ghost-link ui-action" disabled={busy} onclick={() => goTo(step - 1)}>Etapa anterior</button>{/if}
      {#if step < steps.length - 1}
        <button type="submit" class="btn-primary ui-action" disabled={busy}>Próxima etapa</button>
      {:else}
        <button type="submit" class="ghost-link ui-action" value="draft" disabled={busy}>Salvar rascunho</button>
        {#if canPublish}<button type="submit" class="btn-primary ui-action" value="publish" disabled={busy}>Salvar e publicar</button>{/if}
      {/if}
    </div>
  </form>
</div>

<style>
  .edition-workspace { container: recruitment-editor / inline-size; display: grid; grid-template-columns: minmax(0, 12.5rem) minmax(0, 1fr); gap: .85rem; align-items: start; }
  .edition-workspace > .panel { margin: 0; min-width: 0; padding: clamp(.6rem, 2cqi, 1rem); }
  .edition-guide h3, .editor-heading h3 { margin: 0; font: 600 1.35rem/1.2 var(--font-display); }
  .edition-guide ol { display: grid; gap: .35rem; list-style: none; margin: .65rem 0 0; padding: 0; }
  .edition-guide button { justify-content: flex-start; width: 100%; padding: .3rem .45rem; text-align: left; white-space: normal; }
  .edition-guide button[aria-current] { background: var(--control-active); color: var(--control-accent); }
  .edition-guide button span { flex: none; color: var(--muted); }
  .edition-editor { display: grid; gap: .85rem; }
  .editor-heading, .editor-actions, .leave-note { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
  .editor-heading h3 { scroll-margin-block: 85px; }
  .editor-actions { justify-content: flex-end; }
  .edition-workspace button, input, select { min-height: 44px; }
  .fields, .review-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .7rem; }
  .wide { grid-column: 1 / -1; }
  label { min-width: 0; display: grid; gap: .25rem; }
  input, select { min-width: 0; width: 100%; }
  p, dl, dd { margin: 0; }
  dd { overflow-wrap: anywhere; }
  dt { font-weight: 700; }
  .review-fields div { border-top: 1px solid var(--line); padding-block: .4rem; }
  .editor-warning, .leave-note { padding: .55rem; border-radius: .4rem; background: var(--warning-light); color: var(--ink); }
  @container recruitment-studio (max-width: 680px) {
    .edition-workspace { display: flex; flex-direction: column; align-items: stretch; }
    .edition-guide ol { grid-template-columns: repeat(2, minmax(0,1fr)); }
  }
  @container recruitment-editor (max-width: 470px) {
    .fields, .review-fields { grid-template-columns: minmax(0,1fr); }
  }
  @media (horizontal-viewport-segments: 2) {
    :global(#admin-app .admin-control.is-dual-pane:has(.edition-workspace) .admin-sidebar) { visibility: hidden; }
    :global(#admin-app .is-dual-pane) .edition-workspace .edition-guide {
      position: fixed; inset: env(viewport-segment-top 0 0, 0px) auto auto env(viewport-segment-left 0 0, 0px);
      width: env(viewport-segment-width 0 0, 50vw); max-height: env(viewport-segment-height 0 0, 100dvh);
      overflow: auto; border-radius: 0; z-index: 8;
    }
    :global(#admin-app .is-dual-pane) .edition-guide ol { grid-template-columns: 1fr; }
  }
</style>
