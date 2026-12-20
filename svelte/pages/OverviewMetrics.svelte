<script lang="ts">
  import Icon from '../shared/Icon.svelte';

  let { turmas, alunos, professores, sessoes, select }: {
    turmas: number; alunos: number; professores: number; sessoes: number;
    select: (id: string, focus?: boolean) => void;
  } = $props();

  const metrics = $derived([
    { id: 'turmas', icon: 'rooms', count: turmas, label: 'Turmas' },
    { id: 'alunos', icon: 'users', count: alunos, label: 'Alunos' },
    { id: 'professores', icon: 'teacher', count: professores, label: 'Professores' },
    { id: 'audicao', icon: 'audition', count: sessoes, label: 'Sessões ativas' },
  ]);
</script>

<section class="kpi-grid" aria-label="Resumo do sistema">
  {#each metrics as { id, icon, count, label } (id)}
    <button type="button" class="kpi-card" class:live={id === 'audicao'} class:alert={id === 'audicao' && count > 0} onclick={() => select(id, true)}>
      <span class="kpi-icon"><Icon name={icon} size={17} /></span>
      <span class="kpi-caption"><strong>{count}</strong><small>{label}</small></span>
    </button>
  {/each}
</section>
