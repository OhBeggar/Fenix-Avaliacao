<script>
  import { schoolHistory } from '../../src/data/school-history-copy.mjs';
  import { schoolTimeline } from '../../src/data/school-timeline.mjs';
  import { enhanceSchoolHistory } from '../../static/school-history-motion.js';

  let { appOrigin = '' } = $props();
  let active = $state(0);

  function followReading(node) {
    const destroy = enhanceSchoolHistory(node, (index) => { active = index; });
    return { destroy };
  }
</script>

<div use:followReading>
  <div class="school-history-progress" aria-hidden="true"></div>
  <main class="section school-history" id="conteudo">
    <header class="school-history-intro">
      <div class="story-portrait-frame">
        <img class="story-portrait" src="/assets/arquivo/retrato-nossa-historia.jpg" alt="Duas pessoas vestidas de azul posam diante de cortinas vermelha e preta." width="960" height="1438" />
      </div>
      <div class="school-history-opening">
        <p class="eyebrow">Nossa história · Rio Branco, Acre</p>
        <h1>Mais que passos. <em>Histórias em movimento.</em></h1>
        {#each schoolHistory.intro as paragraph (paragraph)}
          <p>{paragraph}</p>
        {/each}
        <div class="school-history-actions">
          <a class="button button-primary" href="#momentos">Conheça nossa trajetória <span aria-hidden="true">↓</span></a>
          <a class="text-link" href="/galeria/">Explorar a galeria de mostras <span aria-hidden="true">→</span></a>
          <a class="text-link" href={`${appOrigin}/equipe/`}>Conheça nossa equipe <span aria-hidden="true">→</span></a>
        </div>
      </div>
    </header>

    <ul class="school-history-highlights" aria-label="Destaques da trajetória">
      {#each schoolHistory.highlights as highlight (highlight.value)}
        <li><strong>{highlight.value}</strong><span>{highlight.label}</span></li>
      {/each}
    </ul>

    <div class="school-history-copy" data-history-reveal>
      {#each schoolHistory.trajectory as paragraph (paragraph)}
        <p>{paragraph}</p>
      {/each}
    </div>

    <section id="momentos" class="school-history-timeline" aria-labelledby="history-timeline-title" tabindex="-1">
      <h2 id="history-timeline-title" data-history-reveal>Momentos da Fênix</h2>
      <div class="historia-grid">
        <div class="historia-cena">
          <div class="historia-foto">
            {#each schoolTimeline as milestone, index (milestone.id)}
              {#if milestone.src}
                <img data-history-scene src={milestone.src} alt={milestone.alt} class:ativa={index === active} aria-hidden={index === active ? undefined : 'true'} loading="lazy" decoding="async" />
              {:else}
                <div data-history-scene class="school-history-document" class:ativa={index === active} aria-hidden="true">
                  <span>{milestone.fonte.tipo}</span>
                  <strong>{milestone.ano}</strong>
                  <span>{milestone.titulo}</span>
                </div>
              {/if}
            {/each}
          </div>
          <p class="school-history-photo-caption" aria-hidden="true">{schoolTimeline[active].titulo}</p>
          <nav class="historia-trilho" aria-label="Momentos da linha do tempo">
            <span class="trilho-linha" aria-hidden="true"><span class="trilho-preenchimento"></span></span>
            <div class="trilho-pontos">
              {#each schoolTimeline as milestone, index (milestone.id)}
                <a class="trilho-ponto" class:aceso={index <= active} href={`#${milestone.id}`} aria-label={`${milestone.ano} · ${milestone.titulo}`} aria-current={index === active ? 'true' : undefined}>{milestone.atalho || milestone.ano}</a>
              {/each}
            </div>
          </nav>
        </div>
        <ol class="timeline">
          {#each schoolTimeline as milestone, index (milestone.id)}
            <li class="tl-item" class:tl-now={milestone.agora} class:ativo={index === active} id={milestone.id} tabindex="-1">
              <span class="tl-year">{milestone.ano}</span>
              <div class="tl-body">
                <h3>{milestone.titulo}</h3>
                <p>{milestone.texto}</p>
                {#if milestone.fonte}
                  <a class="text-link school-history-source" href={milestone.fonte.link} target="_blank" rel="noopener" aria-describedby="history-external-link">{milestone.fonte.rotulo} <span aria-hidden="true">↗</span></a>
                {/if}
                {#if milestone.album}
                  <a class="text-link" href={milestone.album}>Ver galeria da mostra <span aria-hidden="true">→</span></a>
                {/if}
              </div>
            </li>
          {/each}
        </ol>
      </div>
    </section>
    <span id="history-external-link" hidden>Abre em nova aba</span>

    <div class="school-history-copy school-history-chapters">
      {#each schoolHistory.chapters as chapter (chapter.id)}
        <section aria-labelledby={`history-${chapter.id}-title`} data-history-reveal>
          <h2 id={`history-${chapter.id}-title`}>{chapter.title}</h2>
          {#each chapter.paragraphs as paragraph (paragraph)}
            <p>{paragraph}</p>
          {/each}
          {#if chapter.video}
            <p>{chapter.video.lead} <cite>{chapter.video.title}</cite>{chapter.video.detail}</p>
          {/if}
          {#if chapter.video || chapter.link}
            <div class="school-history-chapter-links">
              {#if chapter.video}
                <a class="text-link" href={chapter.video.link} target="_blank" rel="noopener" aria-describedby="history-external-link">{chapter.video.label} <span aria-hidden="true">↗</span></a>
              {/if}
              {#if chapter.link}
                <a class="text-link" href={chapter.link.href}>{chapter.link.label} <span aria-hidden="true">→</span></a>
              {/if}
            </div>
          {/if}
          {#if chapter.signature}
            <p><strong>{chapter.signature}</strong></p>
            <p class="school-history-closing">{chapter.closing}</p>
          {/if}
        </section>
      {/each}
    </div>
  </main>
</div>
