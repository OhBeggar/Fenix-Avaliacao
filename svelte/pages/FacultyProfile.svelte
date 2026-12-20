<script lang="ts">
  import { onMount } from 'svelte';
  type Profile = {
    displayName: string; slug: string; biography: string; specialties: string;
    experience: string; trajectory: string; portrait: string; portraitAuthorized: boolean;
  };
  type ProfileState = { draft: Profile; revision: number; publishedSlug: string | null; publishedRevision: number | null };
  let { teacherId, request }: { teacherId: number; request: (path: string, body?: Record<string, unknown>) => Promise<ProfileState> } = $props();
  let saved = $state<ProfileState | null>(null);
  let draft = $state<Profile | null>(null);
  let loading = $state(true);
  let error = $state('');
  let feedback = $state('');
  let version = 0;
  const dirty = $derived(Boolean(saved && draft && JSON.stringify(draft) !== JSON.stringify(saved.draft)));
  const prefix = $derived(`/${teacherId}`);

  function receive(result: ProfileState) {
    saved = result;
    draft = { ...result.draft };
  }

  onMount(() => { void load(); });

  async function load() {
    loading = true;
    error = '';
    try { receive(await request(`${prefix}/profile`)); }
    catch (failure) { error = (failure as Error).message; }
    finally { loading = false; }
  }

  async function selectPhoto(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !draft) return;
    const selection = ++version;
    error = '';
    try {
      if (file.size > 6 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw new Error('Use uma imagem JPEG, PNG ou WebP de até 6 MB.');
      }
      const image = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 384 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(scale * image.width));
        canvas.height = Math.max(1, Math.round(scale * image.height));
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('Não foi possível preparar a fotografia.');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let photo = canvas.toDataURL('image/jpeg', .82);
        if (photo.length > 84 * 1024) photo = canvas.toDataURL('image/jpeg', .55);
        if (photo.length > 84 * 1024) throw new Error('Escolha uma imagem menor.');
        if (selection !== version || !draft) return;
        draft.portrait = photo;
        draft.portraitAuthorized = false;
      } finally { image.close(); }
    } catch (failure) {
      if (selection === version) error = (failure as Error).message || 'Não foi possível abrir a imagem.';
    }
  }

  function removePhoto() {
    version++;
    if (!draft) return;
    draft.portrait = '';
    draft.portraitAuthorized = false;
  }

  async function update(action: string) {
    if (!draft || !saved || loading) return;
    const confirmation = action === 'publish' ? 'Publicar os dados e a foto autorizada deste perfil no acervo institucional?' : 'Retirar este perfil do acervo institucional?';
    if (action !== 'draft' && !window.confirm(confirmation)) return;
    loading = true;
    error = feedback = '';
    try {
      receive(await request(`${prefix}/${action}`, {
        ...(action === 'draft' ? draft : { confirmed: true }), revision: saved.revision,
      }));
      feedback = action === 'draft' ? 'Rascunho salvo.' : action === 'publish' ? 'Perfil publicado.' : 'Perfil retirado.';
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      loading = false;
    }
  }
</script>

<div class="faculty-profile">
  {#if error}<p class="faculty-error" role="alert">{error}</p>{/if}
  {#if feedback}<p class="faculty-feedback" role="status">{feedback}</p>{/if}
  {#if draft && saved}
    <p class="faculty-status" class:is-active={saved.publishedSlug}>{saved.publishedSlug ? 'Perfil publicado' : 'Perfil em rascunho'}{saved.publishedSlug && saved.publishedRevision !== saved.revision ? ' · Alterações em rascunho' : ''}</p>
    <form class="faculty-form" onsubmit={event => { event.preventDefault(); update('draft'); }}>
      <fieldset disabled={loading}>
        <label>Nome de exibição<input bind:value={draft.displayName} maxlength="100" /></label>
        <div>
          <label>Endereço do perfil (slug)
            <input bind:value={draft.slug} maxlength="80" placeholder="avaliador-1" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" aria-describedby="faculty-slug-hint" />
          </label>
          <small class="field-hint" id="faculty-slug-hint">Use letras minúsculas sem acentos, números e hífens entre palavras, como em avaliador-1.</small>
        </div>
        <label>Biografia<textarea bind:value={draft.biography} maxlength="1500" rows="3"></textarea></label>
        <label>Especialidades<input bind:value={draft.specialties} maxlength="240" placeholder="Ex.: Forró, bolero" /></label>
        <label>Formação e experiência<textarea bind:value={draft.experience} maxlength="1200" rows="2"></textarea></label>
        <label>Trajetória artística<textarea bind:value={draft.trajectory} maxlength="1200" rows="2"></textarea></label>
        <label>Fotografia institucional<input type="file" accept="image/jpeg,image/png,image/webp" onchange={selectPhoto} /></label>
        {#if draft.portrait}
          <label class="faculty-consent"><input type="checkbox" bind:checked={draft.portraitAuthorized} /> A fotografia foi autorizada para divulgação.</label>
          <button type="button" class="ghost-link" onclick={removePhoto}>Remover fotografia do rascunho</button>
        {/if}
      </fieldset>
      <button type="submit" class="ui-action" disabled={loading || !dirty}>Salvar rascunho</button>
    </form>
    <details class="faculty-preview">
      <summary>Prévia do perfil institucional</summary>
      <article>
        {#if draft.portrait}<img src={draft.portrait} alt="" />{/if}
        <h3>{draft.displayName || 'Nome de exibição'}</h3>
        {#if draft.specialties}<strong>{draft.specialties}</strong>{/if}
        <p>{draft.biography || 'Biografia do professor'}</p>
        {#if draft.experience}<h4>Formação e experiência</h4><p>{draft.experience}</p>{/if}
        {#if draft.trajectory}<h4>Trajetória artística</h4><p>{draft.trajectory}</p>{/if}
      </article>
    </details>
    <div class="faculty-publication">
      <button type="button" disabled={loading || dirty || !saved.revision} onclick={() => update('publish')}>{saved.publishedSlug ? 'Publicar versão salva' : 'Publicar perfil'}</button>
      {#if saved.publishedSlug}
        <a class="ghost-link" href={`/equipe/${saved.publishedSlug}/`} target="_blank" rel="noopener">Ver perfil no site ↗</a>
        <button type="button" class="danger ghost-danger" disabled={loading} onclick={() => update('unpublish')}>Retirar do acervo</button>
      {/if}
    </div>
  {:else if loading}
    <p role="status">Carregando perfil institucional…</p>
  {:else}
    <button type="button" class="ghost-link" onclick={load}>Tentar carregar o perfil novamente</button>
  {/if}
</div>
