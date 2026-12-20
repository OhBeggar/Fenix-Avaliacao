# Sistema de Avaliação Fênix

Aplicação web para gestão de turmas, presença, avaliações de bolsistas e consolidação oficial de resultados da **Fênix Dança de Salão** (Rio Branco – Acre).

Os professores lançam notas em tempo real pelo celular, tablet ou computador. A secretaria gerencia turmas, PINs de audição, histórico e exportações (PDF/Excel) pelo painel administrativo.

---

## Funcionalidades

### Professores
- Landing page institucional
- Login com nome + senha
- Login por biometria (digital, rosto ou PIN do celular) depois de ativar no aparelho
- O primeiro acesso começa com a senha 1532. O professor confirma o e-mail com um código enviado pelo sistema e cria a própria senha.
- Esqueci a senha: nome + e-mail cadastrado → código de 5 dígitos por e-mail (30 min, uso único)
- Fallback da secretaria: gerar código de reset no admin e enviar manualmente
- Seleção de turma e acesso à avaliação mediante PIN de sessão
- Lançamento de notas inteiras de 1 a 10, com campo vazio para remover a nota daquele professor e salvamento sem recarregar a página
- Indicador de avaliadores online (atividade nos últimos 30 min, configurável)
- Professor responsável pela turma: edita presença (total de aulas x aulas presentes) e ritmos avaliados

### Administração (secretaria)
- Dashboard com KPIs (turmas, alunos, professores, sessões ativas)
- Cadastro de professores, turmas e alunos (individual e em lote)
- Geração de PIN de audição e encerramento de sessão
- Página da turma: presença, status (Bolsista/Auxiliar), renomear turma, desvincular aluno
- Resultados ao vivo durante a audição
- Fechamento de semestre com histórico oficial (snapshot congelado)
- Exportação em PDF e Excel (resultados ao vivo e histórico)
- Cadastro de professor com e-mail opcional e senha inicial 1532
- Reset emergencial do admin por e-mail, com sessão temporária de até 6 horas
- Tema claro/escuro (preto puro OLED) e interface responsiva

---

## Stack

| Tecnologia | Uso |
|------------|-----|
| Node.js + Express 5 | Backend |
| Express + Svelte + EJS | Serviços de aplicação em JavaScript e migração progressiva das interfaces para Svelte |
| SQLite (`node:sqlite`) | Banco de dados |
| pdf-lib | Geração de PDF |
| ExcelJS | Geração de Excel |
| qrcode | QR Code de acesso no terminal ao iniciar |
| CSS moderno | UI (variáveis, claro/escuro, responsivo) |

### Duas camadas de interface

O Express define as rotas, consulta o SQLite e renderiza os templates em `templates/`.
Nas telas com Svelte, o EJS entrega o HTML inicial e os dados. O navegador monta
o componente correspondente. Sem o bundle, o Express usa o template EJS completo
da tela. Algumas rotas, como `/audicao/` e o formulário público de bolsistas,
são renderizadas diretamente em EJS.

| Pasta | Conteúdo |
|-------|----------|
| `src/` | Banco, serviços, rotas e regras de negócio |
| `templates/` | Páginas EJS e templates que carregam Svelte |
| `svelte/` | Código-fonte dos componentes |
| `static/` | CSS, JavaScript e imagens em `static/assets/` |
| `static/app-svelte/` e `static/evaluation-svelte/` | Bundles gerados pelo Vite, usados em execução |
| `tests/` | Testes, incluindo regras de notas, segurança e paridade da interface |

Os testes de paridade ficam em `tests/paridade-camadas.test.js`. Os bundles
podem ser gerados novamente com `npm run build`.

--------|-----------|------------------|
| EJS clássico | `templates/*.ejs` | sempre — é o fallback |
| Svelte | `svelte/pages/*.svelte` | quando o bundle existe em `static/app-svelte/` |

O bundle é gerado por `npm run build:app` (Vite) e fica **fora do versionamento**
(`.gitignore`); a pasta `svelte/` com o código-fonte é versionada. Sem o bundle,
o app segue funcionando em cima do EJS — útil para rollback e para testar as
duas camadas lado a lado.

Direção do projeto: o **Svelte é a verdade**; o EJS é o fallback e deve
mostrar a mesma página. As duas camadas são mantidas em paridade por:

- `tests/helpers/view-content.js` — `conteudoEfetivo()` devolve a camada que
  será servida, para que os testes valem nas duas (`npm test` roda 93 testes
  verdes com e sem o bundle).

---

## Requisitos

- Node.js com suporte nativo a `node:sqlite` (recomendado 22.13 ou superior)
- npm

---

## Configuração

1. Instale as dependências:

```bash
npm install --include=dev
```

2. Crie um arquivo `.env` na raiz (use `.env.example` como base):

```env
PORT=5008
HOST=127.0.0.1
ADMIN_PASSWORD=troque-esta-senha
ADMIN_COOKIE_SECRET=troque-este-segredo
# E-mail administrativo que recebe códigos de emergência
ADMIN_EMAIL=admin@exemplo.com
# SMTP para reset de senha de professores e admin
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=seu@gmail.com
SMTP_PASS=senha-de-app
MAIL_FROM="Fênix Dança <seu@gmail.com>"
EVALUATOR_ONLINE_WINDOW_MINUTES=30
```

Opcionais:

```env
# URL pública exibida no terminal e no QR Code (ex.: domínio do túnel)
PUBLIC_BASE_URL=
# Caminho do banco (padrão: ./evaluations.db na raiz)
EVALUATIONS_DB_PATH=./evaluations.db

# Login por biometria (WebAuthn). O domínio sai do PUBLIC_BASE_URL (precisa ser https).
# WEBAUTHN_RP_ID=ohbeggar.us.kg
# WEBAUTHN_ORIGINS=https://ohbeggar.us.kg,https://outro-endereco.exemplo
# WEBAUTHN_DISABLED=1
```

Com `NODE_ENV=production`, o servidor **não inicia** se `ADMIN_PASSWORD` tiver menos de 6 caracteres, `ADMIN_COOKIE_SECRET` tiver menos de 32, ou se qualquer um estiver vazio ou com o valor de exemplo.

Para Gmail, use uma **senha de app** em `SMTP_PASS`, não a senha normal da conta. Linhas comentadas no `.env` devem começar com `#`.

3. Compile as interfaces e inicie o sistema local:

```bash
npm run build   # compila as interfaces Svelte
npm start       # sobe a landing e o sistema em http://localhost:5008
```

Use um arquivo SQLite de desenvolvimento ao executar uma cópia local.

---

## Comandos

```bash
npm install --include=dev # instala também Vite e o plugin Svelte
npm run build  # compila as interfaces Svelte
npm run build:evaluation # compila apenas a avaliação Svelte
npm run build:app # compila as páginas Svelte do app
npm start      # sobe o servidor Express na porta 5008 (ou PORT no .env)
npm test       # testes automatizados (node --test)
npm run check  # verificação de sintaxe do app.js
```

Em produção, a tarefa agendada `Avali-PM2` executa `start-pm2.ps1`.
O PM2 usa `ecosystem.config.js` para executar o Express em `127.0.0.1:5000`,
e o serviço do Cloudflare Tunnel publica o site. `reiniciar-avali.bat` é
o atalho de manutenção. O Express serve as páginas a partir de `templates/`
e `static/`.

### Ubuntu com PM2

No Ubuntu, `ecosystem.config.js` usa o Node que iniciou o PM2. Instale o Node.js
24 e o PM2 para esse mesmo usuário. Na pasta do projeto, instale e compile:

```bash
npm ci --include=dev
npm run build
pm2 start ecosystem.config.js
```

Para restaurar o processo após reinicializações, execute `pm2 startup` e rode
o comando `sudo` que ele imprimir. Depois salve a lista de processos:

```bash
pm2 save
```

## Autenticação e recuperação de senha

### Professores
- Cadastre o professor em **Secretaria → Professores**. O e-mail pode ser informado pelo próprio professor no primeiro acesso.
- O professor entra com o nome e a senha 1532, solicita um código de confirmação por e-mail e cria a senha pessoal após confirmar o código. O código vale por 5 minutos.
- Quando há um e-mail no cadastro, o sistema envia o código para esse endereço. Sem um endereço prévio, a confirmação comprova o acesso ao e-mail informado no primeiro acesso.
- A senha inicial deixa de funcionar após a ativação. A biometria continua opcional na tela de turmas. O bloqueio por tentativas de login do professor dura 5 minutos.
- **Esqueci a senha:** nome + e-mail cadastrado → código de 5 dígitos por e-mail (válido por 30 minutos, uso único).
- Fallback: a secretaria pode gerar um PIN de reset no painel e enviar manualmente (WhatsApp ou presencialmente).

### Administrador
- Login normal com a senha definida em `ADMIN_PASSWORD` no `.env`.
- **Esqueci a senha:** o e-mail precisa corresponder a `ADMIN_EMAIL` no `.env`.
- O código de 5 dígitos enviado por e-mail é válido por 30 minutos e só pode ser usado uma vez.
- A sessão de emergência dura até 6 horas ou até clicar em **Sair**.
- A senha do `.env` não é alterada; o código concede apenas acesso temporário assinado no cookie.

### Rotas de recuperação
- `/avaliacao/esqueci-senha` — solicitar código de recuperação (professor)
- `/avaliacao/redefinir-senha` — redefinir senha com código
- `/avaliacao/alterar-senha` — troca obrigatória no primeiro acesso
- `/admin/forgot` — solicitar código de emergência (admin)
- `/admin/emergency-login` — entrar com código de emergência

---

## Deploy e acesso público

O ambiente de produção usa **Cloudflare Tunnel** com domínio **DigitalPlat** (`.us.kg`).

Exemplo de URL pública:

```text
https://ohbeggar.us.kg
```

### Como funciona

1. No repositório de produção, o Node escuta em `HOST=127.0.0.1` e `PORT=5000`.
2. O `cloudflared` cria o túnel e publica a aplicação na internet com HTTPS.
3. Secretaria e professores acessam pelo domínio, sem precisar de IP local nem arquivo `hosts`.

Se quiser que a URL pública apareça no terminal e no QR Code ao iniciar, defina `PUBLIC_BASE_URL` no `.env`.

### Boas práticas

- Manter o tunnel rodando como serviço (Windows) ou script estável, para não cair ao fechar o terminal.
- Não versionar credenciais do tunnel nem o `.env`.
- Usar senha de admin forte e repositório privado.

### Confirmação do PIN após mudança de sessão

Se a sessão mudar enquanto a lista de turmas estiver aberta, a confirmação do PIN pede que a página seja atualizada. O servidor continua rejeitando o token desatualizado.

### Acesso local de desenvolvimento

Para desenvolvimento, use `http://127.0.0.1:5008`. Em produção, acesse pelo domínio HTTPS.
Nome tipo `fenix.local` é opcional e só necessário se não houver internet/túnel.

---

## Rotas principais

| Rota | Acesso | Descrição |
|------|--------|-----------|
| `/` | Público | Landing page |
| `/avaliacao` | Público | Login dos professores |
| `/professor/redefinir-senha` | Público | Redefinição de senha com código |
| `/webauthn/login/options`, `/webauthn/login/verify` | Público | Login por biometria |
| `/webauthn/register/*`, `/webauthn/credentials*` | Professor | Ativar, listar e remover aparelhos |
| `/admin/teacher/webauthn/revoke` | Admin | Revogar a biometria de um professor |
| `/admin/webauthn/register/*`, `/admin/webauthn/credentials*` | Admin | Ativar, listar e remover aparelhos do admin |
| `/admin/webauthn/login/*` | Público | Login do admin por biometria |
| `/turmas/:nome` | Professor | Seleção de turmas |
| `/turmas/:nome/:turmaId` | Professor | Sala da turma (presença, ritmos, PIN) |
| `/evaluate/:nome?turmaId=` | Professor + PIN | Lançamento de notas |
| `/admin/login` | Público | Login da secretaria |
| `/admin` | Admin | Painel administrativo |
| `/admin/turma/:id` | Admin ou professor responsável | Detalhes da turma |
| `/results?turmaId=` | Admin | Resultados ao vivo (sem sessão ativa, redireciona ao histórico) |
| `/results/history` | Admin | Lista do histórico oficial |
| `/results/history/:id` | Admin | Detalhe de uma audição arquivada |
| `/export_pdf`, `/export_excel` | Admin | Exportação dos resultados ao vivo |
| `/export_pdf/history/:id`, `/export_excel/history/:id` | Admin | Exportação do histórico |

---

## Regras de avaliação

### Gate eliminatório
- **Presença nas aulas ≥ 80%.** Quem não atinge é automaticamente reprovado; a porcentagem não entra na nota.
- A presença é calculada por `aulas presentes / total de aulas` da turma. Sem total de aulas definido, usa a presença manual do aluno.

### Critérios e pesos

| Peso | % da nota final | Critérios |
|------|-----------------|-----------|
| **1** | 10% | Presença e comportamento nos auxílios · Comprometimento e participação em eventos |
| **2** | 30% | Deslocamento (cavalheiro) ou Floreio (dama) · Abraço e postura · Equilíbrio |
| **3** | 60% | Passos · Ritmo · Corpo do ritmo · Condução · Musicalidade |

- Notas inteiras de **1 a 10**. Campo vazio remove a nota daquele professor; se nenhum professor avaliar o critério, ele aparece como `-` e entra como zero no cálculo.
- **Nota final** = `(média do peso 1 × 0,1) + (média do peso 2 × 0,3) + (média do peso 3 × 0,6)`, na escala de 0 a 10.
- **Aprovação:** nota final **≥ 7,0** **e** maioria simples dos avaliadores ativos aprovando (mais da metade; empate reprova).
- Aprovados sobem uma patente no fechamento oficial (Bolsista → Auxiliar → Assistente → Monitor → Professor).

---

## Fluxo típico de uma audição

1. A secretaria cria ou seleciona a turma e cadastra os alunos.
2. Gera o **PIN** (4 dígitos) na aba Audição. Ele vale para o dia e expira em 6 horas.
3. Os professores entram com nome + senha, escolhem a turma e informam o PIN.
4. Lançam as notas (salvamento sem recarregar a página).
5. A secretaria acompanha ao vivo em `/results`.
6. **Fecha o semestre**: o resultado vai para o histórico, aprovados são promovidos e notas/presença da turma são zeradas para o próximo ciclo.
7. Exporta PDF/Excel para arquivo oficial.

---

## Login por biometria (WebAuthn)

Depois de entrar com nome e senha, o professor recebe um aviso único "Entrar mais rápido?" e pode **Ativar biometria** (ou "Agora não", que adia 7 dias, ou "Não perguntar mais neste aparelho"). Nos próximos acessos, ao digitar o nome, se aquele aparelho já tem a biometria desse professor a tela oferece **Entrar com biometria** no lugar do campo de senha (com o atalho "Usar a senha"); senão, o login segue normalmente com a senha. Aparelhos são gerenciados no link discreto **Gerenciar biometria** no rodapé da tela de turmas. O PIN da audição continua exigido para avaliar.

- O celular guarda a chave privada; o servidor guarda só a chave pública (tabela `webauthn_credentials`).
- Funciona no Chrome/Android, Safari/iPhone e computadores com Windows Hello ou Touch ID, **somente em HTTPS** no domínio do `PUBLIC_BASE_URL` (a chave fica presa a ele; se o domínio mudar, cada professor ativa de novo). Pelo IP da rede local o botão não aparece.
- Até 5 aparelhos por professor. O professor remove aparelhos em **Gerenciar biometria**; o admin pode **Revogar biometria** (celular perdido) na aba Professores.
- Dependência: `@simplewebauthn/server` (rode `npm install`). Sem ela o sistema funciona normalmente e a biometria fica desligada.
- **Admin:** o painel também aceita biometria. Depois de entrar com a senha, o admin recebe o mesmo aviso único e, em aparelho ativado, a tela de login do painel oferece **Entrar com biometria** (com "Usar a senha"). O gerenciamento fica em **Biometria deste aparelho**, na barra lateral. As chaves do admin ficam em tabela separada, não valem para professores (e vice-versa) e **são invalidadas automaticamente quando `ADMIN_PASSWORD` ou `ADMIN_COOKIE_SECRET` mudam**. A senha continua sendo a chave-mestra de reserva.

---

## Painel admin

| Aba | Função |
|-----|--------|
| **Home** | KPIs e atalhos |
| **Audição** | PIN, sessão ativa, fechar semestre |
| **Alunos** | Cadastro individual/em lote, lista, exclusão do sistema |
| **Professores** | Cadastro, código de reset de senha, remoção |
| **Turmas** | Criar turma, vincular alunos, página da turma |
| **Histórico** | Avaliações fechadas com links de PDF/Excel |

- **Remover do sistema** (aba Alunos): exclui o cadastro ativo. Os resultados oficiais arquivados são preservados sem prazo de expiração. A Secretaria pode consultar, exportar ou excluir manualmente um registro após confirmação.
- **Desvincular** (página da turma): apenas tira o aluno da turma.
- No cadastro em lote, cada linha é um nome. Um prefixo `M ` ou `F ` define o gênero daquela linha.

---

## Segurança

- Senhas de professores com `scrypt`; proteção CSRF nos formulários; cookies `httpOnly` com validade de 8 h
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`) e `Cache-Control: no-store` nas áreas autenticadas
- Códigos de reset de senha com validade de 30 min, uso único e invalidados após 5 tentativas erradas
- Limite de tentativas (bloqueio temporário por IP e por nome) no login do admin, no login de professor, na redefinição de senha e na verificação do PIN
- Token CSRF amarrado à sessão; cookies assinados com chaves separadas por finalidade
- Login por biometria (WebAuthn): desafio de uso único com validade de 5 min, verificação biométrica obrigatória, checagem de domínio/origem e contador de assinatura
- Sessão do professor invalidada ao trocar/redefinir a senha ou remover o professor
- `/events` e `/api/evaluators/status` exigem login; erros nunca expõem stack trace
- Política de senha: mínimo de 6 caracteres para professores (sem senhas comuns ou sequências como 123456) e 6 para o admin (em produção)

Não versionar:

- `.env`
- `evaluations.db*`
- `logs/`
- `node_modules/`

Recomendações: senha de admin forte e única, repositório **privado** no GitHub e HTTPS em produção.

---

## Estrutura do projeto

```text
├── app.js                 # Rotas e middlewares
├── load-env.js            # Carrega o .env
├── src/
│   ├── config.js
│   ├── constants.js       # Critérios por gênero
│   ├── db/                # Conexão SQLite
│   ├── data/              # Candidatos padrão (seed)
│   ├── services/          # evaluation-service, scoring-rules, pdf-service, export-excel
│   └── utils/             # admin-auth, teacher-auth, network
├── templates/             # Views EJS (admin, avaliação, histórico, landing…)
├── static/                # CSS, JS e imagens
├── tests/                 # Testes automatizados
├── .env.example
└── package.json
```

---

## Contato da escola

**Fênix Dança de Salão**
Instagram: [@centrodedancasfenix](https://instagram.com/centrodedancasfenix)
Prédio da Livraria Paim — 2º piso
Rua Rio Grande do Sul, 182 — Centro
Rio Branco – Acre

---

## Licença

BSD-3-Clause — ver arquivo `LICENSE`.
