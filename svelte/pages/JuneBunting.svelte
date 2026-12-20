<script>
  let { animate = false } = $props();
  const colors = ['#cf513c', '#f2bc54', '#438f79', '#437fac', '#d76b91'];
  const flags = Array.from({ length: 11 }, (_, index) => {
    const x = 40 + 64 * index;
    const t = x / 720;
    return {
      x,
      y: 12 + 208 * t * (1 - t),
      angle: Math.atan(208 * (1 - 2 * t) / 720) * 180 / Math.PI,
      color: colors[index % colors.length],
    };
  });
</script>

<svg class="bunting" class:animate viewBox="0 0 720 120" aria-hidden="true" focusable="false">
  <path class="cord" d="M0 12Q360 116 720 12" />
  {#each flags as flag, index (flag.x)}
    <g transform={'translate(' + flag.x + ' ' + flag.y + ') rotate(' + flag.angle + ')'}>
      <g class="flag" style:--delay={index * 65 + 'ms'}>
        <path d="M-20 0H20V45L0 35-20 45Z" fill={flag.color} />
        <path d="M-16 5H16M-15 33l15-7 15 7" class="fold" />
      </g>
    </g>
  {/each}
</svg>

<style>
  .bunting {
    position: absolute;
    inset: -36px -11px auto;
    width: calc(100% + 22px);
    z-index: 2;
    overflow: visible;
    pointer-events: none;
    filter: drop-shadow(0 5px 5px #37201261);
  }
  .cord { fill: none; stroke: var(--season-cord); stroke-width: 2; }
  .fold { fill: none; stroke: #fff0cf; stroke-width: 1.4; stroke-dasharray: 2 2; opacity: .7; }
  .flag { transform-box: fill-box; transform-origin: center top; }
  @media (prefers-reduced-motion: no-preference) {
    .animate .flag { animation: paper-sway 1060ms cubic-bezier(.2,.64,.28,1) var(--delay) both; }
  }
  @keyframes paper-sway {
    0% { opacity: .35; transform: rotate(16deg) scaleY(.18); }
    35% { opacity: 1; transform: rotate(-11deg) scaleY(1.05); }
    62% { transform: rotate(8deg) scaleY(.9); }
    100% { opacity: 1; transform: rotate(0) scaleY(1); }
  }
  @media (max-width: 620px) {
    .bunting { inset: -19px -8px auto; width: calc(100% + 16px); }
  }
</style>
