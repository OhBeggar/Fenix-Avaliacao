<script lang="ts">
  import Icon from '../shared/Icon.svelte';
  import type { DayKind, DaySlot } from './recruitment';
  let { schedule = $bindable(), days, minimum }: { schedule: DaySlot[]; days: string[]; minimum: number | undefined } = $props();
  const modes = {
    off: { label: 'Indisponível', icon: 'close', next: 'required' },
    required: { label: 'Obrigatório', icon: 'check', next: 'extra' },
    extra: { label: 'Adicional', icon: 'add', next: 'off' },
  } as const satisfies Record<DayKind, { label: string; icon: string; next: DayKind }>;
  const required = $derived(schedule.filter(slot => slot.kind === 'required').length);
  const extra = $derived(schedule.filter(slot => slot.kind === 'extra').length);
</script>

<fieldset class="weekly">
  <legend>Disponibilidade semanal</legend>
  <p class="panel-copy">Selecione o dia para alternar entre indisponível, obrigatório e adicional.</p>
  <div class="week-grid">
    {#each days as day, i (day)}
      {@const slot = schedule[i]}
      {@const mode = modes[slot.kind]}
      <button type="button" class="ghost-link day" data-kind={slot.kind} aria-label={day + ' · ' + mode.label}
        onclick={() => slot.kind = mode.next}>
        <strong>{day.split('-')[0].slice(0, 3)}</strong><Icon name={mode.icon} size={15} /><span>{mode.label}</span>
      </button>
    {/each}
  </div>
  <dl class="week-counts">
    <div><dt>Obrigatórios</dt><dd>{required}</dd></div>
    <div><dt>Adicionais</dt><dd>{extra}</dd></div>
    <div><dt>Disponíveis</dt><dd>{required + extra}</dd></div>
  </dl>
  {#if required === 0 || extra < (minimum ?? 0)}
    <p class="week-warning" role="status">{required ? '' : 'Defina pelo menos um dia obrigatório.'} {extra < (minimum ?? 0) ? 'Há menos dias adicionais do que o mínimo exigido.' : ''}</p>
  {/if}
  {#each schedule as slot (slot.day)}
    {#if slot.kind !== 'off'}
      <div class="slot">
        <strong>{days[slot.day]}</strong>
        <label>Início<input aria-label={days[slot.day] + ' · início'} type="time" bind:value={slot.start} required /></label>
        <label>Fim<input aria-label={days[slot.day] + ' · fim'} type="time" bind:value={slot.end} required /></label>
      </div>
    {/if}
  {/each}
</fieldset>

<style>
  .weekly { display: grid; gap: .65rem; padding: .75rem; margin: 0; min-width: 0; border: 1px solid var(--line); border-radius: .65rem; }
  legend { font-weight: 700; padding-inline: .3rem; }
  p { margin: 0; }
  .week-grid { display: grid; gap: .4rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.75rem), 1fr)); }
  .day { display: grid; justify-items: center; gap: .23rem; min-width: 0; min-height: 4.35rem; padding: .45rem .25rem; border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); font: 600 .74rem/1.2 var(--font-ui); text-transform: none; letter-spacing: normal; }
  .day:hover { border-color: var(--accent); }
  .day[data-kind=required] { background: var(--success-light); }
  .day[data-kind=required] :global(svg) { color: var(--success); }
  .day[data-kind=extra] { background: var(--warning-light); }
  .day[data-kind=extra] :global(svg) { color: var(--warning); }
  .week-counts { display: flex; flex-wrap: wrap; gap: .35rem 1.25rem; margin: 0; }
  .week-counts div { display: flex; gap: .35rem; align-items: baseline; }
  .week-counts dt { color: var(--muted); font-size: .83rem; }
  .week-counts dd { margin: 0; font-weight: 700; }
  .week-warning { color: var(--ink); background: var(--warning-light); padding: .4rem .55rem; border-radius: .35rem; }
  .slot { display: grid; grid-template-columns: minmax(0, 1fr) repeat(2, minmax(0, 1fr)); align-items: center; gap: .45rem; padding-block-start: .55rem; border-top: 1px solid var(--line); }
  .slot strong { overflow-wrap: anywhere; font-size: .87rem; }
  label { display: grid; gap: .25rem; min-width: 0; }
  input { width: 100%; min-width: 0; min-height: 44px; padding-inline: .4rem; }
  @container recruitment-editor (max-width: 430px) {
    .slot { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .slot strong { grid-column: 1 / -1; }
  }
</style>
