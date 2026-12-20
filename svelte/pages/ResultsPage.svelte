<script>
  import { onMount, untrack } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  import Icon from '../shared/Icon.svelte';

  let { data } = $props();
  let page = $state.raw(untrack(() => data));
  let updatedAt = $state(untrack(() => data.updatedAt));
  let query = $state('');
  let selectedEvaluator = $state('global');
  let showRules = $state(false);
  let showCriteria = $state(false);
  let tableWidth = $state(0);
  let tableViewportWidth = $state(0);
  let connectionLost = $state(false);
  const localTime = new Intl.DateTimeFormat('pt-BR', {
    timeStyle: 'medium', timeZone: 'America/Rio_Branco',
  });
  const tableOverflows = $derived(tableWidth > tableViewportWidth + 1);
  const results = $derived(page.results || []);
  const showsPendingVotes = $derived(results.some(result => result.pending != null));
  const isHistorical = $derived(Boolean(page.historicalEvent));
  const liveStatus = $derived(page.liveEvaluatorStatus || { activeCount: page.numEvaluators || 0, activeNames: page.activeEvaluators || [] });
  const isSessionClosed = $derived(!isHistorical && Boolean(page.sessionClosed));
  const summaryLabel = $derived(isHistorical ? 'Avaliadores registrados' : (isSessionClosed ? 'Sessão encerrada' : 'Avaliadores ativos'));
  const summaryCount = $derived(isHistorical ? page.numEvaluators : liveStatus.activeCount);
  const summaryNames = $derived(isHistorical ? (page.activeEvaluators || []) : (liveStatus.activeNames || []));
  const evaluatorOptions = $derived(Object.entries(results.reduce((all, result) => {
    for (const [id, info] of Object.entries(result.individual_evaluations || {})) {
      if (info?.name) all[id] = info.name;
    }
    return all;
  }, {})));
  const showsLegacyScores = $derived(selectedEvaluator !== 'global' && results.some((result) => {
    const evaluation = result.individual_evaluations?.[selectedEvaluator];
    return evaluation && !evaluation.enteredScores;
  }));
  const totalApproved = $derived(results.filter((result) => result.status === 'Aprovado').length);
  const normalize = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const resultRows = $derived.by(() => {
    const occurrences = new Map();
    return results.map((result, index) => {
      const occurrence = (occurrences.get(result.name) || 0) + 1;
      occurrences.set(result.name, occurrence);
      return { result, number: index + 1, key: result.id ?? result.candidate_id ?? `${result.name}:${occurrence}` };
    });
  });
  const searchTerm = $derived(normalize(query));
  const visibleResults = $derived(searchTerm ? resultRows.filter(({ result }) => normalize(result.name).includes(searchTerm)) : resultRows);
  const emptyMessage = $derived(results.length ? 'Nenhum candidato corresponde à busca.' : 'Nenhum resultado encontrado.');
  const criteria = [
    ['presenca_auxilios', 'Presença nos auxílios', 'Auxílios'], ['comprometimento_eventos', 'Comprometimento', 'Comprom.'], ['peso2', 'Deslocamento / Floreio', 'Desloc. / Floreio'],
    ['abraco_postura', 'Abraço'], ['equilibrio', 'Equilíbrio'], ['passos', 'Passos'], ['ritmo', 'Ritmo'],
    ['corpo_ritmo', 'Corpo do ritmo'], ['conducao', 'Condução'], ['musicalidade', 'Musicalidade', 'Musical.'],
  ];

  function rowValues(result) {
    const globalView = selectedEvaluator === 'global';
    const evaluation = result.individual_evaluations?.[selectedEvaluator];
    const automaticallyFailed = result.status === 'Presença insuficiente';
    const scores = globalView ? (result.averages || {}) : (evaluation?.enteredScores ?? evaluation?.scores ?? {});
    const missing = globalView ? '-' : '—';
    const hasGrades = Object.keys(scores).length > 0;
    const score = (key) => scores[key] || missing;
    const finalNote = globalView ? result.final_note : (hasGrades ? evaluation?.finalNote ?? missing : missing);
    const status = globalView || automaticallyFailed ? result.status
      : !hasGrades ? 'Sem notas lançadas'
      : evaluation.isApproved === null ? 'Ficha incompleta'
      : evaluation.isApproved ? 'Aprovado' : 'Reprovado';
    return {
      score,
      peso2: scores.deslocamento_cavalheiro || scores.floreio_dama || missing,
      finalNote,
      status,
      globalView,
      approved: globalView ? result.approved : '',
      reproved: globalView ? result.reproved : '',
      pending: result.pending ?? '—',
    };
  }

  onMount(() => {
    if (isHistorical) return;
    let request;
    let disposed = false;
    let previousResults = JSON.stringify(results);
    let previousMetadata;
    const markOffline = () => { connectionLost = true; };
    connectionLost = !navigator.onLine;

    async function refresh() {
      if (document.hidden || request || !navigator.onLine) return;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(window.location.href, {
          cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' },
        });
        if (disposed) return;
        if (response.redirected) {
          window.location.replace(response.url);
          return;
        }
        if (!response.ok) throw new Error('Falha ao atualizar resultados.');
        const next = response.headers.get('Content-Type')?.includes('application/json')
          ? await response.json()
          : JSON.parse(new DOMParser().parseFromString(await response.text(), 'text/html')
            .getElementById('results-data')?.textContent || 'null');
        if (disposed) return;
        if (!Array.isArray(next?.results) || !next.updatedAt) throw new Error('Resultados indisponíveis.');
        const { updatedAt: refreshedAt, results: refreshedResults, ...metadata } = next;
        const resultsSignature = JSON.stringify(refreshedResults);
        const metadataSignature = JSON.stringify(metadata);
        if (resultsSignature !== previousResults || metadataSignature !== previousMetadata) {
          page = { ...metadata, results: resultsSignature === previousResults ? results : refreshedResults };
          previousResults = resultsSignature;
          previousMetadata = metadataSignature;
        }
        updatedAt = refreshedAt;
        connectionLost = !navigator.onLine;
      } catch {
        if (!disposed) markOffline();
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
      }
    }

    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('offline', markOffline);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener('offline', markOffline);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
      request?.abort();
    };
  });
</script>

<svelte:head><title>{isHistorical ? 'Histórico Oficial' : 'Resultados Ao Vivo'} | Fênix Dança</title></svelte:head>

<main class="results-shell results-svelte">
  <header class="results-header">
    <div class="results-header-top">
      <img src="/assets/marca/fenix-app.png?v=2" alt="Fênix Dança" />
      <div class="header-text"><span class="eyebrow">{isHistorical ? 'HISTÓRICO OFICIAL' : 'RESULTADOS AO VIVO'}</span><h1>{page.dynamicTitle}</h1></div>
      <ThemeSwitch />
    </div>
    <p class="results-subtitle">
      {#if isHistorical}
        Resultados finais.
      {:else}
        <span class="results-connection" class:disconnected={connectionLost} role="status">
          {connectionLost ? 'Atualização interrompida' : 'Atualização automática ativa'}
        </span>
      {/if}
      <button type="button" class="help-tip fenix-help" data-hint="Regras de aprovação" aria-label="Ver regras de aprovação" aria-expanded={showRules} aria-controls={showRules ? 'resultsRules' : undefined} onclick={() => showRules = !showRules}><span class="help-symbol" aria-hidden="true">?</span></button>
    </p>
    {#if !isHistorical && updatedAt}
      <p class="results-updated">Última atualização às <time datetime={updatedAt} title="Horário de Rio Branco">{localTime.format(new Date(updatedAt))}</time></p>
    {/if}
    <p class="active-summary">{summaryLabel}: <strong>{summaryCount}</strong>{#if summaryNames.length} — {summaryNames.join(', ')}{/if}</p>
  </header>

  <div class="results-actions">
    <a href={isHistorical ? '/results/history' : '/admin'} class="ghost-link nav-action back ui-action fenix-back"><Icon name="arrowLeft" size={16} /> Voltar</a>
    <label class="results-search"><span class="search-icon" aria-hidden="true"><Icon name="search" size={16} /></span><input type="search" aria-label="Buscar candidato" bind:value={query} placeholder="Buscar candidato..." autocomplete="off" /></label>
    {#if !isHistorical && (page.activeTurmas || []).length > 1}
      <form method="GET" action="/results" class="turma-filter-form">
        <select name="turmaId" aria-label="Turma" value={page.selectedTurmaId} onchange={(event) => event.currentTarget.form.requestSubmit()}>
          {#each page.activeTurmas as turma (turma.id)}<option value={turma.id}>{turma.name}</option>{/each}
        </select>
      </form>
    {:else if isHistorical && evaluatorOptions.length}
      <label class="turma-filter-form"><span class="sr-only">Exibir notas</span>
        <select bind:value={selectedEvaluator}>
          <option value="global">Ver: Consolidação Oficial</option>
          {#each evaluatorOptions as [id, name] (id)}<option value={id}>Ver notas de: {name}</option>{/each}
        </select>
      </label>
    {/if}
    {#if isHistorical && page.historicalEvent}
      {#if page.canExportPdf}<a class="btn-export ui-action" href={`/export_pdf/history/${page.historicalEvent.id}`}><Icon name="download" size={16} /> PDF</a>{/if}
      <a class="btn-export btn-export-excel ui-action" href={`/export_excel/history/${page.historicalEvent.id}`}><Icon name="download" size={16} /> Excel</a>
    {/if}
  </div>

  {#if showsLegacyScores}
    <p class="results-rule">As notas originais do avaliador estão indisponíveis neste histórico. A tabela mostra os valores arquivados, que podem incluir médias da banca.</p>
  {/if}

  <section class="results-summary" aria-label="Resumo dos resultados">
    <div class="summary-item"><strong>{results.length}</strong><span>candidatos</span></div>
    <div class="summary-item aprov"><strong>{totalApproved}</strong><span>aprovados</span></div>
    <div class="summary-item reprov"><strong>{results.length - totalApproved}</strong><span>reprovados</span></div>
  </section>

  {#if visibleResults.length}
    <div class="results-table-tools">
      <button type="button" class="ghost-link" aria-controls="resultsTable" aria-expanded={showCriteria} onclick={() => showCriteria = !showCriteria}>
        {showCriteria ? 'Ocultar critérios' : 'Mostrar critérios'}
      </button>
      {#if tableOverflows}<p id="resultsScrollHint">Deslize a tabela para ver mais colunas.</p>{/if}
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Permite rolar a tabela pelo teclado quando há colunas fora da área visível.) -->
    <div
      id="resultsTable"
      class="table-wrap results-table-wrap sticky-table-scroll"
      class:expanded={showCriteria}
      class:has-overflow={tableOverflows}
      class:table-page-scroll={!tableOverflows}
      bind:clientWidth={tableViewportWidth}
      role="region"
      aria-label="Tabela de resultados"
      aria-describedby={tableOverflows ? 'resultsScrollHint' : undefined}
      tabindex={tableOverflows ? 0 : undefined}
    >
      <table bind:clientWidth={tableWidth}>
        <thead>
          <tr>
            <th scope="col" class="number-column">Nº</th>
            <th scope="col" class="candidate-column">Candidato</th>
            <th scope="col" class="note-column">Nota final</th>
            <th scope="col" class="status-column">Situação</th>
            <th scope="col" class="presence-column">Presença</th>
            <th scope="col" class="rank-column">Patente</th>
            {#each criteria as [key, label, shortLabel] (key)}
              <th scope="col" class="criterion-column" aria-label={shortLabel ? label : undefined} title={shortLabel ? label : undefined}>{shortLabel || label}</th>
            {/each}
            {#if selectedEvaluator === 'global'}
              <th scope="col" class="criterion-column votes-column" aria-label="Aprovações">Aprov.</th>
              <th scope="col" class="criterion-column votes-column" aria-label="Reprovações">Reprov.</th>
              {#if showsPendingVotes}
                <th scope="col" class="criterion-column votes-column" aria-label="Votos pendentes">Pend.</th>
              {/if}
            {/if}
          </tr>
        </thead>
        <tbody>
          {#each visibleResults as { result, number, key } (key)}
            {@const row = rowValues(result)}
            <tr>
              <td>{number}</td>
              <th scope="row" class="candidate-name candidate-column">
                {result.name}
                {#if !isHistorical && result.received_sheets != null}
                  <span class="results-sheet-count">{result.received_sheets} de {page.numEvaluators} fichas</span>
                {/if}
              </th>
              <td><strong class={typeof row.finalNote === 'number' ? (row.finalNote >= 7 ? 'nota-alta' : 'nota-baixa') : undefined}>{row.finalNote}</strong></td>
              <td class="status-cell"><strong>{row.status}</strong></td>
              <td>{result.presence}</td>
              <td>{result.final_status}</td>
              {#each criteria as [key] (key)}
                <td class="criterion-column">{key === 'peso2' ? row.peso2 : row.score(key)}</td>
              {/each}
              {#if row.globalView}
                <td class="criterion-column">{row.approved}</td>
                <td class="criterion-column">{row.reproved}</td>
                {#if showsPendingVotes}<td class="criterion-column">{row.pending}</td>{/if}
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
  <p class="results-empty" role="status" hidden={visibleResults.length > 0}>{visibleResults.length ? '' : emptyMessage}</p>

  <p class="results-rule"><strong>Aprovado</strong> = nota média ≥ 7,0 e maioria simples dos avaliadores (mais de {Math.floor((page.numEvaluators || 0) / 2)} aprovações).</p>
  {#if showRules}
    <div id="resultsRules" class="rules-popover ui-dialog" role="dialog" aria-label="Regras de aprovação">
      <div class="rules-popover-header"><strong>Regras de aprovação</strong><button type="button" class="rules-popover-close" aria-label="Fechar" onclick={() => showRules = false}><Icon name="close" /></button></div>
      <ul>
        <li><strong>Presença mínima:</strong> abaixo de 80% reprova automaticamente.</li>
        <li><strong>Nota final:</strong> média ponderada (Peso 1 = 10%, Peso 2 = 30%, Peso 3 = 60%).</li>
        <li><strong>Corte:</strong> nota final ≥ 7,0.</li>
        <li><strong>Maioria simples:</strong> mais da metade dos avaliadores precisa aprovar. Empate reprova.</li>
        {#if showsPendingVotes && !isHistorical}<li><strong>Voto individual:</strong> com pelo menos uma nota nos grupos de 30% e 60%, os demais critérios técnicos em branco valem zero. A nota individual de 7,0 ou mais conta a favor. Abaixo de 7,0 conta contra.</li>{/if}
        <li><strong>Aprovado</strong> exige nota ≥ 7,0 e maioria.</li>
        <li><strong>Patente:</strong> aprovação pode elevar a patente no fechamento.</li>
      </ul>
    </div>
  {/if}
</main>

<style>
  .results-svelte { container-type: inline-size; }
  .results-svelte .results-header-top { align-items: center; }
  .results-header-top .header-text { min-width: 0; text-align: left; }
  .results-header-top h1 { margin-bottom: 0; text-align: left; overflow-wrap: anywhere; }
  .results-svelte .results-header-top > :global(.stage-theme-switch) { margin-left: auto; }
  .active-summary { max-width: 100%; overflow-wrap: anywhere; }
  .results-actions > .turma-filter-form { flex: 0 1 24rem; min-width: 0; max-width: 100%; }
  .turma-filter-form select { width: 100%; min-width: 0; text-overflow: ellipsis; }
  .results-search { min-width: 0; }
  .results-search input { min-width: 0; }
  .search-icon { display: grid; place-items: center; }
  .results-empty { padding: 24px 12px; color: var(--muted); text-align: center; }

  .results-table-tools { display: none; }
  .results-table-wrap { max-width: 100%; }
  .results-table-wrap table { min-width: 1220px; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
  .results-table-wrap th, .results-table-wrap td { padding: 10px 5px; overflow-wrap: anywhere; }
  .results-table-wrap thead th { position: static; padding-inline: 3px; font-size: .75rem; font-weight: 700; line-height: 1.25; letter-spacing: normal; text-transform: none; white-space: normal; }
  .results-table-wrap tr:hover { transform: none; position: static; }
  .results-table-wrap .number-column { width: 32px; }
  .results-table-wrap .candidate-column { width: clamp(156px, 13vw, 216px); text-align: left; padding-left: 12px; position: sticky; inset-inline-start: 0; }
  .results-table-wrap thead .candidate-column { z-index: 1; }
  .results-table-wrap.has-overflow .candidate-column { box-shadow: 1px 0 var(--line); }
  .results-table-wrap .candidate-name { top: auto; z-index: 1; background: var(--panel); color: var(--ink); font-size: inherit; letter-spacing: normal; text-transform: none; white-space: normal; }
  .results-table-wrap .note-column, .results-table-wrap .presence-column { width: 66px; }
  .results-table-wrap .status-column { width: 106px; }
  .results-table-wrap .rank-column { width: 82px; }
  .results-table-wrap .votes-column { width: 54px; }

  .rules-popover { inset: 16px 16px auto auto; max-height: calc(100dvh - 32px); overflow: auto; }
  .rules-popover-close { display: grid; place-items: center; min-width: 44px; min-height: 44px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

  @container (width < 1220px) {
    .results-table-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 8px; }
    .results-table-tools p { color: var(--muted); font-size: .85rem; }
    .results-table-wrap:not(.expanded) table { min-width: 510px; }
    .results-table-wrap:not(.expanded) .criterion-column { display: none; }
    .results-table-wrap:not(.expanded) .candidate-column { width: auto; }
  }
  @container (width <= 720px) {
    .results-subtitle .fenix-help::after { inset-inline: auto 0; transform: translateY(4px) scale(.94); }
    .results-subtitle .fenix-help:is(:hover, :focus-visible)::after { transform: none; }
    .results-table-wrap:not(.expanded) table { min-width: 430px; }
    .results-table-wrap .number-column { width: 26px; }
    .results-table-wrap .candidate-column { padding-left: 8px; }
    .results-table-wrap.expanded .candidate-column { width: 144px; }
    .results-table-wrap .note-column { width: 50px; }
    .results-table-wrap .status-column { width: 88px; }
    .results-table-wrap .presence-column { width: 54px; }
    .results-table-wrap .rank-column { width: 62px; }
  }
  @media (max-width: 720px) {
    .results-svelte .results-header-top { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px; }
    .results-header-top img { height: 34px; }
    .results-header { padding: 12px; margin-bottom: 12px; }
    .results-svelte .results-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px; }
    .results-actions .results-search, .results-actions .turma-filter-form { grid-column: 1 / -1; order: 0; }
    .results-actions .ghost-link, .results-actions .turma-filter-form select, .results-actions .btn-export, .results-search input { min-height: 44px; }
    .results-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
    .results-summary .summary-item { min-width: 0; padding-inline: 4px; }
    .results-summary .summary-item span { font-size: .72rem; }
    .results-table-tools .ghost-link { width: auto; min-height: 44px; }
    .rules-popover { inset: auto 12px 12px auto; }
  }
</style>
