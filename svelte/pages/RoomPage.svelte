<script>
  import { onMount, untrack } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  import Icon from '../shared/Icon.svelte';
  import ClassroomWorkspace from '../shared/ClassroomWorkspace.svelte';
  import ClassroomAttendance from '../shared/ClassroomAttendance.svelte';
  import ClassroomRhythms from '../shared/ClassroomRhythms.svelte';
  import { classroomAttendanceView } from '../../src/utils/classroom-attendance-view.mjs';

  let { data } = $props();
  const page = untrack(() => data);
  const attendance = classroomAttendanceView(page.turma.total_aulas, page.attendanceSummary);
  let sessionAvailable = $state(Boolean(page.activeSession));
  const turmaId = Number(page.turma.id);
  const teacherUrl = `/turmas/${encodeURIComponent(page.evaluatorName)}`;
  const roomUrl = `${teacherUrl}/${turmaId}`;
  const tabs = [{ id: 'frequencia', label: 'Frequência' }, { id: 'ritmos', label: 'Ritmos' }];

  onMount(() => {
    if (!window.EventSource) return;
    const events = new EventSource('/events');
    events.onmessage = ({ data: raw }) => {
      try {
        const payload = JSON.parse(raw);
        if (Number(payload?.turmaId) !== turmaId) {
          if (payload?.event === 'session_ended') sessionAvailable = false;
          return;
        }
        if (payload.event === 'session_started') sessionAvailable = true;
        if (payload.event === 'session_closed') sessionAvailable = false;
      } catch (error) {
        console.warn('Não foi possível interpretar a atualização da sessão.', error);
      }
    };
    return () => events.close();
  });
</script>

<svelte:head><title>Sala da Turma | {page.turma.name}</title></svelte:head>

<main class="admin-shell classroom-page">
  <header class="admin-header classroom-header">
    <div class="classroom-heading">
      <img src="/assets/marca/fenix-app.png?v=2" alt="Fênix Dança" />
      <div>
        <h1>{page.turma.name}</h1>
        <p>{page.canManageAttendance ? 'Professor responsável' : `Responsável: ${page.turma.teacher_name || 'Não definido'}`}</p>
      </div>
    </div>
    <div class="classroom-header-actions">
      <ThemeSwitch />
      <a href={teacherUrl} class="ghost-link nav-action back ui-action fenix-back"><Icon name="arrowLeft" size={16} /> Voltar</a>
      <form action="/teacher/logout" method="POST">
        <input type="hidden" name="_csrf" value={page.csrfToken} />
        <button type="submit" class="ghost-link ui-action fenix-logout"><span>Sair</span></button>
      </form>
    </div>
  </header>

  {#if sessionAvailable}
    <aside class="room-session-banner" role="status">
      <strong>Avaliação disponível</strong>
      <a href={`${teacherUrl}?avaliar=${turmaId}`} class="ui-action"><Icon name="key" size={16} /> Entrar com PIN</a>
    </aside>
  {/if}

  <ClassroomWorkspace {tabs} {attendance} studentCount={page.candidates.length} message={page.message}
    canManage={page.canManageAttendance}>
    {#snippet children(active)}
      <section class="panel classroom-pane" hidden={active !== 'frequencia'}>
        <ClassroomAttendance candidates={page.candidates} {attendance} total={page.turma.total_aulas}
          action={page.canManageAttendance ? `${roomUrl}/aulas` : undefined} csrfToken={page.csrfToken} />
      </section>
      <section class="panel classroom-pane" hidden={active !== 'ritmos'}>
        <ClassroomRhythms existing={page.turma.ritmos_avaliados}
          action={page.canManageAttendance ? `${roomUrl}/ritmos` : undefined} csrfToken={page.csrfToken} />
      </section>
    {/snippet}
  </ClassroomWorkspace>
</main>

<style>
  .room-session-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 12px; color: var(--ink); background: var(--accent-light); }
  .room-session-banner a { color: var(--accent-hover); font-weight: 700; }
</style>
