<script>
  import { onMount, tick, untrack } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  import Icon from '../shared/Icon.svelte';
  import { seasonalTheme } from '../../src/utils/seasonal-calendar.mjs';

  import { clearEvaluation, enableOfflineReload, prepareEvaluation, readEvaluation,
    resolveConflict, saveLocally, scoreKey, syncEvaluation } from './offline-scores.js';

  let { data } = $props();
  let queued = $state.raw({});
  let localReady = $state(false);
  let canReopen = $state(false);
  let connected = $state(untrack(() => navigator.onLine && !data.fromOfflineShell));
  let clock = $state(Date.now());
  const queueLength = $derived(Object.keys(queued).length);
  const conflicts = $derived(Object.entries(queued).filter(([, entry]) => Object.hasOwn(entry, 'conflict')));
  const offlineExpired = $derived(Boolean(data.offline && clock >= data.offline.expiresAt));
  let saving = $state(false);
  let saveFeedback = $state(null);
  let cellFeedback = $state({});
  let density = $state('comfortable');
  let showRules = $state(false);
  let rulesButton = $state();
  let rulesCloseButton = $state();
  let activeCount = $state(0);
  let activeNames = $state([]);
  let sessionClosed = $state(false);
  let tableWrap = $state();
  let hasHorizontalOverflow = $state(false);
  let showSelected = $state(false);
  let selectedIds = $state([]);

  const weightGroups = [
    { weight: 10, start: 0, end: 2, label: 'Auxílios e comprometimento', shortLabel: 'Auxílios e comprometimentos', style: 'leg-peso1' },
    { weight: 30, start: 2, end: 5, label: 'Postura e movimento', style: 'leg-peso2' },
    { weight: 60, start: 5, end: 10, label: 'Técnica e musicalidade', style: 'leg-peso3' },
  ];
  const minSelected = 2;
  const maxSelected = 3;
  const densityKey = 'fenix-evaluation-density';
  const scorePattern = '([1-9]|10)?';
  const validScore = new RegExp(`^${scorePattern}$`);
  const scoreDescriptions = {
    pending: 'Nota gravada neste aparelho e pendente de confirmação.',
    conflict: 'Nota pendente de revisão.',
    empty: 'Campo vazio.',
    filled: 'Nota preenchida.',
    changed: 'Alteração pendente.',
    saved: 'Alteração salva.',
    invalid: 'Nota inválida.',
    failed: 'O salvamento falhou. A alteração está no rascunho.',
  };
  const candidates = $derived(data.candidates || []);
  const canSelect = $derived(candidates.length >= minSelected);
  const displayedCandidates = $derived(showSelected
    ? candidates.filter((candidate) => selectedIds.includes(candidate.id))
    : candidates);

  const criterionLabels = {
    presenca_auxilios: 'Presença e comportamento nos auxílios',
    comprometimento_eventos: 'Comprometimento e participação em eventos',
    deslocamento_cavalheiro: 'Deslocamento do cavalheiro',
    floreio_dama: 'Floreio da dama',
    abraco_postura: 'Abraço e postura',
    equilibrio: 'Equilíbrio',
    passos: 'Passos',
    ritmo: 'Ritmo',
    corpo_ritmo: 'Corpo do ritmo',
    conducao: 'Condução',
    musicalidade: 'Musicalidade',
  };

  const initialDraftScores = untrack(() => Object.fromEntries(
    (data.candidates || []).map((candidate) => [
      candidate.id,
      { ...(data.currentScores?.[candidate.id] || {}) },
    ]),
  ));
  let draftScores = $state(structuredClone(initialDraftScores));
  let savedScores = $state(initialDraftScores);

  const commonCriteria = $derived(data.commonCriteria || []);
  const action = $derived(`/evaluate/${encodeURIComponent(data.evaluatorName)}?turmaId=${encodeURIComponent(data.turmaId)}`);

  $effect(() => {
    if (showRules) rulesCloseButton?.focus({ preventScroll: true });
  });

  function genderCriterion(candidate) {
    return candidate.gender === 'male' ? data.maleCriteria : data.femaleCriteria;
  }

  function criteriaFor(candidate) {
    return [...commonCriteria.slice(0, 2), genderCriterion(candidate), ...commonCriteria.slice(2)];
  }

  function toggleCandidate(id, checked) {
    if (checked && selectedIds.length < maxSelected) selectedIds = [...selectedIds, id];
    if (!checked) selectedIds = selectedIds.filter((selectedId) => selectedId !== id);
    if (selectedIds.length < minSelected) showSelected = false;
  }

  function baseline(candidateId, criterion) {
    return queued[scoreKey(candidateId, criterion)]?.value ?? String(savedScores[candidateId][criterion] ?? '');
  }

  function scoreChanged(candidateId, criterion, value) {
    return value !== baseline(candidateId, criterion);
  }

  function applyRecord(record) {
    if (!record) return;
    for (const candidate of candidates) {
      for (const criterion of criteriaFor(candidate)) {
        const id = candidate.id;
        const confirmed = String(record.data.currentScores[id]?.[criterion] ?? '');
        const pending = record.queue[scoreKey(id, criterion)];
        const draft = String(draftScores[id][criterion] ?? '');
        if (draft === baseline(id, criterion)) draftScores[id][criterion] = pending?.value ?? confirmed;
        savedScores[id][criterion] = confirmed;
      }
    }
    queued = record.queue;
  }

  function scoreState(candidateId, criterion, value) {
    if (!validScore.test(value)) return 'invalid';
    const feedback = cellFeedback[`${candidateId}_${criterion}`];
    if (scoreChanged(candidateId, criterion, value)) {
      return feedback?.state === 'failed' && feedback.value === value ? 'failed' : 'changed';
    }
    const pending = queued[scoreKey(candidateId, criterion)];
    if (pending) return Object.hasOwn(pending, 'conflict') ? 'conflict' : 'pending';
    if (feedback?.state === 'saved' && feedback.value === value) return 'saved';
    return value ? 'filled' : 'empty';
  }

  function moveBetweenScores(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== 'Enter')) return;
    const input = event.currentTarget;
    const cell = input.closest('td');
    const row = cell.parentElement;
    let nextCell;
    switch (event.key) {
      case 'ArrowLeft': nextCell = cell.previousElementSibling; break;
      case 'ArrowRight': nextCell = cell.nextElementSibling; break;
      case 'ArrowUp': nextCell = row.previousElementSibling?.cells[cell.cellIndex]; break;
      case 'ArrowDown': nextCell = row.nextElementSibling?.cells[cell.cellIndex]; break;
      case 'Enter':
        nextCell = (event.shiftKey ? row.previousElementSibling : row.nextElementSibling)?.cells[cell.cellIndex];
        break;
      default: return;
    }
    event.preventDefault();
    const nextInput = nextCell?.querySelector('.score-input');
    nextInput?.focus({ preventScroll: true });
    nextInput?.select();
  }

  function revealScore(event) {
    event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function setDensity(event) {
    density = event.currentTarget.value;
    try { window.localStorage.setItem(densityKey, density); } catch {}
  }

  function refreshScrollHints() {
    if (!tableWrap) return;
    const max = tableWrap.scrollWidth - tableWrap.clientWidth;
    hasHorizontalOverflow = max > 8;
    tableWrap.classList.toggle('has-overflow', hasHorizontalOverflow);
    tableWrap.classList.toggle('scrolled-start', tableWrap.scrollLeft > 8);
    tableWrap.classList.toggle('scrolled-end', tableWrap.scrollLeft >= max - 8);
  }

  function closeRules() {
    showRules = false;
    rulesButton?.focus({ preventScroll: true });
  }

  async function refreshOnlineEvaluators() {
    try {
      const params = new URLSearchParams({ evaluatorName: data.evaluatorName, turmaId: data.turmaId });
      const response = await fetch(`/api/evaluators/status?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok || response.redirected) return;

      const payload = await response.json();
      if (typeof payload.sessionClosed !== 'boolean') return;
      sessionClosed = payload.sessionClosed;
      activeCount = payload.activeCount || 0;
      activeNames = payload.activeNames || [];
    } catch {}
  }

  async function saveScores(event) {
    event.preventDefault();
    if (saving || !pendingCount || offlineExpired || sessionClosed) return;

    const submittedScores = pendingScores.map(change => ({ ...change, base: String(savedScores[change.candidateId][change.criterion] ?? '') }));
    const invalid = submittedScores.find(({ value }) => !validScore.test(value));
    if (invalid) {
      showSelected = false;
      saveFeedback = { message: 'Corrija a nota indicada. Use um inteiro de 1 a 10 ou deixe em branco.', error: true };
      await tick();
      document.getElementById(`score-${invalid.candidateId}-${invalid.criterion}`)?.reportValidity();
      return;
    }

    saving = true;
    saveFeedback = null;
    try {
      if (data.offline) {
        if (!localReady) throw new Error('A ficha ainda está carregando os dados deste aparelho. Tente novamente.');
        const record = await saveLocally(data, submittedScores);
        applyRecord(record);
        saveFeedback = { message: 'Notas gravadas neste aparelho.' };
        if (navigator.onLine) await sendQueue();
        return;
      }

      const body = new URLSearchParams(submittedScores.map(({ candidateId, criterion, value }) => [`${candidateId}_${criterion}`, value]));
      body.set('_csrf', data.csrfToken);
      const response = await fetch(action, {
        method: 'POST',
        body,
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        credentials: 'same-origin',
      }).catch(() => {
        throw new Error('Falha de conexão. As alterações continuam na ficha. Tente salvar novamente.');
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.ok !== true) {
        throw new Error(payload.message || 'Não foi possível salvar as notas.');
      }

      for (const { candidateId, criterion, value } of submittedScores) {
        savedScores[candidateId][criterion] = value;
        cellFeedback[`${candidateId}_${criterion}`] = { state: 'saved', value };
      }
      if (!pendingCount) {
        saveFeedback = { message: payload.message || 'Notas salvas com sucesso.' };
      }
    } catch (error) {
      for (const { candidateId, criterion, value } of submittedScores) {
        cellFeedback[`${candidateId}_${criterion}`] = { state: 'failed', value };
      }
      saveFeedback = { message: error.message || 'Erro ao salvar. Tente novamente.', error: true };
    } finally {
      saving = false;
    }
  }

  async function sendQueue() {
    try {
      const record = await syncEvaluation(data);
      connected = true;
      applyRecord(record);
      saveFeedback = Object.keys(record.queue).length
        ? { message: 'Há notas para conferir antes de concluir a sincronização.' }
        : { message: 'Notas sincronizadas com o servidor.' };
    } catch (error) {
      if (!navigator.onLine || error.message.startsWith('Servidor indisponível')) connected = false;
      saveFeedback = { message: error.message, error: true };
    }
  }

  async function retrySync() {
    if (saving || !localReady || queueLength === conflicts.length) return;
    saving = true;
    try { await sendQueue(); }
    finally { saving = false; }
  }

  async function reviewConflict(id, keepLocal) {
    if (saving) return;
    saving = true;
    try {
      applyRecord(await resolveConflict(data, id, keepLocal));
      saveFeedback = { message: keepLocal ? 'Sua escolha aguarda sincronização.' : 'Nota do servidor mantida.' };
      if (keepLocal && navigator.onLine) await sendQueue();
    } catch (error) {
      saveFeedback = { message: error.message, error: true };
    } finally {
      saving = false;
    }
  }

  async function setupOffline() {
    if (!data.offline) return;
    try {
      const record = data.fromOfflineShell ? await readEvaluation(data) : await prepareEvaluation(data);
      applyRecord(record);
      localReady = Boolean(record);
      canReopen = Boolean(data.fromOfflineShell);
      if (!data.fromOfflineShell) {
        enableOfflineReload().then(ready => { canReopen = ready; }).catch(() => {});
      }
      if (navigator.onLine && queueLength > conflicts.length) void retrySync();
    } catch (error) {
      saveFeedback = { message: error.message || 'O navegador não conseguiu preparar esta ficha.', error: true };
    }
  }

  async function logout(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (saving) return;
    if (pendingCount || queueLength || data.fromOfflineShell && !connected) {
      saveFeedback = { message: 'Confira as alterações e sincronize a fila antes de sair.', error: true };
      return;
    }
    if (data.fromOfflineShell) {
      location.reload();
      return;
    }
    if (!window.confirm('Deseja realmente sair do sistema?')) return;
    try {
      if (data.offline) await clearEvaluation(data);
      form.submit();
    } catch (error) {
      saveFeedback = { message: error.message, error: true };
    }
  }

  onMount(() => {
    void setupOffline();
    const onOnline = () => { connected = true; void retrySync(); };
    const onOffline = () => { connected = false; };
    const retryTimer = window.setInterval(() => {
      clock = Date.now();
      if (navigator.onLine && document.visibilityState === 'visible') void retrySync();
    }, 15000);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    try {
      if (window.localStorage.getItem(densityKey) === 'compact') density = 'compact';
    } catch {}
    activeCount = data.activeEvaluatorStatus?.activeCount || 0;
    activeNames = data.activeEvaluatorStatus?.activeNames || [];
    refreshOnlineEvaluators();
    const onlineTimer = window.setInterval(refreshOnlineEvaluators, 20000);

    const params = new URLSearchParams(window.location.search);
    if (params.get('saved') === '1') {
      if (window.showToast) window.showToast('Notas salvas com sucesso!', 'success');
      window.history.replaceState({}, '', `${window.location.pathname}?turmaId=${encodeURIComponent(data.turmaId)}`);
    }

    return () => {
      window.clearInterval(onlineTimer);
      window.clearInterval(retryTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  });

  $effect(() => {
    if (!tableWrap) return;
    const observer = new ResizeObserver(refreshScrollHints);
    observer.observe(tableWrap);
    observer.observe(tableWrap.querySelector('table'));
    return () => observer.disconnect();
  });

  const pendingScores = $derived.by(() => {
    const pending = [];
    for (const candidate of candidates) {
      const { id } = candidate;
      for (const criterion of criteriaFor(candidate)) {
        const value = String(draftScores[id][criterion] ?? '');
        if (!Object.hasOwn(queued[scoreKey(id, criterion)] || {}, 'conflict') && scoreChanged(id, criterion, value)) pending.push({ candidateId: id, criterion, value });
      }
    }
    return pending;
  });
  const pendingCount = $derived(pendingScores.length);

  // A celebracao do calendario assume o acento da pagina.
  $effect(() => {
    const estacao = seasonalTheme();
    if (estacao) document.documentElement.dataset.estacao = estacao;
    else delete document.documentElement.dataset.estacao;
  });

  onMount(() => {
    if (!window.FenixEfeitos) return;
    return window.FenixEfeitos.init({ reveal: '.reveal' });
  });
</script>

<svelte:window onresize={refreshScrollHints} onkeydown={(event) => { if (event.key === 'Escape' && showRules) closeRules(); }} />

{#snippet scoreField(candidate, criterion)}
  {@const value = String(draftScores[candidate.id][criterion] ?? '')}
  {@const state = scoreState(candidate.id, criterion, value)}
  <input
    type="text" inputmode="numeric" maxlength="2" pattern={scorePattern}
    id={`score-${candidate.id}-${criterion}`}
    title="Digite um inteiro de 1 a 10 ou deixe em branco"
    aria-label={`${candidate.name} — ${criterionLabels[criterion]}`}
    aria-describedby={`score-state-${state}`}
    aria-invalid={state === 'invalid' ? 'true' : undefined}
    name={`${candidate.id}_${criterion}`} bind:value={draftScores[candidate.id][criterion]}
    class="score-input"
    data-state={state}
    disabled={sessionClosed || offlineExpired || state === 'conflict'}
    onkeydown={moveBetweenScores}
    onfocus={revealScore}
    oninput={() => {
      delete cellFeedback[`${candidate.id}_${criterion}`];
      saveFeedback = null;
    }}
  />
{/snippet}

<main class="page-shell evaluation-svelte" data-density={density}>
  <header class="page-header">
    <div class="header-brand">
      <img src="/assets/marca/fenix-app.png?v=2" alt="Fênix Dança de Salão" />
      <div>
        <span class="eyebrow">Professor avaliador</span>
        <h1>{data.evaluatorName}</h1>
      </div>
    </div>
    <div class="header-actions">
      <ThemeSwitch />
      <a href={`/turmas/${encodeURIComponent(data.evaluatorName)}`} class="ghost-link nav-action back ui-action fenix-back" onclick={(event) => {
        if (!window.confirm(pendingCount || queueLength ? 'Há notas nesta ficha. Deseja voltar mesmo assim?' : 'Deseja voltar para a seleção de turmas?')) event.preventDefault();
      }}><Icon name="arrowLeft" size={16} /> Voltar à turma</a>
      <form action="/teacher/logout" method="POST" class="logout-form" onsubmit={logout}>
        <input type="hidden" name="_csrf" value={data.csrfToken} />
        <button type="submit" class="ghost-link logout-button ui-action fenix-logout"><span>{data.fromOfflineShell ? 'Recarregar ficha' : 'Sair'}</span></button>
      </form>
    </div>
  </header>

  <div class="session-meta">
    {#if data.turma?.ritmos_avaliados}
      <p><strong>Ritmos avaliados</strong> {data.turma.ritmos_avaliados}</p>
    {/if}
    {#if connected || sessionClosed}
  <span class="status-pill" title={activeNames.length ? `Online agora: ${activeNames.join(', ')}` : 'Nenhum avaliador online no momento'}>
        {sessionClosed ? 'Sessão encerrada' : activeCount === 1 ? '1 avaliador online' : `${activeCount} avaliadores online`}
      </span>
    {/if}
  </div>

  {#if data.offline}
    <p class="connection-note" role="status">{offlineExpired || sessionClosed
      ? 'A sessão encerrou. Se houver notas pendentes, avise a Secretaria.'
      : !connected ? 'Sem conexão com o servidor.'
      : canReopen ? 'Ficha disponível neste aparelho durante uma queda.'
      : localReady ? 'Preparando a reabertura offline…' : 'Carregando a ficha neste aparelho…'}</p>
  {/if}

  <form id="evaluation-form" method="POST" action={action} onsubmit={saveScores}>
    <input type="hidden" name="_csrf" value={data.csrfToken} />
    {#each Object.entries(scoreDescriptions) as [state, description] (state)}
      <span id={`score-state-${state}`} hidden>{description}</span>
    {/each}
    <div class="sheet-controls">
      {#if canSelect}
        <div class="selection-controls">
          <button type="button" class="filter-toggle" aria-controls="score-table" disabled={selectedIds.length < minSelected}
            onclick={() => showSelected = !showSelected}>
            {showSelected ? 'Mostrar todos' : 'Mostrar selecionados'}
          </button>
          <span class="selection-status" role="status">
            {selectedIds.length > 0 ? `${selectedIds.length} de ${Math.min(candidates.length, maxSelected)} marcados` : candidates.length === minSelected ? 'Marque os dois alunos' : 'Marque dois ou três alunos'}
          </span>
        </div>
      {/if}
      <div class="sheet-preferences">
        <select class="density-select" aria-label="Densidade da planilha" value={density} onchange={setDensity}>
          <option value="comfortable">Confortável</option>
          <option value="compact">Compacta</option>
        </select>
        <button type="button" class="rules-toggle" aria-label="Regras de aprovação" bind:this={rulesButton}
          aria-expanded={showRules} aria-controls={showRules ? 'rulesPopover' : undefined} onclick={() => showRules = !showRules}>
          <Icon name="help" size={16} /> Regras
        </button>
      </div>
    </div>

    {#if hasHorizontalOverflow}
      <p id="tableScrollHint" class="table-scroll-hint">Deslize para ver os critérios. Use Tab ou as setas para percorrer as notas.</p>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (A região rolável precisa receber foco para navegação por teclado.) -->
    <div class="table-wrap reveal" role="region" aria-label="Planilha de notas" aria-describedby={hasHorizontalOverflow ? 'tableScrollHint' : undefined} tabindex="0" bind:this={tableWrap} onscroll={refreshScrollHints}>
      <table id="score-table">
        <colgroup>
          <col class="selection-column" />
          <col class="name-column" />
          <col class="presence-column" />
        </colgroup>
        {#each weightGroups as group (group.weight)}
          <colgroup class="criteria-columns" span={group.end - group.start}></colgroup>
        {/each}
        <thead>
          <tr class="weight-row">
            <th class="weight-corner" scope="colgroup" colspan="2" title={data.turma?.teacher_name ? `Responsável: ${data.turma.teacher_name}` : 'Responsável não definido'}>
              Turma: {data.turma?.teacher_name ? `Prof. ${data.turma.teacher_name}` : 'Responsável não definido'}
            </th>
            <th aria-hidden="true"></th>
            {#each weightGroups as group (group.weight)}
              <th scope="colgroup" colspan={group.end - group.start} class={group.style} title={`${group.weight}% · ${group.label}`}>
                {group.weight}% · {group.shortLabel || group.label}
              </th>
            {/each}
          </tr>
          <tr>
            {#if canSelect}
              <th scope="col" aria-label="Selecionar aluno">Sel.</th>
            {:else}
              <th scope="col">Nº</th>
            {/if}
            <th>Candidato</th>
            <th title="Mínimo de 80% de presença nas aulas"><span class="th-full">Presença nas aulas</span><span class="th-short">Presença</span></th>
            <th class="peso1" aria-label="Presença e comportamento nos auxílios" title="Presença e comportamento nos auxílios">Auxílios</th>
            <th class="peso1" aria-label="Comprometimento e participação em eventos" title="Comprometimento e participação em eventos">Comprom. e eventos</th>
            <th class="peso2" aria-label="Deslocamento do cavalheiro ou Floreio da dama" title="Deslocamento do cavalheiro ou Floreio da dama">Deslocamento / Floreio</th>
            <th class="peso2" title="Abraço e postura"><span class="th-full">Abraço e Postura</span><span class="th-short">Abraço e Post.</span></th>
            <th class="peso2" title="Equilíbrio"><span class="th-full">Equilíbrio</span><span class="th-short">Equilíbr.</span></th>
            <th class="peso3" title="Passos"><span class="th-full">Passos</span><span class="th-short">Passos</span></th>
            <th class="peso3" title="Ritmo"><span class="th-full">Ritmo</span><span class="th-short">Ritmo</span></th>
            <th class="peso3" title="Corpo do ritmo"><span class="th-full">Corpo do Ritmo</span><span class="th-short">C. Ritmo</span></th>
            <th class="peso3" title="Condução"><span class="th-full">Condução</span><span class="th-short">Condução</span></th>
            <th class="peso3" title="Musicalidade"><span class="th-full">Musicalidade</span><span class="th-short">Musical.</span></th>
          </tr>
        </thead>
        <tbody>
          {#each displayedCandidates as candidate, index (candidate.id)}
            <tr>
              {#if canSelect}
                <td class="candidate-select-cell">
                  <label class="candidate-select">
                    <input type="checkbox" aria-label={`Selecionar ${candidate.name}`} checked={selectedIds.includes(candidate.id)}
                      disabled={selectedIds.length >= maxSelected && !selectedIds.includes(candidate.id)}
                      onchange={(event) => toggleCandidate(candidate.id, event.currentTarget.checked)} />
                  </label>
                </td>
              {:else}
                <td>{index + 1}</td>
              {/if}
              <th scope="row" class="candidate-name" title={candidate.name}>{candidate.name}</th>
              <td>{candidate.presence}</td>
              {#each criteriaFor(candidate) as criterion, criterionIndex (criterion)}
                <td class:group-start={weightGroups.some(group => group.start === criterionIndex)}>{@render scoreField(candidate, criterion)}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <div class="toolbar">
      <div class="save-info">
        <p class="save-feedback" class:save-error={saveFeedback?.error} role="status">{saveFeedback?.message || ''}</p>
        {#if queueLength}
          <p class="pending-count" role="status">{queueLength === 1 ? '1 nota pendente de sincronização' : queueLength + ' notas pendentes de sincronização'}</p>
        {/if}
        {#if pendingCount || !queueLength}
          <p class="pending-count">{pendingCount === 0 ? 'Sem alterações pendentes' : pendingCount === 1 ? '1 alteração pendente' : `${pendingCount} alterações pendentes`}</p>
        {/if}
      </div>
      {#if queueLength > conflicts.length}
        <button type="button" class="filter-toggle" onclick={retrySync} disabled={saving}>Sincronizar agora</button>
      {/if}
      <button type="submit" class="ui-action" disabled={saving || !pendingCount || Boolean(data.offline && !localReady) || sessionClosed || offlineExpired}><Icon name={saving ? 'loader' : 'save'} /> {saving ? 'Salvando...' : 'Salvar notas'}</button>
    </div>
  </form>

  {#if conflicts.length}
    <section class="score-conflicts" aria-label="Notas para conferir">
      <h2>Notas para conferir</h2>
      {#each conflicts as [id, entry] (id)}
        <div>
          <p><strong>{candidates.find(candidate => candidate.id === entry.id)?.name}</strong> · {criterionLabels[entry.criterion]}
            · Neste aparelho {entry.value || 'em branco'} · No servidor {entry.conflict || 'em branco'}</p>
          <button type="button" class="filter-toggle" disabled={saving || sessionClosed || offlineExpired} onclick={() => reviewConflict(id, true)}>Enviar minha nota</button>
          <button type="button" class="filter-toggle" disabled={saving} onclick={() => reviewConflict(id, false)}>Manter nota do servidor</button>
        </div>
      {/each}
    </section>
  {/if}

  {#if showRules}
    <section id="rulesPopover" class="rules-popover ui-dialog" aria-label="Regras de aprovação">
      <div class="rules-popover-header">
        <strong>Regras de aprovação</strong>
        <button type="button" class="rules-popover-close" aria-label="Fechar" bind:this={rulesCloseButton} onclick={closeRules}><Icon name="close" /></button>
      </div>
      <ul>
        <li><strong>Presença mínima:</strong> abaixo de 80% nas aulas → reprovação automática (a % não entra na nota).</li>
        <li><strong>Peso 1 (10%):</strong> média de Auxílios e Comprometimento.</li>
        <li><strong>Peso 2 (30%):</strong> média de Deslocamento <em>ou</em> Floreio (conforme o candidato), Abraço e Equilíbrio.</li>
        <li><strong>Peso 3 (60%):</strong> média de Passos, Ritmo, Corpo do ritmo, Condução e Musicalidade.</li>
        <li><strong>Corte:</strong> nota final ≥ 7,0.</li>
        <li><strong>Maioria simples:</strong> mais da metade dos avaliadores precisa aprovar. Empate reprova.</li>
      </ul>
      <h2 class="rules-observations">Observações</h2>
      <ul>
        <li><strong>Notas válidas:</strong> números inteiros de 1 a 10.</li>
        <li><strong>Campo em branco:</strong> ao salvar, remove sua nota anterior. Se nenhum professor avaliar o critério, ele aparece como “—” e entra como zero no cálculo.</li>
        <li>Avaliadores ficam online por até {data.activeEvaluatorStatus?.timeoutMinutes || 30} minutos após a última atividade.</li>
      </ul>
    </section>
  {/if}
</main>

<style>
  .evaluation-svelte .page-header { margin-bottom: 8px; padding: 8px 12px; }
  .evaluation-svelte .page-header h1 { font-size: clamp(1.15rem, 2.4vw, 1.65rem); line-height: 1.1; }
  .evaluation-svelte .page-header img { height: 32px; }
  .header-brand .eyebrow { margin-bottom: 3px; padding: 0; background: transparent; font-size: .66rem; }
  .evaluation-svelte .header-actions { flex-wrap: wrap; justify-content: flex-end; }
  .logout-form { margin: 0; }
  .logout-button { padding: 8px 16px; }
  .rules-popover { position: fixed; z-index: 100; top: 96px; right: 16px; width: min(440px, calc(100vw - 32px)); max-height: calc(100vh - 120px); overflow: auto; padding: 18px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--panel); color: var(--ink); box-shadow: var(--shadow-lg); animation: none; }
  .rules-popover-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 10px; }
  .rules-popover-close { display: grid; place-items: center; min-width: 44px; min-height: 44px; border: 0; background: transparent; color: inherit; cursor: pointer; }
  .rules-popover ul { padding-left: 20px; }
  .rules-popover li + li { margin-top: 7px; }
  :global([data-theme="dark"]) .evaluation-svelte .toolbar button { background: #8e2436; color: #fff; }
  :global([data-theme="dark"]) .evaluation-svelte .toolbar button:hover { background: #a32c42; }
  .session-meta { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 12px; margin-bottom: 8px; color: var(--muted); font-size: .85rem; }
  .session-meta p { min-width: 0; overflow-wrap: anywhere; }
  .session-meta strong { margin-inline-end: 4px; color: var(--ink); }
  .session-meta .status-pill { min-height: 26px; margin-inline-start: auto; padding: 0 8px; animation: none; }
  .session-meta .status-pill::before { animation: none; }
  .table-wrap {
    --selection-width: 48px;
    --name-width: clamp(160px, 20vw, 260px);
    --presence-width: 86px;
    --criterion-width: 108px;
    --score-width: 60px;
    --cell-padding: 8px;
    scroll-padding: 96px 8px 8px calc(var(--selection-width) + var(--name-width) + 8px);
  }
  [data-density="compact"] .table-wrap {
    --criterion-width: 90px;
    --score-width: 48px;
    --cell-padding: 3px;
  }
  .table-wrap:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .table-wrap table {
    table-layout: fixed;
    width: 100%;
    min-width: calc(var(--selection-width) + var(--name-width) + var(--presence-width) + 10 * var(--criterion-width));
    border-collapse: separate;
    font-variant-numeric: tabular-nums;
  }
  .selection-column { width: var(--selection-width); }
  .name-column { width: var(--name-width); }
  .presence-column { width: var(--presence-width); }
  .criteria-columns { width: var(--criterion-width); }
  .table-wrap thead { position: sticky; top: 0; z-index: 20; }
  .table-wrap th, .table-wrap td { border-right-color: var(--border-soft); }
  .table-wrap thead tr:not(.weight-row) > th { width: auto; min-width: 0; max-width: none; padding: 8px 4px; vertical-align: middle; white-space: normal; overflow-wrap: anywhere; line-height: 1.2; }
  .table-wrap thead tr:not(.weight-row) > th:nth-child(2), .table-wrap .candidate-name { left: var(--selection-width); }
  .table-wrap thead .weight-row > th {
    position: relative;
    left: auto;
    z-index: auto;
    width: auto;
    min-width: 0;
    max-width: none;
    padding: 5px 8px;
    border-radius: 0;
    border-bottom: 1px solid var(--line);
    box-shadow: none;
    font-size: .72rem;
    text-align: start;
  }
  .table-wrap thead .weight-row > th:not(.weight-corner) {
    white-space: normal;
    overflow-wrap: anywhere;
    word-break: normal;
    line-height: 1.25;
    text-align: center;
  }
  .table-wrap thead .weight-row > .weight-corner {
    position: sticky;
    left: 0;
    z-index: 15;
    background: var(--panel);
    box-shadow: 6px 0 8px -7px var(--muted);
  }
  .table-wrap thead .weight-row > th::after { content: none; }
  .table-wrap tbody tr { --row-surface: var(--panel); animation: none; }
  .table-wrap tbody tr:nth-child(even) { --row-surface: var(--bg); }
  .table-wrap tbody tr:has(.score-input:focus) { --row-surface: color-mix(in srgb, var(--accent) 9%, var(--panel)); }
  .table-wrap tbody :is(td, th) { padding: var(--cell-padding) 4px; background: var(--row-surface); border-bottom: 1px solid var(--border-soft); }
  .table-wrap .candidate-name {
    position: sticky;
    z-index: 12;
    width: auto;
    min-width: 0;
    max-width: none;
    padding-inline: 8px;
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
    overflow-wrap: anywhere;
    word-break: normal;
    letter-spacing: normal;
    line-height: 1.3;
    box-shadow: 6px 0 8px -7px var(--muted);
  }
  .table-wrap tbody tr > td:first-child { background: var(--row-surface); }
  .table-wrap tbody td.group-start { border-inline-start: 1px solid var(--line); }
  .toolbar { flex-wrap: wrap; justify-content: space-between; gap: 5px 10px; }
  .toolbar button:disabled { opacity: .7; cursor: default; }
  .connection-note { margin: .3rem 0 .55rem; color: var(--muted); font-size: .82rem; }
  .score-conflicts { padding: .75rem; border: 1px solid var(--accent); border-radius: .5rem; margin-block: .75rem; }
  .score-conflicts h2 { font-size: 1.05rem; margin: 0; }
  .score-conflicts button { margin: .25rem .4rem .25rem 0; }
  .evaluation-svelte .score-input[data-state="pending"] { box-shadow: inset 0 -3px var(--accent); }
  .evaluation-svelte .score-input[data-state="conflict"] { outline: 2px solid var(--accent); }
  .save-info { flex: 1 1 135px; min-width: 0; }
  .save-feedback { margin: 0; color: var(--ink); font-size: .83rem; }
  .save-feedback.save-error { font-weight: 700; }
  .pending-count { color: var(--muted); font-size: .82rem; font-variant-numeric: tabular-nums; }
  .sheet-controls { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 8px; flex-shrink: 0; margin-bottom: 6px; }
  .sheet-preferences { display: flex; flex-wrap: wrap; gap: 4px; margin-inline-start: auto; }
  .selection-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 1px 8px; min-width: 0; }
  .selection-status { color: var(--muted); font-size: .82rem; }
  .filter-toggle, .rules-toggle, .density-select {
    min-height: 44px;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-radius: var(--radius);
    background: transparent;
    color: var(--ink);
    font: 600 .9rem var(--font-ui);
    cursor: pointer;
    letter-spacing: normal;
  }
  .density-select { border-color: var(--line); background: var(--panel); }
  .filter-toggle { border-color: var(--line); background: var(--panel); }
  .filter-toggle:hover:not(:disabled) { border-color: var(--accent); }
  .filter-toggle:disabled { opacity: .65; cursor: default; }
  .rules-toggle { display: inline-flex; align-items: center; gap: 4px; margin-inline-start: auto; }
  .rules-toggle:hover { background: var(--surface-2); }
  .table-wrap tbody .candidate-select-cell { padding: 0; }
  .candidate-select { display: grid; place-items: center; min-height: 44px; cursor: pointer; }
  .candidate-select:has(input:disabled) { cursor: default; }
  .candidate-select input { width: 17px; height: 17px; accent-color: var(--checkbox-accent); }
  .candidate-select input:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .evaluation-svelte .score-input {
    width: var(--score-width);
    min-height: 44px;
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--panel);
    color: var(--ink);
    font-variant-numeric: tabular-nums;
    transition: border-color .16s ease, box-shadow .16s ease, background-color .16s ease;
  }
  .evaluation-svelte .score-input[data-state="filled"] { background: var(--surface-2); }
  .evaluation-svelte .score-input[data-state="changed"] { box-shadow: inset 0 -3px var(--accent); }
  .evaluation-svelte .score-input[data-state="saved"] { box-shadow: inset 0 -3px var(--success); }
  .evaluation-svelte .score-input[data-state="invalid"] { border: 2px solid var(--danger); background: var(--danger-light); }
  .evaluation-svelte .score-input[data-state="failed"] { border: 2px dashed var(--danger); background: var(--danger-light); }
  .evaluation-svelte .score-input:focus { transform: none; outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) {
    .evaluation-svelte .score-input { transition: none; }
  }

  @media (min-width: 721px) {
    .evaluation-svelte {
      display: flex;
      flex-direction: column;
      height: calc(100dvh - 32px);
      margin-bottom: 16px;
    }
    #evaluation-form { display: flex; flex-direction: column; flex: 1; min-height: 200px; }
    .page-header, .session-meta, .table-scroll-hint, .toolbar { flex-shrink: 0; }
    .table-wrap { flex: 1; max-height: none; min-height: 108px; }
  }

  @media (max-width: 720px) {
    :global(html:has(#evaluation-app)), :global(body:has(#evaluation-app)) { height: auto; overflow: visible; }
    :global(html:has(#evaluation-app)) { scroll-padding-bottom: 80px; }
    :global(#evaluation-app) { min-height: 100dvh; }
    .evaluation-svelte { height: 100dvh; }
    .evaluation-svelte .page-header { flex-wrap: wrap; flex-shrink: 0; }
    .evaluation-svelte .header-brand { flex-basis: 140px; }
    .evaluation-svelte .header-brand > div { min-width: 0; }
    .header-brand .eyebrow { font-size: .6rem; letter-spacing: .07em; }
    .evaluation-svelte .page-header h1 { max-width: none; white-space: normal; overflow-wrap: anywhere; }
    .evaluation-svelte .header-actions { max-width: 100%; gap: 6px; }
    .header-actions .ghost-link { gap: 4px; padding-inline: 8px; }
    .header-actions :global(.themeToggle) { width: 36px; height: 36px; }
    .session-meta, .table-scroll-hint { flex-shrink: 0; }
    .session-meta, .sheet-controls, .table-scroll-hint { margin-inline: 8px; }
    #evaluation-form { min-height: 224px; }
    .table-wrap {
      --selection-width: 44px;
      --name-width: clamp(128px, 36vw, 180px);
      --presence-width: 72px;
      min-height: 108px;
      overscroll-behavior-y: auto;
    }
    .table-wrap .candidate-name { font-size: .8rem; }
    .evaluation-svelte .toolbar { position: sticky; bottom: 0; z-index: 25; margin-top: 0; padding-bottom: max(10px, env(safe-area-inset-bottom)); border-top: 1px solid var(--line); background: var(--panel); animation: none; }
    .evaluation-svelte .toolbar button { width: auto; padding-inline: 12px; }
    .rules-popover { top: auto; bottom: 12px; right: 12px; max-height: 70vh; }
  }
</style>
