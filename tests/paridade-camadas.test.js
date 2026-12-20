const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');

/**
 * O projeto roda em duas camadas de interface: o EJS (fallback, e o que roda
 * em producao) e o componente Svelte (a verdade). Cada tela existe nas duas,
 * entao precisa oferecer o mesmo conteudo — senao as duas se separam em
 * silencio e a producao fica para tras.
 *
 * Esta e a rede de seguranca da duplicacao: quando alguem mexer em uma
 * camada e esquecer a outra, o teste avisa.
 */
const TELAS = [
  {
    pagina: 'auditoria interna',
    ejs: 'templates/avaliacao.ejs',
    svelte: 'svelte/evaluation/EvaluationApp.svelte',
    marcas: [
      'Salvar notas',
      'Presença',
      'Abraço',
      'Equilíbrio',
      'Passos',
      'Musicalidade',
      'Condução',
      'Regra',
      'avaliador',
      '80%',
    ],
  },
  {
    pagina: 'landing',
    ejs: 'templates/landing.ejs',
    svelte: 'svelte/pages/LandingPage.svelte',
    marcas: ['Agende', 'ritmos', 'Mostras', 'Agendar aula'],
  },
];

function normalizar(texto) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function ler(caminho) {
  return normalizar(fs.readFileSync(path.join(RAIZ, caminho), 'utf8'));
}

for (const tela of TELAS) {
  test(`as duas camadas da ${tela.pagina} oferecem o mesmo conteudo`, () => {
    const ejs = ler(tela.ejs);
    const svelte = ler(tela.svelte);

    const soNoEjs = tela.marcas.filter((marca) => ejs.includes(normalizar(marca)) && !svelte.includes(normalizar(marca)));
    const soNoSvelte = tela.marcas.filter((marca) => svelte.includes(normalizar(marca)) && !ejs.includes(normalizar(marca)));

    assert.deepEqual(soNoEjs, [], `marcas que sumiram do Svelte: ${soNoEjs.join(', ')}`);
    assert.deepEqual(soNoSvelte, [], `marcas que sumiram do EJS: ${soNoSvelte.join(', ')}`);
  });
}

test('os efeitos de rolagem entram nas duas camadas', () => {
  const alvos = ['templates/landing.ejs', 'templates/avaliacao.ejs', 'templates/landing-svelte.ejs', 'templates/avaliacao-svelte.ejs'];
  for (const alvo of alvos) {
    const conteudo = fs.readFileSync(path.join(RAIZ, alvo), 'utf8');
    assert.match(conteudo, /efeitos\.js/, `${alvo} nao carrega o motor de efeitos`);
    assert.match(conteudo, /fenix-efeitos\.css/, `${alvo} nao carrega a folha de efeitos`);
  }
  // O motor e a folha precisam existir: sem eles, a revelacao trava a pagina.
  assert.ok(fs.existsSync(path.join(RAIZ, 'static/efeitos.js')), 'falta static/efeitos.js');
  assert.ok(fs.existsSync(path.join(RAIZ, 'static/fenix-efeitos.css')), 'falta static/fenix-efeitos.css');
  assert.ok(fs.existsSync(path.join(RAIZ, 'static/historia-motion.js')), 'falta static/historia-motion.js');
});

test('as duas landings apontam para a história pública, que mantém a linha do tempo', () => {
  const alvos = ['templates/landing.ejs', 'svelte/pages/LandingPage.svelte'];
  for (const alvo of alvos) {
    const conteudo = fs.readFileSync(path.join(RAIZ, alvo), 'utf8');
    assert.match(conteudo, /href="\/nossa-historia\//, `${alvo} deve apontar para a história`);
    assert.match(conteudo, /data-count=.{0,10}schoolYears/, `${alvo} deve animar o contador com a idade da escola`);
  }
  for (const file of ['templates/nossa-historia.ejs', 'svelte/pages/SchoolHistoryPage.svelte']) {
    const history = ler(file);
    for (const part of ['historia-grid', 'historia-foto', 'trilho-ponto', 'schoolhistory.chapters']) {
      assert.ok(history.includes(part), `${file} deve manter ${part}`);
    }
  }
});
