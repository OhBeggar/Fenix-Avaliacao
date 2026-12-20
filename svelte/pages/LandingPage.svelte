<script>
  /**
   * Landing do Centro de Danças Fênix.
   *
   * Estrutura proposta pelo Codex (cabeçalho, hero, faixa de ritmos, ritmos,
   * galeria com lightbox, história, contato, rodapé) aplicada ao conteúdo real
   * do site: aulas, carrossel das mostras, audição interna, linha
   * do tempo e redes.
   *
   * Os dados das coreografias vêm de ./landing-data.js e devem permanecer
   * em sincronia com os slides de templates/landing.ejs.
   * Atenção: templates/landing.ejs (fallback sem bundle) ainda segue o desenho
   * anterior e precisa ser espelhado com esta página.
   */
  import { onMount } from 'svelte';
  import { SLIDES, SLIDE_SETS } from './landing-data.js';
  import { beginnerQuestions, formatSocialCounts, mapsUrl, reviewsUrl, socialCards, socialProfiles, whatsappUrl, whatsappLabel, whatsappPrivateUrl, whatsappTrialUrl, whatsappRhythmUrl } from '../../src/data/site-contact.mjs';
  import RITMOS from '../../src/data/ritmos.json';
  import { setupRhythmRibbon } from '../../static/ritmos-faixa.js';
  import { seasonalTheme } from '../../src/utils/seasonal-calendar.mjs';
  import { schoolAge } from '../../src/utils/event-calendar.mjs';
  import { regularHero, seasonalHeroes } from './seasonal-hero.js';
  import CarnivalDecor from './CarnivalDecor.svelte';
  import CarnivalConfetti from './CarnivalConfetti.svelte';
  import JuneBunting from './JuneBunting.svelte';
  import ChristmasLights from './ChristmasLights.svelte';
  import NewYearSparks from './NewYearSparks.svelte';
  import OccasionDecor from './OccasionDecor.svelte';
  import MobileSeasonEffects from './MobileSeasonEffects.svelte';
  import LandingEvents from './LandingEvents.svelte';
  import HeroEventCarousel from './HeroEventCarousel.svelte';
  import LandingSchedule from './LandingSchedule.svelte';
  import SunMoonThemeToggle from '../shared/SunMoonThemeToggle.svelte';
  import Icon from '../shared/Icon.svelte';
  import { setupLandingMotion, transitionLandingTheme } from './landing-motion.js';

  let { appOrigin = '', eventPreview = false, siteEvent = null, heroEvents = [], seasonPreview = null, schoolSchedule, socialMetrics = {} } = $props();
  const schoolYears = schoolAge();
  let scheduledTheme = $state(seasonalTheme());
  const season = $derived(seasonPreview || scheduledTheme);

  // A celebracao do calendario manda no acento da pagina inteira.
  $effect(() => {
    if (season) document.documentElement.dataset.estacao = season;
    else delete document.documentElement.dataset.estacao;
  });
  const carnival = $derived(season === 'carnaval');
  const enhancedSeasonFx = $derived(['natal', 'ano-novo', 'carnaval', 'sao-joao', 'dia-dos-namorados'].includes(season));
  const canvasSeasonFx = $derived(Boolean(season && seasonalHeroes[season]));
  const heroContent = $derived(seasonalHeroes[season] ?? regularHero);
  const darkHeroPhoto = $derived(season ? undefined : regularHero.darkPhoto);
  let hero = $state();
  let contato;
  let whatsappFlutuante = $state(false);
  let seasonIntro = $state(false);
  let showingHeroEvent = $state(false);

  // --- storytelling da linha do tempo -------------------------------------
  let motionCue = $state(0);

  const INTERVALO = 4500;
  const ano = new Date().getFullYear();
  const [instagram] = socialProfiles;
  const INSTAGRAM = instagram.href;

  const CAMINHOS = [
    {
      titulo: 'Turmas regulares',
      texto: 'O aprendizado vai do iniciante ao avançado, no ritmo de cada turma.',
      itens: [
        'Turmas de iniciantes começam com <strong>forró e bolero</strong>',
        'Primeira aula <strong>experimental gratuita</strong>',
        'Depois da experimental, quem quiser continuar pode se matricular com a equipe'
      ]
    },
    {
      titulo: 'Cursos específicos',
      texto: 'Cada curso tem conteúdo próprio e datas de início e término.',
      itens: [
        'Não exige experiência anterior em dança',
        'Converse com a equipe sobre o conteúdo e a possibilidade de fazer uma aula experimental'
      ]
    },
    {
      titulo: 'Aulas particulares',
      texto: 'Quer aprender um ritmo que não aparece na grade? Consulte pelo WhatsApp a disponibilidade de professores e horários.',
      itens: [
        `<a href="${whatsappPrivateUrl}" target="_blank" rel="noopener">Chamar no WhatsApp ↗</a>`
      ]
    }
  ];

  const MANIFESTO = [
    { titulo: 'Missão', texto: 'Divulgar e fornecer a prática das diversas modalidades das danças de salão no Acre, valorizando o conhecimento técnico dessa modalidade das artes e gerando qualidade de vida aos praticantes.' },
    { titulo: 'Visão', texto: 'Estar entre os principais grupos de dança de salão no estado do Acre e ser referência na organização, na metodologia e na prestação de serviço.' },
    { titulo: 'Valores', texto: 'Comprometimento, responsabilidade, respeito à diversidade de pensamento, confiança mútua e melhorias contínuas.' }
  ];

  // Fotos reais da escola (a mesma imagem serve de miniatura e de versão ampliada).
  const GALERIA = [
    { src: '/assets/palco/palco-tango.jpg', rotulo: 'Apresentações', alt: 'Casal de tango sob o holofote vermelho, com a marca do Fênix projetada no telão.' },
    { src: '/assets/arquivo/ii-mostra-elenco.jpg', rotulo: 'Mostras de dança', alt: 'Elenco da II Mostra de Danças Fênix sobre o piso de madeira do palco.' },
    { src: '/assets/mostra3/13-forro-seringais-acreanos.jpg', rotulo: 'Forró no palco', alt: 'Nove casais em forró com figurinos dourados no palco da III Mostra.' },
    { src: '/assets/palco/palco-gafieira.jpg', rotulo: 'Samba de gafieira', alt: 'Casal de samba de gafieira no palco com a marca do Fênix projetada atrás.' },
    { src: '/assets/mostra4/26-foto-final.jpg', rotulo: 'Nossa comunidade', alt: 'Elenco completo da IV Mostra de Danças Fênix no palco, com o público na plateia.' }
  ];

  const ARQUIVO = [
    { src: '/assets/arquivo/i-mostra-cartaz.jpg', poster: true, alt: 'Cartaz da I Mostra de Danças do Centro de Danças Fênix, com cortina carmim e a silhueta de um casal dançando.', titulo: 'I Mostra de Danças', sub: '18 e 19 de outubro de 2019 · Livraria Paim' },
    { src: '/assets/arquivo/i-mostra-elenco.jpg', alt: 'Elenco da I Mostra de Danças Fênix unido no palco.', titulo: 'I Mostra — o elenco', sub: 'A primeira geração em cena' },
    { src: '/assets/arquivo/i-mostra-palco.jpg', alt: 'Grupo de dançarinas com figurino dourado diante de uma cortina azul na I Mostra.', titulo: 'I Mostra — no palco', sub: 'Figurino dourado e cortina de luz' },
    { src: '/assets/arquivo/ii-mostra-elenco.jpg', alt: 'Elenco da II Mostra de Danças Fênix sobre o piso de madeira do palco.', titulo: 'II Mostra de Danças', sub: '30 de julho de 2022 · Teatro Universitário da UFAC' }
  ];


  // --- menu mobile -------------------------------------------------------
  let menuAberto = $state(false);
  let menuEscola;
  let escolaAbertaPeloMouse = false;

  // --- ritmos ------------------------------------------------------------
  const preferencias = [
    { id: 'todos', label: 'Todos os ritmos' },
    { id: 'animado', label: 'Animado e descontraído', ritmos: ['Forró', 'Samba de Gafieira', 'Salsa'] },
    { id: 'romantico', label: 'Romântico e clássico', ritmos: ['Bolero', 'Bachata', 'Valsa'] },
    { id: 'fluido', label: 'Fluido e expressivo', ritmos: ['Tango', 'Zouk', 'Kizomba'] },
  ];
  let preferencia = $state(preferencias[0]);
  let ritmoAtivo = $state(RITMOS[0]);
  const ritmosVisiveis = $derived(
    preferencia.ritmos ? RITMOS.filter(ritmo => preferencia.ritmos.includes(ritmo.nome)) : RITMOS,
  );

  function escolherPreferencia(opcao) {
    preferencia = opcao;
    if (!ritmosVisiveis.some(ritmo => ritmo.nome === ritmoAtivo.nome)) ritmoAtivo = ritmosVisiveis[0];
  }

  // --- lightbox ----------------------------------------------------------
  let ampliada = $state(null);
  let dialogoFoto = $state(null);
  let fotoAcionada;

  function ampliar(foto, origem) {
    fotoAcionada = origem;
    ampliada = foto;
  }

  function fecharFoto() {
    dialogoFoto?.close();
    ampliada = null;
    fotoAcionada?.focus({ preventScroll: true });
    fotoAcionada = undefined;
  }

  $effect(() => {
    if (ampliada && dialogoFoto && !dialogoFoto.open) dialogoFoto.showModal();
  });

  // --- carrossel ---------------------------------------------------------
  let setAtivo = $state(SLIDE_SETS[0]?.id ?? 'iv');
  let indice = $state(0);
  let rotacaoAtiva = $state(false);
  let carrossel;

  const slidesDoSet = $derived(SLIDES.filter((s) => s.set === setAtivo));
  const eventoAtual = $derived(slidesDoSet[indice]?.evento ?? '');
  const acaoRotacao = $derived(rotacaoAtiva ? 'Pausar reprodução' : 'Reproduzir automaticamente');

  function irPara(i) {
    if (!slidesDoSet.length) return;
    indice = (i + slidesDoSet.length) % slidesDoSet.length;
  }

  function trocarApresentacao(set) {
    if (set === setAtivo) return;
    setAtivo = set;
    indice = 0;
  }

  function aoTeclado(evento) {
    if (evento.key === 'ArrowLeft') irPara(indice - 1);
    if (evento.key === 'ArrowRight') irPara(indice + 1);
  }

  function fecharMenu() {
    menuAberto = false;
    escolaAbertaPeloMouse = false;
    if (menuEscola?.open) menuEscola.open = false;
  }

  function aoEntrarNoMenuEscola(evento) {
    if (evento.pointerType !== 'mouse' || menuEscola.open) return;
    if (!window.matchMedia('(width > 1020px) and (any-hover: hover)').matches) return;
    escolaAbertaPeloMouse = true;
    menuEscola.open = true;
  }

  function aoSairDoMenuEscola(evento) {
    if (evento.pointerType !== 'mouse' || !escolaAbertaPeloMouse) return;
    escolaAbertaPeloMouse = false;
    if (!menuEscola.querySelector(':focus-visible')) menuEscola.open = false;
  }

  function aoClicarNoMenuEscola(evento) {
    if (evento.detail === 0 || !escolaAbertaPeloMouse || !menuEscola.open) return;
    // O primeiro clique confirma o menu que já abriu ao passar o mouse.
    evento.preventDefault();
    escolaAbertaPeloMouse = false;
  }

  function aoClicar(evento) {
    if (!(evento.target instanceof Element)) return;
    if (menuEscola?.open && !menuEscola.contains(evento.target)) {
      menuEscola.open = false;
      escolaAbertaPeloMouse = false;
    }
    if (menuAberto && !evento.target.closest('#mainNav, #menuToggle')) fecharMenu();
  }

  function aoRedimensionar() {
    if (window.innerWidth > 1020) fecharMenu();
  }

  function aoPressionarTecla(evento) {
    if (evento.key !== 'Escape') return;
    if (ampliada) return;
    if (menuEscola?.open) {
      menuEscola.open = false;
      escolaAbertaPeloMouse = false;
      menuEscola.querySelector('summary')?.focus();
    } else if (menuAberto) {
      fecharMenu();
      document.getElementById('menuToggle')?.focus();
    }
  }

  // O menu trava a rolagem do fundo enquanto está aberto.
  $effect(() => {
    document.body.classList.toggle('menu-aberto', menuAberto);
    return () => document.body.classList.remove('menu-aberto');
  });

  $effect(() => {
    if (!rotacaoAtiva || slidesDoSet.length < 2) return;
    const proximo = indice + 1;
    const timer = setInterval(() => {
      const foco = document.activeElement;
      if (carrossel.contains(foco) && foco.matches(':focus-visible:not(.carousel-rotation)')) {
        const { top, bottom } = foco.getBoundingClientRect();
        if (bottom > 0 && top < window.innerHeight) return;
      }
      irPara(proximo);
    }, INTERVALO);
    return () => clearInterval(timer);
  });

  onMount(() => {
    rotacaoAtiva = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  onMount(() => setupLandingMotion(hero));

  onMount(() => {
    if (!('IntersectionObserver' in window)) return;
    const eventos = document.getElementById('eventos');
    let passouDoHero = false;
    let chegouAoContato = false;
    let eventosVisiveis = false;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === hero) passouDoHero = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        else if (entry.target === eventos) eventosVisiveis = entry.isIntersecting;
        else chegouAoContato = entry.isIntersecting || entry.boundingClientRect.top < 0;
      }
      whatsappFlutuante = passouDoHero && !eventosVisiveis && !chegouAoContato;
    });
    observer.observe(hero);
    observer.observe(contato);
    if (eventos) observer.observe(eventos);
    return () => observer.disconnect();
  });

  onMount(() => {
    if (!window.FenixEfeitos) return;
    return window.FenixEfeitos.init({
      reveal: '.reveal',
      temas: '[data-tema-secao]',
      progresso: '[data-progresso]'
    });
  });

  $effect(() => {
    seasonIntro = false;
    motionCue = 0;
    if (!season || !hero) return;

    if (!('IntersectionObserver' in window)) {
      seasonIntro = true;
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seasonIntro = true;
      observer.disconnect();
    }, { threshold: 0.15 });
    observer.observe(hero);
    return () => observer.disconnect();
  });

  onMount(() => {
    if (seasonPreview) return;
    const updateTheme = () => {
      const next = seasonalTheme();
      if (next === scheduledTheme) return;
      transitionLandingTheme(next || 'regular', () => { scheduledTheme = next; });
    };
    const timer = window.setInterval(updateTheme, 60_000);
    document.addEventListener('visibilitychange', updateTheme);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateTheme);
    };
  });
</script>

<svelte:window onclick={aoClicar} onkeydown={aoPressionarTecla} onresize={aoRedimensionar} />

<a class="skip-link" href="#conteudo">Ir para o conteúdo</a>

<header class="site-header" id="topnav">
  <div class="barra-progresso" data-progresso aria-hidden="true"><span></span></div>
  <div class="header-inner">
    <a class="brand" href="/">
      <img src="/assets/marca/fenix-app.png?v=2" alt="" width="44" height="44" />
      <span><strong>Fênix</strong><small>Centro de Danças</small></span>
    </a>
    <nav class="main-nav" class:open={menuAberto} id="mainNav" aria-label="Navegação principal">
      <a href="#primeira-aula" onclick={fecharMenu}>Aulas</a>
      <a href="/horarios/" onclick={fecharMenu}>Horários</a>
      <a href="#ritmos" onclick={fecharMenu}>Ritmos</a>
      <a href="#eventos" onclick={fecharMenu}>Eventos</a>
      <details class="nav-group" bind:this={menuEscola} onpointerenter={aoEntrarNoMenuEscola} onpointerleave={aoSairDoMenuEscola}>
        <summary onclick={aoClicarNoMenuEscola}>A escola <span aria-hidden="true"></span></summary>
        <ul class="nav-group-links">
          <li><a href="#escola" onclick={fecharMenu}>Tipos de aula</a></li>
          <li><a href="#galeria" onclick={fecharMenu}>Experiências</a></li>
          <li><a href="#palco" onclick={fecharMenu}>Mostras</a></li>
          <li><a href="/galeria/" onclick={fecharMenu}>Galeria</a></li>
          <li><a href="/nossa-historia/" onclick={fecharMenu}>Nossa história</a></li>
          <li><a href={`${appOrigin}/equipe/`} onclick={fecharMenu}>Nossa equipe</a></li>
          <li><a href="/audicao/" onclick={fecharMenu}>Audição interna</a></li>
          <li><a href={`${appOrigin}/seja-bolsista`} onclick={fecharMenu}>Seja um bolsista</a></li>
        </ul>
      </details>
      <a class="nav-cta" href={whatsappTrialUrl} target="_blank" rel="noopener" onclick={fecharMenu}>Agendar aula <Icon name="external" size={15} /></a>
    </nav>
    <div class="header-tools">
      <SunMoonThemeToggle transitionTheme={transitionLandingTheme} />
      <button
        class="menu-toggle"
        type="button"
        id="menuToggle"
        aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={menuAberto}
        aria-controls="mainNav"
        onclick={(e) => { e.stopPropagation(); menuAberto = !menuAberto; }}
      ><Icon name={menuAberto ? 'close' : 'menu'} size={24} /></button>
    </div>
  </div>
</header>

<main id="conteudo">

  <div class="landing-intro">
    <!-- ================= HERO ================= -->
    <section class="hero" class:hero-seasonal={Boolean(season)} class:season-intro={seasonIntro} class:carnival-intro={carnival && seasonIntro} id="hero" bind:this={hero} data-season={season ?? undefined}>
      {#if !enhancedSeasonFx && carnival && seasonIntro}
        <div class="carnival-lights" aria-hidden="true"><i></i><i></i></div>
        {#key motionCue}<CarnivalConfetti replay={motionCue > 0} />{/key}
      {/if}
      <div class="hero-inner" class:hero-with-events={heroEvents.length > 0}>
        <div class="hero-copy">
          {#if season && seasonIntro && !canvasSeasonFx}
            {#key motionCue}<MobileSeasonEffects {season} />{/key}
          {/if}
          <div class="hero-labels">
            <span class="eyebrow">Rio Branco · Acre</span>
            {#if season}<span class="season-greeting"><span aria-hidden="true">✦</span> {heroContent.greeting}</span>{/if}
          </div>
          <h1>{heroContent.title}<br /><em>{heroContent.emphasis}</em></h1>
          <p>{heroContent.description}</p>
          <div class="hero-actions">
            <a class="button button-primary" href={whatsappTrialUrl} target="_blank" rel="noopener">Agendar aula experimental gratuita <Icon name="external" size={15} /></a>
            <a class="text-link" href="/horarios/">Ver turmas com matrícula aberta <span><Icon name="arrowRight" size={15} /></span></a>
          </div>
          {#if heroContent.replay}
            <button type="button" class="season-replay" onclick={() => { seasonIntro = true; motionCue += 1; }}>
              <span aria-hidden="true">✧</span> {heroContent.replay}
            </button>
          {:else if heroContent.source}
            <a class="season-replay" href={heroContent.source} target="_blank" rel="noopener">
              {heroContent.sourceLabel} <Icon name="external" size={15} />
            </a>
          {/if}
          <div class="heritage"><strong class="contador" data-count={schoolYears}>{schoolYears}</strong><span>anos fazendo parte da dança<br />em Rio Branco</span></div>
        </div>
        <figure
          class="hero-image"
          class:hero-image-stack={Boolean(darkHeroPhoto)}
          style:--hero-stack-light={darkHeroPhoto ? `url("${heroContent.image}")` : undefined}
          style:--hero-stack-dark={darkHeroPhoto ? `url("${darkHeroPhoto.image}")` : undefined}
        >
          <img class="hero-photo-light" src={heroContent.image} alt={heroContent.alt} fetchpriority="high" aria-hidden={showingHeroEvent || undefined} />
          {#if darkHeroPhoto}
            <img class="hero-photo-dark" src={darkHeroPhoto.image} alt={darkHeroPhoto.alt} aria-hidden={showingHeroEvent || undefined} />
          {/if}
          <span class="image-note" aria-hidden={showingHeroEvent || undefined}>A DANÇA ACONTECE AQUI</span>
          {#if !enhancedSeasonFx}
            {#if carnival}
              <div class="carnival-sweep" aria-hidden="true"></div>
              <CarnivalDecor animate={seasonIntro} />
            {:else if season === 'sao-joao'}
              {#key motionCue}<JuneBunting animate={seasonIntro} />{/key}
            {:else if season === 'natal'}
              {#key motionCue}<ChristmasLights animate={seasonIntro} />{/key}
            {:else if season === 'ano-novo'}
              {#key motionCue}<NewYearSparks animate={seasonIntro} />{/key}
            {:else if season}
              {#key motionCue}<OccasionDecor {season} animate={seasonIntro} />{/key}
            {/if}
          {/if}
          {#if heroEvents.length}
            <HeroEventCarousel events={heroEvents} {appOrigin} bind:showingEvent={showingHeroEvent} />
          {/if}
          <figcaption aria-hidden={showingHeroEvent || undefined}><span>{heroContent.caption}</span><span>J.F. Moura Fotografia</span></figcaption>
        </figure>
      </div>
    </section>

    <!-- ================= FAIXA DE RITMOS ================= -->
    <div class="rhythm-ribbon" use:setupRhythmRibbon>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (A faixa é rolável pelas setas do teclado.) -->
      <div class="ribbon-viewport" tabindex="0" role="region" aria-label="Ritmos da Fênix">
        <div class="ribbon-track">
          <ul class="ribbon-list">
            {#each RITMOS as ritmo (ritmo.nome)}
              <li>{ritmo.nome}</li>
            {/each}
          </ul>
        </div>
      </div>
    </div>
  </div>

  <div class="band band-alt school-band">
    <section class="section intro-panel" id="primeira-aula" aria-labelledby="primeira-aula-titulo">
      <div>
        <h2 id="primeira-aula-titulo">Sua primeira <em>aula.</em></h2>
        <p>Escolha uma turma regular e agende sua aula experimental gratuita com a equipe.</p>
        <div class="intro-actions">
          <a class="button button-primary" href={whatsappTrialUrl} target="_blank" rel="noopener">Agendar aula experimental <Icon name="external" size={15} /></a>
        </div>
      </div>
      <div class="beginner-questions">
        {#each beginnerQuestions as item (item.question)}
          <details>
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        {/each}
      </div>
    </section>
  </div>

  <LandingSchedule {schoolSchedule} />

  <!-- ================= RITMOS ================= -->
  <section class="section reveal" id="ritmos">
    <div class="section-heading">
      <h2>Descubra seu <em>ritmo.</em></h2>
      <p>Explore os ritmos de salão e conheça também o Lady Style, dedicado ao público feminino.</p>
    </div>
    <div class="rhythm-explorer">
      <div class="rhythm-library">
        <fieldset class="rhythm-preferences">
          <legend>Que tipo de dança você quer experimentar?</legend>
          <div class="preference-options">
            {#each preferencias as opcao (opcao.id)}
              <button type="button" aria-pressed={preferencia.id === opcao.id} onclick={() => escolherPreferencia(opcao)}>
                {opcao.label}
              </button>
            {/each}
          </div>
        </fieldset>

        <h3 id="ritmos-lista-titulo">{preferencia.ritmos ? 'Ritmos sugeridos' : 'Catálogo de ritmos'}</h3>
        <div class="rhythm-chips" role="group" aria-labelledby="ritmos-lista-titulo">
          {#each ritmosVisiveis as ritmo (ritmo.nome)}
            <button type="button" aria-pressed={ritmo.nome === ritmoAtivo.nome} onclick={() => (ritmoAtivo = ritmo)}>
              {ritmo.nome}
            </button>
          {/each}
        </div>
      </div>

      <div class="rhythm-detail">
        <div aria-live="polite" aria-atomic="true">
          <h3>{ritmoAtivo.nome}</h3>
          <p>{ritmoAtivo.resumo}</p>
        </div>
        {#key ritmoAtivo.nome}
          <details class="rhythm-history">
            <summary>Ler a história</summary>
            <p>{ritmoAtivo.desc}</p>
            <a class="rhythm-source" href={ritmoAtivo.fonte.url}>Fonte · {ritmoAtivo.fonte.nome}</a>
          </details>
        {/key}
        <div class="rhythm-actions">
          <a class="button button-primary" href={`/horarios/?ritmo=${encodeURIComponent(ritmoAtivo.nome)}`}>Ver horários de {ritmoAtivo.nome} <Icon name="arrowRight" size={15} /></a>
          <a class="text-link rhythm-contact" href={whatsappRhythmUrl(ritmoAtivo.nome)} target="_blank" rel="noopener">Consultar pelo WhatsApp <Icon name="external" size={15} /></a>
        </div>
      </div>
    </div>
  </section>

  <!-- ================= AULAS ================= -->
  <div class="band band-alt school-band" id="escola">
    <section class="section" id="aulas">
      <div class="section-heading">
        <div>
          <span class="eyebrow">A escola</span>
          <h2>Como o Fênix <em>funciona.</em></h2>
        </div>
        <p>Escolha entre turmas regulares, cursos específicos e aulas particulares. Nas turmas regulares, cada ritmo ajuda a aprender o próximo.</p>
      </div>

      <div class="paths">
        {#each CAMINHOS as c (c.titulo)}
          <article class="path reveal">
            <h3>{c.titulo}</h3>
            <p>{c.texto}</p>
            <ul class="path-list">
              {#each c.itens as item}
                <li>{@html item}</li>
              {/each}
            </ul>
          </article>
        {/each}
      </div>

      <div class="manifesto">
        <span class="eyebrow">Missão, visão e valores</span>
        <div class="manifesto-grid">
          {#each MANIFESTO as m (m.titulo)}
            <div class="manifesto-item">
              <h4>{m.titulo}</h4>
              <p>{m.texto}</p>
            </div>
          {/each}
        </div>
      </div>
    </section>
  </div>

  <LandingEvents preview={eventPreview} event={siteEvent} instagram={INSTAGRAM} {appOrigin} />

  <!-- ================= GALERIA ================= -->
  <section class="section reveal" id="galeria" data-tema-secao="galeria">
    <div class="section-heading">
      <div>
        <span class="eyebrow">Viva a experiência</span>
        <h2>Momentos que <em>ficam.</em></h2>
      </div>
      <p>Dos primeiros passos às apresentações, a dança cria encontros, memórias e histórias. Um pouco do universo que acontece por aqui.</p>
    </div>
    <div class="gallery-mosaic">
      <div class="gallery-grid">
        {#each GALERIA as foto (foto.src)}
          <button class="gallery-item" type="button" aria-label={`Ampliar fotografia: ${foto.rotulo}`} onclick={(event) => ampliar(foto, event.currentTarget)}>
            <img src={foto.src} alt={foto.alt} loading="lazy" decoding="async" />
            <span>{foto.rotulo}</span>
          </button>
        {/each}
      </div>
    </div>
  </section>

  <!-- ================= PALCO ================= -->
  <div class="band band-alt">
    <section class="section reveal" id="palco" data-tema-secao="palco">
      <div class="section-heading">
        <div>
          <span class="eyebrow">Mostras e bailes</span>
          <h2>Vida de <em>palco.</em></h2>
        </div>
        <div class="show-gallery-intro">
          <p>Todo ano o Fênix leva mais de vinte coreografias ao palco. Escolha a mostra e veja as coreografias na ordem em que foram apresentadas.</p>
          <a class="text-link show-gallery-link" href="/galeria/">Ver galeria de mostras <Icon name="arrowRight" size={16} /></a>
        </div>
      </div>

      <div class="carousel-sets" role="tablist" aria-label="Escolher a apresentação">
        {#each SLIDE_SETS as set (set.id)}
          <button
            type="button"
            role="tab"
            class:is-active={set.id === setAtivo}
            aria-selected={set.id === setAtivo}
            data-set={set.id}
            onclick={() => trocarApresentacao(set.id)}
          >
            {set.rotulo} <span>{set.ano}</span>
          </button>
        {/each}
      </div>

      <!-- Carrossel no padrão ARIA: região rotulada, focável e navegável por setas. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="carousel"
        id="carousel"
        aria-roledescription="carrossel"
        aria-label="Coreografias das mostras de danças do Centro de Danças Fênix"
        role="region"
        tabindex="0"
        bind:this={carrossel}
        onkeydown={aoTeclado}
      >
        <div class="carousel-viewport">
          <div class="carousel-track" id="carouselTrack" style={`transform: translateX(-${indice * 100}%)`}>
            {#each slidesDoSet as slide, i (slide.num)}
              <figure class="slide" class:is-active={i === indice} aria-hidden={i === indice ? 'false' : 'true'}>
                <img src={slide.src} alt={slide.alt} loading="lazy" />
                <figcaption>
                  <span class="slide-num">{slide.num}</span>
                  <span class="slide-title">{slide.titulo}</span>
                  <span class="slide-sub">{slide.sub}</span>
                  {#if slide.link}
                    <a class="shot-link ui-action" href={slide.link} target="_blank" rel="noopener" tabindex={i === indice ? 0 : -1}>Assistir no YouTube <Icon name="external" size={14} /></a>
                  {/if}
                </figcaption>
              </figure>
            {/each}
          </div>
          <button class="carousel-btn carousel-rotation" type="button" aria-label={acaoRotacao} title={acaoRotacao} onclick={() => (rotacaoAtiva = !rotacaoAtiva)}>
            <Icon name={rotacaoAtiva ? 'pause' : 'play'} />
          </button>
          <button class="carousel-btn carousel-prev" type="button" aria-label="Coreografia anterior" onclick={() => irPara(indice - 1)}>
            <Icon name="chevronLeft" />
          </button>
          <button class="carousel-btn carousel-next" type="button" aria-label="Próxima coreografia" onclick={() => irPara(indice + 1)}>
            <Icon name="chevronRight" />
          </button>
        </div>

        <p class="carousel-meta">{eventoAtual}</p>
      </div>

      <div class="archive">
        <span class="eyebrow">Arquivo</span>
        <h3 class="sub-title">As primeiras <em>mostras.</em></h3>
        <div class="archive-grid">
          {#each ARQUIVO as item (item.src)}
            <figure class="archive-item" class:archive-poster={item.poster}>
              <button type="button" class="archive-photo-button" aria-label={`Ampliar imagem: ${item.titulo}`} onclick={(event) => ampliar(item, event.currentTarget)}>
                <img src={item.src} alt={item.alt} loading="lazy" />
                <span class="archive-zoom-label" aria-hidden="true">Ampliar</span>
              </button>
              <figcaption>
                <strong>{item.titulo}</strong>
                <span>{item.sub}</span>
              </figcaption>
            </figure>
          {/each}
        </div>
      </div>
    </section>
  </div>

  <!-- ================= NOSSA HISTÓRIA ================= -->
  <div class="band band-alt">
    <section class="section reveal" id="historia">
      <span id="centro"></span>
      <div class="story-inner">
        <img class="story-portrait" src="/assets/arquivo/retrato-nossa-historia.jpg" alt="Duas pessoas vestidas de azul posam diante de cortinas vermelha e preta." width="960" height="1438" loading="lazy" decoding="async" />
        <div class="story-copy">
          <span class="eyebrow">Mais que passos</span>
          <h2>Há histórias que só a <em>dança</em> consegue contar.</h2>
          <p>A Fênix nasceu com o propósito de aprender, ensinar e difundir a dança de salão, respeitando as origens e a base de cada ritmo. Há {schoolYears} anos, a escola faz parte da vida cultural de Rio Branco com aulas, bailes e apresentações.</p>
          <a class="text-link" href="/nossa-historia/">Conheça nossa história <Icon name="arrowRight" size={16} /></a>
        </div>
      </div>

    </section>
  </div>


  <!-- ================= REDES ================= -->
  <section class="section reveal" id="redes">
    <div class="section-heading">
      <div>
        <span class="eyebrow">Acompanhe</span>
        <h2>Onde o Fênix <em>dança.</em></h2>
      </div>
      <p>Mostras, bastidores e o dia a dia da escola. A cena do Fênix acontece primeiro nas redes.</p>
    </div>
    <div class="socials">
      {#each socialCards as rede (rede.id)}
        {@const counts = formatSocialCounts(socialMetrics, rede.id)}
        <a class="social" data-network={rede.id} href={rede.href} target="_blank" rel="noopener">
          <span class="fenix-social-card-heading">
            <span class="fenix-social-icon"><svg aria-hidden="true"><use href={"/fenix-symbols.svg#" + rede.id}></use></svg></span>
            <span class="social-tag">{rede.label}</span>
          </span>
          <span class="social-handle">{rede.handle}</span>
          <span class="social-numbers">{counts.length ? counts.map(({ value, label }) => `${value} ${label}`).join(' · ') : rede.description}</span>
          <span class="social-go"><Icon name="external" /></span>
        </a>
      {/each}
    </div>
    <a class="text-link social-reviews" href={reviewsUrl} target="_blank" rel="noopener">
      Ver avaliações no Google <Icon name="external" size={15} />
    </a>
  </section>

  <!-- ================= CONTATO ================= -->
  <section class="contact-section reveal" id="contato" data-tema-secao="contato" bind:this={contato}>
    <div class="section contact-inner">
      <div>
        <span class="eyebrow">Seu próximo passo</span>
        <h2>Tem um ritmo esperando <em>por você.</em></h2>
        <p>Fale com a equipe e agende sua aula experimental gratuita.</p>
        <address>
          Rua Rio Grande do Sul, 182 — Centro<br />
          Prédio da Livraria Paim, 2º piso<br />
          Rio Branco — AC
        </address>
      </div>
      <div class="contact-actions">
        <a class="button button-light" href={whatsappUrl} target="_blank" rel="noopener">WhatsApp {whatsappLabel} <Icon name="external" size={15} /></a>
        <a class="button button-ghost" href={INSTAGRAM} target="_blank" rel="noopener">Falar no Instagram <Icon name="external" size={15} /></a>
      </div>
    </div>
  </section>

</main>

{#if whatsappFlutuante}
  <a class="button button-primary floating-whatsapp" href={whatsappUrl} target="_blank" rel="noopener" aria-label="Agendar aula experimental pelo WhatsApp">
    <svg aria-hidden="true"><use href="/fenix-symbols.svg#whatsapp"></use></svg>
  </a>
{/if}

<footer class="site-footer">
  <div class="footer-inner landing-footer-grid">
    <div class="footer-address">
      <a class="brand footer-brand" href="/"><img src="/assets/marca/fenix-app.png?v=2" alt="" width="42" height="42" /><span><strong>Fênix</strong><small>Centro de Danças</small></span></a>
      <address>Rua Rio Grande do Sul, 182 · Centro<br />Livraria Paim, 2º piso · Rio Branco, AC</address>
      <a class="footer-contact-link" href={mapsUrl} target="_blank" rel="noopener">Como chegar <Icon name="external" size={13} /></a>
      <a class="footer-contact-link" href={whatsappUrl} target="_blank" rel="noopener">WhatsApp {whatsappLabel}</a>
      <nav class="fenix-social-row" aria-label="Redes sociais da Fênix">
        {#each socialProfiles as profile (profile.id)}
          <a class="fenix-social-button" data-network={profile.id} href={profile.href} target="_blank" rel="noopener" aria-label={profile.label}>
            <span class="fenix-social-icon"><svg aria-hidden="true"><use href={"/fenix-symbols.svg#" + profile.id}></use></svg></span>
            <span class="fenix-social-tooltip" aria-hidden="true">{profile.label}</span>
          </a>
        {/each}
      </nav>
    </div>
    <nav class="footer-link-group" aria-label="Acesso da equipe">
      <strong>Acesso da equipe</strong>
      <a href={`${appOrigin}/avaliacao`}>Acessar as salas</a>
      <a href={`${appOrigin}/admin/login`}>Painel administrativo</a>
    </nav>
  </div>
  <div class="footer-bottom landing-footer-bottom">
    <div>
      <span>© {ano} Centro de Danças Fênix · Rio Branco — AC</span>
      <small>Criação de Endriw (@OhBeggar), com apoio de Codex e Grok.</small>
    </div>
    <a class="fenix-top" href="#topo" aria-label="Voltar ao topo">
      <svg aria-hidden="true"><use href="/fenix-symbols.svg#top"></use></svg>
    </a>
  </div>
</footer>

{#if ampliada}
  <!-- svelte-ignore a11y_click_events_have_key_events (O clique fora da foto complementa o botão Fechar e o Escape nativo.) -->
  <dialog
    class="lightbox ui-scrim"
    bind:this={dialogoFoto}
    aria-label="Visualização da fotografia"
    oncancel={(event) => { event.preventDefault(); fecharFoto(); }}
    onclick={(e) => e.target === e.currentTarget && fecharFoto()}
  >
    <button type="button" class="lightbox-close" aria-label="Fechar imagem" onclick={fecharFoto}><Icon name="close" size={30} /></button>
    <img src={ampliada.src} alt={ampliada.alt} />
  </dialog>
{/if}

<style>
  .hero-with-events { padding-block-end: 38px; }
  .show-gallery-intro { max-width: 410px; }
  .show-gallery-intro p { margin: 0; color: var(--muted); font-size: .9rem; }
  .show-gallery-link {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    margin-top: 10px;
    padding-inline: 14px;
    border: 1px solid var(--surface-edge);
    border-radius: 6px;
    background: var(--surface-top);
    color: var(--accent);
  }
  .show-gallery-link:hover { border-color: var(--accent); }
  .rhythm-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin-top: 14px; }
  .rhythm-actions a { max-width: 100%; min-height: 44px; }
  .rhythm-contact { display: inline-flex; align-items: center; gap: 6px; color: var(--accent); }
  .hero-seasonal {
    position: relative;
    isolation: isolate;
    --season-accent: #843473;
    --season-label-bg: #f5e5ef;
    --season-label-line: #e3bdcf;
    --season-glow-top: #e6add047;
    --season-glow-photo: #85cab540;
    --season-glow-copy: #edbe6c38;
    --carnival-beam-gold: #e7a43f55;
    --carnival-beam-pink: #c26bbd4f;
    background:
      radial-gradient(ellipse at 84% 10%, var(--season-glow-top), transparent 52%),
      radial-gradient(ellipse at 72% 104%, var(--season-glow-photo), transparent 48%),
      radial-gradient(ellipse at 0% 94%, var(--season-glow-copy), transparent 33%);
  }

  :global([data-theme="dark"]) .hero-seasonal {
    --season-accent: #efafd9;
    --season-label-bg: #3e253b;
    --season-label-line: #77506e;
    --season-glow-top: #a4519952;
    --season-glow-photo: #2c7b6b4a;
    --season-glow-copy: #8c542139;
    --carnival-beam-gold: #f8b7546e;
    --carnival-beam-pink: #e698e275;
  }

  .hero-seasonal[data-season="sao-joao"] {
    --season-accent: #9a3e2a;
    --season-label-bg: #f8e6ca;
    --season-label-line: #e6bd8e;
    --season-glow-top: #f2b65b72;
    --season-glow-photo: #7bbab048;
    --season-glow-copy: #e6ab6a55;
    --season-cord: #7b4932;
  }

  :global([data-theme="dark"]) .hero-seasonal[data-season="sao-joao"] {
    --season-accent: #ffb383;
    --season-label-bg: #472b21;
    --season-label-line: #88533d;
    --season-glow-top: #a45a315d;
    --season-glow-photo: #37837043;
    --season-glow-copy: #a261303a;
    --season-cord: #e4b57f;
  }

  .hero-seasonal[data-season="natal"] {
    --season-accent: #365b49;
    --season-label-bg: #e9eee2;
    --season-label-line: #c7d2bf;
    --season-glow-top: #f3d5986b;
    --season-glow-photo: #7fae9660;
    --season-glow-copy: #e8a3973d;
    --season-cord: #5a603d;
  }

  :global([data-theme="dark"]) .hero-seasonal[data-season="natal"] {
    --season-accent: #f5d2a0;
    --season-label-bg: #293c30;
    --season-label-line: #647962;
    --season-glow-top: #88733d4f;
    --season-glow-photo: #31785e66;
    --season-glow-copy: #742f373e;
    --season-cord: #a5b296;
  }

  .hero-seasonal[data-season="ano-novo"] {
    --season-accent: #745326;
    --season-label-bg: #f7edda;
    --season-label-line: #d9c4a2;
    --season-glow-top: #ddd9f07a;
    --season-glow-photo: #9fb4d460;
    --season-glow-copy: #edc88d55;
  }

  :global([data-theme="dark"]) .hero-seasonal[data-season="ano-novo"] {
    --season-accent: #f2d7a4;
    --season-label-bg: #333242;
    --season-label-line: #77778d;
    --season-glow-top: #594e875f;
    --season-glow-photo: #344d8e78;
    --season-glow-copy: #80562948;
  }

  .hero-seasonal[data-season="dia-internacional-da-danca"] {
    --season-accent: #77549a;
    --season-label-bg: #eee8f5;
    --season-label-line: #cfc0df;
    --season-glow-top: #b7a0db66;
    --season-glow-photo: #89a7c153;
    --season-glow-copy: #e7b4c34d;
    --season-motif: #c3a6e8;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-internacional-da-danca"] {
    --season-accent: #d9b8ff;
    --season-label-bg: #362842;
    --season-label-line: #755f8d;
    --season-glow-top: #77528a66;
    --season-glow-photo: #344f7466;
    --season-glow-copy: #8047604d;
  }

  .hero-seasonal[data-season="dia-das-maes"] {
    --season-accent: #9a405c;
    --season-label-bg: #f7e7ea;
    --season-label-line: #e5c1c9;
    --season-glow-top: #eab4c267;
    --season-glow-photo: #9bbca66b;
    --season-glow-copy: #f0c3aa4d;
    --season-motif: #d698ae;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-das-maes"] {
    --season-accent: #f0b1c5;
    --season-label-bg: #472832;
    --season-label-line: #885362;
    --season-glow-top: #8a455966;
    --season-glow-photo: #39614e66;
    --season-glow-copy: #8d51484d;
  }

  .hero-seasonal[data-season="dia-das-bruxas"] {
    --season-accent: #765293;
    --season-label-bg: #eee7f3;
    --season-label-line: #c8bad8;
    --season-glow-top: #9d7bb25e;
    --season-glow-photo: #b26d494a;
    --season-glow-copy: #5141664d;
    --season-motif: #d4b5ed;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-das-bruxas"] {
    --season-accent: #d4afea;
    --season-label-bg: #32283e;
    --season-label-line: #715c82;
    --season-glow-top: #6b4b836b;
    --season-glow-photo: #713f335e;
    --season-glow-copy: #37304855;
  }

  .hero-seasonal[data-season="dia-do-samba"] {
    --season-accent: #94652d;
    --season-label-bg: #f4ead9;
    --season-label-line: #ddc49d;
    --season-glow-top: #dbb76c6b;
    --season-glow-photo: #78a98e61;
    --season-glow-copy: #d79c694d;
    --season-motif: #d1a961;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-do-samba"] {
    --season-accent: #f0ce90;
    --season-label-bg: #403320;
    --season-label-line: #806946;
    --season-glow-top: #856a3d66;
    --season-glow-photo: #31745c66;
    --season-glow-copy: #7544294d;
  }

  .hero-seasonal[data-season="dia-do-tango"] {
    --season-accent: #8e3044;
    --season-label-bg: #f4e4e5;
    --season-label-line: #d9b7b8;
    --season-glow-top: #d3898d65;
    --season-glow-photo: #57516758;
    --season-glow-copy: #c38c7650;
    --season-motif: #bd7781;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-do-tango"] {
    --season-accent: #f3aab4;
    --season-label-bg: #45242b;
    --season-label-line: #87505a;
    --season-glow-top: #7b384966;
    --season-glow-photo: #35324966;
    --season-glow-copy: #713b3b4d;
  }

  .hero-seasonal[data-season="dia-do-forro"] {
    --season-accent: #a34a2b;
    --season-label-bg: #f7e9d5;
    --season-label-line: #e2c494;
    --season-glow-top: #f0bd6c63;
    --season-glow-photo: #82b2a05c;
    --season-glow-copy: #e4a36f50;
    --season-motif: #e0a750;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-do-forro"] {
    --season-accent: #ffc58c;
    --season-label-bg: #462d22;
    --season-label-line: #89593d;
    --season-glow-top: #9b613e5e;
    --season-glow-photo: #346d5d66;
    --season-glow-copy: #8150324d;
  }

  @supports (color: light-dark(white, black)) {
    .hero-seasonal[data-season="dia-da-mulher"] {
      --season-accent: light-dark(#554393, #d4b9ff);
      --season-label-bg: light-dark(#efebf9, #3e304f);
      --season-label-line: light-dark(#d0c5e4, #826b9e);
      --season-glow-top: light-dark(#b4a3e65c, #634d9a73);
      --season-glow-photo: light-dark(#92aed34b, #3f538c59);
      --season-glow-copy: light-dark(#eccbda64, #783b6055);
      --season-motif: #bfa5f5;
    }
    .hero-seasonal[data-season="pascoa"] {
      --season-accent: light-dark(#4b6654, #c0e0b5);
      --season-label-bg: light-dark(#eaf2e2, #293d31);
      --season-label-line: light-dark(#cad9be, #6d8d73);
      --season-glow-top: light-dark(#bad9b063, #4c755b66);
      --season-glow-photo: light-dark(#d2b6e36b, #79608e56);
      --season-glow-copy: light-dark(#f3cf8f51, #8d633c4d);
      --season-motif: #b1cfa6;
    }
    .hero-seasonal[data-season="dia-dos-namorados"] {
      --season-accent: light-dark(#963650, #f4acc5);
      --season-label-bg: light-dark(#f7e2e8, #49262f);
      --season-label-line: light-dark(#e6bdcc, #a56c82);
      --season-glow-top: light-dark(#e69bb073, #8537558c);
      --season-glow-photo: light-dark(#ecc6a95c, #8c544f51);
      --season-glow-copy: light-dark(#eeb9c75c, #6f324963);
      --season-motif: #efacc7;
    }
    .hero-seasonal[data-season="dia-dos-pais"] {
      --season-accent: light-dark(#4d6384, #b9d2f0);
      --season-label-bg: light-dark(#e7ecf5, #2b3747);
      --season-label-line: light-dark(#c2cede, #657e9f);
      --season-glow-top: light-dark(#9db7dc5e, #486a986a);
      --season-glow-photo: light-dark(#acced45c, #3c76745d);
      --season-glow-copy: light-dark(#e7c29750, #9e704542);
      --season-motif: #c0d8ee;
    }
    .hero-seasonal[data-season="consciencia-negra"] {
      --season-accent: light-dark(#845627, #eac394);
      --season-label-bg: light-dark(#f2e6d7, #493421);
      --season-label-line: light-dark(#dbc4a6, #9a744f);
      --season-glow-top: light-dark(#d8ae7e68, #90673565);
      --season-glow-photo: light-dark(#859ea83b, #4163714d);
      --season-glow-copy: light-dark(#e1ba9655, #80563849);
      --season-motif: #e9c293;
    }
  }

  .hero-seasonal[data-season="dia-dos-professores"] {
    --season-accent: #536f68;
    --season-label-bg: #e7efeb;
    --season-label-line: #bdd1c8;
    --season-glow-top: #e8c78361;
    --season-glow-photo: #6eaa9a4f;
    --season-glow-copy: #d8b47545;
    --season-motif: #d9b773;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-dos-professores"] {
    --season-accent: #c5ddd3;
    --season-label-bg: #293d38;
    --season-label-line: #557a70;
    --season-glow-top: #b7954b55;
    --season-glow-photo: #347c6a52;
    --season-glow-copy: #87633738;
    --season-motif: #e1bd78;
  }

  .hero-seasonal[data-season="dia-da-musica"] {
    --season-accent: #9a4c59;
    --season-label-bg: #f5e8df;
    --season-label-line: #dfc2a3;
    --season-glow-top: #e7bd6e5e;
    --season-glow-photo: #79b8a44d;
    --season-glow-copy: #ce7b8740;
    --season-motif: #e6bd6c;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="dia-da-musica"] {
    --season-accent: #edc67d;
    --season-label-bg: #433326;
    --season-label-line: #876942;
    --season-glow-top: #c28b3c59;
    --season-glow-photo: #368b7860;
    --season-glow-copy: #9d4d5a45;
    --season-motif: #f0cb79;
  }

  .hero-seasonal[data-season="aniversario-fenix"] {
    --season-accent: #a44958;
    --season-label-bg: #f4e8dc;
    --season-label-line: #dfc5a1;
    --season-glow-top: #e8c36d66;
    --season-glow-photo: #75aa8d50;
    --season-glow-copy: #cb778240;
    --season-motif: #dfb45e;
  }
  :global([data-theme="dark"]) .hero-seasonal[data-season="aniversario-fenix"] {
    --season-accent: #edc879;
    --season-label-bg: #453226;
    --season-label-line: #8b6540;
    --season-glow-top: #c997465c;
    --season-glow-photo: #3d796258;
    --season-glow-copy: #9d4d5a48;
    --season-motif: #eec978;
  }

  .hero-seasonal .hero-labels { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 16px; }
  .hero-seasonal h1 em { color: var(--season-accent); }
  .hero-seasonal .hero-image::before { border-color: var(--season-label-line); }
  .hero-seasonal:not([data-season="carnaval"]) .hero-image {
    height: auto;
    aspect-ratio: 16 / 10;
  }
  .hero-seasonal:not([data-season="carnaval"]) .hero-image img { object-position: center; }
  .hero-seasonal:not(:is([data-season="carnaval"], [data-season="sao-joao"])) h1 { font-size: clamp(44px, 5.3vw, 72px); }

  .season-greeting {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 3px 10px;
    border: 1px solid var(--season-label-line);
    border-radius: 999px;
    background: var(--season-label-bg);
    color: var(--season-accent);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .025em;
  }

  .season-replay {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    margin-top: 10px;
    padding: 0;
    min-height: 44px;
    border: 0;
    background: none;
    color: var(--season-accent);
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .season-replay span { font-size: 20px; line-height: 1; }
  .season-replay:hover { text-decoration: underline; text-underline-offset: 4px; }
  .hero-seasonal .heritage { margin-top: 16px; }

  .carnival-lights, .carnival-sweep {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .carnival-lights { z-index: -1; mask-image: linear-gradient(180deg, #000 60%, transparent 100%); }
  .carnival-sweep { z-index: 1; }
  .carnival-lights i {
    position: absolute;
    left: 18%;
    top: -6%;
    width: 58%;
    height: 122%;
    opacity: 0;
    transform-origin: 50% 4%;
    background: conic-gradient(from 158deg at 50% 4%, transparent, var(--carnival-beam-gold) 16deg 28deg, transparent 44deg);
  }
  .carnival-lights i + i {
    left: 47%;
    background: conic-gradient(from 158deg at 50% 4%, transparent, var(--carnival-beam-pink) 16deg 28deg, transparent 44deg);
  }
  .carnival-sweep::before {
    content: '';
    position: absolute;
    inset: -14% -35%;
    opacity: 0;
    background: linear-gradient(102deg, transparent 38%, #dc64b979 46%, #ffdc8a9e 51%, #6ee0c85c 56%, transparent 65%);
  }

  @media (prefers-reduced-motion: no-preference) {
    .carnival-intro .hero-image > img { animation: carnival-photo 1000ms cubic-bezier(.22,.72,.22,1) 65ms both; }
    .season-intro .hero-labels { animation: season-label-in 380ms ease-out both; }
    .season-intro .hero-copy h1 { animation: season-title 650ms cubic-bezier(.22,.72,.22,1) 110ms both; }
    .season-intro .hero-copy > p { animation: season-title 520ms ease-out 230ms both; }
    .season-intro .hero-actions { animation: season-title 520ms ease-out 320ms both; }
    .carnival-intro .carnival-sweep::before { animation: carnival-sweep 1260ms cubic-bezier(.27,.7,.25,1) 115ms both; }
    .carnival-lights i { animation: carnival-spotlight 2000ms ease-out both; }
    .carnival-lights i + i { animation-direction: reverse; animation-delay: 180ms; }
    .season-intro[data-season="sao-joao"] .hero-image > img { animation: june-photo 850ms ease-out 100ms both; }
    .season-intro[data-season="natal"] .hero-image > img { animation: christmas-photo 1450ms ease-out 170ms both; }
    .season-intro[data-season="ano-novo"] .hero-image > img { animation: new-year-photo 1100ms cubic-bezier(.25,.69,.27,1) 120ms both; }
    .season-intro[data-season="dia-da-mulher"] .hero-image > img,
    .season-intro[data-season="pascoa"] .hero-image > img,
    .season-intro[data-season="dia-dos-namorados"] .hero-image > img,
    .season-intro[data-season="dia-dos-pais"] .hero-image > img,
    .season-intro[data-season="consciencia-negra"] .hero-image > img,
    .season-intro[data-season="dia-internacional-da-danca"] .hero-image > img,
    .season-intro[data-season="dia-das-maes"] .hero-image > img,
    .season-intro[data-season="dia-das-bruxas"] .hero-image > img,
    .season-intro[data-season="dia-do-samba"] .hero-image > img,
    .season-intro[data-season="dia-do-tango"] .hero-image > img,
    .season-intro[data-season="dia-do-forro"] .hero-image > img {
      animation: occasion-photo 1000ms ease-out 100ms both;
    }
    .hero { view-transition-name: seasonal-hero; }
    ::view-transition-group(seasonal-hero) { animation-duration: 520ms; }
    ::view-transition-old(seasonal-hero) { animation: seasonal-hero-out 180ms ease-in both; }
    ::view-transition-new(seasonal-hero) { animation: seasonal-hero-in 420ms cubic-bezier(.2,.7,.2,1) both; }
  }
  @media (prefers-reduced-motion: reduce) {
    button.season-replay { display: none; }
    .hero-seasonal .heritage { margin-top: 38px; }
  }
  @media (max-width: 620px) {
    .carnival-lights { opacity: .58; }
  }
  @media (max-width: 900px) {
    .hero-seasonal .hero-copy { position: relative; isolation: isolate; }
  }

  @keyframes carnival-photo {
    from { clip-path: inset(0 49%); opacity: .35; }
    to { clip-path: inset(0); opacity: 1; }
  }
  @keyframes season-title {
    from { opacity: 0; transform: translateY(14px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes season-label-in {
    from { opacity: 0; transform: translateY(7px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes seasonal-hero-out { to { opacity: .7; filter: saturate(.85); } }
  @keyframes seasonal-hero-in { from { opacity: .82; filter: saturate(.85); } to { opacity: 1; filter: saturate(1); } }
  @keyframes june-photo {
    from { opacity: .35; clip-path: inset(12% 0 12%); }
    to { opacity: 1; clip-path: inset(0); }
  }
  @keyframes christmas-photo {
    from { opacity: .25; filter: brightness(.64) saturate(.8); }
    to { opacity: 1; }
  }
  @keyframes new-year-photo {
    from { opacity: .35; clip-path: inset(48% 0 0); }
    to { opacity: 1; clip-path: inset(0); }
  }
  @keyframes occasion-photo {
    from { opacity: .35; }
    to { opacity: 1; }
  }
  @keyframes carnival-sweep {
    0% { opacity: 0; transform: translateX(-58%); }
    28% { opacity: 1; }
    70% { opacity: .78; }
    100% { opacity: 0; transform: translateX(58%); }
  }
  @keyframes carnival-spotlight {
    0% { opacity: 0; transform: rotate(-34deg); }
    32% { opacity: .9; }
    72% { opacity: .7; }
    100% { opacity: 0; transform: rotate(31deg); }
  }
</style>
