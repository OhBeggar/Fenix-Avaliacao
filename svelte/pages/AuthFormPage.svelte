<script>
  import Icon from '../shared/Icon.svelte';
  import { untrack } from 'svelte';
  import ThemeSwitch from '../shared/SunMoonThemeToggle.svelte';

  let { data } = $props();
  const page = untrack(() => data);
  const schemas = {
    'teacher-send-email': {
      eyebrow: 'Área do professor', title: 'Confirme seu e-mail',
      intro: page.fields?.hasEmail ? 'Enviaremos um código para o e-mail já cadastrado.' : 'Informe o e-mail que você quer usar para recuperar o acesso à sua conta.',
      action: '/avaliacao/alterar-senha', submit: 'Receber código', intent: 'send-code', logout: true,
      fields: page.fields?.hasEmail ? [] : [
        { name: 'email', label: 'E-mail de recuperação', type: 'email', required: true, max: 254, autocomplete: 'email' },
      ],
    },
    'teacher-verify-email': {
      eyebrow: 'Área do professor', title: 'Confirme seu e-mail',
      intro: `Digite o código de 5 dígitos enviado ao seu e-mail. Ele vale por ${page.fields?.codeMinutes} minutos.`,
      action: '/avaliacao/alterar-senha', submit: 'Confirmar código', intent: 'verify-code', logout: true,
      resend: true,
      fields: [
        { name: 'code', label: 'Código recebido por e-mail', type: 'text', required: true, inputmode: 'numeric', max: 5, pattern: '[0-9]{5}', autocomplete: 'one-time-code' },
      ],
    },
    'teacher-change': {
      eyebrow: 'Área do professor', title: 'Crie sua senha pessoal',
      intro: page.fields?.emailConfirmed ? 'Seu e-mail foi confirmado. Escolha sua senha pessoal.' : 'Escolha a senha que você usará nos próximos acessos.',
      hint: 'Use pelo menos 6 caracteres, sem repetições ou sequências (como 123456) e diferente do seu nome.',
      action: '/avaliacao/alterar-senha', submit: 'Salvar e continuar', intent: 'save-password', logout: true,
      fields: [
        { name: 'password', label: 'Nova senha', type: 'password', required: true, min: 6, max: 128, autocomplete: 'new-password' },
        { name: 'password2', label: 'Confirmar senha', type: 'password', required: true, min: 6, max: 128, autocomplete: 'new-password' },
      ],
    },
    'teacher-forgot': {
      eyebrow: 'Acesso de professores', title: 'Esqueci a senha',
      intro: 'Informe seu nome e o e-mail cadastrado. A resposta será sempre a mesma para proteger sua conta.',
      action: '/avaliacao/esqueci-senha', submit: 'Enviar código',
      links: [{ href: '/avaliacao/redefinir-senha', label: 'Já tenho o código' }, { href: '/avaliacao', label: 'Voltar para o login', back: true }],
      fields: [
        { name: 'name', label: 'Nome completo', type: 'text', required: true, max: 200, autocomplete: 'name' },
        { name: 'email', label: 'E-mail cadastrado', type: 'email', required: true, max: 254, autocomplete: 'email' },
      ],
    },
    'teacher-reset': {
      eyebrow: 'Acesso de professores', title: 'Redefinir senha',
      intro: 'Informe o código enviado ao seu e-mail e escolha uma nova senha.', action: '/avaliacao/redefinir-senha', submit: 'Atualizar senha',
      links: [{ href: '/avaliacao/esqueci-senha', label: 'Solicitar outro código' }, { href: '/avaliacao', label: 'Voltar para o login', back: true }],
      fields: [
        { name: 'name', label: 'Nome completo', type: 'text', required: true, autocomplete: 'name' },
        { name: 'code', label: 'Código de 5 dígitos', type: 'text', required: true, inputmode: 'numeric', max: 5, pattern: '[0-9]{5}', autocomplete: 'one-time-code' },
        { name: 'password', label: 'Nova senha', type: 'password', required: true, min: 6, autocomplete: 'new-password' },
        { name: 'password2', label: 'Confirmar senha', type: 'password', required: true, min: 6, autocomplete: 'new-password' },
      ],
    },
    'admin-forgot': {
      eyebrow: 'Painel administrativo', title: 'Esqueci a senha',
      intro: 'Informe o e-mail de recuperação para solicitar um código de acesso único.', action: '/admin/forgot', submit: 'Enviar código',
      links: [{ href: '/admin/login', label: 'Voltar ao login', back: true }],
      fields: [{ name: 'email', label: 'E-mail administrativo', type: 'email', required: true, max: 254, autocomplete: 'email' }],
    },
    'admin-emergency': {
      eyebrow: 'Acesso de emergência', title: 'Entrar com código',
      intro: 'O código recebido por e-mail vale por 30 minutos e só pode ser usado uma vez.', action: '/admin/emergency-login', submit: 'Entrar',
      links: [{ href: '/admin/login', label: 'Voltar ao login', back: true }],
      fields: [
        { name: 'email', label: 'E-mail administrativo', type: 'email', required: true, max: 254, autocomplete: 'email' },
        { name: 'code', label: 'Código de 5 dígitos', type: 'text', required: true, inputmode: 'numeric', max: 5, pattern: '[0-9]{5}', autocomplete: 'one-time-code' },
      ],
    },
  };
  const config = schemas[page.mode] || schemas['teacher-forgot'];
  const admin = page.mode.startsWith('admin-');
</script>

<svelte:head><title>{config.title} | Fênix Dança</title></svelte:head>

<main class="auth-page {admin ? 'admin-auth-page' : 'teacher-auth-page'}">
  <div class="auth-theme"><ThemeSwitch /></div>
  <section class="auth-card">
    <img src="/assets/marca/fenix-app.png?v=2" alt="Fênix Dança" class="auth-mark" />
    <p class="eyebrow">{config.eyebrow}</p>
    <h1>{config.title}</h1>
    <p class="auth-intro">{config.intro}</p>
    {#if config.hint}<p class="auth-hint">{config.hint}</p>{/if}
    {#if data.message}<p class="auth-message {data.messageType || 'error'}" role="status">{data.message}</p>{/if}
    <form method="POST" action={config.action} class="auth-fields">
      <input type="hidden" name="_csrf" value={data.csrfToken} />
      {#if config.intent}<input type="hidden" name="action" value={config.intent} />{/if}
      {#each config.fields as field (field.name)}
        <label for={`auth-${field.name}`}>{field.label}
          <input id={`auth-${field.name}`} type={field.type} name={field.name} value={page.fields?.[field.name] ?? ''} required={field.required} minlength={field.min} maxlength={field.max} pattern={field.pattern} inputmode={field.inputmode} autocomplete={field.autocomplete} />
        </label>
      {/each}
      <button type="submit" class="ui-action"><Icon name="arrowRight" /> {config.submit}</button>
    </form>
    {#if config.resend}
      <form method="POST" action={config.action} class="auth-fields">
        <input type="hidden" name="_csrf" value={data.csrfToken} />
        <input type="hidden" name="action" value="send-code" />
        {#if page.fields?.canEditEmail}
          <label for="resend-email">E-mail para receber outro código
            <input id="resend-email" type="email" name="email" value={page.fields.email} required maxlength="254" autocomplete="email" />
          </label>
        {/if}
        <button type="submit" class="ghost-link ui-action">Enviar novo código</button>
      </form>
    {/if}
    {#if config.logout}
      <form method="POST" action="/teacher/logout" class="auth-logout"><input type="hidden" name="_csrf" value={data.csrfToken} /><button type="submit" class="ghost-link ui-action fenix-logout"><span>Sair</span></button></form>
    {/if}
    {#if config.links?.length}<nav class="auth-links">{#each config.links as link (link.href)}<a href={link.href} class:fenix-back={link.back}>{link.label}</a>{/each}</nav>{/if}
  </section>
</main>

<style>
  .auth-page { min-height: 100vh; display: grid; place-items: center; padding: 34px 16px; }
  .auth-theme { position: fixed; top: 18px; right: 18px; z-index: 5; }
  .auth-card { width: min(520px, 100%); padding: clamp(24px, 5vw, 42px); border: 1px solid var(--line); border-radius: 22px; background: var(--panel); box-shadow: 0 18px 50px rgb(37 21 23 / 10%); }
  .admin-auth-page .auth-card { width: min(500px, 100%); }
  .auth-mark { display: block; width: 62px; height: 62px; object-fit: contain; margin: 0 auto 16px; }
  .auth-card > .eyebrow, .auth-card h1 { text-align: center; }
  .auth-card h1 { margin: 6px 0 10px; }
  .auth-intro, .auth-hint { color: var(--muted); line-height: 1.6; }
  .auth-hint { font-size: .92rem; }
  .auth-message { padding: 11px 14px; border-radius: 10px; color: #872132; background: #fff0f1; line-height: 1.5; }
  .auth-message.success { color: #17673c; background: #e9f8ee; }
  .auth-fields { display: grid; gap: 16px; margin-top: 20px; }
  .auth-fields label { display: grid; gap: 7px; color: var(--ink); font-weight: 600; }
  .auth-fields button { margin-top: 4px; }
  .auth-links { display: flex; justify-content: center; flex-wrap: wrap; gap: 14px; margin-top: 20px; }
  .auth-links a { color: var(--primary); font-weight: 600; }
  .auth-logout { margin-top: 12px; text-align: center; }
  @media (max-width: 540px) { .auth-theme { top: 10px; right: 10px; transform: scale(.8); transform-origin: top right; } }
</style>
