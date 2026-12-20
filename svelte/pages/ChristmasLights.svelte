<script>
  let { animate = false } = $props();
  const lights = Array.from({ length: 13 }, (_, index) => {
    const x = 24 + 56 * index;
    const t = x / 720;
    return { x, y: 9 + 170 * t * (1 - t), color: index % 3 === 1 ? '#ffc273' : '#fff1bb' };
  });
</script>

<svg class="garland" class:animate viewBox="0 0 720 108" aria-hidden="true" focusable="false">
  <path class="wire" d="M0 9Q360 94 720 9" />
  {#each lights as light, index (light.x)}
    <g transform={'translate(' + light.x + ' ' + light.y + ')'}>
      <g class="bulb" style:--delay={index * 95 + 'ms'}>
        <circle class="halo" cy="10" r="13" fill={light.color} />
        <path d="M-3 1h6v5h-6z" class="socket" />
        <path d="M-3 6C-10 13-5 20 0 20S10 13 3 6Z" fill={light.color} />
      </g>
    </g>
  {/each}
  <path class="star" d="M660 56q1 13 13 14-12 1-13 14-1-13-13-14 12-1 13-14Z" />
  <path class="star star-small" d="M683 47q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8Z" />
</svg>

<style>
  .garland {
    position: absolute;
    z-index: 2;
    inset: -30px -10px auto;
    width: calc(100% + 20px);
    overflow: visible;
    pointer-events: none;
  }
  .wire { fill: none; stroke: var(--season-cord); stroke-width: 2; }
  .socket { fill: #3c4230; }
  .bulb, .star { transform-box: fill-box; transform-origin: center; filter: drop-shadow(0 0 5px #ffc46e); }
  .halo { opacity: .2; }
  .star { fill: #ffe19b; }
  @media (prefers-reduced-motion: no-preference) {
    .animate .bulb { animation: warm-up 850ms ease-out var(--delay) both; }
    .animate .star { animation: warm-up 1000ms ease-out 1080ms both; }
    .animate .star-small { animation-delay: 1360ms; }
  }
  @keyframes warm-up {
    0% { opacity: .15; transform: scale(.78); }
    65% { opacity: .94; transform: scale(1.08); }
    100% { opacity: 1; transform: scale(1); }
  }
  @media (max-width: 620px) {
    .garland { inset: -15px -8px auto; width: calc(100% + 16px); }
  }
</style>
