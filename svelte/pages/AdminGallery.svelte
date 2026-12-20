<script>
  import { onMount } from 'svelte';
  import Icon from '../shared/Icon.svelte';

  let { csrfToken } = $props();
  const base = '/admin/galerias';
  let data = $state({ albums: [], videos: [] });
  let section = $state('images');
  let albumId = $state(null);
  let entryId = $state(null);
  let videoId = $state(null);
  let editor = $state(null);
  let search = $state('');
  let busy = $state(false);
  let ready = $state(false);
  let feedback = $state('');
  let failed = $state(false);
  let upload = $state('');

  const album = $derived(data.albums.find(item => item.id === albumId));
  const entry = $derived(album?.entries.find(item => item.id === entryId));
  const video = $derived(data.videos.find(item => item.id === videoId));
  const filteredVideos = $derived(data.videos.filter(item =>
    (item.title + ' ' + item.youtubeId).toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))
  ));
  const albumFields = (value) => ({
    title: value?.title ?? '', date: value?.date ?? '', venue: value?.venue ?? '',
    published: value?.published ?? false, coverEntry: value?.coverEntry ?? '',
  });
  const entryFields = (value) => ({
    title: value?.title ?? '', videoId: value?.videoId ?? '', published: value?.published ?? false,
    coverPhoto: value?.coverPhoto ?? '',
  });
  const videoFields = (value) => ({ title: value?.title ?? '', youtube: value?.href ?? '', embed: value?.embed ?? false });
  let albumForm = $state(albumFields());
  let entryForm = $state(entryFields());
  let videoForm = $state(videoFields());

  async function request(path, method = 'GET', body) {
    const headers = { Accept: 'application/json', 'X-CSRF-Token': csrfToken };
    if (body) headers['Content-Type'] = body instanceof File ? 'application/octet-stream' : 'application/json';
    const response = await fetch(base + path, {
      method, headers, body: body instanceof File ? body : JSON.stringify(body),
    });
    if (response.redirected) throw new Error('Entre novamente na Secretaria.');
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) {
      throw new Error(payload?.message || (response.status === 413 ? 'O arquivo ultrapassa 12 MB.' : 'Não foi possível concluir a operação.'));
    }
    data = payload;
    return payload;
  }

  async function run(action, success = '') {
    if (busy) return;
    busy = true;
    feedback = '';
    failed = false;
    try {
      await action();
      feedback = success;
    } catch (error) {
      failed = true;
      feedback = error.message;
    } finally {
      busy = false;
      upload = '';
    }
  }

  function load() {
    return run(async () => {
      await request('/api');
      ready = true;
    });
  }

  onMount(() => { load(); });

  function switchSection(next) {
    section = next;
    editor = null;
    feedback = '';
  }

  function editAlbum(value) {
    albumId = value?.id ?? null;
    entryId = null;
    albumForm = albumFields(value);
    editor = 'album';
    feedback = '';
  }

  function editEntry(value) {
    entryId = value?.id ?? null;
    entryForm = entryFields(value);
    editor = 'entry';
    feedback = '';
  }

  function editVideo(value) {
    videoId = value?.id ?? null;
    videoForm = videoFields(value);
    editor = 'video';
    feedback = '';
  }

  function saveAlbum(event) {
    event.preventDefault();
    run(async () => {
      const { id } = await request('/album' + (albumId ? '/' + albumId : ''), 'POST', albumForm);
      editAlbum(data.albums.find(value => value.id === id));
    }, albumForm.published ? 'Álbum publicado.' : 'Álbum salvo como rascunho.');
  }

  function saveEntry(event) {
    event.preventDefault();
    run(async () => {
      const { id } = await request('/album/' + albumId + '/apresentacao' + (entryId ? '/' + entryId : ''), 'POST', entryForm);
      editEntry(data.albums.find(value => value.id === albumId).entries.find(value => value.id === id));
    }, entryForm.published ? 'Apresentação publicada no álbum.' : 'Apresentação salva como rascunho.');
  }

  function saveVideo(event) {
    event.preventDefault();
    run(async () => {
      const { id } = await request('/video' + (videoId ? '/' + videoId : ''), 'POST', videoForm);
      editVideo(data.videos.find(value => value.id === id));
    }, 'Vídeo salvo na biblioteca.');
  }

  function addPhotos(event) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    run(async () => {
      const rejected = [];
      for (const [index, file] of files.entries()) {
        upload = 'Enviando ' + (index + 1) + ' de ' + files.length + '…';
        try {
          await request('/apresentacao/' + entryId + '/foto', 'POST', file);
        } catch (error) {
          rejected.push(file.name + ' — ' + error.message);
        }
      }
      const done = files.length - rejected.length;
      if (rejected.length) throw new Error(done + ' de ' + files.length + ' adicionadas. ' + rejected.join(' • '));
    }, files.length === 1 ? 'Foto adicionada.' : 'Fotos adicionadas.');
  }

  function saveAlt(event, photo) {
    event.preventDefault();
    const alt = new FormData(event.currentTarget).get('alt');
    run(() => request('/foto/' + photo.id, 'POST', { alt }), 'Descrição salva.');
  }

  function remove(path, question, after = () => {}) {
    if (!window.confirm(question)) return;
    run(async () => {
      await request(path, 'DELETE');
      after();
    }, 'Registro removido.');
  }

</script>

<section class="panel gallery-admin" aria-label="Gerenciador de galerias">
  <header class="gallery-admin-header">
    <div class="gallery-admin-tabs" role="group" aria-label="Tipo de acervo">
      <button type="button" class="secondary" aria-pressed={section === 'images'} disabled={busy} onclick={() => switchSection('images')}><Icon name="camera" /> Imagens</button>
      <button type="button" class="secondary" aria-pressed={section === 'videos'} disabled={busy} onclick={() => switchSection('videos')}><Icon name="play" /> Vídeos</button>
    </div>
    {#if ready}
      <button class="primary" type="button" disabled={busy} onclick={() => section === 'images' ? editAlbum() : editVideo()}>
        <Icon name="add" /> {section === 'images' ? 'Novo álbum' : 'Novo vídeo'}
      </button>
    {/if}
  </header>

  <div role="status" class="gallery-admin-feedback" class:error={failed}>{upload || feedback || (!ready && busy ? 'Carregando acervo…' : '')}</div>
  {#if !ready && !busy}<button type="button" class="secondary" onclick={load}>Tentar novamente</button>{/if}

  {#if ready && section === 'images'}
    <div class="gallery-admin-workspace">
      <section class="gallery-admin-directory">
        <h2>Álbuns</h2>
        {#each data.albums as item (item.id)}
          <button type="button" class="gallery-directory-row" aria-pressed={albumId === item.id} disabled={busy} onclick={() => editAlbum(item)}>
            <strong>{item.title}</strong>
            <small>{item.entries.length} {item.entries.length === 1 ? 'apresentação' : 'apresentações'} · {item.published ? 'Publicado' : 'Rascunho'}</small>
          </button>
        {:else}<p>Nenhum álbum cadastrado.</p>{/each}
      </section>
      <div class="gallery-admin-editor">
        {#if editor === 'album'}
          <form onsubmit={saveAlbum}>
            <h2>{album ? 'Editar álbum' : 'Novo álbum'}</h2>
            <fieldset disabled={busy}>
              <label>Título do álbum<input required maxlength="120" placeholder="Ex.: Mostra de Danças 2027" bind:value={albumForm.title}></label>
              <div class="gallery-admin-fields">
                <label>Data<input maxlength="80" placeholder="Ex.: 30 de setembro de 2027" bind:value={albumForm.date}></label>
                <label>Local<input maxlength="120" placeholder="Ex.: Centro de Convenções da UFAC" bind:value={albumForm.venue}></label>
              </div>
              {#if album}
                <label>Capa do álbum
                  <select bind:value={albumForm.coverEntry}>
                    <option value="">Primeira apresentação publicada</option>
                    {#each album.entries as item (item.id)}<option value={item.id}>{item.title}{item.published ? '' : ' (rascunho)'}</option>{/each}
                  </select>
                </label>
                <label class="gallery-admin-check"><input type="checkbox" bind:checked={albumForm.published}> Publicar na galeria</label>
              {/if}
              <div class="gallery-admin-actions">
                <button class="primary" type="submit"><Icon name="save" /> Salvar álbum</button>
                {#if album?.published}<a href={'/galeria/' + album.slug + '/'} target="_blank" rel="noopener">Ver álbum público <Icon name="external" /></a>{/if}
                {#if album}<button class="btn danger" type="button" onclick={() => remove('/album/' + album.id, 'Excluir o álbum e todas as suas apresentações e fotos?', () => { albumId = null; editor = null; })}>Excluir álbum</button>{/if}
              </div>
            </fieldset>
          </form>
          {#if album}
            <section class="gallery-admin-subalbums">
              <header>
                <h2>Apresentações</h2>
                <button type="button" class="secondary" disabled={busy} onclick={() => editEntry()}><Icon name="add" /> Nova apresentação</button>
              </header>
              <p class="gallery-admin-hint">Crie um subálbum para cada apresentação ou registro do evento.</p>
              {#each album.entries as item (item.id)}
                <button type="button" class="gallery-directory-row" disabled={busy} onclick={() => editEntry(item)}>
                  <strong>{item.title}</strong>
                  <small>{item.photos.length} {item.photos.length === 1 ? 'foto' : 'fotos'}{item.video ? ' · 1 vídeo' : ''} · {item.published ? 'Publicada' : 'Rascunho'}</small>
                </button>
              {/each}
            </section>
          {/if}
        {:else if editor === 'entry' && album}
          <button type="button" class="secondary" disabled={busy} onclick={() => editAlbum(album)}><Icon name="arrowLeft" /> {album.title}</button>
          <form onsubmit={saveEntry}>
            <h2>{entry ? 'Editar apresentação' : 'Nova apresentação'}</h2>
            <fieldset disabled={busy}>
              <label>Título da apresentação<input required maxlength="120" placeholder="Ex.: Forró" bind:value={entryForm.title}></label>
              <label>Vídeo associado
                <select bind:value={entryForm.videoId}>
                  <option value="">Sem vídeo</option>
                  {#each data.videos as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
                </select>
              </label>
              {#if entry}
                {#if entry.photos.length}
                  <label>Foto de capa
                    <select bind:value={entryForm.coverPhoto}>
                      <option value="">Primeira foto</option>
                      {#each entry.photos as photo, index (photo.id)}<option value={photo.id}>{index + 1} · {photo.alt || 'Foto sem descrição'}</option>{/each}
                    </select>
                  </label>
                {/if}
                <label class="gallery-admin-check"><input type="checkbox" bind:checked={entryForm.published}> Publicar apresentação</label>
              {/if}
              <div class="gallery-admin-actions">
                <button type="submit" class="primary"><Icon name="save" /> Salvar apresentação</button>
                {#if entry}<button class="btn danger" type="button" onclick={() => remove('/apresentacao/' + entry.id, 'Excluir a apresentação e suas fotos?', () => editAlbum(album))}>Excluir apresentação</button>{/if}
              </div>
            </fieldset>
          </form>
          {#if entry}
            <section class="gallery-admin-subalbums">
              <h2>Fotos</h2>
              <label>Adicionar fotos <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onchange={addPhotos}></label>
              <p class="gallery-admin-hint">JPG, PNG ou WebP. Até 12 MB por arquivo.</p>
              <div class="gallery-admin-photos">
                {#each entry.photos as photo, index (photo.id)}
                  <article>
                    <a href={photo.src} target="_blank" rel="noopener" aria-label={'Abrir original da foto ' + (index + 1)}>
                      <img src={photo.thumbnail} alt={photo.alt} width="320" height="180" loading="lazy" decoding="async">
                    </a>
                    <form onsubmit={(event) => saveAlt(event, photo)}>
                      <label>Descrição da foto {index + 1}<input name="alt" value={photo.alt} maxlength="250" placeholder="Descreva a imagem" disabled={busy}></label>
                      <div class="gallery-admin-actions">
                        <button type="submit" class="secondary" disabled={busy}>Salvar descrição</button>
                        <button type="button" class="btn danger" disabled={busy} onclick={() => remove('/foto/' + photo.id, 'Excluir esta foto da apresentação?', () => { if (entryForm.coverPhoto === photo.id) entryForm.coverPhoto = ''; })}>Excluir</button>
                      </div>
                    </form>
                  </article>
                {/each}
              </div>
            </section>
          {/if}
        {:else}
          <p class="gallery-admin-hint">Selecione um álbum ou crie um para organizar as fotos por apresentação.</p>
        {/if}
      </div>
    </div>
  {:else if ready}
    <div class="gallery-admin-workspace">
      <section class="gallery-admin-directory">
        <h2>Biblioteca de vídeos</h2>
        <label>Buscar vídeo<input type="search" bind:value={search} placeholder="Nome ou ID do YouTube"></label>
        {#each filteredVideos as item (item.id)}
          <button type="button" class="gallery-directory-row" aria-pressed={videoId === item.id} disabled={busy} onclick={() => editVideo(item)}>
            <strong>{item.title}</strong>
            <small>{item.uses} {item.uses === 1 ? 'vínculo' : 'vínculos'} · {item.embed ? 'Player na galeria' : 'Abre no YouTube'}</small>
          </button>
        {:else}<p>{search ? 'Nenhum vídeo encontrado.' : 'Nenhum vídeo cadastrado.'}</p>{/each}
      </section>
      <div class="gallery-admin-editor">
        {#if editor === 'video'}
          <form onsubmit={saveVideo}>
            <h2>{video ? 'Editar vídeo' : 'Novo vídeo'}</h2>
            <fieldset disabled={busy}>
              <label>Título do vídeo<input bind:value={videoForm.title} required maxlength="120" placeholder="Ex.: Forró — Mostra de Danças"></label>
              <label>Link ou ID do YouTube<input bind:value={videoForm.youtube} required maxlength="500" placeholder="https://www.youtube.com/watch?v=…"></label>
              <label class="gallery-admin-check"><input type="checkbox" bind:checked={videoForm.embed}> Usar player na galeria</label>
              <p class="gallery-admin-hint">Marque se o vídeo permite incorporação. Com a opção desmarcada, o botão de reprodução abre o YouTube.</p>
              <div class="gallery-admin-actions">
                <button type="submit" class="primary"><Icon name="save" /> Salvar vídeo</button>
                {#if video}<a href={video.href} target="_blank" rel="noopener">Ver no YouTube <Icon name="external" /></a>{/if}
                {#if video}<button class="btn danger" type="button" onclick={() => remove('/video/' + video.id, 'Excluir o vídeo da biblioteca?', () => { videoId = null; editor = null; })}>Excluir vídeo</button>{/if}
              </div>
            </fieldset>
          </form>
        {:else}
          <p class="gallery-admin-hint">Cadastre o link de um vídeo e vincule-o à apresentação na aba Imagens.</p>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .gallery-admin { padding: clamp(16px, 2.4vw, 24px); }
  .gallery-admin-header, .gallery-admin-tabs, .gallery-admin-actions, .gallery-admin-subalbums header {
    display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
  }
  .gallery-admin-header, .gallery-admin-subalbums header { justify-content: space-between; }
  .gallery-admin :is(.primary, .secondary, .btn) {
    display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 44px;
    padding: 7px 12px; font-size: .86rem; text-transform: none; letter-spacing: normal;
  }
  .gallery-admin button.secondary {
    color: var(--ink); background: var(--surface-2); border: 1px solid var(--control-border); box-shadow: none;
  }
  .gallery-admin .gallery-admin-tabs button[aria-pressed="true"], .gallery-admin button.gallery-directory-row[aria-pressed="true"] {
    border-color: var(--control-accent); color: var(--control-accent); background: var(--control-active);
  }
  .gallery-admin-workspace { display: grid; grid-template-columns: minmax(190px, .65fr) minmax(0, 1.35fr); gap: clamp(16px, 2.5vw, 28px); }
  .gallery-admin h2 { margin: 0 0 10px; color: var(--ink); font: 600 1.45rem/1.2 var(--font-display); }
  .gallery-admin-feedback { padding: 8px 0; color: var(--success); font-size: .89rem; overflow-wrap: anywhere; }
  .gallery-admin-feedback.error { color: var(--danger); }
  .gallery-admin-directory, .gallery-admin-editor { min-width: 0; }
  .gallery-admin-editor { border-inline-start: 1px solid var(--control-border); padding-inline-start: clamp(14px, 2.3vw, 25px); }
  .gallery-admin-editor > form { margin-block: 10px; }
  .gallery-admin button.gallery-directory-row {
    display: grid; width: 100%; gap: 3px; min-height: 48px; margin-block: 5px; padding: 9px 11px;
    border: 1px solid var(--control-border); border-radius: 8px; background: var(--surface-2); color: var(--ink);
    justify-content: stretch; box-shadow: none; white-space: normal;
    text-align: start; font-size: .89rem; letter-spacing: normal; text-transform: none; overflow-wrap: anywhere;
  }
  .gallery-admin button.gallery-directory-row:hover { border-color: var(--control-accent); transform: none; }
  .gallery-directory-row small { color: var(--muted); }
  .gallery-admin :is(fieldset, label) { min-inline-size: 0; margin: 0; }
  .gallery-admin fieldset { display: grid; gap: 12px; border: 0; padding: 0; }
  .gallery-admin label { display: grid; gap: 4px; font-weight: 650; font-size: .84rem; }
  .gallery-admin :is(input:not([type="checkbox"]), select) {
    width: 100%; min-inline-size: 0; min-height: 44px; padding: 8px;
    border: 1px solid var(--control-border); color: var(--ink); background: var(--surface-2); border-radius: 7px; font-size: .88rem;
  }
  .gallery-admin-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); gap: 10px; }
  .gallery-admin label.gallery-admin-check { display: flex; flex-direction: row; align-items: center; gap: 9px; min-height: 40px; }
  .gallery-admin .gallery-admin-check input { width: 18px; height: 18px; min-height: 0; margin: 0; accent-color: var(--control-accent); }
  .gallery-admin-actions a { display: inline-flex; align-items: center; gap: 5px; color: var(--control-accent); }
  .gallery-admin-subalbums { padding-block-start: 17px; margin-block-start: 17px; border-top: 1px solid var(--control-border); }
  .gallery-admin-subalbums header h2 { margin: 0; }
  .gallery-admin-hint { font-size: .87rem; color: var(--muted); }
  .gallery-admin-photos { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 195px), 1fr)); gap: 8px; }
  .gallery-admin-photos article { padding: 8px; border: 1px solid var(--control-border); border-radius: 7px; min-width: 0; }
  .gallery-admin-photos article img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 5px; margin-bottom: 6px; }
  .gallery-admin-photos .gallery-admin-actions { margin-top: 7px; }
  @media (max-width: 820px), (horizontal-viewport-segments: 2) {
    .gallery-admin-workspace { grid-template-columns: minmax(0, 1fr); }
    .gallery-admin-directory { max-height: min(36vh, 20rem); overflow: auto; }
    .gallery-admin-editor { padding: 14px 0 0; border: 0; border-top: 1px solid var(--control-border); }
  }
</style>
