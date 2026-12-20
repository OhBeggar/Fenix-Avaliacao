<script lang="ts">
  import { onMount, untrack } from 'svelte';

  let { remaining, label, refresh }: { remaining: number; label: string; refresh: boolean } = $props();
  let minutes = $state(untrack(() => Math.ceil(remaining / 60_000)));
  const days = $derived(Math.floor(minutes / 1440));
  const hours = $derived(Math.floor(minutes % 1440 / 60));
  const duration = $derived([
    days ? `${days}d` : '',
    hours ? `${hours}h` : '',
    minutes % 60 || (!days && !hours) ? `${minutes % 60} min` : '',
  ].filter(Boolean).join(' '));

  onMount(() => {
    // Use elapsed navigation time and the server's duration, independent of the device time zone.
    const update = () => { minutes = Math.max(0, Math.ceil((remaining - performance.now()) / 60_000)); };
    update();
    const timer = window.setInterval(() => {
      update();
      if (minutes === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  });
</script>

<p class="selection-countdown">
  {#if minutes > 0}
    {label} {duration}
  {:else}
    O horário previsto chegou.
    {#if refresh}
      <a href={location.pathname + location.search}>Atualizar situação</a>
    {:else}
      A disponibilidade será confirmada no envio.
    {/if}
  {/if}
</p>
