<script>
  import { tick } from 'svelte';
  import Icon from '../shared/Icon.svelte';

  let dialog;
  let trigger;
  let item = $state(null);
  let mode = $state('photos');
  let index = $state(0);
  let playing = $state(false);
  let startX = 0;
  let startY = 0;
  let downOutside = false;
  const photo = $derived(item?.photos[index]);

  export async function open(entry, button) {
    trigger = button;
    item = entry;
    index = 0;
    selectMode(entry.photos.length ? 'photos' : 'video');
    await tick();
    if (dialog?.isConnected && !dialog.open) dialog.showModal();
  }

  function cleanup() {
    playing = false;
    item = null;
    trigger?.focus({ preventScroll: true });
    trigger = null;
  }

  function selectMode(value) {
    mode = value;
    playing = false;
  }

  function move(step) {
    const length = item.photos.length;
    index = (index + step + length) % length;
  }

  function handleKey(event) {
    if (mode !== 'photos' || item.photos.length < 2) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }

  function endSwipe(event) {
    const dx = event.changedTouches[0].clientX - startX;
    const dy = event.changedTouches[0].clientY - startY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) move(dx > 0 ? -1 : 1);
  }

  function alignThumbnail(node) {
    const button = node.parentElement;
    const strip = button.parentElement;
    const bounds = button.getBoundingClientRect();
    const region = strip.getBoundingClientRect();
    if (bounds.left < region.left) strip.scrollLeft -= region.left - bounds.left;
    else if (bounds.right > region.right) strip.scrollLeft += bounds.right - region.right;
  }
</script>

<dialog class="gallery-viewer" aria-labelledby="gallery-viewer-title" bind:this={dialog} onclose={cleanup}
  onpointerdown={(event) => (downOutside = event.target === dialog)}
  onclick={(event) => { if (downOutside && event.target === dialog) dialog.close(); }}
  onkeydown={handleKey}>
  {#if item}
    <div class="viewer-content">
      <header class="viewer-toolbar">
        <h2 id="gallery-viewer-title">{item.title}</h2>
        <button type="button" onclick={() => dialog.close()} aria-label="Fechar visualizador"><Icon name="close" size={22} /></button>
      </header>

      {#if item.photos.length && item.video}
        <div class="viewer-switch" role="group" aria-label="Tipo de mídia">
          <button type="button" class="viewer-pill" aria-pressed={mode === 'photos'} onclick={() => selectMode('photos')}>Fotos ({item.photos.length})</button>
          <button type="button" class="viewer-pill" aria-pressed={mode === 'video'} onclick={() => selectMode('video')}>Vídeo</button>
        </div>
      {/if}

      {#if mode === 'photos' && photo}
        <div class="viewer-photo-wrap">
          {#key photo.id}
            <img class="viewer-photo" src={photo.thumbnail || photo.src} alt={photo.alt || item.title} decoding="async" draggable="false"
              ontouchstart={(event) => { startX = event.touches[0].clientX; startY = event.touches[0].clientY; }}
              ontouchend={endSwipe}>
          {/key}
        </div>
        {#if item.photos.length > 1}
          <div class="viewer-navigation">
            <button type="button" aria-label="Foto anterior" onclick={() => move(-1)}><Icon name="chevronLeft" size={22} /></button>
            <p role="status">{index + 1} / {item.photos.length}</p>
            <button type="button" aria-label="Próxima foto" onclick={() => move(1)}><Icon name="chevronRight" size={22} /></button>
          </div>
          <div class="gallery-strip" role="group" aria-label="Miniaturas da apresentação">
            {#each item.photos as media, n (media.id)}
              <button type="button" onclick={() => (index = n)} aria-label={'Foto ' + (n + 1)} aria-current={n === index ? 'true' : undefined}>
                {#if n === index}<span class="viewer-thumb-current" use:alignThumbnail></span>{/if}
                <img src={media.thumbnail} alt="" width="64" height="40" loading="lazy" decoding="async">
              </button>
            {/each}
          </div>
        {:else}
          <p class="viewer-single-count">1 / 1</p>
        {/if}
        <a class="gallery-link gallery-original" href={photo.src} target="_blank" rel="noopener">Abrir original <Icon name="external" size={16} /></a>
      {:else if item.video}
        {#if playing}
          <iframe class="gallery-video-frame" src={'https://www.youtube-nocookie.com/embed/' + item.video.youtubeId + '?autoplay=1'}
            title={item.video.title} referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
        {:else if item.video.embed}
          <button type="button" class="viewer-poster" onclick={() => (playing = true)} aria-label={'Reproduzir ' + item.video.title}>
            <img src={item.video.thumbnail} alt="" width="480" height="360" loading="lazy" decoding="async" onerror={(event) => (event.currentTarget.hidden = true)}>
            <span class="gallery-card-play"><Icon name="play" size={32} /></span>
          </button>
        {:else}
          <a class="viewer-poster" href={item.video.href} target="_blank" rel="noopener" aria-label={'Assistir a ' + item.video.title + ' no YouTube'}>
            <img src={item.video.thumbnail} alt="" width="480" height="360" loading="lazy" decoding="async" onerror={(event) => (event.currentTarget.hidden = true)}>
            <span class="gallery-card-play"><Icon name="play" size={32} /></span>
          </a>
        {/if}
        <a class="gallery-link gallery-original" href={item.video.href} target="_blank" rel="noopener">Abrir no YouTube <Icon name="external" size={16} /></a>
      {/if}
    </div>
  {/if}
</dialog>
