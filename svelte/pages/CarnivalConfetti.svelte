<script>
  let { replay = false } = $props();

  const colors = ['#f9ba56', '#ff83bb', '#65dbc2', '#ad71d9', '#ff845c'];
  const between = (min, max) => min + Math.random() * (max - min);
  const pieces = Array.from({ length: 40 }, (_, index) => {
    const fromLeft = index % 2 === 0;
    const distance = between(14, 51) * (fromLeft ? 1 : -1);
    const spin = between(270, 800) * (fromLeft ? 1 : -1);
    return {
      origin: fromLeft ? between(7, 15) : between(85, 93),
      distance,
      riseX: distance * .57,
      rise: between(-150, -65),
      fall: between(110, 285),
      spin,
      halfSpin: spin * .42,
      size: between(5, 11),
      duration: between(1400, 2200),
      delay: between(0, 370),
      color: colors[index % colors.length],
    };
  });
</script>

<div class="confetti" aria-hidden="true">
  {#each pieces as piece, index (index)}
    <span
      class:round={index % 4 === 0}
      style:left={piece.origin + '%'}
      style:--travel={piece.distance + 'vw'}
      style:--rise-x={piece.riseX + 'vw'}
      style:--rise={piece.rise + 'px'}
      style:--fall={piece.fall + 'px'}
      style:--spin={piece.spin + 'deg'}
      style:--half-spin={piece.halfSpin + 'deg'}
      style:--size={piece.size + 'px'}
      style:--duration={piece.duration + 'ms'}
      style:--delay={piece.delay + (replay ? 0 : 900) + 'ms'}
      style:--color={piece.color}
    ></span>
  {/each}
</div>

<style>
  .confetti {
    position: absolute;
    inset: 0;
    z-index: 3;
    overflow: hidden;
    pointer-events: none;
  }
  .confetti span {
    position: absolute;
    top: 42%;
    width: var(--size);
    height: calc(var(--size) * .58);
    opacity: 0;
    border-radius: 1px;
    background: var(--color);
    box-shadow: 0 1px 3px #2d18334d;
  }
  .confetti .round { height: var(--size); border-radius: 50%; }
  @media (prefers-reduced-motion: no-preference) {
    .confetti span { animation: confetti-flight var(--duration) cubic-bezier(.18,.66,.38,1) var(--delay) both; }
  }
  @media (max-width: 620px) {
    .confetti span { top: 37%; }
    .confetti span:nth-child(4n) { display: none; }
  }
  @keyframes confetti-flight {
    0% { opacity: 0; transform: translate3d(0, 0, 0) rotate(0); }
    12% { opacity: 1; }
    42% { opacity: 1; transform: translate3d(var(--rise-x), var(--rise), 0) rotate(var(--half-spin)) rotateY(140deg); }
    76% { opacity: .92; }
    100% { opacity: 0; transform: translate3d(var(--travel), var(--fall), 0) rotate(var(--spin)) rotateY(520deg); }
  }
</style>
