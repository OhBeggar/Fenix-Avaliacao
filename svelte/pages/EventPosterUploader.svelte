<script lang="ts">
  import Icon from '../shared/Icon.svelte';

  type Poster = { file: File; url: string; width: number; height: number };
  let { poster, posterUrl, posterType, posterBytes, disabled, onReading, onSelect, onRemove }: {
    poster?: Poster; posterUrl: string; posterType?: string | null; posterBytes?: number | null;
    disabled: boolean; onReading: (value: boolean) => void;
    onSelect: (value: Poster) => void; onRemove: () => void;
  } = $props();
  const formats: Record<string, string> = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP' };
  const maxBytes = 5 * 1024 * 1024;
  const sizeFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  let picker = $state<HTMLInputElement>();
  let dragging = $state(false);
  let reading = $state(false);
  let error = $state('');
  let dimensions = $state('');
  let reader: FileReader | undefined;
  let active = true;

  const format = $derived(formats[poster?.file.type ?? posterType ?? '']);
  const bytes = $derived(poster?.file.size ?? posterBytes);
  const size = $derived(typeof bytes === 'number'
    ? sizeFormat.format(bytes / (bytes >= 1024 * 1024 ? 1024 * 1024 : 1024)) + (bytes >= 1024 * 1024 ? ' MB' : ' KB') : '');
  $effect(() => () => {
    active = false;
    if (reader?.readyState === FileReader.LOADING) reader.abort();
  });

  async function readPoster(file?: File) {
    if (!file || reading || disabled) return;
    error = '';
    if (!Object.hasOwn(formats, file.type) || !file.size || file.size > maxBytes) {
      error = 'Escolha uma imagem JPG, PNG ou WebP de até 5 MB.';
      return;
    }
    reading = true;
    onReading(true);
    try {
      // Data URLs remain local and are allowed by the current image CSP.
      const url = await new Promise<string>((resolve, reject) => {
        reader = new FileReader();
        reader.onload = () => resolve(String(reader?.result ?? ''));
        reader.onerror = () => reject(new Error('Não foi possível ler o cartaz.'));
        reader.onabort = () => reject(new Error('Leitura cancelada.'));
        reader.readAsDataURL(file);
      });
      if (!active) return;
      const image = new Image();
      image.src = url;
      await image.decode();
      if (active) onSelect({ file, url, width: image.naturalWidth, height: image.naturalHeight });
    } catch {
      if (active) error = 'Não foi possível abrir o cartaz. Escolha outra imagem.';
    } finally {
      reader = undefined;
      if (active) {
        reading = false;
        onReading(false);
      }
    }
  }

  function dragOver(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled || reading ? 'none' : 'copy';
    dragging = !disabled && !reading;
  }

  function dropPoster(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    if (event.dataTransfer && event.dataTransfer.files.length > 1) {
      if (!disabled && !reading) error = 'Selecione um cartaz por vez.';
      return;
    }
    void readPoster(event.dataTransfer?.files[0]);
  }
</script>

<section class="poster-uploader" aria-labelledby="event-poster-title">
  <h3 id="event-poster-title">Cartaz</h3>
  <div class="poster-droparea" class:dragging role="group" aria-label="Envio do cartaz"
    ondragover={dragOver} ondragleave={(event) => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) dragging = false;
    }} ondrop={dropPoster}>
    <Icon name="camera" size={20} />
    <div>
      <p class="drag-copy">Arraste o cartaz ou selecione um arquivo</p>
      <p id="event-poster-requirements">JPG, PNG ou WebP · Até 5 MB</p>
    </div>
    <button type="button" class="ghost-link ui-action" aria-describedby="event-poster-requirements"
      onclick={() => picker?.click()} disabled={disabled || reading}>{posterUrl ? 'Substituir cartaz' : 'Selecionar cartaz'}</button>
    <input bind:this={picker} type="file" aria-label="Arquivo do cartaz" hidden accept={Object.keys(formats).join(',')}
      onchange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        void readPoster(file);
      }} />
  </div>

  {#if reading}<p role="status">Lendo o cartaz…</p>{/if}
  {#if error}<p class="poster-error" role="alert">{error}</p>{/if}
  {#if posterUrl}
    <div class="poster-summary">
      {#key posterUrl}
        <img src={posterUrl} alt="" onload={(event) => {
          const image = event.currentTarget;
          dimensions = image.naturalWidth + ' × ' + image.naturalHeight + ' px';
        }} onerror={() => dimensions = ''} />
      {/key}
      <div>
        <strong>{poster?.file.name ?? 'Cartaz cadastrado'}</strong>
        <p>{[format, size, poster ? poster.width + ' × ' + poster.height + ' px' : dimensions].filter(Boolean).join(' · ')}</p>
      </div>
      <button type="button" class="ghost-link ui-action remove-poster" onclick={() => { error = ''; dimensions = ''; onRemove(); }} disabled={disabled || reading} aria-label="Remover cartaz"><Icon name="trash" size={17} /></button>
    </div>
  {/if}
</section>

<style>
  .poster-uploader { display: grid; gap: 8px; min-width: 0; }
  h3, p { margin: 0; }
  h3 { font: 600 1.22rem var(--font-display, Georgia); }
  p { color: var(--muted); font-size: .85rem; }
  .poster-droparea { display: flex; align-items: center; gap: 9px 12px; flex-wrap: wrap; padding: 10px; border: 1px dashed var(--line-strong, var(--line)); border-radius: var(--radius); }
  .poster-droparea.dragging { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--panel)); }
  .poster-droparea button { margin-inline-start: auto; }
  .poster-droparea input[hidden] { display: none; }
  .poster-summary { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; overflow-wrap: anywhere; }
  .poster-summary img { width: 52px; height: 62px; object-fit: contain; border: 1px solid var(--line); border-radius: 6px; }
  .remove-poster { min-width: 44px; min-height: 44px; padding: 0; justify-content: center; }
  .poster-error { color: var(--danger); font-weight: 700; }
  @media (pointer: coarse) { .drag-copy { display: none; } }
</style>

