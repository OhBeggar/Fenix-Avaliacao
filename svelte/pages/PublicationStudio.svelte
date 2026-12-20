<script lang="ts">
  import { onMount } from 'svelte';

  type Kind = 'announcement' | 'results';
  type Options = {
    kind: Kind; theme: 'ivory' | 'noir' | 'rose'; format: 'feed' | 'square' | 'story';
    title: string; message: string; guidance: string; accent: string; signature: boolean; decoration: boolean;
  };
  type Settings = { released: boolean; official: Options | null };
  type Preview = { pages: number; page: number; width: number; height: number; released: boolean; draft: boolean; url: string | null; image: string; thumbnails: string[] };
  type EditionChoice = { id: number; title: string };

  let { editionId, editionTitle, csrfToken, editions, busy, onselect, onclose }: {
    editionId: number; editionTitle: string; csrfToken: string; editions: EditionChoice[];
    busy: boolean; onselect: (id: number) => void; onclose: () => void;
  } = $props();
  const endpoint = $derived('/admin/bolsistas/api/' + editionId + '/materiais');
  const initial = (kind: Kind): Options => ({
    kind, theme: kind === 'results' ? 'noir' : 'ivory', format: 'feed',
    title: '', message: '', guidance: '', accent: '', signature: true, decoration: true,
  });
  let kind = $state<Kind>('announcement');
  let layouts = $state<Record<Kind, Options>>({ announcement: initial('announcement'), results: initial('results') });
  let saved = $state<Record<Kind, Options>>({ announcement: initial('announcement'), results: initial('results') });
  const options = $derived(layouts[kind]);
  const dirty = $derived(JSON.stringify(options) !== JSON.stringify(saved[kind]));
  let ready = $state(false);
  let preview = $state<Preview | null>(null);
  let page = $state(0);
  let refreshing = $state(false);
  let view = $state<'editor' | 'preview'>('editor');
  let loadingError = $state('');
  let previewError = $state('');
  let notice = $state('');
  let working = $state(false);
  let showPublish = $state(false);
  let retry = $state(0);
  let zoom = $state(100);
  let fullscreen = $state<HTMLDialogElement>();
  let heading: HTMLHeadingElement;
  let thumbnails = $state<string[]>([]);
  let thumbnailKey = '';
  let scope = $state<'current' | 'all'>('current');
  const saveAllowed = $derived(ready && kind === 'results' && !working && dirty);
  const exportAllowed = $derived(Boolean(preview?.url && !preview.draft && !refreshing && !previewError && !working && (kind !== 'results' || preview.released)));

  function request(path: string, body?: unknown, signal?: AbortSignal) {
    return fetch(endpoint + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? { Accept: 'application/json' }
        : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken, Accept: 'application/json' },
      cache: 'no-store', signal, body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function check(response: Response) {
    if (response.redirected) throw new Error('A sessão da Secretaria expirou.');
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.message || 'Não foi possível concluir a operação.');
    }
    return response;
  }

  async function initialize(signal?: AbortSignal) {
    loadingError = '';
    try {
      const response = await check(await request('', undefined, signal));
      const data: Settings = await response.json();
      if (data.official && !signal?.aborted) {
        layouts.results = { ...data.official };
        saved.results = data.official;
      }
      ready = !signal?.aborted;
    } catch (error) {
      if (!signal?.aborted) loadingError = (error as Error).message;
    }
  }

  onMount(() => {
    heading.focus();
    const controller = new AbortController();
    void initialize(controller.signal);
    return () => controller.abort();
  });

  $effect(() => {
    if (!ready) return;
    const composition = JSON.stringify({ ...options, retry });
    const includeThumbnails = thumbnailKey !== composition;
    const payload = { ...options, page, thumbnails: includeThumbnails };
    const controller = new AbortController();
    refreshing = true;
    previewError = '';
    const timer = window.setTimeout(async () => {
      try {
        const response = await check(await request('/previa', payload, controller.signal));
        const result: Preview = await response.json();
        if (!controller.signal.aborted) {
          if (includeThumbnails || result.pages !== preview?.pages || result.released !== preview?.released) {
            thumbnails = result.thumbnails;
            thumbnailKey = result.pages > 1 && !thumbnails.length ? '' : composition;
          }
          preview = result;
        }
      } catch (error) {
        if (!controller.signal.aborted) previewError = (error as Error).message;
      } finally {
        if (!controller.signal.aborted) refreshing = false;
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  });

  function selectKind(next: Kind) {
    kind = next;
    page = 0;
    preview = null;
    showPublish = false;
    notice = '';
  }

  function restore() {
    layouts[kind] = { ...saved[kind] };
    page = 0;
    showPublish = false;
    notice = 'Configuração restaurada.';
  }

  async function download(fileType: 'png' | 'webp' | 'pdf' | 'zip') {
    if (!exportAllowed || !preview) return;
    working = true;
    notice = '';
    try {
      const response = await check(await request('/exportar', { ...options, fileType, scope, page: preview.page }));
      const file = await response.blob();
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] || 'fenix-' + editionId + '.' + fileType;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      notice = 'Arquivo enviado ao navegador.';
    } catch (error) {
      notice = (error as Error).message;
    } finally {
      working = false;
    }
  }

  async function savePublic() {
    if (!saveAllowed) return;
    working = true;
    showPublish = false;
    notice = '';
    try {
      const response = await check(await request('/configuracao', options));
      const { official }: { official: Options } = await response.json();
      layouts.results = { ...official };
      saved.results = official;
      notice = 'Configuração do resultado salva para a página pública e para o estúdio.';
    } catch (error) {
      notice = (error as Error).message;
    } finally {
      working = false;
    }
  }
</script>

<section class="publication-studio panel" aria-label="Materiais de divulgação" data-view={view}>
  <header class="studio-header">
    <div>
      <h2 tabindex="-1" bind:this={heading}>Materiais de divulgação</h2>
      <p>{editionTitle}</p>
    </div>
    <div class="buttons">
      <label class="sr-only" for="publication-edition">Edição selecionada</label>
      <select id="publication-edition" value={editionId} disabled={busy || working} onchange={(event) => onselect(Number(event.currentTarget.value))}>
        {#each editions as edition (edition.id)}<option value={edition.id}>{edition.title}</option>{/each}
      </select>
      <button type="button" class="ghost-link ui-action" onclick={onclose}>Voltar para a edição</button>
    </div>
  </header>
  {#if loadingError}
    <p role="alert">{loadingError}</p>
    <button type="button" class="ghost-link ui-action" onclick={() => initialize()}>Tentar novamente</button>
  {:else if !ready}
    <p role="status">Carregando materiais…</p>
  {:else}
    <div class="view-switch" role="group" aria-label="Visualização do estúdio">
      <button type="button" class="ghost-link ui-action" aria-pressed={view === 'editor'} onclick={() => { view = 'editor'; }}>Editar</button>
      <button type="button" class="ghost-link ui-action" aria-pressed={view === 'preview'} onclick={() => { view = 'preview'; }}>Prévia</button>
    </div>
    <div class="studio-body">
      <div class="poster-editor" role="region" aria-label="Configurações do cartaz">
        <div class="editor-heading"><h3>Configuração da arte</h3>{#if dirty}<span class="edit-status">Alterações não salvas</span>{/if}</div>
        <fieldset disabled={working}>
        <label>Tipo de material
          <select value={kind} onchange={(event) => selectKind(event.currentTarget.value as Kind)}>
            <option value="announcement">Divulgação das inscrições</option>
            <option value="results">Resultado oficial</option>
          </select>
        </label>
        <div class="options-row">
          <label>Identidade visual
            <select bind:value={options.theme}>
              <option value="ivory">Ivory Editorial</option><option value="noir">Noir Gold</option><option value="rose">Rosé</option>
            </select>
          </label>
          <label>Formato
            <select bind:value={options.format} onchange={() => { page = 0; }}>
              <option value="feed">Feed · 1080 × 1350</option><option value="square">Quadrado · 1080 × 1080</option><option value="story">Stories · 1080 × 1920</option>
            </select>
          </label>
        </div>
        <label>Título da arte <input bind:value={options.title} maxlength="80" placeholder={kind === 'results' ? 'Parabéns aos novos bolsistas' : 'Seja um bolsista!'}></label>
        <label>Mensagem institucional <textarea bind:value={options.message} maxlength="240" rows="2"></textarea></label>
        {#if kind === 'results'}
          <label>Orientações para o início das atividades <textarea bind:value={options.guidance} maxlength="260" rows="2"></textarea></label>
        {/if}
        <div class="accent-row"><label>Cor do título
          <input type="color" aria-label="Cor do título" value={options.accent || (options.theme === 'noir' ? '#eac486' : '#8f2441')} oninput={(event) => { options.accent = event.currentTarget.value; }}>
        </label>
          {#if options.accent}<button type="button" class="ghost-link ui-action" onclick={() => { options.accent = ''; }}>Restaurar cor</button>{/if}
        </div>
        <label class="check"><input type="checkbox" bind:checked={options.signature}> Exibir assinatura institucional</label>
        <label class="check"><input type="checkbox" bind:checked={options.decoration}> Exibir detalhes decorativos</label>
        </fieldset>
        <button type="button" class="ghost-link ui-action" disabled={!dirty || working} onclick={restore}>Restaurar configuração</button>
        {#if kind === 'results'}
          {#if showPublish}
            <p>Após a liberação, a página pública exibe a mensagem e as orientações. As opções visuais ficam salvas neste estúdio para exportação pela Secretaria.</p>
            <div class="buttons">
              <button type="button" class="ghost-link ui-action" onclick={() => { showPublish = false; }}>Cancelar</button>
              <button type="button" class="btn-primary ui-action" disabled={!saveAllowed} onclick={savePublic}>Confirmar configuração</button>
            </div>
          {:else}
            <button type="button" class="ghost-link ui-action" disabled={!saveAllowed} onclick={() => { showPublish = true; }}>Salvar configuração oficial</button>
          {/if}
        {/if}
      </div>
      <div class="poster-output" aria-label="Prévia do cartaz">
        <div class="preview-toolbar">
          <strong>Prévia privada</strong>
          <div class="buttons" role="group" aria-label="Zoom da prévia">
            <button type="button" class="ghost-link ui-action" aria-label="Diminuir zoom" disabled={zoom <= 25} onclick={() => { zoom -= 25; }}>−</button>
            <span aria-live="polite">{zoom}%</span>
            <button type="button" class="ghost-link ui-action" aria-label="Aumentar zoom" disabled={zoom >= 200} onclick={() => { zoom += 25; }}>+</button>
            <button type="button" class="ghost-link ui-action" onclick={() => { zoom = 100; }}>Ajustar à tela</button>
            <button type="button" class="ghost-link ui-action" disabled={!preview} onclick={() => fullscreen?.showModal()}>Tela cheia</button>
          </div>
        </div>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex (a área ampliada precisa aceitar rolagem por teclado) -->
        <div class="poster-stage" tabindex="0" role="region" aria-label="Área de visualização do cartaz" aria-busy={refreshing}>
          {#if previewError}
            <div><p role="alert">{previewError}</p><button type="button" class="ghost-link ui-action" onclick={() => { retry += 1; }}>Gerar prévia novamente</button></div>
          {:else if preview}
            <div class="preview-sheet" style:--poster-ratio={preview.width / preview.height} style:--poster-zoom={zoom / 100}>
              <img src={preview.image} alt={'Prévia do cartaz · página ' + (preview.page + 1) + ' de ' + preview.pages} width={preview.width} height={preview.height}>
            </div>
          {:else}
            <p role="status">Gerando prévia…</p>
          {/if}
        </div>
        {#if preview}
          <div class="preview-meta"><span>{preview.width} × {preview.height} px</span><span role="status">{refreshing ? 'Atualizando prévia…' : 'Prévia atualizada'}</span></div>
          {#if preview.pages > 1}
            <div class="buttons page-tools" role="group" aria-label="Páginas da arte">
              <button type="button" class="ghost-link ui-action" disabled={refreshing || preview.page === 0} onclick={() => { page = preview!.page - 1; }}>Anterior</button>
              <span>{preview.page + 1} de {preview.pages}</span>
              <button type="button" class="ghost-link ui-action" disabled={refreshing || preview.page + 1 === preview.pages} onclick={() => { page = preview!.page + 1; }}>Próxima</button>
            </div>
            {#if thumbnails.length}
              <div class="thumbnails" role="group" aria-label="Miniaturas das páginas">
                {#each thumbnails as thumbnail, index}
                  <button type="button" aria-label={'Ver página ' + (index + 1)} aria-current={preview.page === index ? 'page' : undefined} disabled={refreshing} onclick={() => { page = index; }}>
                    <img src={thumbnail} alt=""><span>{index + 1}</span>
                  </button>
                {/each}
              </div>
            {/if}
          {/if}
        {/if}
      </div>
    </div>
    <div class="export-center">
      <div class="buttons export-tools" role="group" aria-label="Exportar cartaz">
        <strong>Exportar</strong>
        {#if (preview?.pages ?? 0) > 1}
          <label class="sr-only" for="publication-scope">Páginas a exportar</label>
          <select id="publication-scope" bind:value={scope} disabled={working}><option value="current">Página atual</option><option value="all">Conjunto completo</option></select>
        {/if}
        <button type="button" class="btn-primary ui-action" disabled={!exportAllowed || (scope === 'all' && (preview?.pages ?? 0) > 1)} onclick={() => download('png')}>PNG</button>
        <button type="button" class="ghost-link ui-action" disabled={!exportAllowed || (scope === 'all' && (preview?.pages ?? 0) > 1)} onclick={() => download('webp')}>WebP</button>
        <button type="button" class="ghost-link ui-action" disabled={!exportAllowed} onclick={() => download('pdf')}>PDF para impressão</button>
        {#if (preview?.pages ?? 0) > 1}<button type="button" class="ghost-link ui-action" disabled={!exportAllowed} onclick={() => download('zip')}>Todas em ZIP</button>{/if}
      </div>
      {#if preview && !preview.url}<p class="publication-notice">Configure PUBLIC_BASE_URL com o domínio público HTTPS para liberar o QR Code e a exportação.</p>{/if}
      {#if preview?.draft && kind === 'announcement'}<p class="publication-notice">Publique a edição para ativar o link do QR Code e exportar o cartaz.</p>{/if}
      {#if preview?.url}<p class="publication-notice qr-link">Destino do QR Code <a href={preview.url} target="_blank" rel="noopener noreferrer">{preview.url}</a></p>{/if}
      {#if kind === 'results' && preview && !preview.released}
        <p class="publication-notice">A lista e a exportação ficam disponíveis após a finalização e o horário oficial.</p>
        <button type="button" class="ghost-link ui-action" disabled={refreshing} onclick={() => { retry += 1; }}>Verificar liberação</button>
      {/if}
      {#if notice}<p class="publication-notice" role="status">{notice}</p>{/if}
    </div>
    <dialog bind:this={fullscreen} aria-label="Prévia em tela cheia" class="fullscreen-preview">
      <div class="fullscreen-content">
        <button type="button" class="ghost-link ui-action" onclick={() => fullscreen?.close()}>Fechar tela cheia</button>
        {#if preview}<img src={preview.image} alt={'Prévia do cartaz · página ' + (preview.page + 1)}>{/if}
      </div>
    </dialog>
  {/if}
</section>

<style>
  .publication-studio { container: publication / inline-size; display: grid; gap: .7rem; min-width: 0; }
  .publication-studio h2 { margin: 0; font: 650 clamp(1.5rem, 3cqi, 2rem)/1.1 var(--font-display); }
  .publication-studio h3 { margin: 0; font: 650 1.32rem/1.15 var(--font-display); }
  .publication-studio p { margin: .2rem 0 0; }
  .studio-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .6rem; padding-bottom: .65rem; border-bottom: 1px solid var(--line); }
  .studio-header p { color: var(--muted); }
  .studio-header select { min-width: 0; max-width: min(100%, 18rem); }
  .studio-body { --workspace-height: max(20rem, calc(100dvh - 23rem)); display: grid; grid-template-columns: minmax(16rem, .72fr) minmax(0, 1.28fr); gap: .65rem; }
  .poster-editor, .poster-output { display: grid; gap: .5rem; min-width: 0; min-height: 0; padding: .7rem; border: 1px solid var(--line); border-radius: .65rem; }
  .poster-editor { align-content: start; overflow: auto; max-height: var(--workspace-height); overscroll-behavior: contain; }
  .poster-editor fieldset { min-width: 0; border: 0; padding: 0; margin: 0; display: grid; gap: .55rem; }
  .editor-heading { display: flex; align-items: start; justify-content: space-between; gap: .35rem; flex-wrap: wrap; }
  .edit-status { color: var(--control-accent); font-size: .78rem; font-weight: 700; }
  .poster-editor label { display: grid; min-width: 0; gap: .25rem; }
  .poster-editor :is(select, input:not([type="checkbox"]), textarea) { width: 100%; min-width: 0; min-height: 44px; }
  .poster-editor textarea { resize: vertical; }
  .options-row { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .55rem; }
  .poster-editor .check { display: flex; align-items: center; gap: .55rem; min-height: 44px; }
  .poster-editor .check input[type="checkbox"] { flex: 0 0 1.2rem; width: 1.2rem; height: 1.2rem; min-height: 0; margin: 0; accent-color: var(--control-accent); }
  .accent-row, .buttons, .view-switch { display: flex; flex-wrap: wrap; gap: .45rem; align-items: center; }
  .accent-row { align-items: end; }
  .accent-row input { max-width: 80px; }
  .view-switch { display: none; }
  .view-switch [aria-pressed="true"] { background: var(--control-active); color: var(--control-accent); }
  .poster-output { grid-template-rows: auto minmax(9rem, 1fr) repeat(3, auto); height: var(--workspace-height); background: var(--surface-2); }
  .preview-toolbar, .preview-meta { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .15rem .55rem; }
  .preview-meta, .publication-notice { color: var(--muted); font-size: .82rem; overflow-wrap: anywhere; }
  .poster-stage { container-type: size; min-height: 9rem; overflow: auto; display: grid; place-items: start center; padding: .55rem; overscroll-behavior: contain;
    background: radial-gradient(var(--line) 1px, transparent 1px) 0 0 / .85rem .85rem, var(--surface); border: 1px solid var(--line); border-radius: .35rem; }
  .preview-sheet { width: calc(min(100cqw, 100cqh * var(--poster-ratio)) * var(--poster-zoom)); margin-block: auto; justify-self: safe center; }
  .preview-sheet img { display: block; width: 100%; height: auto; box-shadow: 0 3px 16px #0004; }
  .thumbnails { display: flex; gap: .4rem; overflow-x: auto; padding: .2rem; }
  .thumbnails button { display: grid; justify-items: center; gap: .05rem; flex: 0 0 auto; min-width: 44px; padding: .18rem; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: .3rem; }
  .thumbnails img { width: auto; height: 2.15rem; }
  .thumbnails [aria-current="page"] { border-color: var(--control-accent); color: var(--control-accent); }
  .export-center { border-top: 1px solid var(--line); padding-top: .55rem; }
  .export-tools select { width: auto; max-width: 100%; }
  .qr-link a { color: var(--control-accent); }
  .publication-studio :is(button, select) { min-height: 44px; }
  .fullscreen-preview { width: min(96vw, 84rem); height: 94dvh; padding: .6rem; border: 1px solid var(--line); border-radius: .6rem; color: var(--ink); background: var(--surface); }
  .fullscreen-preview::backdrop { background: #130b10d9; }
  .fullscreen-content { display: grid; height: 100%; grid-template-rows: auto minmax(0,1fr); justify-items: center; gap: .55rem; }
  .fullscreen-content img { width: 100%; height: 100%; object-fit: contain; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @container publication (max-width: 43rem) {
    .studio-body { grid-template-columns: minmax(0,1fr); }
    .view-switch { display: flex; }
    .poster-editor { max-height: none; }
    .poster-output { height: max(26rem, 65dvh); }
    [data-view="editor"] .poster-output, [data-view="preview"] .poster-editor { display: none; }
  }
  @container publication (max-width: 23rem) { .options-row { grid-template-columns: minmax(0,1fr); } }
  @media (horizontal-viewport-segments: 2) {
    :global(#admin-app .admin-control.is-dual-pane:has(.publication-studio) .admin-sidebar) { visibility: hidden; }
    :global(#admin-app .is-dual-pane) .publication-studio .view-switch { display: none; }
    :global(#admin-app .is-dual-pane) .publication-studio .studio-body { grid-template-columns: minmax(0,1fr); }
    :global(#admin-app .is-dual-pane) .publication-studio .poster-output { display: grid; }
    :global(#admin-app .is-dual-pane) .publication-studio .poster-editor {
      display: grid; position: fixed; z-index: 9; align-content: start; margin: 0;
      inset: env(viewport-segment-top 0 0, 0px) auto auto env(viewport-segment-left 0 0, 0px);
      width: env(viewport-segment-width 0 0, 50vw); height: env(viewport-segment-height 0 0, 100dvh);
      max-height: none; overflow: auto; background: var(--surface); padding: clamp(.8rem, 2vw, 1.35rem);
    }
  }
</style>
