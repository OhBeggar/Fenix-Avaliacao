<script>
  import { onMount } from 'svelte';
  import { minimumAttendance } from '../../src/utils/attendance-math.mjs';
  import Icon from './Icon.svelte';
  import './classroom.css';

  let { tabs, attendance, studentCount, message, canManage = true, children } = $props();
  let active = $state('frequencia');

  function readSection() {
    const section = location.hash.slice(1);
    active = tabs.some(tab => tab.id === section) ? section : tabs[0].id;
  }

  onMount(() => {
    readSection();
    if (message?.type === 'success') {
      window.showToast?.(message.text, 'success');
      const url = new URL(location.href);
      url.searchParams.delete('type');
      url.searchParams.delete('message');
      history.replaceState(history.state, '', url);
    }
  });
</script>

<svelte:window onhashchange={readSection} />

{#if message?.type === 'error'}
  <div class="classroom-error" role="alert">{message.text}</div>
{/if}

<div class="classroom-workspace">
  <div class="classroom-context">
    <dl class="classroom-metrics">
      <div><dt>Alunos</dt><dd>{studentCount}</dd></div>
      <div><dt>Frequência média registrada</dt><dd>{attendance.average}</dd></div>
      <div><dt>Mínimo exigido</dt><dd>{minimumAttendance}%</dd></div>
    </dl>
    {#if !canManage}
      <p class="classroom-readonly"><Icon name="eye" size={16} /> Somente consulta. O professor responsável pode editar a turma.</p>
    {/if}
    <nav class="classroom-nav" aria-label="Seções da turma">
      {#each tabs as tab (tab.id)}
        <a href="#{tab.id}" aria-current={active === tab.id ? 'location' : undefined}>{tab.label}</a>
      {/each}
    </nav>
  </div>
  <div class="classroom-content">
    {@render children(active)}
  </div>
</div>
