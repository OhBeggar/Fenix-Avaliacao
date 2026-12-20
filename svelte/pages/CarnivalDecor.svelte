<script>
  let { animate = false } = $props();
</script>

<svg class="streamers streamers-top" class:unfurl={animate} viewBox="0 0 208 158" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="carnival-gold" x1="0" x2="1" y1="0" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#f6c366" />
      <stop offset=".58" stop-color="#e58d38" />
      <stop offset="1" stop-color="#fbdc8b" />
    </linearGradient>
    <linearGradient id="carnival-purple" x1="0" x2="1" y1="0" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#e998d4" />
      <stop offset=".6" stop-color="#ad4d99" />
      <stop offset="1" stop-color="#ce70bc" />
    </linearGradient>
  </defs>
  <path class="ribbon" pathLength="1" d="M24 21C73 6 98 27 105 42c9 20-11 27-26 20-14-6-5-24 14-19 31 8 34 42 76 30" fill="none" stroke="url(#carnival-gold)" stroke-width="8" />
  <path class="ribbon" pathLength="1" d="M184 14c-32 20-40 34-23 48 21 17 31 40 10 65" fill="none" stroke="url(#carnival-purple)" stroke-width="10" />
  <path d="m65 83 7-4 8 12-7 5zm81 35 8-8 7 5-9 9z" fill="#6dc7b4" />
  <path d="m117 13 7 4-6 11-8-4zm80 74 6 9-8 4-6-9z" fill="#ffd17e" />
  <path d="m36 52 5-2 5 11-6 3zm93 47 7 3-3 11-7-1z" fill="#e991c3" />
  <circle cx="54" cy="108" r="3.2" fill="#ffd17e" />
  <circle cx="192" cy="54" r="3.2" fill="#6dc7b4" />
</svg>

<svg class="streamers streamers-bottom" class:unfurl={animate} viewBox="0 0 178 120" aria-hidden="true" focusable="false">
  <path class="ribbon" pathLength="1" d="M8 76c24 13 45 9 58-3 13-12 10-29-4-28-16 0-11 21 8 30 25 13 46 9 69-5" fill="none" stroke="#6dc7b4" stroke-width="8" />
  <path class="ribbon" pathLength="1" d="M37 45c10-18 31-26 51-13 18 13 28 25 53 20" fill="none" stroke="#e5a34f" stroke-width="5" />
  <path d="m30 20 6-4 7 9-6 4zm79 72 9-4 5 8-8 4z" fill="#da7cb6" />
  <path d="m12 56 8 3-3 8-8-3zm134-32 7 2-3 10-7-2z" fill="#f7c568" />
  <circle cx="163" cy="64" r="3.3" fill="#da7cb6" />
</svg>

<style>
  .streamers {
    position: absolute;
    z-index: 2;
    height: auto;
    overflow: visible;
    pointer-events: none;
    filter: drop-shadow(0 4px 5px #2c152a42);
  }
  .streamers-top { top: -35px; right: -25px; width: clamp(130px, 17vw, 224px); }
  .streamers-bottom { bottom: -72px; left: -34px; width: clamp(118px, 14vw, 174px); }
  @media (prefers-reduced-motion: no-preference) {
    .unfurl .ribbon {
      stroke-dasharray: 1;
      animation: trace-ribbon 890ms cubic-bezier(.23,.74,.25,1) 430ms both;
    }
    .streamers-bottom.unfurl .ribbon { animation-delay: 570ms; }
    .unfurl path:not(.ribbon), .unfurl circle { animation: reveal-paper 650ms ease-out 710ms both; }
  }
  @keyframes trace-ribbon { from { stroke-dashoffset: 1; opacity: 0; } to { stroke-dashoffset: 0; opacity: 1; } }
  @keyframes reveal-paper { from { opacity: 0; } to { opacity: 1; } }
  @media (max-width: 900px) {
    .streamers-top { top: -24px; right: -15px; width: 148px; }
    .streamers-bottom { bottom: -56px; left: -15px; width: 130px; }
  }
  @media (max-width: 480px) {
    .streamers-top { top: -20px; right: -13px; width: 112px; }
    .streamers-bottom { bottom: -48px; left: -11px; width: 105px; }
  }
</style>
