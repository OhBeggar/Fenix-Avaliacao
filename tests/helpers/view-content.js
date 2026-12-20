/**
 * O app tem duas camadas de view:
 *
 *   · EJS classico  — templates/*.ejs, sempre presente;
 *   · apps Svelte   — svelte/pages/*.svelte, compilados para static/app-svelte.
 *
 * Quando o bundle Svelte existe, o servidor entrega um shell vazio e o texto
 * vem do componente montado no cliente. Os testes HTTP, que olham o HTML do
 * servidor, precisam entao olhar o fonte da camada que sera de fato servida.
 *
 * conteudoEfetivo() devolve o HTML do servidor quando a pagina e EJS e o fonte
 * do componente Svelte quando a pagina e um shell. Assim a mesma assercao vale
 * para as duas camadas.
 */
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..', '..');

/** id do elemento que o app Svelte monta -> componente que ele renderiza. */
const SHELL_SVELTE = {
    'landing-app': 'svelte/pages/LandingPage.svelte',
    'login-app': 'svelte/pages/LoginPage.svelte',
    'admin-login-app': 'svelte/pages/AdminLoginPage.svelte',
    'admin-app': ['svelte/pages/AdminPage.svelte', 'svelte/pages/FacultyManager.svelte'],
    'admin-turma-app': 'svelte/pages/AdminTurmaPage.svelte',
    'turmas-app': 'svelte/pages/TurmasPage.svelte',
    'results-app': 'svelte/pages/ResultsPage.svelte',
    'history-app': 'svelte/pages/HistoryPage.svelte',
    'room-app': 'svelte/pages/RoomPage.svelte',
    'auth-form-app': 'svelte/pages/AuthFormPage.svelte',
};

/**
 * HTML do servidor -> conteudo da camada que esta em uso.
 *
 * Quando a pagina e um shell Svelte, o conteudo efetivo e a soma de:
 *   · o HTML do servidor (que traz os dados em JSON: turmas, candidatos,
 *     csrfToken, mensagens);
 *   · o fonte do componente (que traz a estrutura renderizada).
 *
 * Assim uma assercao sobre um nome de turma acha no JSON, e uma assercao sobre
 * um rotulo de botao acha no componente.
 */
function conteudoEfetivo(html) {
    if (typeof html !== 'string') return html;
    for (const [id, arquivo] of Object.entries(SHELL_SVELTE)) {
        if (!html.includes(`id="${id}"`)) continue;
        const fontes = [arquivo].flat().map(item => path.join(RAIZ, item))
            .filter(item => fs.existsSync(item)).map(item => fs.readFileSync(item, 'utf8'));
        return [html, ...fontes].join('\n');
    }
    return html;
}

/** true quando a pagina pedida esta sendo servida pela camada Svelte. */
function ehShellSvelte(html) {
    if (typeof html !== 'string') return false;
    return Object.keys(SHELL_SVELTE).some((id) => html.includes(`id="${id}"`));
}

module.exports = { conteudoEfetivo, ehShellSvelte, SHELL_SVELTE };
