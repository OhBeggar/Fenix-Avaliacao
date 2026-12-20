<script>
  import { onMount } from 'svelte';
  import Icon from '../shared/Icon.svelte';

  let { data, initial = {}, mostrarRetrato } = $props();
  let nome = $state('');
  let consulta = $state(null);
  let consultaController;
  let consultaTimer;
  let senhaVisivel = $state(false);
  let erro = $state('');
  let pending = $state(null);
  let nomeInput = $state();
  let senhaInput = $state();
  let api;
  let suporteLocal = $state(false);
  let nomeRevogado = $state('');
  let form = $state();

  const nomeDigitado = $derived(nome.trim());
  const estadoNome = $derived(consulta?.nome === nomeDigitado ? consulta.estado : null);
  const nomeConfirmado = $derived(estadoNome === 'encontrado' ? nomeDigitado : '');
  const podeRepetirConsulta = $derived(estadoNome === 'falha' || estadoNome === 'limite');
  const mensagemConsulta = $derived({
    verificando: 'Verificando nome…',
    encontrado: 'Nome confirmado.',
    ausente: 'Nome não encontrado. Confira o nome completo usado no cadastro.',
    falha: 'Não foi possível verificar o nome. Tente novamente.',
    limite: 'Muitas consultas. Aguarde um momento e tente novamente.',
  }[estadoNome] || '');
  const fotoConfirmada = $derived(nomeConfirmado ? consulta?.foto : null);
  const mostrarBiometria = $derived(Boolean(nomeConfirmado) && suporteLocal
    && nome.trim().toLowerCase() !== nomeRevogado
    && api.hasName(nome));

  $effect(() => {
    agendarConsulta(nomeDigitado);
    return cancelarConsulta;
  });

  $effect(() => mostrarRetrato(fotoConfirmada));

  function cancelarConsulta() {
    clearTimeout(consultaTimer);
    consultaController?.abort();
  }

  function agendarConsulta(name, atraso = 400) {
    cancelarConsulta();
    consulta = name.length >= 2 ? { nome: name, estado: 'verificando' } : null;
    if (name.length < 2) return;

    const controller = new AbortController();
    consultaController = controller;
    consultaTimer = setTimeout(() => verificarNome(name, controller.signal), atraso);
  }

  async function verificarNome(name, signal) {
    let estado;
    let foto;
    try {
      const response = await fetch('/api/check-teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name }),
        signal,
      });
      if (response.ok) {
        const result = await response.json();
        estado = result.exists === true ? 'encontrado' : 'ausente';
        foto = result.portrait;
      } else {
        estado = response.status === 429 ? 'limite' : 'falha';
      }
    } catch {
      estado = 'falha';
    }
    if (!signal.aborted && name === nomeDigitado) consulta = { nome: name, estado, foto };
  }

  function limparErro() {
    if (!pending) erro = '';
  }

  function alterarNome(event) {
    limparErro();
    const value = event.currentTarget.value;
    if (value.trim() !== nomeDigitado) limparSenha();
    nome = value;
  }

  function limparSenha() {
    senhaInput.value = '';
    senhaVisivel = false;
  }

  function liberarFormulario(event) {
    if (event.persisted) pending = null;
  }

  onMount(() => {
    nome = initial.name || '';
    senhaInput.value = initial.password || '';
    erro = data.message || '';
    api = window.AvaliWebAuthn;
    suporteLocal = Boolean(data.webauthn?.enabled && api?.isUsableHere(data.webauthn.rpID));
    if (initial.focus) nomeInput.focus({ preventScroll: true });
    window.addEventListener('pageshow', liberarFormulario);
    return () => window.removeEventListener('pageshow', liberarFormulario);
  });

  async function entrar(event) {
    event.preventDefault();
    if (pending) return;

    const fields = new FormData(form);
    const name = String(fields.get('name') || '').trim();
    const password = String(fields.get('password') || '');
    if (name !== nomeDigitado) {
      limparSenha();
      nome = name;
      return;
    }
    if (podeRepetirConsulta) agendarConsulta(name, 0);
    if (!nomeConfirmado) return;
    if (!password) {
      erro = 'Informe sua senha.';
      senhaInput.focus();
      return;
    }

    pending = 'password';
    erro = '';
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({ name, password }),
      });
      const result = await res.json();
      if (res.ok && result.redirect) {
        try { sessionStorage.setItem('avaliJustLoggedIn', '1'); } catch {}
        window.location.assign(result.redirect);
        return;
      }
      erro = result.message || 'Não foi possível entrar. Tente novamente.';
    } catch {
      erro = 'Não foi possível conectar ao Avali. Confira sua conexão e tente novamente.';
    }
    pending = null;
  }

  async function entrarComBiometria() {
    if (pending || !mostrarBiometria) return;
    pending = 'biometric';
    erro = '';
    const name = nome.trim();
    try {
      const url = await api.login();
      try { sessionStorage.removeItem('avaliForgot'); } catch {}
      window.location.assign(url);
      return;
    } catch (error) {
      if (error?.serverSide && error.status === 401) {
        api.removeName(name);
        nomeRevogado = name.toLowerCase();
      }
      erro = api.friendlyError(error);
      pending = null;
      if (nomeRevogado === name.toLowerCase()) senhaInput.focus();
    }
  }
</script>

<form method="post" action="/login" class="professor-form" id="loginForm" bind:this={form} onsubmit={entrar} aria-busy={Boolean(pending)}
  data-matched-profile={Boolean(fotoConfirmada) || undefined}>
  <div class="professor-field">
    <label for="nameInput">Nome completo</label>
    <input id="nameInput" name="name" type="text" autocomplete="username" autocapitalize="words" minlength="2" maxlength="200" required
      readonly={Boolean(pending)} aria-invalid={estadoNome === 'ausente' || undefined}
      aria-describedby={mensagemConsulta ? 'professor-name-status' : erro ? 'professor-login-error' : undefined}
      value={nome} bind:this={nomeInput} oninput={alterarNome}>
    <p class="professor-name-status" id="professor-name-status" role="status" data-state={estadoNome}>{mensagemConsulta}</p>
  </div>
  <div class="professor-field" hidden={!nomeConfirmado}>
    <label for="passwordInput">Senha de acesso</label>
    <div class="professor-password">
      <input id="passwordInput" name="password" type={senhaVisivel ? 'text' : 'password'} autocomplete="current-password" maxlength="128" required disabled={!nomeConfirmado}
        readonly={Boolean(pending)} aria-describedby={erro ? 'professor-login-error' : undefined}
        bind:this={senhaInput} oninput={limparErro}>
      <button type="button" aria-label={senhaVisivel ? 'Ocultar senha' : 'Mostrar senha'} aria-controls="passwordInput"
        onclick={() => (senhaVisivel = !senhaVisivel)}>
        <Icon name={senhaVisivel ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  </div>
  <p class="professor-error" id="professor-login-error" role="alert">{erro}</p>
  <button type="submit" class="professor-submit" id="loginBtn"
    disabled={Boolean(pending) || (!nomeConfirmado && !podeRepetirConsulta)}>
    {pending === 'password' ? 'Entrando…' : podeRepetirConsulta ? 'Verificar novamente' : 'Acessar minha área'}
    <Icon name={pending === 'password' ? 'loader' : 'arrowRight'} />
  </button>
  {#if mostrarBiometria}
    <button type="button" class="professor-passkey" id="bioLoginBtn" onclick={entrarComBiometria} disabled={Boolean(pending)}>
      <Icon name={pending === 'biometric' ? 'loader' : 'fingerprint'} />
      {pending === 'biometric' ? 'Aguardando biometria…' : 'Entrar com biometria'}
    </button>
  {/if}
</form>
