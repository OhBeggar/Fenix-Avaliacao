<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import RecruitmentEditionForm from './RecruitmentEditionForm.svelte';
  import SelectionTimeline from './SelectionTimeline.svelte';
  import PublicationStudio from './PublicationStudio.svelte';
  import { editionPhaseLabels, formatSelectionDate, schoolMinute, type Application, type Edition, type EditionDraft, type EditionOption, type EditionPanel, type Sex, type Turma } from './recruitment';

  let { csrfToken, turmas }: { csrfToken: string; turmas: Turma[] } = $props();
  const endpoint = '/admin/bolsistas/api';
  const sexLabels = { female: 'Feminino', male: 'Masculino', unspecified: 'Prefiro não informar' };
  const clean = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const blank = (record?: Edition): EditionDraft => ({
    title: '', turmaId: '', venue: '', opensAt: '', closesAt: '', auditionAt: '', resultsAt: '',
    minAge: null, maxAge: null, minExtra: 2, vacancies: null, ...record,
    schedule: Array.from({ length: 7 }, (_, day) => ({
      day, kind: 'off', start: '', end: '', ...record?.schedule.find((slot) => slot.day === day),
    })),
  });

  let editions = $state<EditionOption[]>([]);
  let days = $state<string[]>([]);
  let panel = $state<EditionPanel | null>(null);
  let draft = $state(blank());
  let editor = $state(false);
  let materials = $state(false);
  let materialsButton = $state<HTMLButtonElement>();

  async function closeMaterials() {
    materials = false;
    await tick();
    materialsButton?.focus();
  }
  let permissionReference = $state('');
  let consentVerified = $state(false);
  let guardianVerified = $state(false);
  let bestInterestVerified = $state(false);
  let editorTrigger: HTMLElement | undefined;
  let editorTitle = $state<HTMLHeadingElement>();
  let loaded = $state(false);
  let busy = $state(false);
  let feedback = $state('');
  let failed = $state(false);
  let query = $state('');
  let filter = $state('all');
  let personId = $state<number | null>(null);
  let edit = $state<{ name: string; birthDate: string; phone: string; days: number[]; sex: Sex; revision: number } | null>(null);
  let role = $state('');
  let details = $state<HTMLHeadingElement>();
  let receptionDialog = $state<HTMLDialogElement>();
  let closeDialog = $state<HTMLDialogElement>();
  let publishDialog = $state<HTMLDialogElement>();
  let reviewOpen = $state(false);
  let reviewCounts = $state({ registered: 0, arrived: 0, enrolled: 0, pending: 0 });
  let poll: AbortController | undefined;
  let schoolTime = $state('');
  let schoolClockAnchor = 0;
  let timeReceived = 0;
  const edition = $derived(panel?.edition);
  const phase = $derived(edition?.phase || 'draft');
  const applications = $derived(panel?.applications || []);
  const person = $derived(applications.find((entry) => entry.id === personId));
  const enrolled = $derived(applications.filter((entry) => entry.role).length);
  const arrived = $derived(applications.filter((entry) => entry.arrivalAt).length);
  const registered = $derived(edition?.registrationCount ?? applications.length);
  const attendance = $derived(edition?.attendanceCount ?? arrived);
  const canPublish = $derived(!editions.some(item => item.phase === 'published' || item.phase === 'selection'));
  const visible = $derived(applications.filter((entry) =>
    clean(entry.name + ' ' + entry.protocol).includes(clean(query))
      && (filter === 'all' || (filter === 'arrivals' && !entry.arrivalAt)
        || (filter === 'present' && entry.arrivalAt && !entry.role)
        || (filter === 'approved' && entry.role))));

  function message(value = '', error = false) {
    feedback = value;
    failed = error;
  }

  function notify(text, type = 'success') {
    if (window.showToast) window.showToast(text, type);
    else message(text, type === 'error');
  }

  async function request<T = EditionPanel>(path = '', body?: unknown, signal?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = csrfToken;
    }
    const response = await fetch(endpoint + path, {
      headers, signal, cache: 'no-store', method: body === undefined ? 'GET' : 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.redirected) throw new Error('Sua sessão expirou. Entre novamente na Secretaria.');
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Não foi possível concluir a operação.');
    return data;
  }

  async function perform(action: () => Promise<void>, floating = false) {
    if (busy) return;
    busy = true;
    poll?.abort();
    message();
    try {
      await action();
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Não foi possível concluir a operação.';
      if (floating) notify(reason, 'error');
      else message(reason, true);
    } finally {
      busy = false;
    }
  }

  async function readEditions() {
    const data = await request<{ editions: EditionOption[]; days: string[] }>();
    editions = data.editions;
    days = data.days;
  }

  function resetSelection(initialFilter = 'all') {
    query = '';
    filter = initialFilter;
    personId = null;
    edit = null;
    role = '';
  }

  $effect(() => {
    if (personId !== null) {
      permissionReference = '';
      consentVerified = false;
      guardianVerified = false;
      bestInterestVerified = false;
    }
  });

  function setNamePermission(authorize: boolean) {
    if (!person || !edition) return;
    const path = '/' + edition.id + '/inscricoes/' + person.id + '/autorizacao';
    void perform(async () => {
      setPanel(await request(path, { authorize, evidenceReference: permissionReference, consentVerified, guardianVerified, bestInterestVerified }));
      permissionReference = '';
      consentVerified = false;
      guardianVerified = false;
      bestInterestVerified = false;
      notify(authorize ? 'Autorização de divulgação registrada.' : 'Autorização de divulgação retirada.');
    }, true);
  }

  function setPanel(next: EditionPanel | null) {
    panel = next;
    if (!next) return;
    schoolClockAnchor = Date.parse(next.now + ':00-05:00');
    timeReceived = performance.now();
    schoolTime = next.now;
  }

  async function choose(id?: number) {
    const next = id ? await request('/' + id) : null;
    setPanel(next);
    resetSelection(next?.edition.phase === 'selection' ? 'present' : 'all');
  }

  function initialize() {
    return perform(async () => {
      await readEditions();
      const current = editions.find((item) => !['draft', 'closed'].includes(item.phase)) || editions[0];
      await choose(current?.id);
      loaded = true;
    });
  }

  onMount(() => {
    void initialize();
    const timer = setInterval(async () => {
      if (!edition) return;
      schoolTime = schoolMinute(schoolClockAnchor + performance.now() - timeReceived);
      if (busy || editor || reviewOpen || poll || !['published', 'selection'].includes(phase)) return;
      const controller = new AbortController();
      poll = controller;
      const id = edition.id;
      try {
        const next = await request('/' + id, undefined, controller.signal);
        if (!controller.signal.aborted && edition?.id === id) setPanel(next);
      } catch {
        // A atualização manual apresenta erros de conexão e de sessão.
      } finally {
        if (poll === controller) poll = undefined;
      }
    }, 8000);
    return () => {
      clearInterval(timer);
      poll?.abort();
    };
  });

  async function openEditor(trigger: HTMLElement, existing?: Edition) {
    editorTrigger = trigger;
    poll?.abort();
    draft = blank(existing);
    message();
    editor = true;
    await tick();
    editorTitle?.focus();
  }

  async function closeEditor() {
    editor = false;
    draft = blank();
    await tick();
    if (editorTrigger?.isConnected) editorTrigger.focus();
    else document.getElementById('new-recruitment-edition')?.focus();
  }

  function save(publish = false) {
    return perform(async () => {
      const { edition: saved } = await request<{ edition: Edition }>('', draft);
      draft.id = saved.id;
      setPanel({ edition: saved, applications: [], now: schoolTime || schoolMinute(Date.now()) });
      if (publish) {
        try {
          setPanel(await request('/' + saved.id + '/etapa', { phase: 'draft' }));
        } catch (error) {
          await readEditions();
          await closeEditor();
          throw new Error('O rascunho foi salvo. ' + (error instanceof Error ? error.message : 'Falha na publicação.'));
        }
      }
      await readEditions();
      resetSelection();
      await closeEditor();
      message(publish ? 'Edição publicada no site.' : 'Rascunho salvo. Confira a configuração antes de publicar.');
    });
  }

  function advance(expectedPhase: 'draft' | 'published') {
    return perform(async () => {
      if (!edition) return;
      setPanel(await request('/' + edition.id + '/etapa', { phase: expectedPhase }));
      editions = editions.map((item) => item.id === edition?.id ? { ...item, phase } : item);
      if (expectedPhase === 'published') resetSelection('present');
      message(expectedPhase === 'draft' ? 'Edição publicada no site.' : 'Recepção encerrada. Registre as decisões dos professores quando estiverem prontas.');
    });
  }

  async function select(entry: Application) {
    personId = entry.id;
    edit = null;
    role = '';
    await tick();
    details?.focus({ preventScroll: true });
    details?.scrollIntoView({ block: 'nearest' });
  }

  function editDetails() {
    if (!person) return;
    edit = {
      name: person.name, birthDate: person.birthDate, phone: person.phone,
      days: [...person.days], sex: person.sex, revision: person.revision,
    };
  }

  function changePerson(action: 'edit' | 'arrival' | 'approve') {
    return perform(async () => {
      if (!person || !edition) return;
      const body = { action, revision: person.revision, ...(action === 'edit' ? edit : { role }) };
      setPanel(await request('/' + edition.id + '/inscricoes/' + person.id, body));
      edit = null;
      role = '';
      notify({ arrival: 'Chegada registrada.', edit: 'Dados atualizados.', approve: 'Aprovado e matriculado na turma.' }[action]);
    }, true);
  }

  function review(dialog: HTMLDialogElement | undefined) {
    return perform(async () => {
      if (!edition || !dialog) return;
      const currentPhase = phase;
      setPanel(await request('/' + edition.id));
      if (phase !== currentPhase) {
        await readEditions();
        resetSelection();
        throw new Error('A etapa foi atualizada. Confira o estado da edição.');
      }
      reviewCounts = { registered, arrived: attendance, enrolled, pending: dialog === closeDialog ? applications.length - enrolled : 0 };
      dialog.showModal();
      reviewOpen = true;
    });
  }

  function finish() {
    const resultAt = edition?.resultsAt;
    closeDialog?.close();
    return perform(async () => {
      if (!edition) return;
      setPanel(await request('/' + edition.id + '/encerrar', { pending: reviewCounts.pending }));
      editions = editions.map((item) => item.id === edition?.id ? { ...item, phase } : item);
      resetSelection();
      message(resultAt && schoolTime >= resultAt ? 'Edição encerrada. O resultado já está disponível.' : 'Edição encerrada. O resultado fica disponível no horário programado.');
    });
  }
</script>

{#if loaded && !editor && edition && materials}
  {#key edition.id}
    <PublicationStudio editionId={edition.id} editionTitle={edition.title} {csrfToken} {editions} {busy}
      onselect={(id) => { perform(() => choose(id)); }} onclose={closeMaterials} />
  {/key}
{:else}
<section class="recruitment-admin" aria-labelledby="recruitment-title">
  <div class="section-heading">
    <div>
      <h2 id="recruitment-title" tabindex="-1" bind:this={editorTitle}>{editor ? draft.id ? 'Editar processo seletivo' : 'Novo processo seletivo' : 'Central de processos seletivos'}</h2>
    </div>
    {#if loaded && !editor}
      <button id="new-recruitment-edition" type="button" class="btn-primary ui-action" disabled={busy} onclick={(event) => openEditor(event.currentTarget)}>
        <Icon name="add" size={16} /> Novo processo seletivo
      </button>
    {/if}
  </div>

  {#if feedback}<p class:failed role={failed ? 'alert' : 'status'} class="feedback">{feedback}</p>{/if}
  {#if loaded && editor}
    <RecruitmentEditionForm bind:draft {turmas} {days} {busy} {canPublish} onsave={() => save()} onpublish={() => save(true)} oncancel={closeEditor} />
  {:else if loaded}
    <div class="panel edition-summary" aria-busy={busy}>
      <div class="edition-bar">
        <label>Edição selecionada
          <select value={edition?.id ?? ''} onchange={(event) => { const id = Number(event.currentTarget.value); perform(() => choose(id)); }} disabled={busy || !editions.length}>
            {#if !editions.length}<option value="">Nenhuma edição</option>{/if}
            {#each editions as item (item.id)}
              <option value={item.id}>{item.title} · {editionPhaseLabels[item.phase]}</option>
            {/each}
          </select>
        </label>
        <a class="ghost-link ui-action" href={edition && phase !== 'draft' ? '/seja-bolsista?edicao=' + edition.id : '/seja-bolsista'} target="_blank" rel="noopener">
          <Icon name="external" size={16} /> Página pública
        </a>
        {#if edition}<a class="ghost-link ui-action" href={'/admin/turma/' + edition.turmaId}><Icon name="rooms" size={16} /> Turma de destino</a>{/if}
        {#if edition}<button type="button" class="ghost-link ui-action" bind:this={materialsButton} onclick={() => { materials = true; }}>
          Materiais de divulgação
        </button>{/if}
      </div>
      {#if edition}
        <SelectionTimeline {edition} now={schoolTime} {enrolled} />
      {:else}
        <p class="panel-copy empty-message">Nenhum processo seletivo cadastrado. Crie uma edição para configurar o cronograma e a disponibilidade semanal.</p>
      {/if}
    </div>
    {#if edition}
      <dl class="totals" aria-label="Totais da edição">
        <div class="panel"><dt><Icon name="file" size={16} /> Inscrições</dt><dd>{registered}</dd></div>
        <div class="panel"><dt><Icon name="users" size={16} /> Presenças</dt><dd>{attendance}</dd></div>
        <div class="panel"><dt><Icon name="graduation" size={16} /> Matrículas</dt><dd>{enrolled}{edition.vacancies == null ? '' : ' / ' + edition.vacancies}</dd></div>
      </dl>
      {#if edition.vacancies != null}
        <div class="vacancy-usage">
          <label for="recruitment-vacancies">Ocupação das vagas</label>
          <progress id="recruitment-vacancies" value={enrolled} max={edition.vacancies}></progress>
          <span>{new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(enrolled / edition.vacancies)}</span>
        </div>
      {/if}
      <div class="phase-bar">
        <p>{phase === 'draft' ? 'Confira o rascunho antes de liberar a página pública.'
          : phase === 'published' ? 'A presença pode ser registrada enquanto a recepção estiver disponível.'
          : phase === 'selection' ? 'Registre as decisões dos professores para os candidatos presentes.'
          : 'A edição foi finalizada. As matrículas efetuadas estão disponíveis para consulta.'}</p>
        {#if phase === 'draft'}
          <div class="actions">
            <button type="button" class="ghost-link ui-action" disabled={busy} onclick={(event) => openEditor(event.currentTarget, edition)}>Editar rascunho</button>
            <button type="button" class="btn-primary ui-action" disabled={busy} onclick={() => publishDialog?.showModal()}>Publicar edição</button>
          </div>
        {:else if phase === 'published'}
          <a class="ghost-link ui-action" href={`/audicao-offline/?recepcao=${edition.id}`}>Abrir recepção</a>
          <button type="button" class="ghost-link ui-action" disabled={busy} onclick={() => review(receptionDialog)}>Encerrar recepção</button>
        {:else if phase === 'selection'}
          <button type="button" class="danger ui-action" disabled={busy} onclick={() => review(closeDialog)}>Finalizar edição</button>
        {/if}
      </div>
    {/if}
    {#if edition && phase !== 'draft'}
      <div class="candidate-heading"><h3>Candidatos</h3></div>
      <div class="filters">
        <label>Buscar inscrição<input type="search" bind:value={query} placeholder="Nome ou número de inscrição" /></label>
        <label>Mostrar<select bind:value={filter}>
          <option value="all">Todas</option>
          {#if phase !== 'closed'}
            <option value="arrivals">{phase === 'published' ? 'Aguardando chegada' : 'Ausentes'}</option>
            <option value="present">{phase === 'published' ? 'Presentes' : 'Presentes a decidir'}</option>
          {/if}
          <option value="approved">Matriculados</option>
        </select></label>
        {#if phase !== 'closed'}
          <button type="button" disabled={busy} class="quiet" onclick={() => perform(async () => { if (edition) setPanel(await request('/' + edition.id)); message('Lista atualizada.'); })}>Atualizar lista</button>
        {/if}
      </div>
      <div class="workbench">
        <ul class="entries" aria-label="Inscrições">
          {#each visible as entry (entry.id)}
            <li><button type="button" class="entry ghost-link" class:chosen={entry.id === personId} aria-pressed={entry.id === personId} onclick={() => select(entry)}>
              <span><strong>{entry.name}</strong><small>Inscrição {entry.protocol}</small></span>
              <span class="state" data-status={entry.role ? 'enrolled' : entry.arrivalAt ? 'present' : 'neutral'}>{entry.role ? 'Matriculado' : entry.arrivalAt ? 'Presente' : phase === 'published' ? 'Inscrito' : 'Ausente'}</span>
            </button></li>
          {:else}
            <li class="no-entries">{applications.length ? 'Nenhuma inscrição corresponde ao filtro.' : 'Nenhuma inscrição nesta edição.'}</li>
          {/each}
        </ul>

        {#if person}
          <section class="details">
            <h3 bind:this={details} tabindex="-1">{person.name}</h3>
            <p class="panel-copy">Inscrição {person.protocol} · {person.age} anos na seleção</p>
            {#if person.role}
              <p class="state accepted">Matriculado como {person.role === 'female' ? 'dama' : 'cavalheiro'}</p>
            {/if}
            {#if edit && !person.role && phase !== 'closed'}
              <form class="edit" onsubmit={(event) => { event.preventDefault(); changePerson('edit'); }}>
                <label>Nome completo<input bind:value={edit.name} required maxlength="120"></label>
                <label>Data de nascimento<input type="date" bind:value={edit.birthDate} required></label>
                <label>Sexo<select bind:value={edit.sex}>{#each Object.entries(sexLabels) as [value, label]}<option {value}>{label}</option>{/each}</select></label>
                <label>Celular<input type="tel" bind:value={edit.phone} required maxlength="30"></label>
                <fieldset><legend>Dias disponíveis</legend>
                  {#each edition.schedule as slot (slot.day)}
                    <label class="check"><input type="checkbox" bind:group={edit.days} value={slot.day} required={slot.kind === 'required'} />
                      <span>{days[slot.day]}{slot.kind === 'required' ? ' *' : ''} · {slot.start}–{slot.end}</span>
                    </label>
                  {/each}
                </fieldset>
                <div class="actions"><button type="submit" disabled={busy}>Salvar dados</button><button type="button" class="btn-light" onclick={() => { edit = null; }}>Cancelar</button></div>
              </form>
            {:else}
              <dl>
                <div><dt>Data de nascimento</dt><dd>{person.birthDate.split('-').reverse().join('/')}</dd></div>
                <div><dt>Sexo</dt><dd>{sexLabels[person.sex]}</dd></div>
                <div><dt>Celular</dt><dd>{person.phone}</dd></div>
                <div><dt>Disponibilidade</dt><dd>{person.days.map((day) => days[day]).join(', ')}</dd></div>
              </dl>
              {#if person.role}
                <details class="name-permission">
                  <summary>Divulgação nominal · {person.nameAuthorized ? 'autorizada' : 'sem autorização'}</summary>
                  {#if person.nameAuthorized}
                    <p class="panel-copy">A retirada remove o nome da página e dos próximos arquivos gerados.</p>
                    <button type="button" class="ghost-link ui-action" disabled={busy} onclick={() => setNamePermission(false)}>Retirar autorização</button>
                  {:else}
                    <form class="edit" onsubmit={(event) => { event.preventDefault(); setNamePermission(true); }}>
                      <p class="panel-copy">Registre a referência de uma autorização específica para o site e os materiais da Fênix. Use apenas a referência interna do comprovante.</p>
                      <label>Referência interna<input bind:value={permissionReference} required maxlength="120" autocomplete="off"></label>
                      <label class="check"><input type="checkbox" bind:checked={consentVerified} required> Conferi a autorização específica e documentada.</label>
                      {#if person.publicationMinor}
                        <label class="check"><input type="checkbox" bind:checked={guardianVerified} required> Conferi a autorização do responsável legal.</label>
                        <label class="check"><input type="checkbox" bind:checked={bestInterestVerified} required> Registrei a avaliação do melhor interesse.</label>
                      {/if}
                      <button type="submit" disabled={busy}>Registrar autorização</button>
                    </form>
                  {/if}
                </details>
              {/if}
              {#if !person.arrivalAt && phase === 'published'}
                <button type="button" disabled={busy} onclick={() => changePerson('arrival')}>Registrar chegada</button>
              {:else if person.arrivalAt && !person.role && phase !== 'closed'}
                <div class="actions">
                  <button type="button" class="btn-light" disabled={busy} onclick={editDetails}>Corrigir dados</button>
                </div>
                {#if phase === 'selection'}
                  <form class="approve" onsubmit={(event) => { event.preventDefault(); changePerson('approve'); }}>
                    <label>Papel na turma<select bind:value={role} required><option value="">Selecione</option><option value="female">Dama</option><option value="male">Cavalheiro</option></select></label>
                    <button type="submit" disabled={busy || !role}>Aprovar e matricular</button>
                  </form>
                {/if}
              {/if}
            {/if}
          </section>
        {/if}
      </div>
    {/if}
  {:else if busy}
    <p role="status">Carregando edições…</p>
  {:else}
    <button type="button" onclick={initialize}>Tentar novamente</button>
  {/if}

  {#snippet reviewMetrics()}
    <dl class="review-totals">
      <div><dt>Inscrições</dt><dd>{reviewCounts.registered}</dd></div>
      <div><dt>Presenças registradas</dt><dd>{reviewCounts.arrived}</dd></div>
      <div><dt>Matrículas efetuadas</dt><dd>{reviewCounts.enrolled}</dd></div>
      <div class:deleting={reviewCounts.pending > 0}><dt>Inscrições que serão excluídas</dt><dd>{reviewCounts.pending}</dd></div>
    </dl>
  {/snippet}
  <dialog class="control-dialog" bind:this={publishDialog} aria-labelledby="recruitment-publish-title">
    <h3 id="recruitment-publish-title">Publicar a edição?</h3>
    <p>A página ficará pública. O formulário de inscrição abre no horário configurado no cronograma.</p>
    <div class="actions"><button type="button" class="ghost-link ui-action" onclick={() => publishDialog?.close()}>Voltar</button><button type="button" class="btn-primary ui-action" disabled={busy} onclick={() => { publishDialog?.close(); advance('draft'); }}>Confirmar publicação</button></div>
  </dialog>
  <dialog class="control-dialog" bind:this={receptionDialog} aria-labelledby="recruitment-reception-title" onclose={() => reviewOpen = false}>
    <h3 id="recruitment-reception-title">Encerrar a recepção?</h3>
    {@render reviewMetrics()}
    <p>Antes de encerrar, confira se a fila de chegadas está zerada em cada aparelho usado na recepção. Depois, a Secretaria pode matricular os candidatos presentes conforme a decisão dos professores.</p>
    {#if edition && schoolTime < edition.closesAt}<p>O formulário público de inscrição também será fechado agora.</p>{/if}
    <div class="actions"><button type="button" class="ghost-link ui-action" onclick={() => receptionDialog?.close()}>Voltar</button><button type="button" class="btn-primary ui-action" disabled={busy || phase !== 'published'} onclick={() => { receptionDialog?.close(); advance('published'); }}>Confirmar fim da recepção</button></div>
  </dialog>
  <dialog class="control-dialog" bind:this={closeDialog} aria-labelledby="recruitment-close-title" onclose={() => reviewOpen = false}>
    <h3 id="recruitment-close-title">Finalizar esta edição?</h3>
    {@render reviewMetrics()}
    <p>As inscrições sem matrícula serão excluídas definitivamente. As matrículas e os totais da edição serão preservados. Os QR Codes deixam de valer.</p>
    {#if edition}<p>A lista pública incluirá somente nomes com autorização registrada. {schoolTime < edition.resultsAt ? 'A divulgação está programada para ' + formatSelectionDate(edition.resultsAt) + ' (Rio Branco).' : 'O horário programado já chegou. O resultado ficará disponível ao finalizar.'}</p>{/if}
    <div class="actions"><button type="button" class="ghost-link ui-action" onclick={() => closeDialog?.close()}>Voltar</button><button type="button" class="danger ui-action" disabled={busy || phase !== 'selection'} onclick={finish}>Confirmar finalização</button></div>
  </dialog>
</section>
{/if}

<style>
  :global(html:has(.recruitment-admin)) { scroll-padding-block-start: 86px; scroll-behavior: auto; }
  :global(html:has(.recruitment-admin .control-dialog[open])) { overflow: hidden; }
  .recruitment-admin { min-width: 0; container: recruitment-studio / inline-size; }
  .recruitment-admin :is(button:not(.entry), select, input:not([type='checkbox']), a.ghost-link) { min-height: 44px; }
  .recruitment-admin .section-heading { display: flex; align-items: center; flex-wrap: wrap; gap: .65rem; justify-content: space-between; margin-bottom: .9rem; }
  .recruitment-admin .section-heading h2 { margin: 0; text-transform: none; letter-spacing: normal; font: 600 1.55rem var(--font-display); }
  .edition-summary.panel { padding: clamp(.7rem, 2cqi, 1.1rem); min-width: 0; }
  .empty-message { margin: .75rem 0 0; }
  .edition-bar, .phase-bar, .filters, .actions, .approve { display: flex; align-items: end; flex-wrap: wrap; gap: .65rem; }
  .edition-bar { margin: 0; }
  .edition-bar label { flex: 1 1 15rem; }
  .edition-bar .ghost-link { min-height: 2.75rem; }
  .phase-bar { margin-top: .65rem; padding: .7rem; border: 1px solid var(--line); border-radius: .65rem; background: var(--surface-2); justify-content: space-between; align-items: center; }
  .phase-bar p, .details h3 { margin: 0; overflow-wrap: anywhere; }
  .totals { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: .55rem; margin: .75rem 0; }
  .totals > .panel { margin: 0; padding: clamp(.45rem, 1.5cqi, .85rem); min-width: 0; }
  .totals dt { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; color: var(--muted); font-size: .79rem; }
  .totals dd { margin: .15rem 0 0; font: 750 clamp(1.05rem, 2.8cqi, 1.5rem)/1.15 var(--font-ui); font-variant-numeric: tabular-nums; }
  .vacancy-usage { display: flex; align-items: center; flex-wrap: wrap; gap: .45rem .65rem; font-size: .85rem; }
  .vacancy-usage progress { flex: 1 1 6rem; min-inline-size: 0; accent-color: var(--success); }
  .state { border: 1px solid var(--line); padding: .25rem .55rem; border-radius: 999px; font-size: .8rem; color: var(--text); }
  .state.accepted, .state[data-status='enrolled'] { background: var(--success-light); color: var(--ink); border-color: var(--success); }
  .state[data-status='present'] { background: var(--warning-light); color: var(--ink); border-color: var(--warning); }
  .candidate-heading { margin-block: .95rem .5rem; }
  .candidate-heading h3 { margin: 0; font: 600 1.4rem var(--font-display); }
  .filters label { flex: 1 1 10rem; }
  .filters button, .approve button { min-height: 2.65rem; }
  .filters button.quiet { color: var(--text); background: var(--surface); border: 1px solid var(--line); box-shadow: none; letter-spacing: normal; }
  .filters button.quiet:hover { border-color: var(--accent); }
  label { display: grid; gap: .2rem; min-width: 0; }
  input, select { min-width: 0; }
  .workbench { margin-top: .85rem; display: grid; gap: .75rem; min-width: 0; align-items: start; }
  .entries { list-style: none; margin: 0; padding: 0; display: grid; gap: .45rem; min-width: 0; max-height: 34rem; overflow: auto; }
  .entry { width: 100%; min-height: 44px; background: var(--surface); border: 1px solid var(--line); box-shadow: none; color: var(--text); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .4rem .65rem; text-align: left; letter-spacing: normal; white-space: normal; }
  .entry:hover, .entry.chosen { background: var(--surface-2); border-color: var(--accent); color: var(--text); }
  .entry strong { display: block; overflow-wrap: anywhere; }
  .entry small, .no-entries { color: var(--muted); }
  .details { border: 1px solid var(--line); padding: .9rem; border-radius: .65rem; background: var(--surface); min-width: 0; }
  .details h3 { scroll-margin-top: 8rem; }
  .details dl { display: grid; gap: .45rem; }
  .details dt { font-weight: 600; }
  .details dd { margin: 0; }
  .edit { display: grid; gap: .5rem; }
  .edit fieldset { border: 1px solid var(--line); border-radius: .5rem; padding: .55rem; min-width: 0; }
  .check { display: flex; align-items: center; gap: .4rem; padding: .2rem 0; }
  .check input { width: 1rem; min-height: auto; margin: 0; }
  .approve { margin-top: .8rem; border-top: 1px solid var(--line); padding-top: .75rem; }
  .approve label { flex: 1 1 8rem; }
  .feedback { padding: .65rem; border-radius: .45rem; background: var(--success-light); color: var(--success); }
  .feedback.failed { background: var(--danger-light); color: var(--danger); }
  .review-totals { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .5rem; }
  .review-totals div { background: var(--surface-2); padding: .55rem; border-radius: .45rem; }
  .review-totals .deleting { background: var(--danger-light); }
  .review-totals dd { margin: .25rem 0 0; font-weight: 750; font-variant-numeric: tabular-nums; }
  @container recruitment-studio (min-width: 760px) {
    .workbench:has(.details) { grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); }
  }
  @container recruitment-studio (max-width: 759px) {
    .entries { max-height: 19rem; }
  }
  @container recruitment-studio (max-width: 365px) {
    .totals { grid-template-columns: repeat(2, minmax(0,1fr)); }
  }
</style>

