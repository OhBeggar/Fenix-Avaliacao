<script>
  import { onMount, untrack } from 'svelte';
  import { acceptsEnrollment, publicSchedule, scheduleMonth, scheduleMonthFor, week } from '../../src/data/november-classes.mjs';
  import { whatsappClassAction, whatsappClassUrl, whatsappRhythmUrl } from '../../src/data/site-contact.mjs';
  import { describeScheduleRhythms, matchesScheduleRhythm, scheduleLevelLabels, scheduleRhythmKey } from '../../src/utils/schedule-rhythms.mjs';
  import { scheduleLink, updateScheduleQuery } from '../../src/utils/schedule-links.mjs';
  import RITMOS from '../../src/data/ritmos.json';
  import Icon from '../shared/Icon.svelte';
  import SunMoonThemeToggle from '../shared/SunMoonThemeToggle.svelte';

  let { schoolSchedule } = $props();
  const statusOptions = [
    { value: 'open', slug: 'abertas', label: 'Matrículas abertas' },
    { value: 'module', slug: 'modulos', label: 'Novos módulos' },
    { value: 'closed', slug: 'fechadas', label: 'Fechadas' },
    { value: 'all', slug: 'todas', label: 'Todas' },
  ];
  const rowLabels = { open: 'Turma nova', module: 'Novo módulo', closed: 'Fechada' };
  const viewOptions = [
    { value: 'table', label: 'Tabela' },
    { value: 'week', label: 'Por dia' },
  ];
  const formatTime = time => time.replaceAll(':00', 'h');
  let now = $state(new Date());
  const publicClasses = $derived(publicSchedule(now, schoolSchedule));
  const schedule = $derived(publicClasses.map(item => ({
    ...item, ...describeScheduleRhythms(item.rhythm), displayTime: formatTime(item.time), startTime: item.time.split('–')[0],
  })));
  const rhythmNames = $derived(new Map(
    [...schedule.flatMap(item => item.names), ...RITMOS.map(item => item.nome)].map(name => [scheduleRhythmKey(name), name]),
  ));
  const rhythms = $derived([...rhythmNames.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')));
  const days = $derived(week.filter(name => schedule.some(item => item.day === name)));
  const times = $derived([...new Set(schedule.map(item => item.startTime))].sort());

  const query = new URLSearchParams(window.location.search);
  let status = $state(statusOptions.find(option => option.slug === query.get('status'))?.value ?? 'open');
  let day = $state(untrack(() => days.includes(query.get('dia')) ? query.get('dia') : ''));
  let rhythm = $state(untrack(() => rhythmNames.get(scheduleRhythmKey(query.get('ritmo') ?? '')) ?? ''));
  let level = $state(Object.hasOwn(scheduleLevelLabels, query.get('nivel')) ? query.get('nivel') : '');
  let time = $state(untrack(() => times.includes(query.get('hora')) ? query.get('hora') : ''));
  const compact = window.matchMedia('(max-width: 650px)').matches;
  let view = $state(query.get('visao') === 'semana' || (compact && query.get('visao') !== 'tabela') ? 'week' : 'table');
  const homeHref = $derived(scheduleLink('/', { dia: day, ritmo: rhythm, nivel: level }, '#horarios'));
  const selectedRhythmKey = $derived(scheduleRhythmKey(rhythm));
  let rhythmSelect;
  const visibleClasses = $derived(schedule.filter(item => {
    const matchesStatus = status === 'open' ? acceptsEnrollment(item.status) : status === 'all' || item.status === status;
    return matchesStatus && (!day || item.day === day) && (!time || item.startTime === time) &&
      matchesScheduleRhythm(item.entries, selectedRhythmKey, level);
  }));
  const visibleDays = $derived(week.map(name => ({ name, classes: visibleClasses.filter(item => item.day === name) }))
    .filter(group => group.classes.length));

  onMount(() => {
    const update = () => { now = new Date(); };
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  });

  $effect(() => {
    const url = new URL(window.location.href);
    const statusSlug = status === 'open' ? '' : statusOptions.find(option => option.value === status).slug;
    const filters = { status: statusSlug, dia: day, ritmo: rhythm, nivel: level, hora: time, visao: view === 'week' ? 'semana' : compact ? 'tabela' : '' };
    updateScheduleQuery(url.searchParams, filters);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  });

  function clearFilters() {
    day = '';
    rhythm = '';
    level = '';
    time = '';
    rhythmSelect.focus();
  }
</script>

<a class="skip-link" href="#conteudo">Ir para os horários</a>
<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="/">
      <img src="/assets/marca/fenix-app.png?v=2" alt="" width="42" height="42" />
      <span><strong>Fênix</strong><small>Centro de Danças</small></span>
    </a>
    <div class="header-tools">
      <a class="text-link home-link" href={homeHref}>Início</a>
      <SunMoonThemeToggle />
    </div>
  </div>
</header>

{#snippet enrollment(item)}
  <div class="enrollment">
    <span class="row-status" data-status={item.status}>{rowLabels[item.status]}</span>
    {#if acceptsEnrollment(item.status)}
      {@const action = whatsappClassAction(item.status)}
      <a class="class-action" href={whatsappClassUrl(item)} target="_blank" rel="noopener" aria-label={`${action} · turma ${item.id}, ${item.rhythm}`}>
        <span class="action-label">{item.status === 'module' ? 'Consultar matrícula' : action}</span>
        <span class="action-short">{item.status === 'module' ? 'Consultar' : 'Agendar'}</span>
        <Icon name="external" size={14} />
      </a>
    {/if}
  </div>
{/snippet}

<main class="schedule-page" id="conteudo">
  <div class="schedule-title">
    <div>
      <p class="eyebrow">{schoolSchedule === undefined ? scheduleMonth : scheduleMonthFor(now)}</p>
      <h1>Turmas e <em>horários.</em></h1>
    </div>
    <p class="schedule-intro">A primeira aula é experimental e gratuita. Você pode fazer a matrícula pelo WhatsApp ou na escola.</p>
  </div>

  <div class="filters" aria-label="Filtrar horários" role="group">
    <div class="filter-top">
      <div class="status-options" aria-label="Situação da matrícula" role="group">
        {#each statusOptions as option (option.value)}
          <button type="button" aria-pressed={status === option.value} onclick={() => status = option.value}>{option.label}</button>
        {/each}
      </div>
      {#if day || rhythm || level || time}
        <button type="button" class="text-link reset" onclick={clearFilters}>Limpar busca</button>
      {/if}
    </div>
    <div class="schedule-selects">
      <label>Ritmo
        <select bind:this={rhythmSelect} bind:value={rhythm}>
          <option value="">Todos os ritmos</option>
          {#each rhythms as name (name)}<option value={name}>{name}</option>{/each}
        </select>
      </label>
      <label>Dia
        <select bind:value={day}>
          <option value="">Todos os dias</option>
          {#each days as name (name)}<option value={name}>{name}</option>{/each}
        </select>
      </label>
      <label>Nível
        <select bind:value={level}>
          <option value="">Todos os níveis</option>
          {#each Object.entries(scheduleLevelLabels) as [slug, label] (slug)}
            <option value={slug}>{label}</option>
          {/each}
        </select>
      </label>
      <label>Horário de início
        <select bind:value={time}>
          <option value="">Qualquer horário</option>
          {#each times as start (start)}<option value={start}>{formatTime(start)}</option>{/each}
        </select>
      </label>
    </div>
  </div>

  <div class="schedule-results-bar">
    <p class="results-count" role="status">{visibleClasses.length} {visibleClasses.length === 1 ? 'turma encontrada' : 'turmas encontradas'}</p>
    <div class="schedule-view-switch" role="group" aria-label="Visualização dos horários">
      {#each viewOptions as option (option.value)}
        <button type="button" aria-pressed={view === option.value} onclick={() => view = option.value}>{option.label}</button>
      {/each}
    </div>
  </div>
  {#if visibleClasses.length && view === 'table'}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (A região recebe foco para permitir rolar a tabela por teclado.) -->
    <div class="schedule-table-scroll sticky-table-scroll table-page-scroll" role="region" aria-label="Tabela da grade" tabindex="0">
      <table aria-label="Turmas e horários">
        <thead>
          <tr>
            <th scope="col" class="class-column">Turma</th>
            <th scope="col" class="time-column">Dia e horário</th>
            <th scope="col" class="desktop-details">Sala e professores</th>
            <th scope="col" class="enrollment-column">Matrícula</th>
          </tr>
        </thead>
        <tbody>
          {#each visibleClasses as item (item.id)}
            <tr>
              <th scope="row">
                <span class="rhythm-name">{item.rhythm}</span>
                <span class="minor">Turma {item.id}{item.level ? ' · ' + item.level : ''}</span>
                <details class="mobile-details">
                  <summary aria-label={`Detalhes da turma ${item.id}`}>Detalhes</summary>
                  <p class="minor">Sala {item.room} · {item.teachers}<br />Início em {item.start}</p>
                </details>
              </th>
              <td><strong>{item.day}</strong><span class="info-time">{item.displayTime}</span></td>
              <td class="desktop-details">Sala {item.room} · {item.teachers}<span class="minor">Início em {item.start}</span></td>
              <td>{@render enrollment(item)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if visibleClasses.length}
    <section class="schedule-week" aria-label="Turmas agrupadas por dia">
      {#each visibleDays as group (group.name)}
        <section class="week-day" aria-label={group.name}>
          <h2>{group.name}</h2>
          <ul>
            {#each group.classes as item (item.id)}
              <li>
                <div class="week-class-heading">
                  <span class="rhythm-name">{item.rhythm}</span>
                  <span class="week-time">{item.displayTime}</span>
                </div>
                <span class="minor">Turma {item.id}{item.level ? ' · ' + item.level : ''}</span>
                <p class="minor">Sala {item.room} · {item.teachers}<br />Início em {item.start}</p>
                {@render enrollment(item)}
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </section>
  {:else}
    <div class="empty">
      <p>{rhythm ? `Nenhuma turma de ${rhythm} encontrada com esses filtros.` : 'Nenhuma turma corresponde a essa combinação de filtros.'}</p>
      {#if rhythm}
        <a class="class-action" href={whatsappRhythmUrl(rhythm)} target="_blank" rel="noopener">Consultar pelo WhatsApp <Icon name="external" size={14} /></a>
      {/if}
    </div>
  {/if}
</main>

<style>
  .header-tools { gap: clamp(10px, 3vw, 26px); }
  .home-link { display: inline-flex; align-items: center; min-height: 44px; }
  .schedule-page {
    container: schedule / inline-size;
    width: min(1080px, var(--wrap));
    margin: 0 auto;
    padding: clamp(22px, 3vw, 40px) 0 52px;
    --open-ink: #295139;
    --open-bg: #e7efe6;
    --module-ink: #8a3150;
    --module-bg: #f6e4ea;
    --selected-bg: var(--wine);
    --selected-ink: #fff;
    --table-head: var(--paper-2);
  }
  :global(html[data-theme="dark"]) .schedule-page {
    --open-ink: #acdbb8;
    --open-bg: #24372b;
    --module-ink: #f4aabd;
    --module-bg: #432733;
    --selected-bg: #ef9dad;
    --selected-ink: #321925;
    --table-head: #35282d;
  }
  .schedule-title { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 8px 20px; margin-bottom: 18px; }
  .schedule-title h1 { margin: 6px 0 0; font: 500 clamp(36px, 5.5vw, 61px)/1.05 var(--serif); letter-spacing: -.045em; }
  .schedule-title em { color: var(--accent); }
  .schedule-intro { max-width: 33ch; margin: 0 0 2px; color: var(--muted); font-size: .9rem; }
  .filters {
    display: grid;
    gap: 10px;
    padding: 12px;
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    background: var(--card);
  }
  .filter-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
  .status-options { display: flex; flex-wrap: wrap; gap: 5px; }
  .status-options button, .schedule-view-switch button, select { min-height: 44px; border: 1px solid var(--line-strong); border-radius: 7px; background: var(--paper); color: var(--ink); font: inherit; }
  .status-options button, .schedule-view-switch button { padding: 6px 11px; background: transparent; cursor: pointer; font-size: .82rem; font-weight: 700; line-height: 1.22; }
  .status-options button:hover, .schedule-view-switch button:hover { border-color: var(--accent); }
  .status-options button[aria-pressed="true"], .schedule-view-switch button[aria-pressed="true"] { background: var(--selected-bg); border-color: var(--selected-bg); color: var(--selected-ink); }
  .schedule-selects { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: end; gap: 6px 10px; }
  .schedule-selects label { min-width: 0; display: grid; gap: 2px; color: var(--muted); font-size: .8rem; font-weight: 700; }
  select { min-width: 0; width: 100%; padding: 4px 8px; font-size: .875rem; font-weight: 500; }
  .reset { min-height: 44px; padding-inline: 7px; border: 0; background: none; color: var(--accent); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  .schedule-results-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px; margin-block: 12px 8px; }
  .results-count { margin: 0; color: var(--muted); font-size: .85rem; }
  .schedule-view-switch { display: flex; gap: 4px; padding: 3px; border: 1px solid var(--line); border-radius: 9px; background: var(--paper-2); }
  .schedule-view-switch button { min-width: 64px; }
  .schedule-table-scroll { --table-sticky-top: var(--site-header-height); }
  table { width: 100%; table-layout: fixed; border: 1px solid var(--line); border-radius: 10px; border-spacing: 0; text-align: left; background: var(--card); }
  .class-column { width: 24%; }
  .time-column { width: 17%; }
  .enrollment-column { width: 30%; }
  th, td { padding: 7px 12px; border-bottom: 1px solid var(--line); vertical-align: middle; overflow-wrap: anywhere; }
  thead th { background: var(--table-head); font-size: .875rem; }
  thead th:first-child { border-top-left-radius: 9px; }
  thead th:last-child { border-top-right-radius: 9px; }
  tbody tr:nth-child(even) { background: color-mix(in srgb, var(--paper-2) 40%, var(--card)); }
  tbody tr:last-child > * { border-bottom: 0; }
  tbody tr:last-child > :first-child { border-bottom-left-radius: 9px; }
  tbody tr:last-child > :last-child { border-bottom-right-radius: 9px; }
  .rhythm-name { display: block; font: 600 1.08rem/1.3 var(--serif); }
  .minor { display: block; margin: 2px 0 0; font-size: .8rem; font-weight: 400; color: var(--muted); }
  .mobile-details { display: none; }
  .info-time { display: block; font-variant-numeric: tabular-nums; }
  .enrollment { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 12px; }
  .row-status { padding: 3px 8px; border-radius: 999px; background: var(--paper-2); color: var(--muted); font-size: .78rem; font-weight: 700; line-height: 1.3; }
  .row-status[data-status="open"] { background: var(--open-bg); color: var(--open-ink); }
  .row-status[data-status="module"] { background: var(--module-bg); color: var(--module-ink); }
  .class-action { display: inline-flex; align-items: center; gap: 4px; min-height: 44px; color: var(--accent); font-size: .86rem; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
  .action-short { display: none; }
  .empty { padding: 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); }
  .empty p { margin: 0; }

  .schedule-week { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 21rem), 1fr)); align-items: start; gap: 14px; }
  .week-day { min-width: 0; border: 1px solid var(--line-strong); border-radius: 10px; overflow: hidden; background: var(--card); }
  .week-day h2 {
    margin: 0;
    padding: 10px 14px;
    border-bottom: 1px solid var(--line);
    background: var(--table-head);
    color: var(--ink);
    font: 600 1.18rem/1.25 var(--serif);
  }
  .week-day ul { margin: 0; padding: 0; list-style: none; }
  .week-day li { padding: 10px 14px 9px; }
  .week-day li + li { border-top: 1px solid var(--line); }
  .week-day li:nth-child(even) { background: color-mix(in srgb, var(--paper-2) 40%, var(--card)); }
  .week-class-heading { display: flex; align-items: baseline; flex-wrap: wrap; justify-content: space-between; gap: 2px 10px; }
  .week-time { font-size: .86rem; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .week-day .minor + .minor { margin-top: 7px; }
  .week-day .enrollment { margin-top: 5px; flex-direction: row; align-items: center; gap: 4px 10px; }

  @container schedule (width < 590px) {
    .schedule-selects { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .status-options { flex: 1 1 100%; }
  }

  @media (vertical-viewport-segments: 2) {
    .schedule-page { padding-top: 12px; }
    .schedule-title { margin-bottom: 12px; }
    .schedule-title h1 { font-size: clamp(32px, 5.1vw, 45px); }
    .filters { padding: 8px; gap: 6px; }
    .schedule-results-bar { margin-block: 6px; }
  }

  @media (max-width: 650px) {
    .header-inner { gap: 8px; }
    .header-tools { gap: 12px; }
    .schedule-title { margin-bottom: 14px; }
    .status-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .schedule-intro { max-width: 43ch; }
    .class-column { width: 41%; }
    .time-column { width: 27%; }
    .enrollment-column { width: 32%; }
    th, td { padding: 7px 6px; vertical-align: top; font-size: .82rem; line-height: 1.4; }
    thead th { font-size: .8rem; }
    .rhythm-name { font-size: .95rem; }
    .enrollment { flex-direction: column; align-items: start; gap: 0; }
    .row-status { padding-inline: 6px; font-size: .72rem; }
    .class-action { font-size: .8rem; }
    .action-label { display: none; }
    .action-short { display: inline; }
    .week-day .action-label { display: inline; }
    .week-day .action-short { display: none; }
    .desktop-details { display: none; }
    .mobile-details { display: block; }
    .mobile-details summary { min-height: 32px; padding-block: 6px; color: var(--accent); cursor: pointer; }
  }
</style>
