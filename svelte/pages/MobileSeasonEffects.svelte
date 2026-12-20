<script>
  import NewYearSparks from './NewYearSparks.svelte';

  let { season } = $props();

  const layouts = {
    natal: { kind: 'snow', count: 10, shapes: ['•', '❄︎', '•', '✧'] },
    'dia-dos-namorados': { kind: 'heart', count: 9, shapes: ['♡', '♥', '♡'] },
    'sao-joao': { kind: 'ember', count: 9, shapes: ['•', '✧', '•'] },
    pascoa: { kind: 'petal', count: 8, shapes: [''] },
    'dia-internacional-da-danca': { kind: 'wave', count: 7, shapes: ['✧', '·', '✦'] },
    'dia-das-maes': { kind: 'petal', count: 7, shapes: [''] },
    'dia-das-bruxas': { kind: 'night', count: 7, shapes: ['✦', '·', '✧'] },
    'dia-do-samba': { kind: 'wave', count: 7, shapes: ['♫', '·', '♪'] },
    'dia-do-tango': { kind: 'spark', count: 6, shapes: ['✦', '·', '✧'] },
    'dia-do-forro': { kind: 'ember', count: 7, shapes: ['•', '✧', '♫'] },
  };
  const effect = $derived(layouts[season]);
  const pieces = $derived(Array.from({ length: effect?.count ?? 0 }, (_, index) => ({
    left: 13 + (index * 29 + 31) % 79,
    top: 10 + (index * 17) % 49,
    delay: (index % 5) * 160,
    size: 8 + (index * 7) % 18,
    drift: (index % 2 ? -1 : 1) * (12 + (index * 11) % 29),
    shape: effect.shapes[index % effect.shapes.length],
  })));
</script>

{#if season === 'ano-novo' || effect}
  <div class="mobile-scene" class:year-scene={season === 'ano-novo'} data-effect={effect?.kind ?? 'fireworks'} aria-hidden="true">
    {#if season === 'ano-novo'}
      <NewYearSparks compact animate />
    {:else if effect}
      {#each pieces as piece, index (index)}
        <span
          class="particle"
          style:--left={piece.left + '%'}
          style:--top={piece.top + '%'}
          style:--delay={piece.delay + 'ms'}
          style:--size={piece.size + 'px'}
          style:--drift={piece.drift + 'px'}
        >{piece.shape}</span>
      {/each}
      {#if season === 'sao-joao'}
        <svg class="bonfire" viewBox="0 0 88 105" focusable="false">
          <ellipse cx="44" cy="93" rx="37" ry="6" fill="#a25c34" opacity=".28" />
          <path d="m18 94 48-13m3 13L20 81" stroke="#b87951" stroke-width="6" stroke-linecap="round" />
          <g class="flame">
            <path d="M44 8c9 25 27 34 27 51 0 16-10 25-27 25S17 74 17 60c0-10 6-22 16-32-2 12 1 15 4 18 6-11 10-22 7-38Z" fill="#de7349" />
            <path d="M44 43c7 14 14 18 14 27 0 8-6 14-14 14s-14-6-14-14c0-7 6-13 9-19 0 5 2 7 3 8 3-6 3-10 2-16Z" fill="#ffc674" />
          </g>
        </svg>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .mobile-scene { display: none; }

  @media (max-width: 900px) and (prefers-reduced-motion: no-preference) {
    .mobile-scene {
      display: block;
      position: absolute;
      inset: -26px -11px 0 auto;
      width: min(50%, 246px);
      z-index: -1;
      pointer-events: none;
      overflow: clip;
      mask-image: linear-gradient(to right, transparent, #000 40%);
    }
    .year-scene { opacity: .82; }

    .particle {
      position: absolute;
      left: var(--left);
      top: var(--top);
      color: var(--particle-color);
      opacity: 0;
      font-size: var(--size);
      line-height: 1;
    }
    [data-effect="snow"] { --particle-color: #859dac; }
    [data-effect="heart"] { --particle-color: #b75575; }
    [data-effect="ember"] { --particle-color: #bb5e32; }
    [data-effect="petal"] { --particle-color: #a174a7; }
    [data-effect="wave"] { --particle-color: #d2a054; }
    [data-effect="night"] { --particle-color: #d9b9fa; }
    [data-effect="spark"] { --particle-color: #e3a2a5; }
    :global([data-theme="dark"]) [data-effect="snow"] { --particle-color: #e8f5ff; }
    :global([data-theme="dark"]) [data-effect="heart"] { --particle-color: #f3a6c2; }
    :global([data-theme="dark"]) [data-effect="ember"] { --particle-color: #ffc27e; }
    :global([data-theme="dark"]) [data-effect="petal"] { --particle-color: #dcb6dd; }
    :global([data-theme="dark"]) [data-effect="wave"] { --particle-color: #f2d093; }
    :global([data-theme="dark"]) [data-effect="night"] { --particle-color: #f0d3ff; }
    :global([data-theme="dark"]) [data-effect="spark"] { --particle-color: #ffc0c2; }

    [data-effect="snow"] .particle { animation: snowfall 4000ms ease-in-out var(--delay) both; }
    [data-effect="heart"] .particle { animation: heart-rise 2850ms ease-out var(--delay) both; }
    [data-effect="petal"] .particle {
      width: calc(var(--size) * .62);
      height: calc(var(--size) * .39);
      border-radius: 85% 20% 80% 24%;
      background: var(--particle-color);
      animation: petal-drift 3300ms ease-in-out var(--delay) both;
    }
    [data-effect="ember"] .particle {
      top: calc(42% + var(--top) * .38);
      font-size: calc(var(--size) * .66);
      animation: ember-rise 2550ms ease-out var(--delay) both;
    }
    [data-effect="wave"] .particle { animation: rhythm-drift 3000ms ease-in-out var(--delay) both; }
    [data-effect="night"] .particle { animation: night-twinkle 2400ms ease-in-out var(--delay) both; }
    [data-effect="spark"] .particle { animation: tango-glint 2100ms ease-out var(--delay) both; }
    .bonfire {
      position: absolute;
      top: 45%;
      right: 12%;
      width: clamp(55px, 14vw, 95px);
      opacity: .77;
      filter: drop-shadow(0 0 12px #e68d4d52);
    }
    .flame {
      transform-box: fill-box;
      transform-origin: center bottom;
      animation: flicker 1100ms ease-in-out 3;
    }
  }

  @keyframes snowfall {
    from { opacity: 0; transform: translateY(-25px) rotate(-15deg); }
    20%, 72% { opacity: .78; }
    to { opacity: 0; transform: translate(var(--drift), 180px) rotate(65deg); }
  }
  @keyframes heart-rise {
    from { opacity: 0; transform: translateY(26px) scale(.65); }
    23%, 68% { opacity: .76; }
    to { opacity: 0; transform: translate(var(--drift), -98px) rotate(-18deg); }
  }
  @keyframes petal-drift {
    from { opacity: 0; transform: translateY(-22px) rotate(0); }
    25%, 72% { opacity: .7; }
    to { opacity: 0; transform: translate(var(--drift), 125px) rotate(210deg); }
  }
  @keyframes ember-rise {
    from { opacity: 0; transform: translateY(13px); }
    19%, 55% { opacity: .85; }
    to { opacity: 0; transform: translate(var(--drift), -112px) scale(.58); }
  }
  @keyframes rhythm-drift {
    from { opacity: 0; transform: translate(-8px, 18px) rotate(-18deg) scale(.78); }
    28%, 68% { opacity: .62; }
    to { opacity: 0; transform: translate(var(--drift), -62px) rotate(16deg) scale(1.04); }
  }
  @keyframes night-twinkle {
    from { opacity: 0; transform: translateY(10px) scale(.5); }
    35%, 64% { opacity: .68; transform: translateY(0) scale(1); }
    to { opacity: 0; transform: translate(var(--drift), -44px) scale(.7); }
  }
  @keyframes tango-glint {
    from { opacity: 0; transform: translate(-4px, 16px) scale(.62); }
    32%, 58% { opacity: .72; }
    to { opacity: 0; transform: translate(var(--drift), -52px) scale(1.08); }
  }
  @keyframes flicker {
    0%, 100% { transform: scale(1); }
    42% { transform: scale(.93, 1.09) rotate(-3deg); }
    68% { transform: scale(1.03, .95) rotate(3deg); }
  }
</style>
