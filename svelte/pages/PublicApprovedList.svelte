<script lang="ts">
  let { items = [], path }: { items?: HTMLLIElement[]; path?: string } = $props();
  let query = $state('');
  let feedback = $state('');
  let showLink = $state(false);
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const address = $derived(path ? new URL(path, location.origin).href : '');

  $effect(() => {
    const term = normalize(query);
    let visible = 0;
    for (const item of items) {
      item.hidden = !normalize(item.textContent).includes(term);
      if (!item.hidden) visible += 1;
    }
    if (items.length) feedback = term ? visible === 1 ? '1 nome encontrado.' : visible ? visible + ' nomes encontrados.' : 'Nenhum nome encontrado.' : '';
  });

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Resultado oficial · Centro de Danças Fênix', url: address });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(address);
        feedback = 'Link copiado.';
      } else showLink = true;
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) showLink = true;
    }
  }
</script>

{#if path}
  <button type="button" class="secondary" onclick={share}>Compartilhar resultado</button>
  {#if showLink}
    <label class="public-search">Link do resultado <input type="url" readonly value={address} onclick={(event) => event.currentTarget.select()}></label>
  {/if}
{:else}
  <label class="public-search">Buscar na lista <input type="search" bind:value={query} placeholder="Digite um nome"></label>
{/if}
{#if feedback}<p class="public-result-feedback" role="status">{feedback}</p>{/if}
