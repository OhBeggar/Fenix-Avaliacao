<script>
  import { onMount } from 'svelte';
  import ReceptionStation from './ReceptionStation.svelte';
  import { sessionData } from './storage';

  const params = new URLSearchParams(location.search);
  const isNotes = params.has('notas');
  const mode = isNotes ? 'notas' : 'recepcao';
  const id = Number(params.get(mode));
  const valid = Number.isSafeInteger(id) && id > 0 && !(isNotes && params.has('recepcao'));
  const key = mode + ':' + id;
  const endpoint = '/api/audicao-offline/' + mode + '/' + id;
  const labels = {
    presenca_auxilios: 'Presença nos auxílios',
    comprometimento_eventos: 'Comprometimento em eventos',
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

  let local = $state.raw(null);
  let loaded = $state(false);
  let recoveryError = $state('');
  let status = $state('');
  let reachable = $state(navigator.onLine);
  let busy = $state(false);
  let accessBlocked = $state(false);
  let removedHere = false;
  let personId = $state(0);
  let query = $state('');
  let form = $state({});
  let edits = $state({});
  let now = $state(Date.now());

  const candidates = $derived(local?.candidates || []);
  const person = $derived(candidates.find(candidate => candidate.id === personId));
  const pending = $derived(Object.entries(local?.queue || {}));
  const blockedCount = $derived(pending.filter(([, item]) => Object.hasOwn(item, 'conflict')).length);
  const expired = $derived(Boolean(local && now >= local.expiresAt));
  const visible = $derived(candidates.filter(candidate => {
    const normalized = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    return normalized(candidate.name + ' ' + (candidate.protocol || '')).includes(normalized(query.trim()));
  }));
  const itemKey = (personId, criterion) => personId + '_' + criterion;

  function readValues(record, candidate) {
    if (!candidate || !isNotes) return {};
    return Object.fromEntries(candidate.criteria.map(criterion => [
      criterion, record.queue[itemKey(candidate.id, criterion)]?.value ?? String(candidate.scores[criterion] ?? ''),
    ]));
  }

  function select(candidate) {
    personId = candidate.id;
    form = readValues(local, candidate);
    edits = {};
  }

  function applyLocal(next, keepEdits = false) {
    const before = personId;
    const previousEdits = edits;
    const previousForm = form;
    local = next;
    const selected = next?.candidates.find(candidate => candidate.id === before);
    if (selected) {
      select(selected);
      if (keepEdits) {
        edits = previousEdits;
        for (const criterion of Object.keys(edits)) form[criterion] = previousForm[criterion];
      }
    }
    else {
      personId = 0;
      form = {};
      edits = {};
    }
  }

  async function withSession(action) {
    if (busy) return;
    busy = true;
    recoveryError = '';
    try {
      if (navigator.locks) await navigator.locks.request('avali-offline:' + key, action);
      else await action();
    } catch (error) {
      status = error?.message || 'O armazenamento deste navegador está indisponível.';
      if (error?.name !== 'ConnectionUnavailable') recoveryError = status;
    } finally {
      now = Date.now();
      busy = false;
    }
  }

  async function getJson(method = 'GET', body, csrf) {
    let response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      response = await fetch(endpoint, {
        method, cache: 'no-store',
        signal: controller.signal,
        headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      reachable = false;
      const error = new Error('Servidor indisponível. Os lançamentos gravados neste aparelho continuam pendentes.');
      error.name = 'ConnectionUnavailable';
      throw error;
    } finally {
      clearTimeout(timer);
    }
    reachable = true;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || response.redirected) {
      accessBlocked = response.status === 401 || response.redirected;
      throw new Error(payload.message || 'Atualize a sessão para sincronizar os lançamentos.');
    }
    return payload;
  }

  function sameSession(first, second) {
    return !isNotes || (first.owner === second.owner && first.session === second.session);
  }

  async function cacheWorkspace() {
    if (!navigator.serviceWorker) throw new Error('Abra por HTTPS ou em localhost para preparar o modo offline.');
    await navigator.serviceWorker.register('/audicao-offline/sw.js', { updateViaCache: 'none' });
    let timeout;
    try {
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('O navegador ainda não preparou a tela offline. Tente novamente.')), 12000);
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }

  function prepare() {
    return withSession(async () => {
      status = isNotes ? 'Preparando neste aparelho…' : 'Carregando a lista de inscrições…';
      const { workspace } = await getJson();
      await cacheWorkspace();
      const next = await sessionData(key, prior => {
        if (prior && Object.keys(prior.queue).length && !sameSession(prior, workspace)) {
          throw new Error('Há lançamentos de outra sessão neste aparelho. Confira a fila e fale com a Secretaria antes de remover os dados locais.');
        }
        return { ...workspace, queue: prior?.queue || {} };
      });
      accessBlocked = false;
      applyLocal(next, true);
      removedHere = false;
      status = isNotes
        ? 'Preparado. Você pode reabrir esta página durante uma queda.'
        : 'Recepção pronta. Continue nesta tela se a conexão cair.';
    });
  }

  async function sendPending(prior, csrf, workspace) {
    const queue = Object.entries(prior.queue).filter(([, entry]) => !Object.hasOwn(entry, 'conflict')).slice(0, 150);
    if (!queue.length) {
      return sessionData(key, current => ({ ...workspace, queue: current.queue }));
    }
    let conflicts;
    if (isNotes) {
      const { conflicts: rows } = await getJson('POST', {
        owner: prior.owner, session: prior.session,
        changes: queue.map(([, { id, criterion, base, value }]) => ({ id, criterion, base, value })),
      }, csrf);
      conflicts = new Map(rows.map(({ id, criterion, current }) => [itemKey(id, criterion), current]));
    } else {
      const { rejected } = await getJson('POST', { arrivals: queue.map(([, { id, capturedAt }]) => ({ id, capturedAt })) }, csrf);
      conflicts = new Map(rejected.map(id => [String(id), true]));
    }
    return sessionData(key, current => {
      if (!current || !sameSession(current, workspace)) return current;
      const next = { ...workspace, queue: current.queue };
      const byId = new Map(next.candidates.map(candidate => [candidate.id, candidate]));
      for (const [entryKey, sent] of queue) {
        if (next.queue[entryKey]?.revision !== sent.revision) continue;
        if (conflicts.has(entryKey)) {
          next.queue[entryKey].conflict = conflicts.get(entryKey);
          continue;
        }
        const candidate = byId.get(sent.id);
        if (candidate && isNotes) candidate.scores[sent.criterion] = sent.value;
        else if (candidate) candidate.arrivalAt ||= 'confirmada';
        delete next.queue[entryKey];
      }
      return next;
    });
  }

  function sync(automatic = false) {
    if (!local || (automatic && (!navigator.onLine || accessBlocked))) return;
    return withSession(async () => {
      const prior = await sessionData(key);
      if (!prior) { applyLocal(null); return; }
      const { csrf, workspace } = await getJson();
      if (!sameSession(prior, workspace)) {
        accessBlocked = prior.owner !== workspace.owner;
        throw new Error('A sessão preparada é diferente da sessão atual. Os lançamentos continuam neste aparelho.');
      }
      accessBlocked = false;
      const next = await sendPending(prior, csrf, workspace);
      applyLocal(next, true);
      const count = Object.keys(next.queue).length;
      status = count ? 'Confira os lançamentos pendentes abaixo.' : 'Fila sincronizada com o servidor.';
    });
  }

  function queueNotes(event) {
    event.preventDefault();
    const selected = person;
    if (expired || !selected) return;
    const values = { ...form };
    const originalValues = { ...edits };
    return withSession(async () => {
      const next = await sessionData(key, current => {
        const candidate = current?.candidates.find(candidate => candidate.id === selected.id);
        if (!candidate || !sameSession(local, current)) throw new Error('Prepare a mesma sessão novamente.');
        for (const criterion of Object.keys(originalValues)) {
          const entryKey = itemKey(candidate.id, criterion);
          const value = values[criterion].trim();
          const existing = current.queue[entryKey];
          if (!/^(?:[1-9]|10)?$/.test(value)) throw new Error('Use notas inteiras de 1 a 10.');
          if (existing && (existing.value === value || Object.hasOwn(existing, 'conflict'))) continue;
          const base = existing?.base ?? originalValues[criterion];
          if (value === base) delete current.queue[entryKey];
          else current.queue[entryKey] = { id: candidate.id, criterion, base, value, revision: crypto.randomUUID() };
        }
        return current;
      });
      applyLocal(next);
      status = 'Ficha gravada neste aparelho.';
    }).then(() => sync(true));
  }

  function queueArrival() {
    const selected = person;
    if (expired || !selected || selected.arrivalAt) return;
    return withSession(async () => {
      const next = await sessionData(key, current => {
        const candidate = current?.candidates.find(candidate => candidate.id === selected.id);
        if (!candidate) throw new Error('A inscrição não está na edição preparada.');
        if (!candidate.arrivalAt) current.queue[candidate.id] ||= { id: candidate.id, capturedAt: Date.now(), revision: crypto.randomUUID() };
        return current;
      });
      applyLocal(next);
      status = 'Chegada gravada neste aparelho.';
    }).then(() => sync(true));
  }

  function review(entryKey, keepLocal) {
    return withSession(async () => {
      const next = await sessionData(key, current => {
        const entry = current?.queue[entryKey];
        if (!entry || !Object.hasOwn(entry, 'conflict')) return current;
        if (keepLocal && isNotes) {
          entry.base = entry.conflict;
          entry.revision = crypto.randomUUID();
          delete entry.conflict;
        } else delete current.queue[entryKey];
        return current;
      });
      applyLocal(next, true);
      status = keepLocal ? 'Sua escolha aguarda sincronização.' : 'Lançamento retirado da fila.';
    }).then(() => sync(true));
  }

  function forget() {
    if (!isNotes && pending.length) return;
    if (!confirm('Remover os dados desta sessão do aparelho? Os lançamentos pendentes serão descartados.')) return;
    return withSession(async () => {
      await sessionData(key, () => null);
      applyLocal(null);
      removedHere = true;
      status = 'Dados locais removidos.';
    });
  }

  function resume() {
    if (local) {
      void sync(true);
    } else if (!isNotes && !removedHere && !accessBlocked && navigator.onLine) {
      void prepare();
    }
  }

  onMount(() => {
    if (!valid) { loaded = true; return; }
    void withSession(async () => {
      const record = await sessionData(key, current =>
        current && Date.now() >= current.expiresAt && !Object.keys(current.queue).length ? null : current,
      );
      applyLocal(record);
    }).then(() => {
      loaded = true;
      resume();
    });
    const online = () => { reachable = true; resume(); };
    const offline = () => { reachable = false; };
    const poll = setInterval(() => {
      now = Date.now();
      if (pending.length > blockedCount && document.visibilityState === 'visible') void sync(true);
    }, 15000);
    addEventListener('online', online);
    addEventListener('offline', offline);
    return () => {
      clearInterval(poll);
      removeEventListener('online', online);
      removeEventListener('offline', offline);
    };
  });
</script>

<svelte:head>
  <title>{isNotes ? 'Notas da audição' : 'Recepção da audição'} | Avali</title>
</svelte:head>

<main class:reception={!isNotes}>
  <header>
    <p class="brand">avali<span>.</span> <span class="separator">/</span> {isNotes ? 'Modo offline' : 'Secretaria'}</p>
    <strong class:offline={!reachable}>{reachable ? 'Conectado' : 'Sem internet'}</strong>
  </header>
  <h1>{isNotes ? 'Notas da audição' : 'Recepção'}</h1>
  {#if local && !accessBlocked}<p class="title">{local.title}</p>{/if}
  {#if !valid}
    <p>Abra a recepção pela edição de bolsistas na Secretaria ou acesse a ficha de avaliação.</p>
  {:else if !loaded}
    <p role="status">Abrindo dados deste aparelho…</p>
  {:else}
    {#if status && (isNotes || !local || accessBlocked || expired)}<p class="notice" role="status">{status}</p>{/if}
    {#if recoveryError && !isNotes && local && !accessBlocked && !expired}<p class="notice" role="alert">{recoveryError}</p>{/if}
    {#if !local || accessBlocked}
      <section>
        <h2>{isNotes ? 'Preparar neste aparelho' : 'Lista de inscrições'}</h2>
        {#if isNotes}
          <p>Entre com sua conta e faça a preparação enquanto estiver conectado. Os dados ficam disponíveis neste navegador. Use um aparelho com bloqueio de tela.</p>
        {:else if !busy}
          <p>{accessBlocked ? 'Entre na Secretaria e volte para carregar a lista.' : 'Conecte-se para carregar a lista de inscrições neste aparelho.'}</p>
        {/if}
        <button type="button" onclick={prepare} disabled={busy}>{isNotes ? 'Preparar neste aparelho' : 'Carregar inscrições'}</button>
        {#if accessBlocked}
          <a href={isNotes ? '/avaliacao' : '/admin/login'} target="_blank" rel="noopener">Entrar novamente</a>
        {/if}
      </section>
    {:else if !isNotes}
      {#if pending.length}
        <p class="arrival-queue" role="status">
          {pending.length === 1 ? '1 chegada aguarda envio' : pending.length + ' chegadas aguardam envio'}.
          {#if blockedCount}Confira as pendências nas opções da recepção.{/if}
        </p>
      {/if}
      {#if expired}
        <p class="notice" role="status">Atualize a lista com internet para continuar a registrar chegadas.</p>
        <button type="button" onclick={prepare} disabled={busy || !reachable}>Atualizar lista</button>
      {:else}
        <ReceptionStation {candidates} {person} queue={local.queue} {busy}
          onselect={select} onclear={() => { personId = 0; }} onregister={queueArrival} />
      {/if}
      <footer class="reception-footer">
        <a href="/admin#bolsistas">Voltar a Bolsistas</a>
        <details>
          <summary>Opções da recepção</summary>
          <div class="reception-options">
            {#if pending.length > blockedCount && reachable}
              <button class="quiet" type="button" disabled={busy} onclick={() => sync()}>Tentar enviar pendências</button>
            {/if}
            <button class="quiet" type="button" disabled={busy || !reachable} onclick={prepare}>Atualizar lista</button>
            {#if !pending.length}<button class="quiet" type="button" disabled={busy} onclick={forget}>Remover lista deste aparelho</button>{/if}
            {#each pending.filter(([, entry]) => Object.hasOwn(entry, 'conflict')) as [entryKey, entry] (entryKey)}
              <div class="conflict">
                <strong>{candidates.find(candidate => candidate.id === entry.id)?.name || 'Inscrição ' + entry.id}</strong>
                <p>A chegada não foi confirmada. Confira com a Secretaria.</p>
                <button class="quiet" type="button" disabled={busy} onclick={() => review(entryKey, false)}>Retirar pendência deste aparelho</button>
              </div>
            {/each}
          </div>
        </details>
      </footer>
    {:else}
      <section class="queue">
        <div>
          <h2>{pending.length} {pending.length === 1 ? 'lançamento pendente' : 'lançamentos pendentes'}</h2>
          <p>{pending.length ? 'Salvos neste aparelho. A confirmação depende do servidor.' : 'Sem lançamentos na fila deste aparelho.'}</p>
        </div>
        {#if isNotes || pending.length}
          <button type="button" onclick={() => sync()} disabled={busy}>Sincronizar agora</button>
        {/if}
      </section>
      {#if expired}
        <p class="notice">O período da preparação expirou. Sincronize ou prepare novamente para continuar.</p>
      {:else}
        <div class="workspace">
          <section class="roster">
            <h2>Candidatos</h2>
            <label>
              {isNotes ? 'Buscar nome' : 'Buscar nome ou inscrição'}
              <input type="search" bind:value={query}>
            </label>
            <ul>
              {#each visible as candidate (candidate.id)}
                <li><button class="person" type="button" disabled={busy} aria-pressed={candidate.id === personId} onclick={() => select(candidate)}>
                  <span>{candidate.name}</span>
                  {#if candidate.protocol}<small>{candidate.protocol}{candidate.arrivalAt ? ' · Chegada confirmada' : local.queue[candidate.id] ? ' · Pendente' : ''}</small>{/if}
                </button></li>
              {:else}<li>Nenhum candidato encontrado.</li>{/each}
            </ul>
          </section>
          <section>
            {#if !person}
              <p>Selecione um candidato para {isNotes ? 'preencher a ficha' : 'registrar a chegada'}.</p>
            {:else}
              <h2>{person.name}</h2>
              {#if isNotes}
                <form onsubmit={queueNotes}>
                  <div class="scores">
                    {#each person.criteria as criterion (criterion)}
                      {@const queued = local.queue[itemKey(person.id, criterion)]}
                      <label>{labels[criterion] || criterion}
                        <input type="text" inputmode="numeric" pattern="([1-9]|10)?" maxlength="2" value={form[criterion]} oninput={(event) => {
                          edits[criterion] ??= form[criterion];
                          form[criterion] = event.currentTarget.value;
                        }} disabled={busy || Boolean(queued && Object.hasOwn(queued, 'conflict'))}>
                        {#if queued}<small>{Object.hasOwn(queued, 'conflict') ? 'Conferir divergência' : 'Pendente'}</small>{/if}
                      </label>
                    {/each}
                  </div>
                  <button type="submit" disabled={busy || !Object.keys(edits).length}>Salvar ficha</button>
                </form>
              {:else}
                <p>Inscrição {person.protocol}</p>
                <button type="button" disabled={busy || Boolean(person.arrivalAt || local.queue[person.id])} onclick={queueArrival}>
                  {person.arrivalAt ? 'Chegada confirmada' : local.queue[person.id] ? 'Chegada pendente' : 'Registrar chegada'}
                </button>
              {/if}
            {/if}
          </section>
        </div>
      {/if}
      {#if blockedCount}
        <section>
          <h2>Lançamentos para conferir</h2>
          {#each pending.filter(([, entry]) => Object.hasOwn(entry, 'conflict')) as [entryKey, entry] (entryKey)}
            <div class="conflict">
              <strong>{candidates.find(candidate => candidate.id === entry.id)?.name || 'Inscrição ' + entry.id}</strong>
              {#if isNotes}
                <p>{labels[entry.criterion] || entry.criterion} · Neste aparelho {entry.value || 'em branco'} · No servidor {entry.conflict || 'em branco'}</p>
                <button class="quiet" type="button" disabled={busy} onclick={() => review(entryKey, true)}>Enviar minha nota</button>
                <button class="quiet" type="button" disabled={busy} onclick={() => review(entryKey, false)}>Manter nota do servidor</button>
              {:else}
                <p>O servidor não confirmou esta inscrição. Confira na Secretaria.</p>
                <button class="quiet" type="button" disabled={busy} onclick={() => review(entryKey, false)}>Retirar da fila deste aparelho</button>
              {/if}
            </div>
          {/each}
        </section>
      {/if}
      <footer>
        {#if !isNotes}<a href="/admin#bolsistas">Voltar a Bolsistas</a>{/if}
        <button class="quiet" type="button" onclick={prepare} disabled={busy}>{isNotes ? 'Atualizar dados preparados' : 'Atualizar lista'}</button>
        <button class="quiet" type="button" onclick={forget} disabled={busy}>Remover dados deste aparelho</button>
      </footer>
    {/if}
  {/if}
</main>

<style>
  .reception { max-width: 36rem; --station-icon: #961f40; --confirmed-surface: #e4f4ea; --confirmed-ink: #154d36; --waiting-surface: #faedcf; --waiting-ink: #654213; }
  :global([data-theme="dark"]) .reception { --station-icon: #ffb0c6; --confirmed-surface: #1d3e30; --confirmed-ink: #b9ebcf; --waiting-surface: #46331d; --waiting-ink: #f8df9d; }
  .arrival-queue { color: var(--waiting-ink); background: var(--waiting-surface); padding: .65rem .8rem; border-radius: .55rem; }
  .reception-footer { justify-content: space-between; align-items: flex-start; font-size: .92rem; }
  .reception-footer a { margin-left: 0; }
  .reception-footer details { flex: 0 1 auto; max-width: 100%; }
  .reception-footer details[open] { flex-basis: 100%; }
  .reception-footer summary { cursor: pointer; }
  .reception-options { display: grid; gap: .6rem; padding-top: .6rem; }
  :global(*) { box-sizing: border-box; }
  :global(body) { margin: 0; background: #f7f1eb; color: #281d1d; font-family: system-ui, sans-serif; transition: none; }
  :global([data-theme="dark"] body) { background: #1b1214; color: #f7eae3; }
  main { --surface: #fffaf7; --border: #dfd1ca; --accent: #a01d40; --tint: #f5e1e7; width: min(100% - 2rem, 65rem); margin-inline: auto; padding: 1rem 0 2rem; }
  :global([data-theme="dark"]) main { --surface: #291d20; --border: #564147; --accent: #a01d40; --tint: #552937; }
  header, footer, .queue { display: flex; gap: .75rem; align-items: center; flex-wrap: wrap; justify-content: space-between; }
  header { border-bottom: 1px solid var(--border); }
  .brand { font-weight: 750; }
  .brand span { color: #c14c69; }
  .brand .separator { margin-inline: .35rem; color: inherit; opacity: .55; }
  header strong { font-size: .84rem; padding: .35rem .6rem; background: var(--surface); border-radius: .4rem; }
  header strong.offline, .notice { background: var(--tint); }
  h1 { margin: 1.15rem 0 .4rem; font: bold clamp(1.8rem, 5vw, 2.9rem)/1.12 Georgia, serif; }
  h2 { margin: 0 0 .45rem; font-size: 1.1rem; }
  p { line-height: 1.45; margin: .45rem 0 .8rem; }
  .title { font-weight: 650; }
  .notice { padding: .65rem .8rem; border-radius: .4rem; }
  section { padding: 1rem; border: 1px solid var(--border); border-radius: .65rem; background: var(--surface); margin-top: .8rem; min-width: 0; }
  .queue p { margin-bottom: 0; }
  .workspace { display: grid; grid-template-columns: minmax(14rem, .85fr) minmax(17rem, 1.4fr); gap: .8rem; }
  label { display: grid; gap: .28rem; font-size: .9rem; font-weight: 650; }
  input, button { font: inherit; }
  input { width: 100%; color: inherit; background: var(--surface); border: 1px solid var(--border); border-radius: .35rem; padding: .55rem; min-height: 2.65rem; }
  button { color: white; background: var(--accent); border: 1px solid transparent; border-radius: .4rem; padding: .55rem .75rem; min-height: 2.65rem; font-weight: 650; cursor: pointer; }
  :focus-visible { outline: 2px solid #ca5572; outline-offset: 2px; }
  button:disabled { opacity: .6; cursor: default; }
  button.quiet, button.person { background: var(--surface); color: inherit; border-color: var(--border); }
  button.person { width: 100%; display: grid; text-align: left; }
  button.person[aria-pressed="true"] { background: var(--tint); }
  .roster > label { margin-top: .5rem; }
  ul { list-style: none; padding: 0; margin: .7rem 0 0; display: grid; gap: .35rem; max-height: 19rem; overflow: auto; }
  small { font-weight: 400; }
  .scores { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .6rem; margin-bottom: .75rem; }
  .conflict { border-top: 1px solid var(--border); padding: .65rem 0; }
  footer { margin-top: 1rem; justify-content: flex-end; }
  a { color: inherit; margin-left: .5rem; }
  @media (max-width: 40rem) { .workspace { grid-template-columns: 1fr; } ul { max-height: 10.5rem; } }
</style>
