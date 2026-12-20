<script>
  import { calculateExample, getSimulatedPanel, simulatorWeights } from '../../static/jornada-simulador.mjs';

  const groups = [
    'Auxílios e comprometimento',
    'Postura e movimento',
    'Técnica e musicalidade',
  ];
  const example = { averages: [8, 8, 7.6], attendance: 85, total: 12, favorable: 6 };
  const oneDecimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const twoDecimals = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let averages = $state([...example.averages]);
  let attendance = $state(example.attendance);
  let total = $state(example.total);
  let favorable = $state(example.favorable);

  const note = $derived(calculateExample(...averages));
  const panel = $derived(getSimulatedPanel(total, favorable));
  const panelStatus = $derived(total === 0 ? 'Sem banca formada' : panel.hasMajority ? 'Maioria atingida' : favorable * 2 === total ? 'Empate na votação' : 'Maioria não atingida');
  const requirements = $derived([
    { label: 'Nota mínima de 7,0', met: note.final >= 7 },
    { label: 'Presença mínima de 80%', met: attendance >= 80 },
    { label: 'Maioria da banca', met: panel.hasMajority },
  ]);

  function changeTotal(event) {
    total = event.currentTarget.valueAsNumber;
    favorable = Math.min(favorable, total);
  }

  function reset() {
    averages = [...example.averages];
    attendance = example.attendance;
    total = example.total;
    favorable = example.favorable;
  }
</script>

<div class="journey-simulator-layout">
  <div class="journey-simulator-controls">
    <p>A simulação considera os três grupos preenchidos e usa votos hipotéticos.</p>
    <fieldset>
      <legend>Médias dos grupos</legend>
      {#each groups as group, index (group)}
        <label>
          <span>{simulatorWeights[index]}% · {group}</span>
          <b aria-hidden="true">{oneDecimal.format(averages[index])}</b>
          <input type="range" min="0" max="10" step="0.1" bind:value={averages[index]} aria-valuetext={oneDecimal.format(averages[index])} />
        </label>
      {/each}
    </fieldset>
    <fieldset>
      <legend>Presença nas aulas</legend>
      <label>
        <span>Frequência · mínimo de 80%</span>
        <b aria-hidden="true">{attendance}%</b>
        <input type="range" min="0" max="100" step="1" bind:value={attendance} aria-valuetext={`${attendance}%`} />
      </label>
    </fieldset>
    <fieldset>
      <legend>Banca hipotética</legend>
      <label>
        <span>Total de avaliadores</span><b aria-hidden="true">{total}</b>
        <input type="range" min="0" max="50" step="1" value={total} oninput={changeTotal} />
      </label>
      <label>
        <span>Votos favoráveis</span><b aria-hidden="true">{favorable} de {total}</b>
        <input type="range" min="0" max={total} step="1" bind:value={favorable} disabled={total === 0} aria-valuetext={`${favorable} de ${total}`} />
      </label>
    </fieldset>
    <button type="button" class="journey-simulator-reset" onclick={reset}>Restaurar exemplo</button>
  </div>

  <div class="journey-simulator-analysis">
    <div class="journey-simulator-overview">
      <div class="journey-simulator-note" role="status" aria-atomic="true">
        <div class="journey-simulator-gauge" style:--score-angle={`${Math.round(note.final * 6) * 6}deg`} aria-hidden="true"></div>
        <div class="journey-simulator-score"><span>Nota simulada</span><strong>{oneDecimal.format(note.final)}</strong></div>
        <div class="journey-simulator-raw"><span>Antes de arredondar</span><b>{twoDecimals.format(note.weighted)}</b></div>
      </div>
      <section class="journey-simulator-requirements" aria-labelledby="simulator-requirements">
        <h3 id="simulator-requirements">Requisitos de aprovação</h3>
        <ul class="journey-simulator-checks">
          {#each requirements as requirement (requirement.label)}
            <li>
              <span>{requirement.label}</span>
              <b data-met={requirement.met ?? 'pending'}>{requirement.met === null ? 'Sem banca' : requirement.met ? 'Atingido' : 'Abaixo do mínimo'}</b>
            </li>
          {/each}
        </ul>
      </section>
    </div>

    <section aria-labelledby="simulator-contributions">
      <h3 id="simulator-contributions">Composição da nota</h3>
      <p>A média de cada grupo é multiplicada pelo seu peso.</p>
      <div class="journey-simulator-bar" aria-hidden="true">
        {#each averages as average, index (index)}
          <span style:--share={`${average * simulatorWeights[index] / 10}%`}></span>
        {/each}
      </div>
      <ul class="journey-simulator-breakdown">
        {#each groups as group, index (group)}
          <li>
            <span><strong>{simulatorWeights[index]}%</strong> · {group}</span>
            <b>+{twoDecimals.format(averages[index] * simulatorWeights[index] / 100)}</b>
          </li>
        {/each}
      </ul>
    </section>

    <section aria-labelledby="simulator-votes">
      <h3 id="simulator-votes">Votação da banca</h3>
      <p class="journey-simulator-panel" aria-live="polite">
        <strong>{panelStatus}</strong>
        {#if panel.majority !== null}
          <span><b>{favorable} de {total}</b> a favor · {panel.majority} {panel.majority === 1 ? 'voto necessário' : 'votos necessários'} para maioria</span>
        {/if}
      </p>
      {#if panel.majority !== null}
        <div class="journey-simulator-votes" data-met={panel.hasMajority} style:--majority={`${panel.majority / total * 100}%`} aria-hidden="true">
          <span style:--share={`${favorable / total * 100}%`}></span>
        </div>
      {/if}
    </section>
  </div>
</div>
