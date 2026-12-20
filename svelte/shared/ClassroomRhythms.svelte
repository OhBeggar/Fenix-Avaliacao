<script>
  import { tick, untrack } from 'svelte';
  import rhythmCatalog from '../../src/data/ritmos.json';
  import { readClassroomRhythms, writeClassroomRhythms } from '../../src/utils/classroom-rhythms.mjs';
  import { scheduleRhythmKey } from '../../src/utils/schedule-rhythms.mjs';
  import Icon from './Icon.svelte';

  let { existing, action, csrfToken, classId } = $props();
  const catalog = rhythmCatalog.map(rhythm => rhythm.nome);
  const original = readClassroomRhythms(untrack(() => existing), catalog).map((name, id) => ({ name, id }));

  let items = $state([...original]);
  let selected = $state('');
  let feedback = $state('');
  let list = $state();
  let catalogControl = $state();
  let submitting = $state(false);
  let dragging = $state(null);
  let dropTarget = $state(null);
  let nextId = original.length;

  const names = $derived(items.map(item => item.name));
  const dirty = $derived(names.length !== original.length || names.some((name, i) => name !== original[i].name));
  const available = $derived(catalog.filter(name => !names.some(item => scheduleRhythmKey(item) === scheduleRhythmKey(name))));

  async function add() {
    if (!available.includes(selected)) return;
    const item = { name: selected, id: nextId++ };
    items = [...items, item];
    feedback = `${selected} foi adicionado à posição ${items.length}.`;
    selected = '';
    await tick();
    if (catalogControl.disabled) list.lastElementChild.querySelector('button:not(:disabled)')?.focus();
    else catalogControl.focus();
  }

  function reorder(index, destination) {
    if (destination < 0 || destination >= items.length || index === destination) return false;
    const reordered = [...items];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(destination, 0, moved);
    items = reordered;
    feedback = `${moved.name} agora está na posição ${destination + 1}.`;
    return true;
  }

  async function move(index, offset) {
    const destination = index + offset;
    if (!reorder(index, destination)) return;
    await tick();
    const controls = list.children[destination].querySelectorAll('.classroom-rhythm-actions button');
    const control = controls[offset < 0 ? 0 : 1];
    (control.disabled ? controls[offset < 0 ? 1 : 0] : control).focus();
  }

  function beginDrag(event, index) {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    dragging = index;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function trackDrag(event) {
    if (dragging === null) return;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-rhythm-index]');
    dropTarget = row?.parentElement === list ? Number(row.dataset.rhythmIndex) : null;
  }

  function endDrag() {
    dragging = null;
    dropTarget = null;
  }

  function drop(event) {
    if (dragging === null) return;
    trackDrag(event);
    if (dropTarget !== null) reorder(dragging, dropTarget);
    endDrag();
  }

  async function remove(index) {
    feedback = `${items[index].name} foi removido.`;
    items = items.filter((_, i) => i !== index);
    await tick();
    const next = list?.children[Math.min(index, items.length - 1)];
    (next?.querySelector('button:last-child') || catalogControl)?.focus();
  }

  async function restore() {
    items = [...original];
    selected = '';
    feedback = 'Ordem salva restaurada.';
    await tick();
    (catalogControl.disabled ? list?.querySelector('button:not(:disabled)') : catalogControl)?.focus();
  }

  function warnUnsaved(event) {
    if (dirty && !submitting) event.preventDefault();
  }
</script>

<svelte:window onbeforeunload={warnUnsaved} onpageshow={() => submitting = false} />

{#snippet sequence()}
  {#if items.length}
    <ol class="classroom-rhythms" bind:this={list}>
      {#each items as item, index (item.id)}
        <li data-rhythm-index={index} class:drop-target={dropTarget === index && dragging !== index}>
          <span class="classroom-rhythm-name">{item.name}</span>
          {#if action}
            <div class="classroom-rhythm-actions">
              <span class="classroom-drag-grip" title={`Arrastar ${item.name}`} aria-hidden="true"
                onpointerdown={(event) => beginDrag(event, index)} onpointermove={trackDrag} onpointerup={drop}
                onlostpointercapture={endDrag}><Icon name="more" size={16} /></span>
              <button type="button" class="ghost-link ui-action" aria-label={`Subir ${item.name}`} disabled={!index} onclick={() => move(index, -1)}>↑</button>
              <button type="button" class="ghost-link ui-action" aria-label={`Descer ${item.name}`} disabled={index === items.length - 1} onclick={() => move(index, 1)}>↓</button>
              <button type="button" class="ghost-link ui-action" aria-label={`Remover ${item.name}`} onclick={() => remove(index)}><Icon name="close" size={16} /></button>
            </div>
          {/if}
        </li>
      {/each}
    </ol>
  {:else}
    <p>Nenhum ritmo cadastrado.</p>
  {/if}
{/snippet}

<h2>Ritmos da audição</h2>
{#if action}
  <form action={action} method="POST" onsubmit={(event) => {
    if (!dirty) event.preventDefault();
    else submitting = true;
  }}>
    <input type="hidden" name="_csrf" value={csrfToken} />
    {#if classId}<input type="hidden" name="turmaId" value={classId} />{/if}
    <input type="hidden" name="ritmosAvaliados" value={writeClassroomRhythms(names)} />
    {@render sequence()}
    <div class="classroom-rhythm-picker">
      <label>Ritmo do catálogo
        <select bind:this={catalogControl} bind:value={selected} disabled={!available.length}>
          <option value="">{available.length ? 'Selecione um ritmo' : 'Todos os ritmos do catálogo já estão na lista'}</option>
          {#each available as name (name)}<option value={name}>{name}</option>{/each}
        </select>
      </label>
      <button type="button" class="ghost-link ui-action" disabled={!selected} onclick={add}><Icon name="add" size={16} /> Adicionar</button>
    </div>
    <p class="classroom-sr-only" role="status">{feedback}</p>
    {#if dirty}
      <div class="classroom-save">
        <strong>Alterações de ritmos não salvas</strong>
        <div class="classroom-save-actions">
          <button type="button" class="ghost-link ui-action" onclick={restore}>Restaurar</button>
          <button type="submit" class="ui-action" disabled={submitting}><Icon name="save" size={16} /> Salvar ritmos</button>
        </div>
      </div>
    {/if}
  </form>
{:else}
  {@render sequence()}
{/if}
