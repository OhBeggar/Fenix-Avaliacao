<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import { normalizeAdminSearch as normalize } from './CommandPalette.svelte';
  import { facultyAccess, facultyOnline, facultySetup } from './faculty-access.mjs';
  import './faculty.css';
  import FacultyProfile from './FacultyProfile.svelte';

  type Teacher = { id: number; name: string; email: string | null; active?: number | string | boolean | null; must_change_password?: number | string | boolean | null; deactivated_at?: string | null; online?: number | string | boolean | null; photo_updated_at?: string };
  type Turma = { id: number; name: string; teacher_id: number };
  type Access = { name: string; expiresAt: number | string; password?: string; pin?: string };
  let { teachers, turmas, credentialCounts, csrf, query = $bindable(''), onRefresh }: {
    teachers: Teacher[]; turmas: Turma[]; credentialCounts: Record<number, number>;
    csrf: string; query?: string; onRefresh: () => Promise<void>;
  } = $props();

  let situation = $state('');
  let setup = $state('');
  let responsibility = $state('');
  let layout = $state('list');
  let extraFilters = $state(false);
  let directoryLoading = $state(false);
  let directoryError = $state('');
  let failedAvatars = $state(new Map<number, string>());
  let selectedId = $state<number | null>(null);
  let create = $state(false);
  let section = $state('Dados');
  let dialog: HTMLDialogElement;
  let createTrigger: HTMLButtonElement;
  let issuer: HTMLElement | null = null;
  let scrollPosition = 0;
  let busy = $state(false);
  let pointerStartedOutside = false;
  let directoryFeedback = $state('');
  let feedback = $state('');
  let error = $state('');
  let access = $state<Access | null>(null);
  let showPassword = $state(false);

  const assigned = $derived.by(() => {
    const classes = new Map<number, Turma[]>();
    for (const turma of turmas) {
      const owner = Number(turma.teacher_id);
      const group = classes.get(owner) || [];
      group.push(turma);
      classes.set(owner, group);
    }
    return classes;
  });
  const labels = {
    enabled: 'Acesso habilitado', disabled: 'Acesso desativado',
    unprovisioned: 'Sem acesso configurado', unknown: 'Situação indisponível',
  };
  const selected = $derived(teachers.find(teacher => teacher.id === selectedId));
  const selectedAccess = $derived(selected ? facultyAccess(selected) : 'unknown');
  const selectedSetup = $derived(selected ? facultySetup(selected) : null);
  const unknownAccess = $derived(teachers.some(teacher => facultyAccess(teacher) === 'unknown'));
  const unknownSetup = $derived(teachers.some(teacher => facultyAccess(teacher) === 'enabled' && facultySetup(teacher) === null));
  const summary = $derived([
    { key: 'all', title: 'Cadastrados', value: teachers.length, icon: 'users' },
    { key: 'active', title: 'Acessos habilitados', value: unknownAccess ? null : teachers.filter(teacher => facultyAccess(teacher) === 'enabled').length, icon: 'key' },
    { key: 'pending', title: 'Primeiro acesso pendente', value: unknownAccess || unknownSetup ? null : teachers.filter(teacher => facultySetup(teacher) === 'pending').length, icon: 'teacher' },
    { key: 'no-email', title: 'Sem e-mail informado', value: teachers.filter(teacher => !teacher.email).length, icon: 'mail' },
  ]);
  const filtered = $derived(Boolean(normalize(query) || situation || setup || responsibility));
  const metricSelected = $derived(!filtered ? 'all' :
    normalize(query) || responsibility ? null :
    situation === 'enabled' && !setup ? 'active' :
    !situation && ['pending', 'no-email'].includes(setup) ? setup : null);
  const results = $derived(teachers.filter(teacher =>
    normalize(`${teacher.name} ${teacher.email || ''}`).includes(normalize(query)) &&
    (!situation || facultyAccess(teacher) === situation) &&
    (!setup || (setup === 'no-email' ? !teacher.email : facultySetup(teacher) === setup)) &&
    (!responsibility || assigned.has(teacher.id) === (responsibility === 'owner'))));
  const sections = ['Dados', 'Segurança', 'Turmas', 'Perfil institucional'];

  const layoutKey = 'avali.faculty.layout';
  onMount(() => {
    try { if (localStorage.getItem(layoutKey) === 'cards') layout = 'cards'; } catch {}
    void syncDirectory();
    const timer = window.setInterval(() => {
      if (!document.hidden && !busy && !directoryError) void syncDirectory();
    }, 30_000);
    return () => window.clearInterval(timer);
  });

  async function syncDirectory() {
    if (directoryLoading) return;
    directoryLoading = true;
    directoryError = '';
    try { await onRefresh(); }
    catch (failure) { directoryError = (failure as Error).message; }
    finally { directoryLoading = false; }
  }

  function changeLayout(value: 'list' | 'cards') {
    layout = value;
    try { localStorage.setItem(layoutKey, value); } catch {}
  }

  function clearFilters() {
    query = situation = setup = responsibility = '';
  }

  function filterByMetric(key: string) {
    clearFilters();
    if (key === 'active') situation = 'enabled';
    if (key === 'pending' || key === 'no-email') setup = key;
  }

  export function openCreate() {
    open(createTrigger);
  }

  function open(trigger: HTMLElement, teacher?: Teacher) {
    directoryFeedback = '';
    pointerStartedOutside = false;
    issuer = trigger;
    scrollPosition = window.scrollY;
    create = !teacher;
    selectedId = teacher?.id ?? null;
    section = 'Dados';
    showPassword = false;
    access = null;
    error = feedback = '';
    dialog.showModal();
  }

  function onClose() {
    access = null;
    selectedId = null;
    create = false;
    showPassword = false;
    if (window.scrollY !== scrollPosition) window.scrollTo({ top: scrollPosition, behavior: 'instant' });
    (issuer?.isConnected ? issuer : createTrigger)?.focus({ preventScroll: true });
  }

  function isBackdrop(event: MouseEvent) {
    if (event.target !== dialog) return false;
    const bounds = dialog.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX >= bounds.right ||
      event.clientY < bounds.top || event.clientY >= bounds.bottom;
  }

  async function request(path: string, body?: Record<string, unknown>) {
    const response = await fetch(`/admin/faculty${path}`, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(body),
    } : { headers: { Accept: 'application/json' } });
    if (response.redirected) throw new Error('Sua sessão expirou. Entre novamente na Secretaria.');
    const isJson = response.headers.get('Content-Type')?.includes('application/json');
    if (response.status === 404 && !isJson) throw new Error('O servidor local precisa ser atualizado para abrir esta ficha.');
    if (!isJson) throw new Error('Não foi possível concluir a operação.');
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Não foi possível concluir a operação.');
    return result;
  }

  async function run(action: string, body: Record<string, unknown>, message: string, confirmation?: string) {
    if (busy || (confirmation && !window.confirm(confirmation))) return;
    busy = true;
    error = feedback = '';
    access = null;
    const registering = action === 'register';
    try {
      const result = await request(registering ? '/register' : `/${selectedId}/${action}`, {
        ...body, confirmed: Boolean(confirmation),
      });
      if (result.access) access = result.access;
      if (registering || action === 'password') {
        create = false;
        showPassword = false;
      }
      feedback = message;
      try { await onRefresh(); }
      catch { feedback += ' Atualize a página para sincronizar a lista.'; }
      if (action === 'delete') {
        directoryFeedback = feedback;
        feedback = '';
        dialog.close();
      }
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }

  function submit(event: SubmitEvent, action: string, message: string, prompt?: string) {
    event.preventDefault();
    return run(action, Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)), message, prompt);
  }

  function switchSection(item: string) {
    section = item;
    access = null;
    feedback = error = '';
    showPassword = false;
  }

  async function copyAccess() {
    if (!access) return;
    try {
      await navigator.clipboard.writeText(access.password || access.pin || '');
      feedback = 'Credencial copiada.';
    } catch {
      error = 'Selecione a credencial para copiar.';
      await tick();
    }
  }
</script>

<section class="panel admin-module faculty-manager" aria-labelledby="faculty-title">
  <div class="section-heading faculty-heading">
    <h2 id="faculty-title">Equipe e acessos</h2>
    <button type="button" class="ui-action" aria-haspopup="dialog" bind:this={createTrigger} onclick={openCreate}><Icon name="add" size={16} /> Novo professor</button>
  </div>

  {#if directoryFeedback}<p class="faculty-feedback" role="status">{directoryFeedback}</p>{/if}
  {#if directoryError}
    <div class="faculty-directory-message" role="status">
      <p>{directoryError}</p>
      <button type="button" class="ghost-link" onclick={syncDirectory}>Tentar novamente</button>
    </div>
  {:else if directoryLoading && !teachers.length}
    <p role="status">Carregando equipe…</p>
  {/if}

  <div class="faculty-metrics" role="group" aria-label="Filtrar pelos indicadores">
    {#each summary as metric (metric.key)}
      <button type="button" class="faculty-metric" disabled={metric.value === null} aria-pressed={metricSelected === metric.key} onclick={() => filterByMetric(metric.key)}>
        <strong>{metric.value ?? '—'}</strong>
        <span><Icon name={metric.icon} size={17} /> {metric.title}</span>
      </button>
    {/each}
  </div>

  <div class="faculty-filters" class:are-expanded={extraFilters}>
    <label>Buscar professor<input type="search" placeholder="Nome ou e-mail" bind:value={query} /></label>
    <button type="button" class="faculty-filter-toggle ghost-link" aria-controls="faculty-extra-filters" aria-expanded={extraFilters} onclick={() => extraFilters = !extraFilters}>Filtros</button>
    <div id="faculty-extra-filters" class="faculty-extra-filters">
      <label>Situação<select bind:value={situation}><option value="">Todas</option><option value="enabled">Acesso habilitado</option><option value="disabled">Acesso desativado</option><option value="unprovisioned">Sem acesso configurado</option></select></label>
      <label>Configuração<select bind:value={setup}><option value="">Todas</option><option value="pending">Primeiro acesso pendente</option><option value="configured">Senha pessoal definida</option><option value="no-email">Sem e-mail</option></select></label>
      <label>Responsabilidade<select bind:value={responsibility}><option value="">Todas</option><option value="owner">Com turmas</option><option value="none">Sem turmas</option></select></label>
    </div>
  </div>

  <div class="faculty-list-heading">
    <h3>Equipe <small aria-live="polite">{results.length} de {teachers.length}</small></h3>
    {#if filtered}<button type="button" class="ghost-link faculty-clear" onclick={clearFilters}>Limpar filtros</button>{/if}
    <div class="faculty-segment" role="group" aria-label="Visualização da equipe">
      <button type="button" aria-pressed={layout === 'list'} onclick={() => changeLayout('list')}>Lista</button>
      <button type="button" aria-pressed={layout === 'cards'} onclick={() => changeLayout('cards')}>Cards</button>
    </div>
  </div>

  {#if results.length}
    <ul class="faculty-directory" class:is-cards={layout === 'cards'}>
      {#each results as teacher (teacher.id)}
        {@const count = assigned.get(teacher.id)?.length ?? 0}
        {@const status = facultyAccess(teacher)}
        {@const pending = facultySetup(teacher) === 'pending'}
        <li>
          <button type="button" class="faculty-entry" aria-haspopup="dialog" onclick={event => open(event.currentTarget, teacher)}>
            <span class="avatar-chip" aria-hidden="true">{#if teacher.photo_updated_at && failedAvatars.get(teacher.id) !== teacher.photo_updated_at}<img src={`/teacher/foto/${teacher.id}?v=${encodeURIComponent(teacher.photo_updated_at)}`} alt="" loading="lazy" onerror={() => failedAvatars = new Map(failedAvatars).set(teacher.id, teacher.photo_updated_at!)} />{:else}{teacher.name.charAt(0).toUpperCase()}{/if}</span>
            <span class="faculty-entry-text"><strong>{teacher.name}</strong><small>{count === 1 ? '1 turma sob responsabilidade' : count > 1 ? `${count} turmas sob responsabilidade` : 'Sem turma sob responsabilidade'}</small></span>
            <span class="faculty-entry-status">
              <small class="faculty-status" class:is-active={status === 'enabled' && !pending} class:is-pending={pending}>{pending ? 'Primeiro acesso pendente' : labels[status]}</small>
              {#if facultyOnline(teacher)}<small class="faculty-status is-active">Online na audição</small>{/if}
            </span>
            <span class="faculty-entry-arrow" aria-hidden="true">›</span>
          </button>
        </li>
      {/each}
    </ul>
  {:else if !directoryLoading || teachers.length}
    <p class="empty-state">{filtered ? 'Nenhum professor corresponde aos filtros.' : 'Nenhum professor cadastrado.'}</p>
  {/if}
</section>

<dialog class="faculty-detail" bind:this={dialog} aria-labelledby="faculty-detail-title" onclose={onClose}
  oncancel={event => { if (busy) event.preventDefault(); }}
  onpointerdown={event => pointerStartedOutside = isBackdrop(event)}
  onclick={event => { if (!busy && pointerStartedOutside && isBackdrop(event)) dialog.close(); }}>
  <header>
    <div><h2 id="faculty-detail-title">{create ? 'Novo professor' : selected?.name || access?.name || 'Credencial de acesso'}</h2></div>
    <button type="button" class="faculty-close" aria-label="Fechar ficha" disabled={busy} onclick={() => dialog.close()}><Icon name="close" size={22} /></button>
  </header>

  {#if feedback}<p class="faculty-feedback" role="status">{feedback}</p>{/if}
  {#if error}<p class="faculty-error" role="alert">{error}</p>{/if}

  {#if access}
    <div class="faculty-access">
      <h3>{access.password ? 'Credencial de primeiro acesso' : 'Código de recuperação'}</h3>
      <code>{access.password || access.pin}</code>
      <p>Uso único. Expira em {new Date(access.expiresAt).toLocaleString('pt-BR', { timeZone: 'America/Rio_Branco', dateStyle: 'short', timeStyle: 'short' })} (horário de Rio Branco).</p>
      <button type="button" onclick={copyAccess}>Copiar credencial</button>
    </div>
  {/if}

  {#if create}
    <form class="faculty-form" onsubmit={event => submit(event, 'register', 'Professor cadastrado.')}>
      <label>Nome completo<input name="name" maxlength="100" required /></label>
      <label>E-mail de recuperação (opcional)<input type="email" name="email" maxlength="254" /></label>
      <p class="field-hint">O cadastro gera uma credencial temporária individual para o primeiro acesso.</p>
      <button type="submit" class="ui-action" disabled={busy}>Cadastrar professor</button>
    </form>
  {:else if selected}
    <div class="faculty-segment faculty-sections" role="group" aria-label="Seções da ficha">
      {#each sections as item (item)}
        <button type="button" aria-pressed={section === item} disabled={busy} onclick={() => switchSection(item)}>{item}</button>
      {/each}
    </div>

    {#if section === 'Dados'}
      <form class="faculty-form" onsubmit={event => submit(event, 'contact', 'Dados cadastrais salvos.')}>
        <p>Situação do acesso <strong>{labels[selectedAccess]}</strong></p>
        <label>E-mail de recuperação (opcional)<input type="email" name="email" value={selected.email || ''} maxlength="254" disabled={selectedAccess !== 'enabled'} /></label>
        {#if selectedAccess === 'enabled'}<button type="submit" class="ui-action" disabled={busy}>Salvar dados</button>{/if}
      </form>
    {:else if section === 'Segurança'}
      <div class="faculty-security">
        <p><strong>{selectedSetup === 'pending' ? 'Primeiro acesso pendente' : selectedSetup === 'configured' ? 'Senha pessoal definida' : labels[selectedAccess]}</strong></p>
        <p>Credenciais biométricas: {credentialCounts[selected.id] || 0}</p>
        {#if selectedAccess === 'disabled' || selectedAccess === 'unprovisioned' || selectedSetup === 'pending'}
          {@const action = selectedSetup === 'pending' ? 'Emitir nova credencial' : selectedAccess === 'disabled' ? 'Reativar e gerar credencial' : 'Habilitar e gerar credencial'}
          <button type="button" class="ghost-link" disabled={busy} onclick={() => run('temporary', {}, 'Credencial emitida.', `${action} para ${selected?.name}?`)}>{action}</button>
        {:else if selectedSetup === 'configured'}
          <button type="button" class="ghost-link" disabled={busy} onclick={() => run('reset-code', {}, 'Código de recuperação gerado.')}>Gerar código de recuperação</button>
          <button type="button" class="ghost-link" disabled={busy} aria-expanded={showPassword} onclick={() => showPassword = !showPassword}>Redefinir senha</button>
          {#if showPassword}
            <form class="faculty-form" onsubmit={event => submit(event, 'password', 'Senha redefinida.', 'Redefinir a senha e encerrar as sessões anteriores?')}>
              <label>Nova senha<input type="password" name="password" autocomplete="new-password" required maxlength="128" /></label>
              <button type="submit" disabled={busy}>Salvar nova senha</button>
            </form>
          {/if}
        {/if}
        {#if selectedAccess === 'enabled' && credentialCounts[selected.id]}
          <button type="button" class="ghost-link" disabled={busy} onclick={() => run('revoke', {}, 'Credenciais revogadas.', `Revogar todas as credenciais biométricas de ${selected?.name}?`)}>Revogar biometria</button>
        {/if}
        {#if selectedAccess === 'enabled'}
          <button type="button" class="danger ghost-danger" disabled={busy} onclick={() => run('deactivate', {}, 'Acesso desativado.', `Desativar o acesso de ${selected?.name}? Os vínculos e as avaliações serão preservados.`)}>Desativar acesso</button>
        {/if}
        <button type="button" class="danger" disabled={busy} onclick={() => run('delete', {}, 'Professor excluído.', `Excluir permanentemente ${selected?.name}? A conta, as credenciais e o perfil institucional serão removidos. Esta ação não pode ser desfeita.`)}>Excluir professor</button>
      </div>
    {:else if section === 'Turmas'}
      <div class="faculty-form">
        <h3>Turmas sob responsabilidade</h3>
        {#each assigned.get(selected.id) || [] as turma (turma.id)}
          <a class="ghost-link" href={`/admin/turma/${turma.id}`}>{turma.name}</a>
        {:else}
          <p>Nenhuma turma sob responsabilidade.</p>
        {/each}
        <p class="field-hint">Professores editam a frequência das turmas pelas quais são responsáveis. A participação na banca segue a liberação da audição.</p>
      </div>
    {:else}
      {#key selected.id}<FacultyProfile teacherId={selected.id} {request} />{/key}
    {/if}
  {/if}
</dialog>
