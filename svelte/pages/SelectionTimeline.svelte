<script lang="ts">
  import Icon from '../shared/Icon.svelte';
  import { formatSelectionDate, type Edition } from './recruitment';
  let { edition, now, enrolled }: { edition: Edition; now: string; enrolled: number } = $props();

  const published = $derived(edition.phase !== 'draft');
  const inSelection = $derived(edition.phase === 'selection');
  const finalized = $derived(edition.phase === 'closed');
  const registrationOpen = $derived(edition.phase === 'published' && edition.opensAt <= now && now < edition.closesAt);
  const resultVisible = $derived(finalized && now >= edition.resultsAt);
  const current = $derived(resultVisible ? 6 : finalized ? 5 : inSelection ? 3 : !published ? 0 : registrationOpen || now < edition.opensAt ? 1 : 2);
  const steps = $derived([
    { name: 'Configuração', state: published ? 'Concluída' : 'Rascunho' },
    { name: 'Inscrições', state: !published || (edition.phase === 'published' && now < edition.opensAt) ? 'Programadas' : registrationOpen ? 'Abertas' : 'Encerradas' },
    { name: 'Recepção', state: !published ? 'Aguardando' : inSelection || finalized ? 'Encerrada' : 'Disponível' },
    { name: 'Seleção', state: finalized ? 'Encerrada' : inSelection ? 'Decisão dos professores' : 'Aguardando' },
    { name: 'Matrículas', state: inSelection || finalized ? String(enrolled) + (enrolled === 1 ? ' efetuada' : ' efetuadas') : 'Aguardando' },
    { name: 'Finalização', state: finalized ? 'Edição finalizada' : 'Aguardando' },
    { name: 'Divulgação', state: resultVisible ? 'Resultado divulgado' : finalized ? 'Programada' : 'Aguarda finalização' },
  ]);
  const completed = $derived([
    published, published && !registrationOpen && (inSelection || finalized || now >= edition.closesAt),
    inSelection || finalized, finalized, finalized, finalized, resultVisible,
  ]);
</script>

<section aria-labelledby="selection-timeline-title">
  <h3 id="selection-timeline-title">Etapas do processo</h3>
  <ol class="selection-timeline">
    {#each steps as step, index (step.name)}
      <li class:done={completed[index]} aria-current={index === current ? 'step' : undefined}>
        <span class="marker" aria-hidden="true">{#if completed[index]}<Icon name="check" size={13}/>{:else}{index + 1}{/if}</span>
        <span><strong>{step.name}</strong><small>{step.state}</small></span>
      </li>
    {/each}
  </ol>
  <p class="panel-copy">{resultVisible ? 'Resultado disponível na página pública desde ' : finalized ? 'Resultado programado para ' : 'Data prevista para divulgação: '}<time datetime={edition.resultsAt + ':00-05:00'}>{formatSelectionDate(edition.resultsAt)}</time> (Rio Branco).</p>
</section>

<style>
  section { display: grid; gap: .7rem; margin-top: .9rem; border-top: 1px solid var(--line); padding-top: .85rem; }
  h3, p { margin: 0; }
  h3 { font: 600 1.22rem var(--font-display); }
  ol { display: grid; grid-template-columns: repeat(7, minmax(0,1fr)); gap: .25rem; list-style: none; margin: 0; padding: 0; }
  li { display: flex; flex-direction: column; gap: .3rem; padding: .35rem; border-top: 2px solid var(--line); overflow-wrap: anywhere; min-width: 0; }
  li.done { border-color: var(--success); }
  li[aria-current] { background: var(--control-active); border-color: var(--control-accent); border-radius: .35rem; }
  strong, small { display: block; font-size: .82rem; }
  small { color: var(--muted); font-size: .74rem; margin-block-start: .15rem; }
  .marker { display: grid; place-items: center; flex: none; width: 1.35rem; height: 1.35rem; border-radius: 50%; background: var(--surface-2); font-size: .72rem; }
  .done .marker { background: var(--success-light); color: var(--success); }
  li[aria-current] .marker { background: var(--control-accent); color: var(--control-card); }
  @container recruitment-studio (max-width: 720px) {
    ol { grid-template-columns: repeat(2, minmax(0,1fr)); gap: .25rem .55rem; }
    li { align-items: start; flex-direction: row; }
  }
</style>
