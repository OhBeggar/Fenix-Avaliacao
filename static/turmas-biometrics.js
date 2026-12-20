(function () {
  'use strict';

  var api = window.AvaliWebAuthn;
  var modal = document.getElementById('bioModal');
  var footer = document.getElementById('bioFooter');
  var config = window.TURMAS_CONFIG || {};
  var rpID = config.webauthn && config.webauthn.rpID;
  if (!api || !modal || !footer || !rpID || !api.isUsableHere(rpID)) return;

  var csrf = config.csrfToken;
  var teacherName = config.evaluatorName;
  var title = document.getElementById('bioTitle');
  var text = document.getElementById('bioText');
  var list = document.getElementById('bioDeviceList');
  var actions = document.getElementById('bioActions');
  var never = document.getElementById('bioNever');
  var devices = [];
  var max = 5;

  function toast(message, type) { if (window.showToast) window.showToast(message, type || 'info'); }
  function date(value) {
    if (!value) return '';
    var parsed = new Date(String(value).replace(' ', 'T') + 'Z');
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString('pt-BR');
  }
  function open() { modal.classList.add('active'); modal.setAttribute('aria-hidden', 'false'); }
  function close() { modal.classList.remove('active'); modal.setAttribute('aria-hidden', 'true'); }
  function button(label, className, action) {
    var element = document.createElement('button');
    element.type = 'button';
    element.className = className || '';
    element.textContent = label;
    element.addEventListener('click', action);
    return element;
  }
  function refresh() {
    return api.listDevices().then(function (result) {
      max = result.max || max;
      devices = result.credentials || [];
      if (!devices.length) api.removeName(teacherName);
    });
  }
  function activate(element) {
    element.disabled = true;
    element.textContent = 'Aguardando biometria…';
    api.register(csrf, undefined, teacherName).then(function (result) {
      devices = result;
      close();
      toast('Biometria ativada neste aparelho.', 'success');
    }).catch(function (error) {
      if (error && error.name === 'InvalidStateError') {
        api.addName(teacherName);
        close();
        toast('Este aparelho já está com a biometria ativada.', 'success');
        return refresh();
      }
      element.disabled = false;
      element.textContent = 'Ativar biometria';
      toast(api.friendlyError(error), 'error');
    });
  }
  function showDevices() {
    list.replaceChildren();
    devices.forEach(function (device) {
      var item = document.createElement('li');
      var info = document.createElement('div');
      var name = document.createElement('span');
      var meta = document.createElement('small');
      name.textContent = device.label;
      meta.textContent = 'Cadastrado em ' + date(device.createdAt) + (device.lastUsedAt ? ' · usado em ' + date(device.lastUsedAt) : ' · ainda não usado');
      info.append(name, meta);
      var remove = button('Remover', 'ghost-link', function () {
        if (!window.confirm('Remover “' + device.label + '”? Este aparelho voltará a precisar da senha.')) return;
        remove.disabled = true;
        api.removeDevice(device.id, csrf).then(function (remaining) {
          devices = remaining;
          if (!remaining.length) api.removeName(teacherName);
          toast('Aparelho removido.', 'success');
          openManage();
        }).catch(function (error) {
          remove.disabled = false;
          toast(api.friendlyError(error), 'error');
        });
      });
      item.append(info, remove);
      list.append(item);
    });
  }
  function renderActions(items) { actions.replaceChildren.apply(actions, items); }
  function prompt() {
    title.textContent = 'Entrar mais rápido?';
    text.textContent = 'Da próxima vez, ao digitar seu nome, você entra com a digital ou o rosto, sem digitar a senha.';
    list.replaceChildren();
    var later = button('Agora não', 'btn-cancel', function () { api.snoozeAsk(teacherName); close(); });
    var enable = button('Ativar biometria', '', function () { activate(enable); });
    renderActions([later, enable]);
    never.hidden = false;
    never.onclick = function () { api.neverAsk(teacherName); close(); toast('Você pode ativar depois em “Gerenciar biometria”.', 'info'); };
    open();
  }
  function openManage() {
    var enabled = api.hasName(teacherName);
    title.textContent = 'Biometria';
    text.textContent = enabled ? 'Ativa neste aparelho. Ao digitar seu nome, você entra com a digital ou o rosto.' : 'Ative neste aparelho para entrar sem digitar a senha.';
    showDevices();
    never.hidden = true;
    var closeButton = button('Fechar', 'btn-cancel', close);
    var options = [closeButton];
    if (!enabled && devices.length < max) options.push(button('Ativar neste aparelho', '', function (event) { activate(event.currentTarget); }));
    renderActions(options);
    open();
  }

  var manageLink = document.getElementById('bioManageLink');
  manageLink.addEventListener('click', function (event) { event.preventDefault(); openManage(); });
  modal.addEventListener('click', function (event) { if (event.target === modal) close(); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') close(); });
  api.clearLegacyFlag();
  refresh().then(function () {
    footer.hidden = false;
    var justLoggedIn = false;
    try { justLoggedIn = sessionStorage.getItem('avaliJustLoggedIn') === '1'; sessionStorage.removeItem('avaliJustLoggedIn'); } catch {}
    if (justLoggedIn && !api.hasName(teacherName) && api.shouldAsk(teacherName) && devices.length < max) prompt();
  }).catch(function () {});
})();
