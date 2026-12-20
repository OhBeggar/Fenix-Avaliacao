
<script>
  import { tick } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import RecruitmentCamera from '../pages/RecruitmentCamera.svelte';

  let { candidates, person, queue, busy, onselect, onclear, onregister } = $props();
  let step = $state('start');
  let query = $state('');
  let message = $state('');
  let heading = $state();
  let search = $state();
  let scannerButton = $state();
  let scanAttempt = 0;

  const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const matches = $derived(query.trim().length >= 2
    ? candidates.filter(({ name, protocol }) => normalize(name + ' ' + protocol).includes(normalize(query.trim())))
    : []);
  const queued = $derived(person ? queue[person.id] : null);
  const rejected = $derived(queued && Object.hasOwn(queued, 'conflict'));

  async function show(next, feedback = '') {
    scanAttempt += 1;
    onclear();
    query = '';
    step = next;
    message = feedback;
    await tick();
    if (next === 'search') search?.focus();
    else if (next === 'start') scannerButton?.focus();
    else heading?.focus();
  }

  async function verify(candidate) {
    onselect(candidate);
    step = 'confirm';
    message = '';
    await tick();
    heading?.focus();
  }

  async function scan(code) {
    const attempt = ++scanAttempt;
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
      if (attempt !== scanAttempt) return;
      const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
      const candidate = candidates.find(candidate => candidate.codeHash === hash);
      if (candidate) await verify(candidate);
      else await show('start', 'Este QR não aparece na lista. Confira a inscrição pelo nome ou pelo número.');
    } catch {
      if (attempt === scanAttempt) await show('start', 'Não foi possível ler este QR. Busque a inscrição pelo nome ou pelo número.');
    }
  }
</script>

<section class="station" aria-label="Registrar chegadas">
  {#if step === 'start'}
    <div class="start">
      <div class="symbol" aria-hidden="true"><Icon name="camera" size={36} /></div>
      <h2>Quem está chegando?</h2>
      <p>{message || 'Peça o comprovante de inscrição.'}</p>
      {#if message}<span class="sr-only" role="alert">{message}</span>{/if}
      <button class="primary" type="button" bind:this={scannerButton} onclick={() => show('scan')}>Ler QR Code</button>
      <button class="secondary" type="button" onclick={() => show('search')}>Buscar por nome ou número</button>
    </div>
  {:else if step === 'scan'}
    <h2 tabindex="-1" bind:this={heading}>Escaneie o comprovante</h2>
    <RecruitmentCamera onscan={scan} onclose={() => show('start')} />
    <button class="secondary alternate" type="button" onclick={() => show('search')}>Buscar por nome ou número</button>
  {:else if step === 'search'}
    <h2>Buscar inscrição</h2>
    <label for="arrival-search">Nome ou número de inscrição</label>
    <input id="arrival-search" type="search" bind:this={search} bind:value={query} autocomplete="off">
    {#if query.trim().length >= 2}
      <ul aria-label="Inscrições encontradas">
        {#each matches as candidate (candidate.id)}
          <li>
            <button class="secondary result" type="button" onclick={() => verify(candidate)}>
              <strong>{candidate.name}</strong>
              <span>{candidate.protocol}{candidate.arrivalAt ? ' · Já presente' : queue[candidate.id] ? ' · Salva neste aparelho' : ''}</span>
            </button>
          </li>
        {:else}
          <li role="status">Nenhuma inscrição encontrada.</li>
        {/each}
      </ul>
    {/if}
    <button class="secondary alternate" type="button" onclick={() => show('start')}>Voltar</button>
  {:else if person}
    {#if person.arrivalAt || queued}
      <div class="result-message" class:confirmed={Boolean(person.arrivalAt)} role="status">
        <strong>{person.arrivalAt ? 'Chegada confirmada' : rejected ? 'Verificar com a Secretaria' : 'Chegada salva neste celular'}</strong>
        {#if queued && !person.arrivalAt && !rejected}
          <p>O envio será automático quando a conexão voltar.</p>
        {/if}
      </div>
    {:else}
      <p class="prompt">Confira o nome no comprovante.</p>
    {/if}
    <h2 class="person" tabindex="-1" bind:this={heading}>{person.name}</h2>
    <p>Inscrição {person.protocol}</p>
    {#if person.arrivalAt || queued}
      <button class="primary" type="button" onclick={() => show('scan')}>Escanear próximo QR</button>
      <button class="secondary" type="button" onclick={() => show('search')}>Buscar outra inscrição</button>
    {:else}
      <button class="primary" type="button" disabled={busy} onclick={onregister}>Registrar chegada</button>
      <button class="secondary" type="button" onclick={() => show('start')}>Cancelar</button>
    {/if}
  {:else}
    <p role="status">Esta inscrição saiu da lista.</p>
    <button class="secondary" type="button" onclick={() => show('start')}>Voltar</button>
  {/if}
</section>

<style>
  .station { margin-top: .8rem; padding: clamp(1rem, 4vw, 2rem); background: var(--surface); border: 1px solid var(--border); border-radius: .9rem; }
  .station h2 { font: 700 clamp(1.4rem, 5vw, 1.9rem)/1.15 Georgia, serif; margin: 0 0 .55rem; }
  .station p { line-height: 1.45; }
  .start { text-align: center; }
  .symbol { width: 4.35rem; height: 4.35rem; display: grid; place-items: center; margin: .1rem auto .9rem; color: var(--station-icon); background: var(--tint); border-radius: 1.05rem; }
  .station button { width: 100%; min-height: 3.15rem; margin-top: .55rem; padding: .7rem .85rem; border: 1px solid var(--action-border, transparent); border-radius: .6rem; font: inherit; font-weight: 700; cursor: pointer; }
  .primary { background: var(--accent); color: #fff; }
  .secondary { background: var(--surface); color: inherit; --action-border: var(--border); }
  .station button:disabled { opacity: .55; }
  .alternate { margin-top: 1rem !important; }
  label { display: block; margin: .85rem 0 .4rem; font-weight: 650; }
  input { width: 100%; min-height: 3.1rem; padding: .55rem; font: inherit; color: inherit; background: transparent; border: 1px solid var(--border); border-radius: .5rem; }
  :focus-visible { outline: 2px solid var(--station-icon); outline-offset: 3px; }
  ul { list-style: none; padding: 0; margin: .5rem 0 0; max-height: min(40vh, 19rem); overflow: auto; }
  .station .result { display: grid; text-align: left; gap: .2rem; }
  .result span { font-size: .875rem; font-weight: 500; }
  .prompt { margin-top: 0; }
  .result-message { margin: 0 0 1rem; padding: .75rem .85rem; border-radius: .5rem; color: var(--waiting-ink); background: var(--waiting-surface); }
  .result-message.confirmed { color: var(--confirmed-ink); background: var(--confirmed-surface); }
  .result-message p { margin: .25rem 0 0; font-size: .875rem; }
  .person { overflow-wrap: anywhere; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>