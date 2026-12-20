<script>
  import Icon from '../shared/Icon.svelte';
  import { onMount, tick } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';

  let { data } = $props();
  let showPassword = $state(false);
  let useBiometric = $state(false);
  let pending = $state(null);
  let feedback = $state(null);
  let message = $derived(feedback?.message ?? data.message);
  let passwordInput = $state();
  let api;

  onMount(() => {
    api = window.AvaliWebAuthn;
    useBiometric = Boolean(data.webauthn?.enabled && api?.admin
      && api.isUsableHere(data.webauthn.rpID) && api.admin.hasDevice());
  });

  async function usePassword() {
    useBiometric = false;
    await tick();
    passwordInput?.focus();
  }

  async function loginWithBiometric() {
    if (pending || !api?.admin) return;
    pending = 'biometric';
    feedback = { message: '' };
    try {
      const url = await api.admin.login();
      try { sessionStorage.removeItem('avaliAdminJustLoggedIn'); } catch {}
      window.location.assign(url);
    } catch (error) {
      pending = null;
      feedback = { message: api.friendlyError(error) };
      if (error?.serverSide && error.status === 401) {
        api.admin.forget();
        await usePassword();
      }
    }
  }

  async function loginWithPassword(event) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget;
    const body = new URLSearchParams(new FormData(form));
    pending = 'password';
    feedback = { message: '' };
    showPassword = false;

    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(15000),
      });
      const result = response.headers.get('content-type')?.includes('application/json') ? await response.json() : {};
      const nativeRedirect = response.redirected && response.url === new URL('/admin', form.action).href;
      if (response.ok && (result.redirect === '/admin' || nativeRedirect)) {
        try { sessionStorage.setItem('avaliAdminJustLoggedIn', '1'); } catch {}
        window.location.assign('/admin');
        return;
      }
      if (response.status === 401) {
        passwordInput.value = '';
        feedback = { message: result.message || 'Senha incorreta.', invalid: true };
      } else {
        const fallback = response.status === 429
          ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
          : 'O acesso está indisponível. Tente novamente em instantes.';
        feedback = { message: result.message || fallback };
      }
    } catch {
      feedback = { message: 'Não foi possível conectar ao Avali. Confira sua conexão e tente novamente.' };
    }

    pending = null;
    await tick();
    passwordInput?.focus();
  }

  function resetAfterBack(event) {
    if (!event.persisted) return;
    pending = null;
    showPassword = false;
    if (passwordInput) passwordInput.value = '';
  }
</script>

<svelte:window onpageshow={resetAfterBack} />

<main class="secure-login">
  <div class="secure-theme"><ThemeSwitch /></div>
  <section class="secure-card" aria-labelledby="admin-login-title">
    <img class="secure-logo" src="/assets/marca/fenix-app.png?v=2" alt="Centro de Danças Fênix" width="60" height="60" />
    <p class="secure-identity">Secretaria · Avali</p>
    <h1 id="admin-login-title">Acesso restrito</h1>
    <p class="secure-intro">Use a senha cadastrada para entrar no painel.</p>
    {#if message}<p class="secure-message" id="admin-login-message" role="alert">{message}</p>{/if}
    <span class="secure-sr-only" role="status">{pending === 'password' ? 'Autenticando…' : pending === 'biometric' ? 'Aguardando biometria…' : ''}</span>

    {#if useBiometric}
      <div class="secure-form" aria-busy={Boolean(pending)}>
        <button type="button" class="secure-submit ui-action" disabled={Boolean(pending)} onclick={loginWithBiometric}><Icon name={pending ? 'loader' : 'fingerprint'} /> {pending ? 'Aguardando biometria…' : 'Entrar com biometria'}</button>
        <button type="button" class="secure-secondary" disabled={Boolean(pending)} onclick={usePassword}>Usar a senha</button>
      </div>
    {:else}
      <form method="POST" action="/admin/login" class="secure-form" aria-busy={Boolean(pending)} onsubmit={loginWithPassword}>
        <div class="secure-field">
          <label for="adminPassword">Senha de acesso</label>
          <div class="secure-password">
            <input bind:this={passwordInput} type={showPassword ? 'text' : 'password'} id="adminPassword" name="password" required autocomplete="current-password" autocapitalize="none" spellcheck="false" readonly={Boolean(pending)} aria-invalid={feedback?.invalid || undefined} aria-describedby={message ? 'admin-login-message' : undefined} oninput={() => feedback = { message: '' }} />
            <button type="button" class="secure-toggle-password" aria-controls="adminPassword" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} disabled={Boolean(pending)} onclick={() => showPassword = !showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={21} /></button>
          </div>
        </div>
        <button type="submit" class="secure-submit ui-action" disabled={Boolean(pending)}>{pending ? 'Entrando…' : 'Entrar no painel'} <Icon name={pending ? 'loader' : 'arrowRight'} /></button>
      </form>
    {/if}
    <nav class="secure-recovery" aria-label="Outras opções de acesso"><a href="/admin/forgot">Esqueci a senha</a><a href="/admin/emergency-login">Entrar com código</a></nav>
    <a href="/" class="secure-home"><Icon name="arrowLeft" size={16} /> Voltar à página inicial</a>
  </section>
  <div class="cinematic-signature secure-signature" aria-hidden="true"><span>Fênix</span></div>
</main>
