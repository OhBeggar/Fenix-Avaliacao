<script>
  import Icon from '../shared/Icon.svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';
  let { data } = $props();
</script>

<svelte:head>
  <title>Em breve — Centro de Danças Fênix</title>
  <meta name="description" content="Novas funções do sistema de avaliação do Centro de Danças Fênix." />
  <meta name="theme-color" content="#120C0C" />
</svelte:head>

<div class="coming-soon-page breve">
  <header class="topnav is-stuck"><div class="nav-inner"><a class="brand fenix-back" href="/"><img src="/assets/marca/fenix-app.png?v=2" alt="" width="38" height="38" class="brand-mark" /><span class="brand-text"><span class="brand-script">Fênix</span><span class="brand-sub">Dança de Salão</span></span></a><div class="coming-actions"><ThemeSwitch /><a class="btn btn-ghost" href="/" style="padding:.6rem 1.2rem;font-size:.7rem;">Voltar ao início</a></div></div></header>
  <main class="breve-main"><section class="breve-card reveal"><p class="kicker">Área em construção</p><h1>Em <em>breve</em></h1><p class="section-lead">Novas funções do sistema de avaliação do Fênix — a trilha de talentos — serão publicadas aqui. Enquanto isso, a escola continua ensaiando no salão.</p><div class="breve-art" role="img" aria-label="Ilustração de uma obra em construção">{@html data.svg || ''}</div><div class="breve-actions"><a class="btn btn-primary" href="/avaliacao">Acessar as salas</a><a class="btn btn-ghost" href="/admin/login">Painel administrativo</a><a class="btn btn-quiet" href="https://www.instagram.com/centrodedancasfenix/" target="_blank" rel="noopener">Instagram</a></div><p class="breve-note">Centro de Danças Fênix · Dança de Salão · Rio Branco — AC</p></section></main>
  <footer class="landing-footer"><div class="wrap footer-bottom" style="border-top:0;"><span>© {new Date().getFullYear()} Centro de Danças Fênix</span><a class="breve-back ui-action fenix-back" href="/"><Icon name="arrowLeft" size={16} /> Voltar ao início</a></div></footer>
</div>

<style>
  .coming-soon-page { min-height: 100vh; display: flex; flex-direction: column; }
  .coming-actions { display: flex; align-items: center; gap: 14px; }
  .breve-main { flex: 1; display: grid; place-items: center; padding: 9rem 0 5rem; }
  .breve-card { position: relative; width: min(100% - 3rem, 880px); padding: 4rem 3.4rem 3.4rem; text-align: center; background: linear-gradient(140deg, rgb(255 255 255 / 3.5%), rgb(255 255 255 / 1.2%)); border: 1px solid var(--line); overflow: hidden; }
  .breve-card::before { content: ''; position: absolute; inset: 0 0 auto; height: 2px; background: linear-gradient(90deg, var(--rose), var(--coral), var(--gold)); }
  .breve-card .kicker { margin-bottom: 1.4rem; }.breve-card h1 { font-size: clamp(3rem, 8vw, 5.2rem); margin-bottom: 1.2rem; }
  .breve-card h1 em { font-family: var(--font-script); font-style: normal; background: linear-gradient(100deg, var(--rose), var(--coral) 50%, var(--gold-soft)); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .breve-card .section-lead { margin-inline: auto; }.breve-art { margin: 2.8rem auto 2.4rem; max-width: 430px; }.breve-art :global(svg) { display: block; width: 100%; height: auto; }.breve-art :global(#BACKGROUND rect) { fill: transparent; }
  .breve-actions { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 1.1rem 1.6rem; margin-top: 2.4rem; }
  .breve-back { display: inline-flex; align-items: center; gap: .6rem; margin-top: 2.6rem; font-size: .72rem; letter-spacing: .22em; text-transform: uppercase; color: var(--bone-faint); }
  .breve-note { margin: 2.8rem 0 0; padding-top: 1.6rem; border-top: 1px solid var(--line-soft); font-size: .72rem; letter-spacing: .18em; text-transform: uppercase; color: var(--bone-faint); }
  .coming-soon-page .landing-footer { margin-top: auto; }
  @media (max-width: 720px) { .breve-card { padding: 3rem 1.6rem 2.6rem; }.breve-actions .btn { width: 100%; justify-content: center; } }
</style>
