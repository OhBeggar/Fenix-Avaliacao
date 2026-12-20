/**
 * Storytelling da linha do tempo da landing.
 *
 * Enquanto o leitor rola, um passo da historia fica em cena: o painel fixo
 * troca a foto do momento e o trilho lateral acende. O passo ativo recebe a
 * destaque (como na pagina de referencia).
 *
 * Um requestAnimationFrame alinha a troca de foto e o trilho à rolagem.
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function setupHistoria(marcos, { aoMudar, aoAndamento, linhaDeAtivacao } = {}) {
  if (!marcos.length) return null;

  const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)');
  const painel = marcos[0].closest('.historia-grid')?.querySelector('.historia-cena');
  let ativo = -1;
  let pedido;

  const marcar = (indice) => {
    if (indice === ativo) return;
    ativo = indice;
    if (aoMudar) aoMudar(indice);
  };

  const linhaDeLeitura = () => {
    if (linhaDeAtivacao) return linhaDeAtivacao();
    const altura = window.innerHeight;
    const estilo = painel && window.getComputedStyle(painel);
    if (estilo?.position !== 'sticky') return altura * .5;

    // Use a mesma linha antes e depois da rolagem, mesmo com o painel fora da tela.
    const topo = parseFloat(estilo.top) || 0;
    return clamp(topo + painel.offsetHeight + 28, altura * .5, altura * .8);
  };

  const atualizar = () => {
    pedido = undefined;
    const lista = marcos[0].parentElement.getBoundingClientRect();
    const linha = linhaDeLeitura();
    const caixas = marcos.map((marco) => marco.getBoundingClientRect());
    let indice = 0;
    for (const [i, caixa] of caixas.entries()) {
      if (caixa.top > linha) break;
      indice = i;
    }
    marcar(indice);
    aoAndamento?.(clamp((linha - lista.top) / Math.max(1, caixas.at(-1).top - lista.top), 0, 1));
  };

  const agendar = () => {
    if (pedido === undefined) pedido = window.requestAnimationFrame(atualizar);
  };

  atualizar();
  window.addEventListener('scroll', agendar, { passive: true });
  window.addEventListener('resize', agendar);

  return {
    irPara(indice) {
      const marco = marcos[indice];
      if (!marco) return;
      const caixa = marco.getBoundingClientRect();
      const topo = caixa.top + window.scrollY - linhaDeLeitura() + 12;
      window.scrollTo({ top: Math.max(0, topo), behavior: reduzido.matches ? 'instant' : 'smooth' });
    },
    destruir() {
      window.removeEventListener('scroll', agendar);
      window.removeEventListener('resize', agendar);
      if (pedido !== undefined) window.cancelAnimationFrame(pedido);
    },
  };
}
