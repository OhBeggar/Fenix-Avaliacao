<script>
  let { animate = false, compact = false } = $props();
  const bursts = $derived(compact ? [
    { x: 118, y: 59, scale: .74, delay: 130, color: '#f6d58f' },
    { x: 49, y: 124, scale: .48, delay: 550, color: '#dbbaff' },
  ] : [
    { x: 90, y: 101, scale: .71, delay: 100, color: '#fff0bd' },
    { x: 623, y: 80, scale: 1, delay: 460, color: '#f6d58f' },
  ]);
  const rays = Array.from({ length: 14 }, (_, index) => {
    const angle = index * 360 / 14;
    return { angle, length: index % 3 === 0 ? 59 : 48 };
  });
</script>

<svg class="fireworks" class:animate class:compact viewBox={compact ? '0 0 180 200' : '0 0 720 200'} aria-hidden="true" focusable="false">
  {#each bursts as spark (spark.x)}
    <g transform={'translate(' + spark.x + ' ' + spark.y + ') scale(' + spark.scale + ')'} style:--delay={spark.delay + 'ms'} style:--spark={spark.color}>
      <path class="trail" pathLength="1" d="M-30 98Q-7 69 0 4" />
      <g class="burst">
        {#each rays as ray (ray.angle)}
          <g transform={'rotate(' + ray.angle + ')'}>
            <path class="ray" d={'M0 -15Q-4 -34 2 -' + ray.length} />
            <circle cx="2" cy={-ray.length - 8} r="1.9" />
          </g>
        {/each}
        <path d="M0-9q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9Z" />
      </g>
    </g>
  {/each}
</svg>

<style>
  .fireworks {
    position: absolute;
    z-index: 2;
    inset: -58px -12px auto;
    width: calc(100% + 24px);
    overflow: visible;
    pointer-events: none;
    filter: drop-shadow(0 0 5px #b58240a8);
  }
  .trail, .ray { fill: none; stroke: var(--spark); stroke-linecap: round; stroke-width: 2; }
  .trail { opacity: 0; }
  .burst { fill: var(--spark); transform-box: fill-box; transform-origin: center; opacity: .8; }
  @media (prefers-reduced-motion: no-preference) {
    .animate .trail {
      stroke-dasharray: 1;
      animation: launch 640ms ease-in var(--delay) both;
    }
    .animate .burst { animation: unfold 1280ms cubic-bezier(.14,.6,.25,1) calc(var(--delay) + 520ms) both; }
  }
  @keyframes launch {
    0% { opacity: 0; stroke-dashoffset: 1; }
    65% { opacity: .8; }
    100% { opacity: 0; stroke-dashoffset: 0; }
  }
  @keyframes unfold {
    0% { opacity: 0; transform: scale(.14); }
    42% { opacity: 1; transform: scale(1.03); }
    100% { opacity: .8; transform: scale(1); }
  }
  @media (max-width: 620px) {
    .fireworks { inset: -28px -9px auto; width: calc(100% + 18px); }
  }
  .fireworks.compact { inset: 0 0 auto; width: 100%; }
</style>
