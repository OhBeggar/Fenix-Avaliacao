/**
 * Fenix — motor de efeitos de rolagem.
 *
 * Sem dependencias: IntersectionObserver + requestAnimationFrame, como na
 * pagina de referencia. Serve a landing e a pagina de audicao interna.
 *
 *   FenixEfeitos.init({
 *     reveal:     '.reveal',            // entra com .in-view ao chegar na tela
 *     contadores: '[data-count]',       // conta o numero ao entrar na tela
 *     temas:      '[data-tema-secao]',   // a secao no centro manda o --accent
 *     progresso:  '[data-progresso]',    // barra de progresso da rolagem
 *     estacao:    true                  // le [data-estacao] do <html>
 *   })
 *
 * Respeita prefers-reduced-motion: nada se move, nada conta, o tema
 * acompanha mas sem animacao.
 */
(function () {
  'use strict';

  const raiz = document.documentElement;
  const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function init(opcoes) {
    const cfg = Object.assign({
      reveal: '.reveal',
      contadores: '[data-count]',
      temas: '[data-tema-secao]',
      progresso: '[data-progresso]',
      estacao: true
    }, opcoes || {});

    const limpezas = [];
    const observar = (alvo, callback, opcoesIO) => {
      if (!alvo || !('IntersectionObserver' in window)) return null;
      const io = new IntersectionObserver(callback, opcoesIO || { threshold: 0.15 });
      io.observe(alvo);
      limpezas.push(() => io.disconnect());
      return io;
    };

    /* ---------- revelacao ao rolar ---------- */
    const revelados = Array.from(document.querySelectorAll(cfg.reveal));
    if (revelados.length) {
      if (semMovimento.matches || !('IntersectionObserver' in window)) {
        revelados.forEach((el) => el.classList.add('in-view'));
      } else {
        const io = new IntersectionObserver((entradas) => {
          entradas.forEach((entrada) => {
            if (!entrada.isIntersecting) return;
            entrada.target.classList.add('in-view');
            io.unobserve(entrada.target);
          });
        }, { threshold: 0, rootMargin: '0px 0px -4% 0px' });
        revelados.forEach((el) => io.observe(el));
        limpezas.push(() => io.disconnect());
      }
    }

    /* ---------- contadores ---------- */
    const contadores = Array.from(document.querySelectorAll(cfg.contadores));
    if (contadores.length) {
      const animar = (el) => {
        const alvo = Number(el.dataset.count);
        if (!Number.isFinite(alvo)) return;
        if (semMovimento.matches) {
          el.textContent = String(alvo);
          return;
        }
        const duracao = 1400;
        const t0 = performance.now();
        const passo = (agora) => {
          const p = clamp((agora - t0) / duracao, 0, 1);
          const ease = 1 - Math.pow(1 - p, 3);
          el.textContent = String(Math.round(alvo * ease));
          if (p < 1) requestAnimationFrame(passo);
        };
        requestAnimationFrame(passo);
      };
      const io = new IntersectionObserver((entradas) => {
        entradas.forEach((entrada) => {
          if (!entrada.isIntersecting) return;
          animar(entrada.target);
          io.unobserve(entrada.target);
        });
      }, { threshold: 0.6 });
      contadores.forEach((el) => io.observe(el));
      limpezas.push(() => io.disconnect());
    }

    /* ---------- tema que acompanha a secao ---------- */
    const secoes = Array.from(document.querySelectorAll(cfg.temas));
    const estacaoAtual = () => (cfg.estacao ? raiz.dataset.estacao || '' : '');
    let temaAtivo = '';
    const visiveis = new Set();

    const aplicarTema = (tema) => {
      if (tema === temaAtivo) return;
      temaAtivo = tema;
      if (tema) raiz.dataset.tema = tema;
      else delete raiz.dataset.tema;
    };

    if (secoes.length) {
      const io = new IntersectionObserver((entradas) => {
        entradas.forEach((entrada) => {
          if (entrada.isIntersecting) visiveis.add(entrada.target);
          else visiveis.delete(entrada.target);
        });

        // A secao mais proxima do centro da tela manda no acento.
        let alvo = null;
        let menor = Infinity;
        visiveis.forEach((secao) => {
          const distancia = Math.abs(secao.getBoundingClientRect().top + secao.offsetHeight / 2 - window.innerHeight / 2);
          if (distancia < menor) {
            menor = distancia;
            alvo = secao;
          }
        });
        aplicarTema(alvo ? alvo.dataset.temaSecao : estacaoAtual());
      }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
      secoes.forEach((el) => io.observe(el));
      limpezas.push(() => io.disconnect());
      aplicarTema(estacaoAtual());
    }

    /* ---------- barra de progresso ---------- */
    const barras = Array.from(document.querySelectorAll(cfg.progresso));
    if (barras.length) {
      let pedido;
      const sincronizar = () => {
        pedido = undefined;
        const doc = document.documentElement;
        const maximo = Math.max(1, doc.scrollHeight - window.innerHeight);
        const valor = clamp(window.scrollY / maximo, 0, 1);
        barras.forEach((barra) => {
          const preenchimento = barra.querySelector('span') || barra;
          preenchimento.style.transform = `scaleX(${valor})`;
        });
      };
      const agendar = () => {
        if (pedido === undefined) pedido = requestAnimationFrame(sincronizar);
      };
      sincronizar();
      window.addEventListener('scroll', agendar, { passive: true });
      window.addEventListener('resize', agendar);
      limpezas.push(() => {
        window.removeEventListener('scroll', agendar);
        window.removeEventListener('resize', agendar);
        if (pedido !== undefined) cancelAnimationFrame(pedido);
      });
    }

    return () => limpezas.forEach((fn) => fn());
  }

  window.FenixEfeitos = { init };
})();
