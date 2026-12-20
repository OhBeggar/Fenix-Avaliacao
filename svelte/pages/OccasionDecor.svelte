<script>
  let { season, animate = false } = $props();
</script>

<svg class="occasion-art" class:animate data-occasion={season} viewBox="0 0 720 160" aria-hidden="true" focusable="false">
  {#if season === 'dia-da-mulher'}
    <g class="women-stage" transform="translate(522 18)">
      <path class="light-cone" d="M46 7 2 145h109L46 7Zm67-2L68 126h106L113 5Z" />
      <path class="trace" pathLength="1" d="M12 49V12h37M129 13h39v36" />
      <path class="trace" pathLength="1" d="M54 21v18m-9-9h18m62 25v14m-7-7h14" style:--delay="160ms" />
    </g>
  {:else if season === 'pascoa'}
    <g transform="translate(585 21)">
      <path class="trace stem" pathLength="1" d="M4 110C40 89 56 56 68 8M30 91c31-10 49-31 71-62M50 66C36 56 35 40 39 26" />
      <g class="bloom" style:--delay="320ms">
        <path class="leaf" d="M41 65C18 68 18 44 31 40c12 4 17 15 10 25ZM69 44c4-20 18-23 30-18 1 13-15 24-30 18ZM22 92C5 93 0 74 7 65c15 2 24 11 15 27Z" />
        <path class="petals" d="M68 20C53 23 54 8 63 7c1-9 13-9 16-1 9 0 13 11 6 16-2 9-13 11-17-2Zm35 21c-11 1-15-9-7-14 0-9 13-12 17-4 10 0 14 11 5 16-4 8-12 8-15 2Z" />
        <circle cx="71" cy="13" r="3" fill="#fff4cd" /><circle cx="107" cy="31" r="3" fill="#fff4cd" />
      </g>
      <g class="bloom" style:--delay="550ms" transform="translate(70 66)">
        <path class="egg" d="M17 0C8 0 0 16 0 27c0 20 34 20 34 0C34 16 26 0 17 0Z" />
        <path class="egg-lines" d="M4 18q6-6 13 0t13 0M2 27q7-6 15 0t15 0" />
      </g>
    </g>
  {:else if season === 'dia-dos-namorados'}
    <g transform="translate(557 13)">
      <path class="trace heart" pathLength="1" d="M-23 93C5 117 32 101 49 83c16-16 63-44 62-64-1-26-36-32-52-11C45-12 14-9 11 14 7 44 46 69 65 82c16 12 37 16 62 10" />
      <path class="trace heart inner-heart" pathLength="1" d="M84 45c-5-16 13-23 23-12 12-11 28-1 22 12-5 12-17 19-22 24-5-4-18-12-23-24Z" style:--delay="260ms" />
      <circle class="bloom" cx="141" cy="68" r="3" style:--delay="520ms" />
    </g>
  {:else if season === 'dia-dos-pais'}
    <g transform="translate(562 14)">
      <path class="trace step-path" pathLength="1" d="M-12 99C31 112 66 82 75 55c13-29 36-44 77-36" />
      <g class="step" transform="translate(7 74) rotate(-65)" style:--delay="160ms">
        <path d="M0-18c9 0 12 14 9 24l-4 12c-2 7-11 7-14-1-3-9-6-16-3-25 2-6 6-10 12-10Z" />
      </g>
      <g class="step" transform="translate(47 61) rotate(-38)" style:--delay="320ms">
        <path d="M0-18c9 0 12 14 9 24l-4 12c-2 7-11 7-14-1-3-9-6-16-3-25 2-6 6-10 12-10Z" />
      </g>
      <g class="step" transform="translate(70 21) rotate(24)" style:--delay="480ms">
        <path d="M0-18c9 0 12 14 9 24l-4 12c-2 7-11 7-14-1-3-9-6-16-3-25 2-6 6-10 12-10Z" />
      </g>
      <g class="step" transform="translate(115 20) rotate(58)" style:--delay="640ms">
        <path d="M0-18c9 0 12 14 9 24l-4 12c-2 7-11 7-14-1-3-9-6-16-3-25 2-6 6-10 12-10Z" />
      </g>
    </g>
  {:else if season === 'consciencia-negra'}
    <g transform="translate(574 18)">
      <path class="trace" pathLength="1" d="M0 13h130v78M44 25h74v57" />
      <path class="trace rhythm-line" pathLength="1" d="M16 46c17-11 32 9 49 0s26-7 38 0M16 62c17-11 32 9 49 0s26-7 38 0M16 78c17-11 32 9 49 0s26-7 38 0" style:--delay="260ms" />
    </g>
  {:else if season === 'dia-internacional-da-danca'}
    <g transform="translate(540 5)">
      <path class="trace dance-ribbon" pathLength="1" d="M-8 107C32 13 78 18 105 72s60 47 95-11" />
      <path class="trace dance-ribbon dance-ribbon-two" pathLength="1" d="M4 122C49 68 68 49 102 66s54 51 92 18" style:--delay="240ms" />
      <circle class="bloom" cx="101" cy="68" r="5" style:--delay="520ms" />
    </g>
  {:else if season === 'dia-das-maes'}
    <g transform="translate(585 14)">
      <path class="trace stem" pathLength="1" d="M12 118C32 83 51 63 67 24M43 82c-21 0-30-13-29-28 16-2 29 7 29 28Zm25-27c20-2 29-14 27-28-16-1-29 8-27 28Z" />
      <g class="bloom" transform="translate(69 20)" style:--delay="360ms">
        <circle r="7" />
        <path class="petal-orbit" d="M0-17C10-26 18-14 9-7c13 3 7 18-3 11C3 18-12 15-8 4c-12 8-21-5-9-11-11-10 1-20 9-9Z" />
      </g>
      <circle class="bloom" cx="41" cy="52" r="3" style:--delay="600ms" />
    </g>
  {:else if season === 'dia-das-bruxas'}
    <g transform="translate(564 11)">
      <path class="moon" d="M51 9c-19 7-26 29-16 46 8 14 25 20 40 14C60 89 34 91 17 76-4 58 1 24 26 12 35 7 44 6 51 9Z" />
      <path class="trace" pathLength="1" d="M91 29q2 12 14 14-12 2-14 14-2-12-14-14 12-2 14-14Zm49 47q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9Z" style:--delay="220ms" />
      <path class="bat" d="M111 12c-7-7-12-5-17 1l-9-5 2 12-7 8 16-3 7 8 8-8 16 3-7-8 2-12-9 5Z" />
    </g>
  {:else if season === 'dia-do-samba'}
    <g transform="translate(555 8)">
      <circle class="tambourine" cx="103" cy="69" r="42" />
      <circle class="tambourine-inner" cx="103" cy="69" r="31" />
      <path class="trace rhythm-line" pathLength="1" d="M13 42q18-18 36 0t36 0M14 66q18-18 36 0t36 0M15 90q18-18 36 0t36 0" />
      <circle class="bloom" cx="103" cy="69" r="5" style:--delay="420ms" />
    </g>
  {:else if season === 'dia-do-tango'}
    <g transform="translate(559 10)">
      <path class="light-cone tango-cone" d="M87 0 22 147h130L87 0Z" />
      <path class="trace" pathLength="1" d="M20 119c36-20 68-20 101 0s57 17 79-4" />
      <path class="trace tango-step" pathLength="1" d="M69 98c13-13 22-13 29 0m-21 11c15-12 24-11 31 2" style:--delay="240ms" />
    </g>
  {:else if season === 'dia-do-forro'}
    <g transform="translate(553 11)">
      <path class="trace" pathLength="1" d="M5 24h155M20 24l15 18m27-18L75 42m27-18 15 18m28-18 14 18" />
      <path class="accordion" d="M53 57q0-8 8-8h53q8 0 8 8v49q0 8-8 8H61q-8 0-8-8Z" />
      <path class="trace accordion-fold" pathLength="1" d="M73 50v71m14-71v71m14-71v71m14-71v71" style:--delay="180ms" />
      <circle class="bloom" cx="66" cy="71" r="2" style:--delay="400ms" />
      <circle class="bloom" cx="110" cy="97" r="2" style:--delay="500ms" />
    </g>
  {:else if season === 'dia-dos-professores'}
    <g transform="translate(560 17)">
      <path class="trace" pathLength="1" d="M6 32c28-12 50-8 68 6 18-14 40-18 68-6v76c-28-12-50-8-68 6-18-14-40-18-68-6Z" />
      <path class="trace book-pages" pathLength="1" d="M74 38v76M20 49c18-6 33-5 44 1m-44 14c18-6 33-5 44 1m-44 14c18-6 33-5 44 1m24-29c15-6 29-6 44-1m-44 15c15-6 29-6 44-1m-44 15c15-6 29-6 44-1" style:--delay="220ms" />
      <circle class="bloom" cx="74" cy="20" r="4" style:--delay="480ms" />
    </g>
  {:else if season === 'dia-da-musica'}
    <g transform="translate(551 17)">
      <path class="trace staff" pathLength="1" d="M0 39c40-9 100 9 163 0M0 58c40-9 100 9 163 0M0 77c40-9 100 9 163 0M0 96c40-9 100 9 163 0" />
      <path class="trace music-note" pathLength="1" d="M54 30v56m0-56 40-10v54m0-54 40-10v55" style:--delay="160ms" />
      <ellipse class="bloom" cx="47" cy="91" rx="8" ry="5" transform="rotate(-22 47 91)" style:--delay="400ms" />
      <ellipse class="bloom" cx="87" cy="80" rx="8" ry="5" transform="rotate(-22 87 80)" style:--delay="520ms" />
      <ellipse class="bloom" cx="127" cy="71" rx="8" ry="5" transform="rotate(-22 127 71)" style:--delay="640ms" />
    </g>
  {:else if season === 'aniversario-fenix'}
    <g transform="translate(565 10)">
      <path class="trace anniversary-ring" pathLength="1" d="M73 8c-34 0-61 27-61 61s27 61 61 61 61-27 61-61S107 8 73 8Z" />
      <path class="trace anniversary-flame" pathLength="1" d="M74 35c7 13 17 19 17 33a18 18 0 1 1-36 0c0-8 5-16 13-24-1 8 1 10 3 12 4-8 5-14 3-21Z" style:--delay="180ms" />
      <path class="trace" pathLength="1" d="m18 24 6 6m98-6-6 6M73 0v10M73 128v10" style:--delay="360ms" />
      <circle class="bloom" cx="26" cy="92" r="3" style:--delay="520ms" /><circle class="bloom" cx="120" cy="92" r="3" style:--delay="640ms" />
    </g>
  {/if}
</svg>

<style>
  .occasion-art {
    position: absolute;
    z-index: 2;
    inset: -29px -11px auto;
    width: calc(100% + 22px);
    overflow: visible;
    pointer-events: none;
    color: var(--season-motif, var(--season-accent));
  }
  .trace { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .light-cone { fill: currentColor; opacity: .19; }
  .leaf { fill: #85b59b; }
  .petals { fill: #d6a7dc; }
  .egg { fill: #ead09a; }
  .egg-lines { fill: none; stroke: #a271ae; stroke-width: 2.4; }
  .heart { stroke-width: 3; }
  .inner-heart { stroke-width: 2; }
  .step-path { stroke-width: 1.8; opacity: .65; }
  .step, .bloom { fill: currentColor; }
  .rhythm-line { stroke-width: 1.5; }
  .dance-ribbon { stroke-width: 3; }
  .dance-ribbon-two { stroke-width: 1.4; opacity: .7; }
  .petal-orbit { fill: currentColor; opacity: .62; }
  .moon { fill: currentColor; opacity: .52; }
  .bat { fill: currentColor; opacity: .72; }
  .tambourine, .tambourine-inner { fill: none; stroke: currentColor; stroke-width: 2.2; opacity: .68; }
  .tambourine-inner { stroke-width: 1; opacity: .45; }
  .tango-cone { opacity: .13; }
  .tango-step { stroke-width: 3; opacity: .65; }
  .accordion { fill: none; stroke: currentColor; stroke-width: 2; opacity: .74; }
  .accordion-fold { stroke-width: 1; opacity: .6; }
  .book-pages, .staff { stroke-width: 1.5; opacity: .75; }
  .music-note { stroke-width: 2.5; }
  .anniversary-ring { stroke-width: 1.5; opacity: .68; }
  .anniversary-flame { stroke-width: 2; }
  @media (prefers-reduced-motion: no-preference) {
    .animate .trace { stroke-dasharray: 1; animation: draw 1050ms cubic-bezier(.25,.67,.28,1) var(--delay, 100ms) both; }
    .animate .bloom, .animate .step { animation: arrive 730ms ease-out var(--delay) both; }
    .animate .light-cone { animation: spotlight 1250ms ease-out both; }
  }
  @keyframes draw { from { stroke-dashoffset: 1; opacity: .2; } to { stroke-dashoffset: 0; } }
  @keyframes arrive { from { opacity: 0; } to { opacity: 1; } }
  @keyframes spotlight { from { opacity: 0; } 62% { opacity: .36; } to { opacity: .19; } }
  @media (max-width: 620px) {
    .occasion-art { inset: -14px -7px auto; width: calc(100% + 14px); }
  }
</style>
