<script>
  import { onMount } from 'svelte';
  import { acceptsEnrollment, publicSchedule, scheduleMonth, scheduleMonthFor, week } from '../../src/data/november-classes.mjs';
  import { mapsUrl, whatsappClassAction, whatsappClassUrl } from '../../src/data/site-contact.mjs';
  import { describeScheduleRhythms, matchesScheduleRhythm, scheduleLevelLabels, scheduleRhythmKey } from '../../src/utils/schedule-rhythms.mjs';
  import { scheduleLink, sharedScheduleFilters, updateScheduleQuery } from '../../src/utils/schedule-links.mjs';
  import Icon from '../shared/Icon.svelte';

  let { schoolSchedule } = $props();
  let now = $state(new Date());
  const initial = sharedScheduleFilters(new URLSearchParams(window.location.search));
  let selectedDay = $state(initial.dia);
  let selectedRhythm = $state(scheduleRhythmKey(initial.ritmo));
  let selectedLevel = $state(initial.nivel);
  const schedule = $derived(publicSchedule(now, schoolSchedule).map(item => ({ ...item, ...describeScheduleRhythms(item.rhythm) })));
  const classes = $derived(schedule.filter(item => acceptsEnrollment(item.status)));
  const availableDays = $derived(week.filter(day => schedule.some(item => item.day === day)));
  const rhythmOptions = $derived(
    [...new Map(schedule.flatMap(item => item.names.map(name => [scheduleRhythmKey(name), name])))].sort(
      ([, first], [, second]) => first.localeCompare(second, 'pt-BR'),
    ),
  );
  const availableLevels = $derived(Object.entries(scheduleLevelLabels).filter(
    ([key]) => schedule.some(item => item.entries.some(entry => entry.level === key)),
  ));
  const filters = $derived({
    dia: availableDays.includes(selectedDay) ? selectedDay : '',
    ritmo: rhythmOptions.find(([key]) => key === selectedRhythm)?.[1] ?? '',
    nivel: availableLevels.some(([key]) => key === selectedLevel) ? selectedLevel : '',
  });
  const gradeHref = $derived(scheduleLink('/horarios/', { status: 'todas', ...filters }));
  const filteredClasses = $derived(classes.filter(item =>
    (!filters.dia || item.day === filters.dia) &&
    matchesScheduleRhythm(item.entries, scheduleRhythmKey(filters.ritmo), filters.nivel),
  ));
  const selectedGroups = $derived(
    availableDays.map(day => ({ day, classes: filteredClasses.filter(item => item.day === day) }))
      .filter(group => group.classes.length),
  );

  function clearFilters() {
    selectedDay = '';
    selectedRhythm = '';
    selectedLevel = '';
  }

  onMount(() => {
    const update = () => { now = new Date(); };
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    function restoreFilters() {
      const next = sharedScheduleFilters(new URLSearchParams(location.search));
      selectedDay = next.dia;
      selectedRhythm = scheduleRhythmKey(next.ritmo);
      selectedLevel = next.nivel;
    }
    window.addEventListener('popstate', restoreFilters);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('popstate', restoreFilters);
    };
  });

  $effect(() => {
    const url = new URL(location.href);
    const next = filters;
    if (selectedDay !== next.dia) selectedDay = next.dia;
    const rhythmKey = scheduleRhythmKey(next.ritmo);
    if (selectedRhythm !== rhythmKey) selectedRhythm = rhythmKey;
    if (selectedLevel !== next.nivel) selectedLevel = next.nivel;
    updateScheduleQuery(url.searchParams, next);
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  });
</script>

<section class="section schedule-overview" id="horarios" aria-labelledby="horarios-titulo">
  <div class="schedule-highlights">
    <div class="schedule-heading section-heading">
      <p class="eyebrow">{schoolSchedule === undefined ? scheduleMonth : scheduleMonthFor(now)}</p>
      <h2 id="horarios-titulo">Turmas e <em>horários.</em></h2>
      <a class="text-link schedule-link" href={gradeHref}>Ver grade completa <Icon name="arrowRight" size={16} /></a>
    </div>

    {#if classes.length}
      <div class="agenda">
        <h3 class="fresh-title">Matrículas abertas</h3>
        <div class="agenda-filter" role="group" aria-label="Filtrar turmas">
          <label>
            Dia da semana
            <select bind:value={selectedDay}>
              <option value="">Todos os dias</option>
              {#each availableDays as day (day)}
                <option value={day}>{day}</option>
              {/each}
            </select>
          </label>
          <label>
            Ritmo
            <select bind:value={selectedRhythm}>
              <option value="">Todos os ritmos</option>
              {#each rhythmOptions as [key, name] (key)}
                <option value={key}>{name}</option>
              {/each}
            </select>
          </label>
          <label>
            Nível
            <select bind:value={selectedLevel}>
              <option value="">Todos os níveis</option>
              {#each availableLevels as [key, label] (key)}
                <option value={key}>{label}</option>
              {/each}
            </select>
          </label>
        </div>
        <div class="agenda-feedback">
          <p role="status">
            {filteredClasses.length === 1 ? '1 turma encontrada' : `${filteredClasses.length} turmas encontradas`}
          </p>
          <button type="button" class="clear-filters" aria-disabled={!selectedDay && !selectedRhythm && !selectedLevel} onclick={clearFilters}>Limpar filtros</button>
        </div>
        <div class="agenda-days">
          {#each selectedGroups as group (group.day)}
            <div class="agenda-day">
              <h4>{group.day}</h4>
              <ul class="schedule-options">
                {#each group.classes as item (item.id)}
                  {@const { level } = item}
                  <li>
                    <a href={whatsappClassUrl(item)} target="_blank" rel="noopener">
                      <span class="class-summary">
                        <strong>{item.rhythm}</strong>
                        <small>
                          <span>Turma {item.id}{level ? ' · ' + level : ''}</span>
                          {#if item.status === 'module'}<span class="module-label">Novo módulo</span>{/if}
                        </small>
                      </span>
                      <span class="class-time">{item.time.replaceAll(':00', 'h')}</span>
                      <Icon name="external" size={15} />
                      <span class="visually-hidden"> · {whatsappClassAction(item.status)} pelo WhatsApp</span>
                    </a>
                  </li>
                {/each}
              </ul>
            </div>
          {:else}
            <p class="schedule-note">Nenhuma turma com matrícula aberta para essa combinação. <a class="text-link" href={gradeHref}>Consultar essa busca na grade completa</a></p>
          {/each}
        </div>
      </div>
    {:else}
      <p class="schedule-note">Nenhuma turma ou módulo com matrícula aberta no momento.</p>
    {/if}
  </div>

  <div class="studio-info">
    <article>
      <h3>Quem ensina</h3>
      <p>Veja na grade a dupla de professores de cada turma.</p>
    </article>
    <article>
      <h3>Onde dançamos</h3>
      <address>Rua Rio Grande do Sul, 182 · Centro<br />Livraria Paim, 2º piso · Rio Branco, AC</address>
      <a class="text-link schedule-link" href={mapsUrl} target="_blank" rel="noopener">Como chegar <Icon name="external" size={15} /></a>
    </article>
  </div>
</section>

<style>
  .schedule-overview { padding-block: clamp(30px, 4vw, 58px); }
  /* Mantem o texto visivel como nome acessivel do link (WCAG 2.5.3). */
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .schedule-highlights { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .schedule-heading { display: block; margin: 0; }
  .schedule-heading > .eyebrow { margin: 0; color: var(--accent); font-size: 10px; line-height: 1.65; }
  .schedule-heading h2 { margin: 8px 0 3px; }
  .schedule-link { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
  .agenda {
    container: home-schedule / inline-size;
    min-width: 0;
    padding: clamp(14px, 2.5vw, 26px);
    border: 1px solid var(--surface-edge);
    border-radius: 12px;
    background: linear-gradient(145deg, var(--surface-top), var(--card) 65%);
    box-shadow: var(--surface-shadow);
  }
  .agenda-filter { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .agenda-filter label { display: grid; min-width: 0; gap: 5px; color: var(--ink); font-size: .83rem; font-weight: 700; }
  .agenda-filter select {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 6px 10px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
    font-weight: 500;
    cursor: pointer;
  }
  .agenda-filter select:hover { border-color: var(--accent); }
  .agenda-feedback { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 12px; margin: 2px 0 8px; }
  .agenda-feedback p { margin: 0; color: var(--muted); font-size: .85rem; font-variant-numeric: tabular-nums; }
  .clear-filters {
    min-height: 44px;
    padding: 0 2px;
    border: 0;
    background: transparent;
    color: var(--accent);
    font: 700 .83rem var(--sans);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .clear-filters[aria-disabled="true"] { color: var(--muted); cursor: default; text-decoration: none; }
  .clear-filters:focus-visible, .agenda-filter select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .fresh-title { margin: 0 0 14px; font: 600 clamp(20px, 2vw, 25px)/1.25 var(--serif); }
  .schedule-note { margin: 0; color: var(--muted); }
  .agenda-days { columns: 2; column-gap: clamp(20px, 3vw, 38px); }
  .agenda-days:has(> .agenda-day:only-child) { columns: 1; }
  .agenda-day { break-inside: avoid; padding-bottom: 13px; }
  .agenda-day h4 {
    display: flex; align-items: center; gap: 10px;
    margin: 0; color: var(--ink); font: 700 .88rem/1.35 var(--sans);
  }
  .agenda-day h4::after { content: ""; flex: 1; height: 1px; background: var(--line-strong); }
  .schedule-options { margin: 2px 0 0; padding: 0; list-style: none; }
  .schedule-options li { border-bottom: 1px solid var(--line); }
  .schedule-options a {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 5px 5px 5px 3px;
    border-radius: 5px 5px 0 0;
    line-height: 1.3;
  }
  .schedule-options a:hover, .schedule-options a:focus-visible { background: var(--card); }
  .class-summary strong { display: block; font-size: .95rem; overflow-wrap: anywhere; }
  .class-summary small { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 7px; margin-top: 2px; color: var(--muted); }
  .module-label { padding: 2px 7px; border-radius: 999px; background: color-mix(in srgb, var(--accent) 15%, var(--card)); color: var(--accent); font-size: .71rem; font-weight: 700; }
  .class-time { font-size: .85rem; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .schedule-options a :global(.ui-icon) { color: var(--accent); }
  .studio-info { margin-top: 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px 24px; }
  .studio-info article { padding-top: 10px; border-top: 1px solid var(--line); }
  .studio-info h3 { margin: 0 0 4px; font: 500 1.15rem/1.25 var(--serif); }
  .studio-info p, .studio-info address { margin: 0; color: var(--muted); font-size: .88rem; font-style: normal; }
  @media (min-width: 980px) {
    .schedule-highlights { grid-template-columns: minmax(210px, 1fr) minmax(0, 2.6fr); align-items: start; gap: clamp(24px, 4vw, 60px); }
    .schedule-heading h2 { max-width: 10ch; }
  }
  @container home-schedule (width < 510px) {
    .agenda-days { columns: 1; }
    .agenda-day { padding-bottom: 13px; }
    .schedule-options { display: grid; gap: 4px; }
    .schedule-options li { border: 0; }
    .schedule-options a { border: 1px solid var(--line); border-radius: 8px; background: var(--card); padding-inline: 9px; }
    .schedule-options a:hover, .schedule-options a:focus-visible { border-color: var(--accent); }
  }
  @container home-schedule (width < 420px) {
    .agenda-filter { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .agenda-filter label:first-child { grid-column: 1 / -1; }
  }
  @container home-schedule (width < 290px) {
    .agenda-filter { grid-template-columns: minmax(0, 1fr); }
  }
</style>
