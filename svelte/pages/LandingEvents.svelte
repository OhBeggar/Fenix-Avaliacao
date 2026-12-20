<script>
  import { onMount } from 'svelte';
  import Icon from '../shared/Icon.svelte';
  import { eventCountdown, eventStart, formatEventDate, formatEventPrice, monthlyBallForecast, schoolDate } from '../../src/utils/event-calendar.mjs';

  let { preview = false, event = null, instagram, editorPreview = false, editorLayout = 'desktop', appOrigin = '' } = $props();
  let posterDialog = $state();
  let posterButton = $state();
  let now = $state(new Date());

  onMount(() => {
    if (preview || editorPreview) return;
    const timer = setInterval(() => { now = new Date(); }, 60_000);
    return () => clearInterval(timer);
  });

  const demo = {
    title: 'Baile das Bruxas', date: '2026-10-31', time: '21:00',
    venue: '3º piso da Livraria Paim\nRua Rio Grande do Sul, 182 · Centro',
    price: 'R$ 30,00', note: 'Fantasia opcional',
    description: 'Bruxas, magos, feiticeiros e criaturas mágicas na pista da Fênix.',
    posterUrl: '/assets/arquivo/baile-das-bruxas.png',
  };
  const featured = $derived(preview ? demo : editorPreview || event?.recruitment || event?.date >= schoolDate(now) ? event : null);
  const confirmed = $derived(!preview && !editorPreview && Boolean(featured?.id));
  const countdown = $derived(confirmed ? eventCountdown(featured.date, now) : '');
  const poster = $derived(featured?.posterUrl || (featured?.id && featured.hasPoster ? `/api/site-eventos/${featured.id}/cartaz?v=${featured.revision}` : ''));
  const posterAlt = $derived(preview
    ? 'Cartaz do Baile das Bruxas com cortinas vermelhas, uma lua cheia, morcegos e o título Halloween.'
    : `Cartaz de ${featured?.title || 'evento da Fênix'}`);
  const forecast = $derived(monthlyBallForecast(now));
</script>

<section class="section events-section" class:editor-preview={editorPreview} class:editor-mobile={editorPreview && editorLayout === 'mobile'} id={editorPreview ? undefined : 'eventos'} aria-labelledby={editorPreview ? 'featured-event-title' : 'events-title'}>
  {#if !editorPreview}
  <div class="section-heading">
    <div>
      <span class="eyebrow">Agenda da Fênix</span>
      <h2 id="events-title">Próximos <em>eventos</em></h2>
    </div>
    <div class="events-intro">
      <p>Os bailes temáticos são uma chance de dançar com a turma e colocar em prática o que você aprendeu nas aulas.</p>
      <a class="text-link" href={`${appOrigin}/eventos/`}>Ver agenda completa <Icon name="arrowRight" size={16} /></a>
    </div>
  </div>
  {/if}

  {#if featured}
    <article class="event-feature event-preview" aria-labelledby="featured-event-title">
      <div class="event-copy">
        <p class="event-status">{preview ? 'Prévia visual · Edição passada' : editorPreview ? 'Prévia do evento' : featured.recruitment ? 'Inscrições abertas' : 'Evento confirmado'}</p>
        <h3 id="featured-event-title">{#if preview}Baile das <em>Bruxas</em>{:else}{featured.title || 'Nome do evento'}{/if}</h3>
        {#if featured.description}<p class="event-description">{featured.description}</p>{/if}
        <dl class="event-details">
          {#if featured.date}
            <div><dt>Quando</dt><dd><time datetime={featured.time ? eventStart(featured.date, featured.time) : featured.date}>{formatEventDate(featured.date)}{featured.time ? `, às ${featured.time.replace(':00', 'h')}` : ''}</time></dd></div>
          {/if}
          {#if featured.price}<div><dt>Entrada</dt><dd>{formatEventPrice(featured.price)}</dd></div>{/if}
          {#if featured.venue}<div><dt>Onde</dt><dd>{featured.venue}</dd></div>{/if}
          {#if featured.note}<div><dt>{preview ? 'Traje' : 'Observações'}</dt><dd>{featured.note}</dd></div>{/if}
        </dl>
        {#if confirmed}
          {#if countdown}<p class="event-countdown">{countdown}</p>{/if}
          <div class="event-actions">
            {#if featured.recruitment}
              <a class="button button-primary" href={`${appOrigin}${featured.href}`}>{featured.action}</a>
              {#if featured.calendar}<a class="text-link" href={`${appOrigin}${featured.calendar}`}>Adicionar ao calendário</a>{/if}
            {:else}
              <a class="button button-primary" href={`${appOrigin}/eventos/${featured.id}/calendario.ics`}>Adicionar ao calendário</a>
              <a class="text-link" href={`${appOrigin}/eventos/${featured.id}`}>Ver detalhes</a>
            {/if}
          </div>
        {/if}
      </div>

      {#if poster && editorPreview}
        <img class="event-poster editor-poster" src={poster} alt={posterAlt} />
      {:else if poster}
        <button class="event-poster" type="button" aria-label={preview ? 'Ampliar cartaz do Baile das Bruxas' : `Ampliar cartaz de ${featured.title}`} bind:this={posterButton} onclick={() => posterDialog.showModal()}>
          <img src={poster} alt={posterAlt} width={preview ? 900 : undefined} height={preview ? 1600 : undefined} loading="lazy" decoding="async" />
          <span><Icon name="search" size={15} /> Ampliar cartaz</span>
        </button>
      {/if}
    </article>

    {#if poster && !editorPreview}
      <dialog class="poster-dialog" aria-label={preview ? 'Cartaz do Baile das Bruxas' : `Cartaz de ${featured.title}`} bind:this={posterDialog} onclose={() => posterButton?.focus()}>
        <button type="button" class="poster-close" aria-label="Fechar cartaz" onclick={() => posterDialog.close()}><Icon name="close" size={24} /></button>
        <img src={poster} alt={posterAlt} loading="lazy" decoding="async" />
      </dialog>
    {/if}
  {:else}
    <article class="event-feature event-pending" aria-labelledby="next-ball-title">
      <div class="event-copy">
        <p class="event-status">{forecast.status}</p>
        <h3 id="next-ball-title">{forecast.title}</h3>
        <p class="event-description">{forecast.description}</p>
        <a class="text-link event-link" href={instagram} target="_blank" rel="noopener">Acompanhar no Instagram <Icon name="external" size={15} /></a>
      </div>
      <div class="event-date">
        <span>Data prevista</span>
        <time datetime={forecast.date}>{forecast.dateLabel}</time>
      </div>
    </article>
  {/if}
</section>

<style>
  .event-countdown { margin: 16px 0 0; font-weight: 700; }
  .event-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 18px; margin-top: 14px; }
  .event-actions .text-link { color: #f6a0a9; }
  .events-section { padding-block: 42px 72px; }
  .events-section .section-heading { margin-bottom: 26px; }
  .events-intro { max-width: 410px; }
  .events-intro p { margin: 0; color: var(--muted); font-size: .9rem; }
  .events-intro a { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
  .events-section.editor-preview { width: 100%; margin: 0; padding: 0; --serif: var(--font-display, Georgia); }
  .event-feature {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: clamp(24px, 7vw, 112px);
    padding: clamp(24px, 4.2vw, 62px);
    border: 1px solid var(--line);
  }
  .event-pending { background: var(--card); border-top: 2px solid var(--gold); }
  .event-preview {
    --event-gold: #f1c591;
    color: #fff1e7;
    border-color: #6b3437;
    background: radial-gradient(ellipse at 83% 18%, #64302e 0%, transparent 53%), linear-gradient(117deg, #241316, #3a191e);
    padding-block: clamp(24px, 3vw, 30px);
  }
  .event-status {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--accent);
    margin: 0 0 14px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .14em;
    text-transform: uppercase;
  }
  .event-status::before { content: ''; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--gold); }
  .event-copy h3 {
    margin: 0;
    color: inherit;
    font: 500 clamp(32px, 4.8vw, 70px)/1.04 var(--serif);
    letter-spacing: -.035em;
    overflow-wrap: anywhere;
  }
  .event-copy h3 em { color: var(--accent); font-weight: inherit; }
  .event-preview .event-status, .event-preview h3 em { color: var(--event-gold); }
  .event-description { max-width: 47ch; margin: 14px 0 0; color: var(--muted); }
  .event-preview .event-description { color: #eed2c6; }
  .event-link {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    margin-top: 12px;
    color: var(--accent);
  }
  .event-link:hover { text-decoration: underline; text-underline-offset: 3px; }
  .event-details {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
    gap: 16px 24px;
    max-width: 500px;
    margin: 26px 0 0;
  }
  .event-details div { padding-top: 10px; border-top: 1px solid #f1c59152; }
  .event-details dt { color: var(--event-gold); font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
  .event-details dd { margin: 4px 0 0; font-size: 15px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
  .event-poster {
    display: block;
    position: relative;
    justify-self: center;
    width: clamp(190px, min(24vw, 30dvh), 246px);
    max-width: 100%;
    margin: 0;
    padding: 0;
    border: 1px solid #f1c59177;
    background: #241316;
    color: #fff1e7;
    text-align: left;
    cursor: zoom-in;
    box-shadow: 0 16px 36px #180b0b68;
  }
  .event-poster img, .editor-poster { width: 100%; height: auto; max-height: 64dvh; object-fit: contain; }
  .editor-poster { width: clamp(140px, 20vw, 230px); cursor: default; }
  .editor-preview { container-type: inline-size; }
  .editor-preview .event-feature { grid-template-columns: minmax(0, 1fr) minmax(0, 28%); gap: 4cqw; padding: 5cqw; }
  .editor-preview .event-feature:not(:has(.editor-poster)), .editor-preview.editor-mobile .event-feature { grid-template-columns: minmax(0, 1fr); }
  .editor-preview .event-copy h3 { font-size: clamp(23px, 7.5cqw, 70px); }
  .editor-preview .event-details { gap: 12px; margin-top: 16px; }
  .editor-preview .editor-poster { width: 100%; max-width: 100%; justify-self: center; }
  .editor-preview.editor-mobile .editor-poster { width: min(100%, 290px); }
  .event-poster span {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    border-top: 1px solid #f1c59166;
    font-size: 12px;
    font-weight: 700;
  }
  .event-poster:hover span { background: #59272d; }
  .event-poster:focus-visible, .poster-close:focus-visible { outline-color: #f1c591; }
  .event-date {
    min-width: clamp(176px, 22vw, 270px);
    padding: 18px 12px;
    border-left: 1px solid var(--line-strong);
    text-align: center;
    color: var(--muted);
  }
  .event-date time { display: block; margin-top: 8px; font: 600 clamp(28px, 4vw, 46px)/1.04 var(--serif); color: var(--accent); }
  .event-date span { display: block; font-size: 11px; }
  .event-date span:first-child { font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
  .poster-dialog {
    width: max-content;
    max-width: calc(100% - 24px);
    max-height: calc(100% - 24px);
    padding: 8px;
    border: 1px solid #f1c59177;
    background: #241316;
    color: #fff1e7;
    overflow: auto;
  }
  .poster-dialog::backdrop { background: #130a0ced; }
  .poster-dialog img { width: auto; height: auto; max-height: calc(100dvh - 92px); object-fit: contain; }
  .poster-close {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 44px;
    min-width: 44px;
    margin: 0 0 4px auto;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  @media (max-width: 680px) {
    .events-section { padding-block: 56px; }
    .events-section:not(.editor-preview) .event-feature { grid-template-columns: 1fr; gap: 22px; }
    .event-date { min-width: 0; border-left: 0; border-top: 1px solid var(--line-strong); }
    .event-details { gap: 14px; }
    .event-details dd { font-size: 14px; }
    .event-poster { width: min(100%, 290px); }
  }
</style>
