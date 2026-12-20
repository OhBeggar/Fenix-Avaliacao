<script lang="ts">
  type Connection = 'loading' | 'ready' | 'reconnecting' | 'offline';
  let {
    connection, count, compact = false, onfocus, onblur,
  }: {
    connection: Connection; count: number; compact?: boolean;
    onfocus?: (event: FocusEvent) => void; onblur?: (event: FocusEvent) => void;
  } = $props();

  const states = {
    on: { label: 'Audição ao vivo', detail: '' },
    off: { label: 'Audição inativa', detail: 'Nenhuma sessão ativa' },
    loading: { label: 'Carregando status', detail: 'Consultando sessões' },
    reconnecting: { label: 'Reconectando', detail: 'Atualizando status da audição' },
    offline: { label: 'Sem conexão', detail: 'Conexão indisponível' },
  };
  const state = $derived(connection === 'ready' ? (count > 0 ? 'on' : 'off') : connection);
  const detail = $derived(state === 'on'
    ? (count === 1 ? '1 sessão em andamento' : count + ' sessões em andamento')
    : states[state].detail);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (compact status needs keyboard access to its tooltip) -->
<div class="audition-indicator" class:compact data-state={state} role="status" aria-atomic="true"
  data-sidebar-tip={states[state].label + ' · ' + detail} tabindex={compact ? 0 : undefined}
  {onfocus} {onblur}>
  <span class="indicator-led" aria-hidden="true"></span>
  <span class="indicator-text"><strong>{states[state].label}</strong><small>{detail}</small></span>
</div>

<style>
  .audition-indicator {
    --indicator-color: var(--muted);
    --indicator-surface: var(--surface-2);
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    min-height: var(--control-target, 44px);
    padding: 7px 9px;
    border: 1px solid color-mix(in srgb, var(--indicator-color) 24%, transparent);
    border-radius: 8px;
    background: var(--indicator-surface);
    color: var(--ink);
    cursor: default;
  }
  [data-state='on'] { --indicator-color: var(--success); --indicator-surface: var(--success-light); }
  [data-state='reconnecting'] { --indicator-color: var(--warning); --indicator-surface: var(--warning-light); }
  [data-state='offline'] { --indicator-color: var(--danger); --indicator-surface: var(--danger-light); }
  .indicator-text { min-width: 0; overflow-wrap: anywhere; }
  .indicator-text strong, .indicator-text small { display: block; }
  .indicator-text strong { font: 700 .85rem/1.25 var(--font-ui); }
  .indicator-text small { margin-block-start: 2px; color: var(--muted); font: 500 .75rem/1.2 var(--font-ui); }
  .indicator-led {
    display: block;
    flex: 0 0 10px;
    inline-size: 10px;
    block-size: 10px;
    border: 1.5px solid var(--indicator-color);
    border-radius: 50%;
  }
  :is([data-state='on'], [data-state='offline'], [data-state='reconnecting']) .indicator-led {
    background: var(--indicator-color);
  }
  [data-state='on'] .indicator-led {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--indicator-color) 26%, transparent),
                0 0 9px color-mix(in srgb, var(--indicator-color) 35%, transparent);
  }
  [data-state='loading'] .indicator-led, [data-state='reconnecting'] .indicator-led {
    background: transparent;
    border-inline-end-color: transparent;
  }
  .compact:focus-visible { outline: 2px solid var(--control-accent); outline-offset: 2px; }
  @media (prefers-reduced-motion: no-preference) {
    [data-state='on'] .indicator-led { animation: audition-led-pulse 580ms ease-out both; }
    :is([data-state='loading'], [data-state='reconnecting']) .indicator-led { animation: audition-led-turn 950ms linear infinite; }
  }
  @keyframes audition-led-pulse {
    45% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--indicator-color) 34%, transparent),
                       0 0 12px color-mix(in srgb, var(--indicator-color) 50%, transparent); }
  }
  @keyframes audition-led-turn { to { transform: rotate(1turn); } }
</style>

