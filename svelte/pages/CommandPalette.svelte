<script module lang="ts">
  export function normalizeAdminSearch(value: unknown) {
    return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '../shared/Icon.svelte';

  const categories = [
    { id: 'Módulo', label: 'Módulos da Secretaria', icon: 'home' },
    { id: 'Turma', label: 'Turmas', icon: 'rooms' },
    { id: 'Professor', label: 'Professores', icon: 'teacher' },
    { id: 'Aluno', label: 'Alunos', icon: 'users' },
  ];
  type Command = { id: string; label: string; group: string; detail?: string; keywords?: string; icon?: string; href?: string; tab?: string; filter?: string };
  let { commands, select }: { commands: Command[]; select: (tab: string, filter?: string) => void } = $props();
  let dialog: HTMLDialogElement;
  let input: HTMLInputElement;
  let results: HTMLDivElement;
  let returnFocus: HTMLElement | null = null;
  let selected = false;
  let pointerOutside = false;
  let query = $state('');
  const indexed = $derived(commands.map((command) => ({ command, text: normalizeAdminSearch(`${command.label} ${command.group} ${command.keywords || ''}`) })));
  const found = $derived.by(() => {
    const terms = normalizeAdminSearch(query).split(/\s+/).filter(Boolean);
    return indexed.filter(({ command, text }) => terms.length ? terms.every((term) => text.includes(term)) : command.group === 'Módulo')
      .map(({ command }) => command);
  });
  const groups = $derived(categories.map((category) => ({ ...category, items: found.filter((command) => command.group === category.id) })).filter(({ items }) => items.length));
  const id = $props.id();

  export async function open(trigger?: HTMLElement) {
    if (dialog.open) return;
    returnFocus = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    selected = false;
    query = '';
    dialog.showModal();
    await tick();
    if (dialog.open) {
      dialog.scrollTop = 0;
      input.focus();
    }
  }

  function restoreFocus() {
    if (dialog.open || selected) return;
    const target = returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : document.querySelector<HTMLElement>('.control-search-trigger');
    target?.focus({ preventScroll: true });
  }

  function activate(event: MouseEvent, command: Command) {
    if (!command.tab || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selected = true;
    dialog.close();
    select(command.tab, command.filter);
  }

  function navigateResults(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    const items = Array.from(results.querySelectorAll('a[href]'));
    const index = items.findIndex(item => item === document.activeElement);
    if (event.target !== input && index < 0) return;
    if (event.key === 'Enter') {
      if (event.target === input && items.length) {
        event.preventDefault();
        items[0].click();
      }
      return;
    }
    event.preventDefault();
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    if (next < 0) input.focus();
    else items[Math.min(next, items.length - 1)]?.focus();
  }
</script>

<dialog bind:this={dialog} class="control-dialog command-palette" aria-labelledby={`${id}-title`}
  onclose={restoreFocus} onkeydown={navigateResults} onpointerdown={(event) => pointerOutside = event.target === dialog}
  onclick={(event) => { if (pointerOutside && event.target === dialog) dialog.close(); }}>
  <div class="control-dialog-heading"><h2 id={`${id}-title`}>Busca global</h2><button type="button" class="control-icon" aria-label="Fechar busca" onclick={() => dialog.close()}><Icon name="close" /></button></div>
  <label class="command-search"><Icon name="search" /><input type="search" bind:this={input} bind:value={query} aria-label="Buscar aluno, turma, professor ou módulo" placeholder="Buscar aluno, turma, professor ou módulo…" /></label>
  <p class="command-count" role="status">
    {#if found.length === 0}Nenhum resultado. Tente outro nome ou módulo.
    {:else if query.trim()}{found.length} {found.length === 1 ? 'resultado' : 'resultados'}{/if}
  </p>
  <div bind:this={results}>
    {#each groups as group (group.id)}
      <h3 class="command-group" id={`${id}-${group.icon}`}>{group.label}</h3>
      <ul class="command-results" aria-labelledby={`${id}-${group.icon}`}>
        {#each group.items as command (command.id)}
          <li>
            {#snippet content()}
              <Icon name={command.icon ?? group.icon} />
              <span>{command.label}{#if command.detail}<small class="command-detail">{command.detail}</small>{/if}</span>
            {/snippet}
            {#if command.href || command.tab}
              <a href={command.href ?? `#${command.tab}`} onclick={(event) => activate(event, command)}>{@render content()}</a>
            {:else}
              <div class="command-information">{@render content()}</div>
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  </div>
</dialog>
