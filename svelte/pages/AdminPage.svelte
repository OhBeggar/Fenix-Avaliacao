<script>
  import { onMount, tick, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fly } from 'svelte/transition';
  import AdminHeader from './AdminHeader.svelte';
  import AdminAudition from './AdminAudition.svelte';
  import AuditionStatus from './AuditionStatus.svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  import CommandPalette, { normalizeAdminSearch as normalize } from './CommandPalette.svelte';
  import OverviewMetrics from './OverviewMetrics.svelte';
  import Icon from '../shared/Icon.svelte';
  import { facultyAccess } from './faculty-access.mjs';
  import FacultyManager from './FacultyManager.svelte';
  import AdminEvents from './AdminEvents.svelte';
  import AdminGallery from './AdminGallery.svelte';
  import AdminSchedule from './AdminSchedule.svelte';
  import AdminRecruitment from './AdminRecruitment.svelte';
  import ClassRosterDialog from './ClassRosterDialog.svelte';
  import { mountBulkCandidates } from '../../static/admin-bulk-candidates.mjs';

  let { data } = $props();
  const page = untrack(() => data);
  let tab = $state('dashboard');
  let query = $state('');
  let compactSidebar = $state(false);
  let dualPane = $state(false);
  let collapsed = $state(false);
  const sidebarPreference = 'avali.admin.sidebarCollapsed';
  const collapsedSidebar = $derived(collapsed && !dualPane && !compactSidebar);
  let sidebarTip = $state(null);
  let sidebarPreview = $state(false);
  let sessionSync = $state('ready');
  let sidebarConnection = $state('loading');
  let refreshSessionStatus;
  let navigation = $state();
  let pointerOutsideNavigation = false;
  let palette;
  let eventStudio = $state();
  let mainHeading;
  let rosterDialog = $state();
  let classCreateDialog = $state();
  let classCreateTrigger = $state();
  let studentCreateInput = $state();
  let facultyManager = $state();
  let bioOpen = $state(false);
  let bioMode = $state('manage');
  let bioDevices = $state([]);
  let bioMax = $state(5);
  let bioBusy = $state(false);
  let bioTitle = $state('Biometria deste aparelho');
  let bioText = $state('');
  let webauthnCounts = $state({ ...(page.webauthnCounts || {}) });
  let teachers = $state(page.teachers || []);
  let turmas = $state(page.turmas || []);
  let activeSessions = $state(page.activeSessions || []);
  let candidates = $state(page.allCandidates || []);
  let showUnassigned = $state(false);
  let deletingStudent = $state(null);
  let studentFeedback = $state('');
  const history = page.history || [];
  let activeCount = $state(page.activeStatus?.activeCount || 0);
  const tabs = [
    { id: 'dashboard', label: 'Visão geral', title: 'Painel Geral', icon: 'home' },
    { id: 'audicao', label: 'Audição', title: 'Audição', icon: 'audition' },
    { id: 'eventos', label: 'Eventos', title: 'Eventos', icon: 'calendar' },
    { id: 'galerias', label: 'Galerias', title: 'Galerias', icon: 'camera', keywords: 'Imagens fotos álbuns vídeos YouTube' },
    { id: 'grade', label: 'Grade pública', title: 'Grade pública', icon: 'timetable', keywords: 'Horários' },
    { id: 'bolsistas', label: 'Bolsistas', title: 'Bolsistas', icon: 'graduation', keywords: 'Bolsas Seleção' },
    { id: 'alunos', label: 'Alunos', title: 'Alunos', icon: 'users' },
    { id: 'professores', label: 'Professores', title: 'Professores', icon: 'teacher' },
    { id: 'turmas', label: 'Turmas', title: 'Turmas', icon: 'rooms' },
    { id: 'historico', label: 'Histórico', title: 'Histórico', icon: 'file' },
  ];
  const validTab = (value) => tabs.some(({ id }) => id === value) ? value : 'dashboard';
  const currentTab = $derived(tabs.find(({ id }) => id === tab) || tabs[0]);
  const showsFilter = $derived(['alunos', 'turmas'].includes(tab));
  const selectedTab = (value, focus = false) => {
    hideSidebarTip();
    const next = validTab(value);
    const changed = tab !== next;
    if (changed && tab === 'eventos' && eventStudio?.canLeave() === false) return false;
    if (changed) query = '';
    tab = next;
    if (window.location.hash !== `#${next}`) window.location.hash = next;
    if (navigation?.open) navigation.close();
    if (changed) window.scrollTo(0, 0);
    if (focus) tick().then(() => mainHeading?.focus({ preventScroll: true }));
    return true;
  };

  function toggleNavigation() {
    if (compactSidebar) navigation?.showModal();
    else {
      hideSidebarTip();
      sidebarPreview = false;
      collapsed = !collapsed;
      try { localStorage.setItem(sidebarPreference, String(collapsed)); } catch {}
    }
  }

  function previewSidebar(event) {
    if (event.pointerType !== 'mouse' || !collapsedSidebar) return;
    hideSidebarTip();
    sidebarPreview = true;
  }

  function showSidebarTip(event) {
    if (!collapsedSidebar || sidebarPreview || !event.currentTarget.matches(':focus-visible')) return;
    positionSidebarTip(event.currentTarget);
  }

  function positionSidebarTip(anchor) {
    const rect = anchor.getBoundingClientRect();
    sidebarTip = { anchor, text: anchor.dataset.sidebarTip ?? anchor.getAttribute('aria-label'), x: rect.right, y: rect.top + rect.height / 2 };
  }

  function scrollSidebarTip() {
    const anchor = sidebarTip?.anchor;
    if (anchor?.matches(':focus-visible')) positionSidebarTip(anchor);
    else hideSidebarTip();
  }

  function hideSidebarTip() {
    sidebarTip = null;
  }

  function adaptiveScrollbar(node, showOverflowCue = false) {
    const listeners = new AbortController();
    const listenerOptions = { passive: true, signal: listeners.signal };
    let hideTimer;
    let observer;

    function updateOverflowCue() {
      node.toggleAttribute('data-scroll-more', node.scrollHeight - node.clientHeight - node.scrollTop > 1);
    }

    function keepVisible() {
      if (node.scrollHeight <= node.clientHeight) return;
      node.classList.add('is-scrolling');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => node.classList.remove('is-scrolling'), 800);
    }

    node.addEventListener('scroll', () => {
      keepVisible();
      if (showOverflowCue) updateOverflowCue();
    }, listenerOptions);
    node.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' || event.pointerType === 'pen') keepVisible();
    }, listenerOptions);
    node.addEventListener('focusout', (event) => {
      if (!node.contains(event.relatedTarget)) keepVisible();
    }, listenerOptions);

    if (showOverflowCue) {
      observer = new ResizeObserver(updateOverflowCue);
      observer.observe(node);
      if (node.firstElementChild) observer.observe(node.firstElementChild);
    }

    return {
      destroy() {
        listeners.abort();
        observer?.disconnect();
        clearTimeout(hideTimer);
      },
    };
  }

  async function openCreation(module) {
    if (!selectedTab(module)) return;
    await tick();
    if (module === 'professores') facultyManager?.openCreate();
    if (module === 'alunos') studentCreateInput?.focus();
    if (module === 'turmas') classCreateDialog?.showModal();
  }

  function selectCommand(id, filter) {
    if (selectedTab(id, true)) {
      query = filter || '';
      if (id === 'alunos' && filter) showUnassigned = true;
    }
  }
  const searchTerm = $derived(normalize(query));
  const matching = (value) => normalize(value).includes(searchTerm);
  const classIds = $derived(new Set(turmas.map(turma => Number(turma.id))));
  const hasClass = candidate => candidate.turma_id != null && classIds.has(Number(candidate.turma_id));
  const unassigned = $derived(candidates.filter(candidate => !hasClass(candidate)));
  const matchingUnassigned = $derived(unassigned.filter(candidate => matching(`${candidate.name} ${candidate.status || ''}`)));

  async function deleteUnassigned(candidate) {
    if (deletingStudent !== null || !window.confirm(`Excluir permanentemente o cadastro de “${candidate.name}” e suas notas em aberto? O histórico oficial será preservado.`)) return;
    deletingStudent = candidate.id;
    studentFeedback = '';
    try {
      const response = await fetch('/admin/candidate/unassigned/delete', {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-Token': page.csrfToken },
        body: JSON.stringify({ candidateId: candidate.id }),
      });
      if (response.redirected) throw new Error('Sua sessão expirou. Entre novamente na Secretaria.');
      const result = await response.json();
      if (!response.ok || !result.deleted) throw new Error(result.error || 'Não foi possível excluir o aluno.');
      candidates = candidates.filter(student => student.id !== candidate.id);
      studentFeedback = `Cadastro de ${candidate.name} excluído.`;
    } catch (error) {
      studentFeedback = error instanceof SyntaxError ? 'Não foi possível confirmar a exclusão. Atualize a página.' : error.message;
    } finally {
      deletingStudent = null;
    }
  }
  const activeTeachers = $derived(teachers.filter(teacher => facultyAccess(teacher) === 'enabled'));
  const filteredTurmas = $derived(turmas.filter((turma) => matching(`${turma.name} ${turma.teacher_name}`)
    || tab === 'alunos' && candidates.some((candidate) => Number(candidate.turma_id) === Number(turma.id) && matching(`${candidate.name} ${candidate.status}`))));
  const commands = $derived([
    ...tabs.map(({ id, label, title, icon, keywords }) => ({ id, label, icon, group: 'Módulo', keywords: `${title} ${keywords ?? ''}`, tab: id })),
    ...turmas.map(turma => ({ id: `turma-${turma.id}`, label: turma.name, group: 'Turma', keywords: turma.teacher_name, href: `/admin/turma/${turma.id}` })),
    ...teachers.map(teacher => ({ id: `teacher-${teacher.id}`, label: teacher.name, group: 'Professor', keywords: teacher.email, tab: 'professores', filter: teacher.name })),
    ...candidates.map(candidate => ({ id: `candidate-${candidate.id}`, label: candidate.name, group: 'Aluno', detail: hasClass(candidate) ? candidate.status : `${candidate.status || 'Aluno'} · Sem turma`, keywords: candidate.status, ...(hasClass(candidate) ? { href: `/admin/turma/${candidate.turma_id}` } : { tab: 'alunos', filter: candidate.name }) })),
  ]);
  const latestSession = $derived(activeSessions[0] || null);
  const sessionLabel = $derived(sessionSync === 'error' ? 'Status da audição indisponível' : sessionSync === 'loading' ? 'Atualizando sessões' : latestSession ? 'Audição ao vivo' : 'Sem sessão ativa');
  const countInTurma = (turmaId) => candidates.filter((candidate) => Number(candidate.turma_id) === Number(turmaId)).length;

  function rememberTab() {
    try { sessionStorage.setItem('admin.activeTab', tab); } catch {}
  }
  function confirmForm(event, message) {
    if (!window.confirm(message)) event.preventDefault();
    else rememberTab();
  }
  function updateBulkCandidates(result) {
    candidates = [
      ...candidates.filter(candidate => Number(candidate.turma_id) !== result.turmaId),
      ...result.candidates,
    ];
  }
  async function refreshFaculty() {
    const response = await fetch('/admin/faculty', { headers: { Accept: 'application/json' } });
    if (response.redirected) throw new Error('Sua sessão expirou. Entre novamente na Secretaria.');
    if (response.status === 404) throw new Error('O servidor local precisa ser atualizado para carregar os dados da equipe.');
    if (!response.ok) throw new Error('Não foi possível atualizar a equipe.');
    const result = await response.json();
    if (!Array.isArray(result.teachers) || !result.credentialCounts) throw new Error('O servidor retornou dados incompletos da equipe.');
    teachers = result.teachers;
    webauthnCounts = result.credentialCounts;
  }
  function showBio(mode) {
    bioMode = mode;
    if (mode === 'prompt') {
      bioTitle = 'Entrar mais rápido?';
      bioText = 'Da próxima vez você poderá entrar no painel com a digital ou o rosto, sem digitar a senha.';
    } else {
      bioTitle = 'Biometria do admin';
      bioText = window.AvaliWebAuthn?.admin?.hasDevice() ? 'Ativa neste aparelho. Na tela de login do painel você pode entrar com a digital ou o rosto.' : 'Ative neste aparelho para entrar no painel sem digitar a senha.';
    }
    bioOpen = true;
  }
  async function refreshBio() {
    const api = window.AvaliWebAuthn?.admin;
    if (!api) return false;
    try {
      const result = await api.listDevices();
      bioDevices = result.credentials || [];
      bioMax = result.max || bioMax;
      return true;
    } catch { return false; }
  }
  async function activateBio() {
    const api = window.AvaliWebAuthn?.admin;
    if (!api || bioBusy) return;
    bioBusy = true;
    try {
      bioDevices = await api.register(page.csrfToken, undefined);
      bioOpen = false;
      window.showToast?.('Biometria ativada neste aparelho.', 'success');
    } catch (error) {
      if (error?.name === 'InvalidStateError') {
        window.showToast?.('Este aparelho já possui uma chave biométrica.', 'success');
        await refreshBio();
        bioOpen = false;
      } else window.showToast?.(api.friendlyError(error), 'error');
    } finally { bioBusy = false; }
  }
  async function removeBio(device) {
    const api = window.AvaliWebAuthn?.admin;
    if (!api || !window.confirm(`Remover a chave “${device.label}”?`)) return;
    bioBusy = true;
    try {
      bioDevices = await api.removeDevice(device.id, page.csrfToken);
      if (!bioDevices.length) api.forget();
      window.showToast?.('Chave removida.', 'success');
    } catch (error) { window.showToast?.(api.friendlyError(error), 'error'); }
    finally { bioBusy = false; }
  }

  onMount(() => {
    if (page.message?.type === 'success') window.showToast?.(page.message.text, 'success');
    try { collapsed = localStorage.getItem(sidebarPreference) === 'true'; } catch {}
    const viewport = window.matchMedia('(max-width: 1100px)');
    const segments = window.matchMedia('(horizontal-viewport-segments: 2)');
    const syncSidebar = () => {
      hideSidebarTip();
      sidebarPreview = false;
      dualPane = segments.matches;
      compactSidebar = viewport.matches && !dualPane;
      if (!compactSidebar && navigation?.open) navigation.close();
    };
    syncSidebar();
    viewport.addEventListener('change', syncSidebar);
    segments.addEventListener('change', syncSidebar);
    try {
      const remembered = sessionStorage.getItem('admin.activeTab');
      const requested = window.location.hash.slice(1);
      tab = validTab(requested || remembered);
      sessionStorage.removeItem('admin.activeTab');
    } catch { tab = validTab(window.location.hash.slice(1)); }
    const hashChange = () => {
      const next = validTab(window.location.hash.slice(1));
      if (next !== tab) {
        if (tab === 'eventos' && eventStudio?.canLeave() === false) {
          window.history.replaceState(window.history.state, '', '#eventos');
          return;
        }
        tab = next;
        query = '';
        window.scrollTo(0, 0);
      }
      if (navigation?.open) navigation.close();
    };
    const searchShortcut = (event) => {
      if (event.key === 'Escape') {
        hideSidebarTip();
        sidebarPreview = false;
      }
      if (event.key.toLowerCase() !== 'k' || (!event.ctrlKey && !event.metaKey) || event.altKey
        || event.shiftKey || event.isComposing || document.querySelector('dialog[open]') || bioOpen) return;
      event.preventDefault();
      hideSidebarTip();
      palette?.open();
    };
    const webauthn = page.webauthn || {};
    const api = window.AvaliWebAuthn;
    if (webauthn.enabled && api?.admin && api.isUsableHere(webauthn.rpID)) {
      refreshBio().then((loaded) => {
        if (!loaded) return;
        try {
          const justLoggedIn = sessionStorage.getItem('avaliAdminJustLoggedIn') === '1';
          sessionStorage.removeItem('avaliAdminJustLoggedIn');
          if (justLoggedIn && !api.admin.hasDevice() && api.admin.shouldAsk() && bioDevices.length < bioMax) showBio('prompt');
        } catch {}
      });
    }
    const stream = window.EventSource ? new EventSource('/events') : null;
    const refresh = new AbortController();
    let requested = false;
    let refreshing = false;
    let expiryTimer;
    const streamStatus = () => navigator.onLine && stream?.readyState === EventSource.CONNECTING ? 'reconnecting' : 'offline';
    function scheduleExpiry(serverNow) {
      clearTimeout(expiryTimer);
      const expiries = activeSessions.map(session => Date.parse(session.expires_at)).filter(Number.isFinite);
      if (expiries.length && Number.isFinite(serverNow)) {
        expiryTimer = setTimeout(refreshSessions, Math.max(0, Math.min(...expiries) - serverNow) + 500);
      }
    }
    async function refreshSessions() {
      requested = true;
      if (refreshing) return;
      refreshing = true;
      sessionSync = 'loading';
      try {
        while (requested && !refresh.signal.aborted) {
          requested = false;
          const response = await fetch('/admin/session-status', { headers: { Accept: 'application/json' }, signal: refresh.signal });
          if (!response.ok || response.redirected) {
            sessionSync = 'error';
            sidebarConnection = 'offline';
            return;
          }
          const status = await response.json();
          activeSessions = status.sessions;
          activeCount = status.activeCount;
          sessionSync = 'ready';
          sidebarConnection = !stream || stream.readyState === EventSource.OPEN ? 'ready' : streamStatus();
          scheduleExpiry(status.now);
        }
      } catch {
        if (!refresh.signal.aborted) {
          sessionSync = 'error';
          sidebarConnection = streamStatus();
        }
      }
      finally { refreshing = false; }
    }
    refreshSessionStatus = refreshSessions;
    if (stream) stream.onerror = () => {
      sessionSync = 'error';
      sidebarConnection = streamStatus();
    };
    else refreshSessions();
    if (stream) stream.onmessage = ({ data }) => {
      try {
        const { event } = JSON.parse(data);
        if (['connected', 'session_started', 'session_closed', 'session_ended'].includes(event)) refreshSessions();
      } catch { /* Ignora mensagens que não representam mudanças de sessão. */ }
    };
    window.addEventListener('hashchange', hashChange);
    window.addEventListener('scroll', scrollSidebarTip, { capture: true, passive: true });
    window.addEventListener('resize', hideSidebarTip);
    document.addEventListener('keydown', searchShortcut);
    return () => {
      viewport.removeEventListener('change', syncSidebar);
      window.removeEventListener('hashchange', hashChange);
      window.removeEventListener('scroll', scrollSidebarTip, true);
      window.removeEventListener('resize', hideSidebarTip);
      segments.removeEventListener('change', syncSidebar);
      document.removeEventListener('keydown', searchShortcut);
      stream?.close();
      refresh.abort();
      clearTimeout(expiryTimer);
    };
  });
</script>

<svelte:head><title>Administração | Fênix Dança</title></svelte:head>

{#snippet metrics()}
  <OverviewMetrics turmas={turmas.length} alunos={candidates.length} professores={teachers.length} sessoes={activeSessions.length} select={selectedTab} />
{/snippet}

{#snippet sidebar()}
  <header class="sidebar-heading">
    <a href="#dashboard" class="brand-lockup control-brand" aria-label="Avali · Secretaria" onclick={(event) => { event.preventDefault(); selectedTab('dashboard', true); }}>
      <img src="/assets/marca/fenix-app.png?v=2" alt="" />
      <span class="control-brand-text"><strong>avali<span>.</span></strong><small>Secretaria</small></span>
    </a>
    {#if compactSidebar}<button type="button" class="control-icon" aria-label="Fechar menu" onclick={() => navigation.close()}><Icon name="close" /></button>{/if}
  </header>
  <div class="sidebar-navigation-frame">
    <div class="sidebar-navigation" data-scroll-visibility="adaptive" use:adaptiveScrollbar={true}>
      <div class="sidebar-navigation-content">
        {#if dualPane && tab === 'dashboard'}{@render metrics()}{/if}
        <nav class="sidebar-nav" aria-label="Seções da secretaria" style:--sidebar-module-count={tabs.length}>
          {#each tabs as { id, label, icon } (id)}
            <a href={`#${id}`} class:is-active={tab === id} aria-current={tab === id ? 'page' : undefined} aria-label={label}
              onfocus={showSidebarTip} onblur={hideSidebarTip}  onclick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              selectedTab(id, true);
            }}><span class="nav-ico"><Icon name={icon} /></span><span class="control-nav-label">{label}</span></a>
          {/each}
        </nav>
      </div>
    </div>
  </div>
  <footer class="sidebar-footer">
    <div class="sidebar-tools" role="group" aria-label="Preferências e acesso">
    <ThemeSwitch sidebar onfocus={showSidebarTip} onblur={hideSidebarTip}
       />
    {#if page.webauthn?.enabled}<button type="button" class="sidebar-tool sidebar-bio-link ui-action" aria-label="Biometria deste aparelho"
      onfocus={showSidebarTip} onblur={hideSidebarTip}
      onclick={async () => { hideSidebarTip(); if (navigation?.open) navigation.close(); await refreshBio(); showBio('manage'); }}><Icon name="fingerprint" /><span class="control-nav-label">Biometria deste aparelho</span></button>{/if}
    <a href="/" class="sidebar-tool" aria-label="Site institucional" onfocus={showSidebarTip} onblur={hideSidebarTip}
      >
      <Icon name="home" /><span class="control-nav-label">Site institucional</span>
    </a>
    </div>
    <AuditionStatus connection={sidebarConnection} count={activeSessions.length} compact={collapsedSidebar}
      onfocus={showSidebarTip} onblur={hideSidebarTip}  />
  </footer>
{/snippet}

<div class="admin-app admin-svelte admin-control" class:is-collapsed={collapsedSidebar}
  class:is-previewing={collapsedSidebar && sidebarPreview} class:is-dual-pane={dualPane}>
  {#if compactSidebar}
    <dialog id="admin-sidebar" class="admin-sidebar control-drawer" aria-label="Navegação administrativa" bind:this={navigation}
      data-scroll-visibility="adaptive" use:adaptiveScrollbar
      onpointerdown={(event) => { pointerOutsideNavigation = event.target === navigation; }}
      onclick={(event) => { if (pointerOutsideNavigation && event.target === navigation) navigation.close(); }}>
      {@render sidebar()}
    </dialog>
  {:else}
    <aside id="admin-sidebar" class="admin-sidebar" aria-label="Navegação administrativa"
      data-scroll-visibility="adaptive" use:adaptiveScrollbar
      onpointerenter={previewSidebar} onpointerleave={() => (sidebarPreview = false)}>{@render sidebar()}</aside>
  {/if}
  {#if sidebarTip && collapsedSidebar}
    <div class="control-sidebar-tip" aria-hidden="true" style:left={`${sidebarTip.x}px`} style:top={`${sidebarTip.y}px`}><span>{sidebarTip.text}</span></div>
  {/if}
  <CommandPalette bind:this={palette} {commands} select={selectCommand} />
  <main class="admin-main">
    <AdminHeader compact={compactSidebar} rail={dualPane} {collapsed} preview={sidebarPreview} moduleLabel={currentTab.label} openNavigation={toggleNavigation}
      openSearch={(trigger) => { hideSidebarTip(); palette?.open(trigger); }} csrfToken={page.csrfToken} {rememberTab} />
    <div class="control-page-heading">
      <h1 tabindex="-1" bind:this={mainHeading}>{currentTab.title}</h1>
      {#if showsFilter}
        <label class="global-search control-module-filter"><Icon name="search" /><input type="search" aria-label="Filtrar neste módulo" bind:value={query} placeholder="Filtrar neste módulo…" /></label>
      {/if}
    </div>

    {#if page.adminAuthMode === 'emergency'}<div class="admin-emergency-banner" role="status">Sessão de emergência · expira em até 6 h ou ao sair {#if page.adminEmergencyUntil}<span>Até {new Date(page.adminEmergencyUntil).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>{/if}</div>{/if}
    {#if page.message && page.message.type !== 'success'}<div class="admin-alert" role="alert">{page.message.text}</div>{/if}
    {#if sessionSync === 'error' && tab === 'dashboard'}
      <div class="control-sync-error" role="status">
        <span>O status da audição pode estar desatualizado.</span>
        <button type="button" class="ghost-link" onclick={() => refreshSessionStatus?.()}>Atualizar sessões</button>
      </div>
    {/if}

    {#key tab}
    <div class="admin-view" in:fly={{ y: 5, duration: prefersReducedMotion.current ? 0 : 140 }}>
    {#if tab === 'dashboard'}
      {#if !dualPane}{@render metrics()}{/if}
      <div class="dashboard-workspace">
        <section class="panel dashboard-panel audition-overview" aria-labelledby="dashboard-audition">
          <div class="dashboard-panel-heading">
            <div><p class="eyebrow">Sessões</p><h2 id="dashboard-audition">Audição</h2></div>
            <span class="audition-status" class:is-live={Boolean(latestSession) && sessionSync === 'ready'}>{latestSession && sessionSync === 'ready' ? 'Em andamento' : sessionLabel}</span>
          </div>
          {#if activeSessions.length}
            <p>{activeCount === 1 ? '1 avaliador online.' : `${activeCount} avaliadores online.`}</p>
            <ul class="dashboard-sessions">
              {#each activeSessions as session (session.turma_id)}
                <li><a href={`/results?turmaId=${session.turma_id}`}><strong>{session.turma_name}</strong><span class="ui-action">Painel ao vivo <Icon name="arrowRight" size={15} /></span></a></li>
              {/each}
            </ul>
          {:else}
            <p>Gere um PIN quando a turma estiver pronta para começar a avaliação.</p>
          {/if}
          <button type="button" class="btn-primary ui-action" onclick={() => selectedTab('audicao')}><Icon name="key" /> {activeSessions.length ? 'Gerenciar sessões' : 'Configurar audição'}</button>
        </section>
        <section class="panel dashboard-panel" aria-labelledby="dashboard-shortcuts">
          <p class="eyebrow">Cadastros e arquivo</p><h2 id="dashboard-shortcuts">Atalhos</h2>
          <div class="dashboard-shortcuts">
            {#each [['turmas','Nova turma'],['professores','Novo professor'],['alunos','Novo aluno']] as [id,label] (id)}
              <button type="button" class="ghost-link ui-action" onclick={() => openCreation(id)}><Icon name="add" size={16} /> {label}</button>
            {/each}
            <a href="/results/history" class="ghost-link ui-action"><Icon name="file" size={16} /> Histórico oficial</a>
          </div>
        </section>
      </div>
    {:else if tab === 'audicao'}
      <AdminAudition sessions={activeSessions} {turmas} sync={sessionSync} csrfToken={page.csrfToken} refresh={() => refreshSessionStatus?.()} />
    {:else if tab === 'eventos'}
      <AdminEvents bind:this={eventStudio} csrfToken={page.csrfToken} />
    {:else if tab === 'galerias'}
      <AdminGallery csrfToken={page.csrfToken} />
    {:else if tab === 'grade'}
      <AdminSchedule csrfToken={page.csrfToken} />
    {:else if tab === 'bolsistas'}
      <AdminRecruitment csrfToken={page.csrfToken} {turmas} />
    {:else if tab === 'alunos'}
      <section class="panel admin-module"><div class="section-heading"><div><p class="eyebrow">Alunos</p><h2>Gerenciar alunos por turma</h2><p class="panel-copy">{candidates.length} aluno(s) no cadastro da Secretaria.</p></div></div>
        <details class="form-card unassigned-students" bind:open={showUnassigned}>
          <summary>Sem turma ({unassigned.length})</summary>
          {#if matchingUnassigned.length}
            <ul aria-label="Alunos sem turma">
              {#each matchingUnassigned as student (student.id)}
                <li><span>{student.name}</span><button type="button" class="danger ghost-danger" aria-label={`Excluir aluno: ${student.name}`} disabled={deletingStudent !== null} onclick={() => deleteUnassigned(student)}>Excluir aluno</button></li>
              {/each}
            </ul>
          {:else}
            <p>{unassigned.length ? 'Nenhum aluno sem turma corresponde à busca.' : 'Nenhum aluno sem turma.'}</p>
          {/if}
          <p role="status">{studentFeedback}</p>
        </details>
        <form action="/admin/candidate/add" method="POST" class="candidate-form form-card" onsubmit={rememberTab}><input type="hidden" name="_csrf" value={page.csrfToken} /><label>Nome completo<input name="name" required maxlength="120" placeholder="Nome do aluno" bind:this={studentCreateInput} /></label><label>Gênero<select name="gender" required><option value="male">Cavalheiro</option><option value="female">Dama</option></select></label><label>Status inicial<input name="status" value="Bolsista" /></label><label>Turma<select name="turmaId" required><option value="">Selecione uma turma…</option>{#each turmas as turma (turma.id)}<option value={turma.id}>{turma.name}</option>{/each}</select></label><button type="submit" class="ui-action"><Icon name="add" size={16} /> Adicionar aluno</button></form>
        <form action="/admin/candidate/bulk/preview" method="POST" class="form-card bulk-candidates" use:mountBulkCandidates={updateBulkCandidates}>
          <h3>Cadastro em lote</h3>
          <input type="hidden" name="_csrf" value={page.csrfToken} />
          <fieldset>
            <label>Turma<select name="turmaId" required><option value="">Selecione uma turma…</option>{#each turmas as turma (turma.id)}<option value={turma.id}>{turma.name}</option>{/each}</select></label>
            <label>Gênero padrão<select name="gender"><option value="female">Dama</option><option value="male">Cavalheiro</option></select></label>
            <label>Status<select name="status"><option>Bolsista</option><option>Auxiliar</option></select></label>
            <label>Lista de nomes<textarea name="names" rows="7" required aria-describedby="bulk-name-hint" placeholder="Maria Silva&#10;M João Santos&#10;F Ana Costa"></textarea></label>
            <p class="panel-copy bulk-name-hint" id="bulk-name-hint">Um nome por linha. Use M ou F antes do nome para indicar Cavalheiro ou Dama.</p>
            <button type="submit">Revisar lista</button>
          </fieldset>
          <p class="bulk-feedback" role="status"></p>
          <section class="bulk-preview" data-bulk-preview hidden aria-labelledby="bulk-preview-heading">
            <h4 id="bulk-preview-heading" tabindex="-1">Prévia do cadastro</h4>
            <p data-bulk-summary></p>
            <ul aria-label="Nomes na prévia"></ul>
            <button type="submit">Confirmar cadastro</button>
          </section>
        </form>
        {#if filteredTurmas.length}<div class="turmas-grid searchable-group">{#each filteredTurmas as turma (turma.id)}<article class="turma-card"><div class="card-topline"><span>Turma</span><strong>{countInTurma(turma.id)} aluno(s)</strong></div><h3>{turma.name}</h3><p>Responsável: {turma.teacher_name || 'Não definido'}</p><a class="ghost-link" href={`/admin/turma/${turma.id}`}>Abrir lista de alunos</a></article>{/each}</div>{:else}<div class="empty-state">Nenhuma turma corresponde à busca.</div>{/if}
      </section>
    {:else if tab === 'professores'}
      <FacultyManager bind:this={facultyManager} {teachers} {turmas} credentialCounts={webauthnCounts} csrf={page.csrfToken} bind:query onRefresh={refreshFaculty} />
    {:else if tab === 'turmas'}
      <section class="panel admin-module">
        <div class="section-heading">
          <div><h2>Gerenciar turmas</h2><p class="panel-copy">{turmas.length} {turmas.length === 1 ? 'turma cadastrada' : 'turmas cadastradas'}.</p></div>
          <button type="button" class="ui-action" aria-haspopup="dialog" bind:this={classCreateTrigger} onclick={() => classCreateDialog?.showModal()}><Icon name="add" size={16} /> Nova turma</button>
        </div>
        <dialog class="control-dialog class-create-dialog" bind:this={classCreateDialog} aria-labelledby="class-create-title" onclose={() => classCreateTrigger?.focus({ preventScroll: true })}>
          <div class="control-dialog-heading">
            <h2 id="class-create-title">Nova turma</h2>
            <button type="button" class="control-icon" aria-label="Fechar cadastro de turma" onclick={() => classCreateDialog.close()}><Icon name="close" /></button>
          </div>
          <form action="/admin/turma/add" method="POST" class="class-create-form" onsubmit={rememberTab}>
            <input type="hidden" name="_csrf" value={page.csrfToken} />
            <label>Nome da turma<input name="name" required maxlength="100" /></label>
            <label>Professor responsável<select name="teacherId" required><option value="">Selecione…</option>{#each activeTeachers as teacher (teacher.id)}<option value={teacher.id}>{teacher.name}</option>{/each}</select></label>
            {#if !activeTeachers.length}<p class="field-hint">A turma precisa de um professor com acesso habilitado.</p>{/if}
            <label>Ritmos avaliados<input name="ritmosAvaliados" maxlength="200" placeholder="Ex.: Forró, Bolero, Samba" /></label>
            <button type="submit" class="ui-action" disabled={!activeTeachers.length}>Criar turma</button>
          </form>
        </dialog>
        {#if filteredTurmas.length}
        <div class="management-grid searchable-group">{#each filteredTurmas as turma (turma.id)}<article class="management-card"><div class="card-topline"><span>Turma</span><strong>{countInTurma(turma.id)} aluno(s)</strong></div><h3>{turma.name}</h3><p>Responsável: {turma.teacher_name || 'Não definido'}</p><div class="card-actions"><a class="ghost-link" href={`/admin/turma/${turma.id}`}>Alunos</a><a class="ghost-link" href={`/turmas/${encodeURIComponent(turma.teacher_name || '')}/${turma.id}`}>Sala</a></div>
          <button type="button" class="ghost-link roster-trigger ui-action" aria-haspopup="dialog" onclick={() => rosterDialog.open(turma)}><Icon name="users" size={16} /> Vincular alunos</button>
          <form action="/admin/turma/delete" method="POST" onsubmit={(event) => confirmForm(event,`Excluir “${turma.name}”? Os alunos serão desvinculados.`)}><input type="hidden" name="_csrf" value={page.csrfToken} /><input type="hidden" name="turmaId" value={turma.id} /><button type="submit" class="danger ghost-danger full-width">Excluir turma</button></form>
        </article>{/each}</div>
        {:else}
          <p class="empty-state">{query.trim() ? 'Nenhuma turma corresponde à busca.' : 'Nenhuma turma cadastrada.'}</p>
        {/if}
      </section>
    {:else}
      <section class="panel admin-module history-module"><div class="section-heading"><div><p class="eyebrow">Arquivo</p><h2>Histórico oficial</h2><p class="panel-copy">Exportações usam os snapshots congelados.</p></div><a href="/results/history" class="ghost-link">Ver histórico completo</a></div>{#if history.length}<div class="history-list">{#each history.slice(0,8) as item (item.id)}<article class="history-row"><div><strong>{item.title || item.turma_name || `Evento #${item.id}`}</strong><small>{new Date(item.closed_at || item.created_at).toLocaleString('pt-BR')} {item.turma_name ? `· ${item.turma_name}` : ''}</small></div><div class="history-actions"><a class="ghost-link" href={`/results/history/${item.id}`}>Abrir</a><a class="ghost-link" href={`/export_pdf/history/${item.id}`}>PDF</a><a class="ghost-link" href={`/export_excel/history/${item.id}`}>Excel</a></div></article>{/each}</div>{:else}<div class="empty-state"><strong>Nenhuma avaliação arquivada</strong><span>Quando fechar um semestre, os resultados aparecem aqui.</span></div>{/if}</section>
    {/if}
    </div>
    {/key}
  </main>

<ClassRosterDialog bind:this={rosterDialog} csrfToken={page.csrfToken} {turmas} onsubmit={rememberTab} />

{#if bioOpen}
  <div class="reset-code-backdrop ui-scrim" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) bioOpen = false; }}>
    <div class="reset-code-card bio-manage-card ui-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-bio-title">
      <button type="button" class="modal-close" aria-label="Fechar" onclick={() => bioOpen = false}><Icon name="close" /></button>
      <p class="eyebrow">Segurança</p><h2 id="admin-bio-title">{bioTitle}</h2><p>{bioText}</p>
      {#if bioMode === 'manage' && bioDevices.length}<ul class="bio-device-list">{#each bioDevices as device (device.id)}<li><span>{device.label}<small>{device.createdAt ? `Adicionado em ${new Date(String(device.createdAt).replace(' ', 'T') + 'Z').toLocaleDateString('pt-BR')}` : ''}</small></span><button type="button" class="ghost-link" disabled={bioBusy} onclick={() => removeBio(device)}>Remover</button></li>{/each}</ul>{/if}
      <div class="bio-actions"><button type="button" class="btn-cancel" onclick={() => { if (bioMode === 'prompt') window.AvaliWebAuthn?.admin?.snoozeAsk(); bioOpen = false; }}>{bioMode === 'prompt' ? 'Agora não' : 'Fechar'}</button>
        {#if bioMode === 'prompt'}<button type="button" class="ghost-link" onclick={() => { window.AvaliWebAuthn?.admin?.neverAsk(); bioOpen = false; }}>Não perguntar mais</button>{/if}
        {#if bioDevices.length < bioMax}<button type="button" disabled={bioBusy} onclick={activateBio}>{bioBusy ? 'Aguardando…' : 'Ativar biometria'}</button>{/if}
      </div>
    </div>
  </div>
{/if}
</div>

<style>
  .admin-view { display: grid; gap: 16px; min-width: 0; }
  .admin-svelte .panel { margin-bottom: 18px; }
  .dashboard-workspace { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 16px; }
  .admin-svelte .dashboard-panel { min-width: 0; padding: 18px; margin: 0; }
  .admin-svelte .dashboard-panel h2 { margin: 0; color: var(--ink); font: 600 1.4rem/1.15 var(--font-display); letter-spacing: normal; text-transform: none; }
  .dashboard-panel p:not(.eyebrow) { color: var(--muted); margin: 10px 0 14px; }
  .dashboard-panel-heading { display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: 8px; }
  .audition-status { padding: 5px 9px; border-radius: 999px; color: var(--muted); background: var(--surface-2); font-size: .82rem; font-weight: 650; }
  .audition-status.is-live { color: var(--success); background: var(--success-light); }
  .dashboard-sessions { padding: 0; list-style: none; margin: 0 0 14px; }
  .dashboard-sessions a { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; padding: 9px 0; border-bottom: 1px solid var(--line); color: var(--ink); text-decoration: none; }
  .dashboard-sessions a:hover, .dashboard-sessions a span { color: var(--accent-hover); }
  .class-create-dialog { width: min(calc(100% - 24px), 470px); }
  .class-create-form { display: grid; gap: 12px; padding: 0 14px 14px; }
  .class-create-form label { display: grid; gap: 6px; min-width: 0; }
  .class-create-form .field-hint { margin: 0; }
  .class-create-form button { justify-self: start; min-height: 44px; }
  .dashboard-shortcuts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
  .dashboard-shortcuts .ghost-link { min-width: 0; min-height: 42px; padding: 8px; text-align: center; justify-content: center; font-size: .85rem; letter-spacing: normal; }
  .admin-alert { margin: 12px 0 18px; padding: 12px 16px; border-radius: 10px; color: #8b1d31; background: #fff0f1; }
  .admin-svelte .candidate-form, .admin-svelte .bulk-candidates { margin: 16px 0; }
  .unassigned-students summary { cursor: pointer; font-weight: 700; }
  .unassigned-students ul { list-style: none; padding: 0; margin: 8px 0 0; }
  .unassigned-students li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-block: 8px; border-bottom: 1px solid var(--control-border); }
  .unassigned-students li span { overflow-wrap: anywhere; }
  .unassigned-students p:empty { margin: 0; }
  .admin-svelte .candidate-form label, .admin-svelte .bulk-candidates label { display: grid; gap: 6px; }
  .admin-svelte .roster-trigger { width: 100%; justify-content: flex-start; margin: 12px 0; }
  .reset-code-backdrop { background: rgb(20 12 16 / 55%); backdrop-filter: blur(3px); }
  .reset-code-backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 16px; }
  .reset-code-card { position: relative; width: min(440px, 100%); padding: 28px; border-radius: 18px; color: var(--ink); background: var(--panel); box-shadow: 0 20px 70px rgb(0 0 0 / 30%); text-align: center; }
  .reset-code-card .modal-close { position: absolute; top: 10px; right: 10px; }
  .bio-manage-card { text-align: left; }.bio-manage-card h2 { text-align: center; }.bio-manage-card > p { color: var(--muted); line-height: 1.5; }
  .bio-device-list { list-style: none; padding: 0; display: grid; gap: 8px; }.bio-device-list li { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px; border: 1px solid var(--line); border-radius: 10px; }.bio-device-list small { display: block; color: var(--muted); }
  .bio-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
</style>
