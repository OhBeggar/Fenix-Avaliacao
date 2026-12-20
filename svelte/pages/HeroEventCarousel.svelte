<script>
  import { onMount } from 'svelte';
  import { formatEventDate } from '../../src/utils/event-calendar.mjs';
  import Icon from '../shared/Icon.svelte';

  let { events, appOrigin = '', showingEvent = $bindable(false) } = $props();
  let panel;
  let position = $state(0);
  let motionPreference = $state(null);
  let inView = $state(false);
  let pageVisible = $state(false);
  let hovered = $state(false);
  let focused = $state(false);
  let pointer = $state(null);
  let dragOffset = $state(0);
  let suppressClick = false;
  let announcement = $state('');
  let failedPosterId = $state(null);
  const total = $derived(events.length + 1);
  const active = $derived(events[position] ?? null);

  function selectSlide(index) {
    if (position === index) return;
    position = index;
    announcement = events[index]?.title ?? 'Foto do Centro de Danças Fênix';
  }

  function startGesture(event) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false };
  }

  function moveGesture(event) {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.horizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        suppressClick = true;
        pointer = null;
        return;
      }
      if (Math.abs(dx) <= 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      pointer.horizontal = true;
      suppressClick = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    dragOffset = Math.max(-32, Math.min(32, dx * .22));
  }

  function finishGesture(event) {
    if (pointer?.id !== event.pointerId) return;
    // No toque, a captura inicial pode estar no cartaz. Ignore a perda de captura desse filho.
    if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return;
    if (event.type === 'pointerup' && pointer.horizontal) {
      const distance = event.clientX - pointer.x;
      if (Math.abs(distance) >= 44) {
        selectSlide((position - Math.sign(distance) + total) % total);
      }
    }
    pointer = null;
    dragOffset = 0;
  }

  function guardClick(event) {
    if (!suppressClick || event.detail === 0) return;
    event.preventDefault();
    suppressClick = false;
  }

  onMount(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => { motionPreference = motion.matches; };
    const updateVisibility = () => { pageVisible = !document.hidden; };
    updateMotion();
    updateVisibility();
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);

    const observer = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; }, { threshold: 0.35 })
      : null;
    if (observer) observer.observe(panel);
    else inView = true;
    return () => {
      observer?.disconnect();
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  });

  $effect(() => { showingEvent = Boolean(active); });

  $effect(() => {
    if (motionPreference !== false || !inView || !pageVisible || hovered || focused || pointer) return;
    const next = (position + 1) % total;
    const timer = setTimeout(() => { position = next; }, 8000);
    return () => clearTimeout(timer);
  });
</script>

<div class="event-hero" role="region" aria-label="Destaques da Fênix" aria-roledescription="carrossel"
  bind:this={panel}
  onpointerenter={(event) => { if (event.pointerType !== 'touch') hovered = true; }}
  onpointerleave={() => hovered = false}
  onfocusin={() => focused = true}
  onfocusout={(event) => { if (!panel.contains(event.relatedTarget)) focused = false; }}>
  <div class="hero-event-controls" role="group" aria-label="Controles dos destaques">
    <div class="hero-event-pages">
      {#each events as event, index (event.id)}
        <button type="button" class="hero-event-dot" aria-label={`Mostrar ${event.title}`}
          aria-current={position === index ? 'true' : undefined} onclick={() => selectSlide(index)}></button>
      {/each}
      <button type="button" class="hero-event-dot" aria-label="Mostrar foto da Fênix"
        aria-current={position === events.length ? 'true' : undefined} onclick={() => selectSlide(events.length)}></button>
    </div>
  </div>
  <span class="hero-event-announcement" role="status">{announcement}</span>

  <!-- svelte-ignore a11y_click_events_have_key_events (O evento apenas bloqueia a navegação após um arraste; links e pontos continuam operáveis pelo teclado.) -->
  <div class="hero-event-stage" role="presentation" class:dragging={pointer?.horizontal}
    style:--event-drag-offset={`${motionPreference ? 0 : dragOffset}px`}
    onpointerdown={startGesture} onpointermove={moveGesture}
    onpointerup={finishGesture} onpointercancel={finishGesture} onlostpointercapture={finishGesture}
    onpointerleave={(event) => { if (!pointer?.horizontal) finishGesture(event); }} onclickcapture={guardClick}>
    {#if active}
      {#key active.id}
        <a class="hero-event-banner" class:has-poster={active.hasPoster && failedPosterId !== active.id} draggable="false"
          href={active.href ?? `${appOrigin}/eventos/#evento-${active.id}`}>
          <div class="hero-event-copy">
            <span class="hero-event-kicker">{active.kicker ?? 'Próximo evento'}</span>
            <span class="hero-event-title">{active.title}</span>
            <time datetime={active.date}>{formatEventDate(active.date)} · {active.time.slice(0, 5).replace(':00', 'h')}</time>
            <span class="hero-event-action">{active.action ?? 'Ver na agenda'} <Icon name="arrowRight" size={15} /></span>
          </div>
          {#if active.hasPoster && failedPosterId !== active.id}
            <img class="hero-event-poster" src={`${appOrigin}/api/site-eventos/${active.id}/cartaz?v=${active.revision}`}
              alt="" draggable="false" decoding="async" onerror={() => { failedPosterId = active.id; }} />
          {/if}
          <span class="hero-event-announcement">Agenda de eventos da Fênix</span>
        </a>
      {/key}
    {/if}
  </div>
</div>

<style>
  .event-hero { position: absolute; inset: 0; z-index: 5; pointer-events: none; }
  .hero-event-stage { position: absolute; inset: 0; touch-action: pan-y pinch-zoom; pointer-events: auto; }
  .hero-event-stage, .hero-event-banner { user-select: none; }
  .hero-event-stage.dragging { cursor: grabbing; overflow: hidden; }
  @media (hover: hover) and (pointer: fine) {
    .hero-event-stage { cursor: grab; }
    .hero-event-stage.dragging, .hero-event-stage.dragging a { cursor: grabbing; }
  }
  .hero-event-controls {
    position: absolute;
    z-index: 2;
    inset: calc(100% + 2px) 0 auto;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    color: var(--muted);
  }
  .hero-event-pages {
    display: flex;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
    pointer-events: auto;
  }
  .hero-event-controls button {
    display: grid;
    flex: 0 0 auto;
    place-items: center;
    width: 28px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    pointer-events: auto;
  }
  .hero-event-controls button:hover { color: var(--accent); }
  .hero-event-dot::before {
    content: '';
    box-sizing: border-box;
    width: 8px;
    height: 8px;
    border: 1px solid currentColor;
    border-radius: 50%;
  }
  .hero-event-dot[aria-current='true']::before {
    width: 10px;
    height: 10px;
    color: var(--accent);
    background: currentColor;
  }
  .hero-event-banner {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    align-items: center;
    gap: clamp(8px, 2vw, 30px);
    padding: 14px clamp(14px, 3vw, 38px);
    border: 1px solid #9a7157;
    background: radial-gradient(ellipse at 88% 25%, #5d2635, #291621 68%);
    color: #fff5eb;
    text-decoration: none;
    pointer-events: auto;
    transform: translateX(var(--event-drag-offset, 0px));
  }
  .hero-event-banner.has-poster { grid-template-columns: minmax(0, 1fr) minmax(0, .9fr); }
  .hero-event-banner:focus-visible { outline: 2px solid #ffd695; outline-offset: -4px; }
  .hero-event-controls button:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
  .hero-event-copy { container-type: inline-size; min-width: 0; display: grid; justify-items: start; align-content: center; gap: clamp(3px, 1vh, 12px); overflow-wrap: anywhere; }
  .hero-event-kicker { color: #f7cd92; font-size: clamp(.64rem, 1.2vw, .76rem); font-weight: 700; letter-spacing: .11em; text-transform: uppercase; }
  .hero-event-title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    font: 600 clamp(1.25rem, 14cqi, 3.2rem)/1.02 var(--serif);
  }
  .hero-event-banner time { font-size: clamp(.73rem, 1.4vw, .97rem); color: #f0dace; }
  .hero-event-action { display: inline-flex; align-items: center; gap: 5px; font-size: clamp(.72rem, 1.2vw, .9rem); font-weight: 700; color: #ffdfb5; }
  .hero-event-banner:hover .hero-event-action { text-decoration: underline; text-underline-offset: 4px; }
  .event-hero .hero-event-poster { width: 100%; height: 100%; min-height: 0; max-height: 100%; object-fit: contain; object-position: center; filter: none; }
  .hero-event-announcement { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  @media (max-width: 620px), (max-height: 540px) {
    .hero-event-banner { padding-block: 8px; }
    .hero-event-title { -webkit-line-clamp: 3; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .hero-event-copy { animation: hero-event-copy-in .42s cubic-bezier(.2,.7,.2,1); }
    .hero-event-poster { animation: hero-event-poster-in .52s cubic-bezier(.2,.7,.2,1); }
    .hero-event-action { transition: color .18s ease, transform .18s ease; }
    .hero-event-banner:hover .hero-event-action { transform: translateX(3px); }
    @keyframes hero-event-copy-in {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes hero-event-poster-in {
      from { opacity: 0; transform: scale(.975); }
      to { opacity: 1; transform: scale(1); }
    }
  }
</style>
