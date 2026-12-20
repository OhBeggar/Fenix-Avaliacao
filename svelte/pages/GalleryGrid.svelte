<script>
  import Icon from '../shared/Icon.svelte';
  import GalleryViewer from './GalleryViewer.svelte';

  let { entries } = $props();
  let search = $state('');
  let viewer;
  const normalize = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const filtered = $derived(entries.filter(entry =>
    normalize(entry.title + ' ' + (entry.video?.title ?? '')).includes(normalize(search.trim()))
  ));
</script>

<div class="gallery-filter" role="search" aria-label="Pesquisar no álbum">
  <label for="gallery-search">Buscar apresentação</label>
  <input id="gallery-search" type="search" bind:value={search} placeholder="Ex.: Bachata" autocomplete="off" aria-controls="gallery-results">
  <p role="status">{filtered.length} {filtered.length === 1 ? 'apresentação' : 'apresentações'}</p>
</div>
{#if !filtered.length}
  <p class="gallery-empty">{search ? 'Nenhuma apresentação corresponde à busca.' : 'Este álbum ainda não tem apresentações.'}</p>
{/if}
<ul class="gallery-photos" id="gallery-results" aria-label="Apresentações">
  {#each filtered as item (item.id)}
    <li>
      <button type="button" class="gallery-card" onclick={(event) => viewer.open(item, event.currentTarget)}>
        <span class="gallery-card-media">
          <img src={item.cover.thumbnail ?? item.cover.src} alt="" width="800" height="450" loading="lazy" decoding="async"
            onerror={(event) => (event.currentTarget.hidden = true)}>
          {#if !item.photos.length}<span class="gallery-card-play"><Icon name="play" size={26} /></span>{/if}
          <span class="gallery-badge" class:video-only={!item.photos.length}>
            {#if item.photos.length}{item.photos.length} {item.photos.length === 1 ? 'foto' : 'fotos'}{/if}
            {#if item.video}{item.photos.length ? ' · ' : ''}1 vídeo{/if}
          </span>
        </span>
        <strong>{item.title}</strong>
      </button>
    </li>
  {/each}
</ul>
<GalleryViewer bind:this={viewer} />
