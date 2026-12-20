(function () {
    'use strict';

    var root = document.getElementById('profileRoot');
    if (!root) return;

    var csrf = root.getAttribute('data-csrf');
    var menu = document.getElementById('profileMenu');
    var avatarButton = document.getElementById('profileButton');
    var menuItem = document.getElementById('profileEmail');
    var modal = null;
    var autoOpened = false;

    function sendJson(url, payload) {
        return fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': csrf
            },
            body: JSON.stringify(payload || {})
        }).then(function (response) {
            return response.json().catch(function () {
                return { success: false, message: 'Resposta inválida do servidor.' };
            }).then(function (data) {
                return { ok: response.ok, data: data };
            });
        });
    }

    function showNotice(text) {
        var old = root.querySelector('.profile-notice');
        if (old) old.remove();
        var note = document.createElement('div');
        note.className = 'profile-notice';
        note.setAttribute('role', 'status');
        note.textContent = text;
        root.appendChild(note);
        setTimeout(function () { note.remove(); }, 4500);
    }

    function makeParagraph(className, text) {
        var p = document.createElement('p');
        p.className = className;
        p.textContent = text;
        return p;
    }

    function makeField(labelText, type, name, autocomplete) {
        var label = document.createElement('label');
        label.className = 'email-field';
        var span = document.createElement('span');
        span.textContent = labelText;
        var input = document.createElement('input');
        input.type = type;
        input.name = name;
        input.required = true;
        input.maxLength = 254;
        input.autocomplete = autocomplete;
        input.spellcheck = false;
        label.appendChild(span);
        label.appendChild(input);
        return { label: label, input: input };
    }

    // "Agora não" (e fechar de qualquer outro jeito no aviso automático) adia a pergunta por alguns dias.
    function closeModal(snooze) {
        if (!modal) return;
        modal.remove();
        modal = null;
        document.removeEventListener('keydown', onKeydown);
        if (snooze) sendJson('/teacher/email/depois', {}).catch(function () {});
        avatarButton.focus();
    }

    function onKeydown(event) {
        if (event.key === 'Escape') closeModal(autoOpened);
    }

    function openModal(isAuto) {
        if (modal) return;
        autoOpened = isAuto;
        var hasEmail = root.getAttribute('data-has-email') === '1';

        modal = document.createElement('div');
        modal.className = 'photo-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', hasEmail ? 'Alterar e-mail de recuperação' : 'Cadastrar e-mail de recuperação');

        var card = document.createElement('div');
        card.className = 'photo-modal-card email-modal-card';

        var title = document.createElement('h2');
        title.textContent = hasEmail ? 'Altere seu e-mail de recuperação' : 'Cadastre seu e-mail';

        var why1 = makeParagraph('email-why',
            'Com um e-mail cadastrado, você mesmo recupera a sua senha: se esquecer, enviamos um código para ele na tela “Esqueci a senha”.');
        var why2 = makeParagraph('email-why',
            'Sem e-mail, só a secretaria consegue redefinir a sua senha. O e-mail serve apenas para isso e fica visível só para a secretaria.');

        var email = makeField('E-mail', 'email', 'email', 'email');
        var confirm = makeField('Confirmar e-mail', 'email', 'emailConfirm', 'off');

        var status = document.createElement('p');
        status.className = 'photo-modal-status';
        status.setAttribute('aria-live', 'polite');

        var later = makeParagraph('photo-modal-hint',
            isAuto ? 'Se preferir, toque em “Agora não”. Perguntaremos de novo em alguns dias.' : '');

        var actions = document.createElement('div');
        actions.className = 'photo-modal-actions';

        var cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'photo-cancel';
        cancel.textContent = isAuto ? 'Agora não' : 'Cancelar';

        var save = document.createElement('button');
        save.type = 'button';
        save.className = 'photo-save';
        save.textContent = 'Salvar e-mail';

        actions.appendChild(cancel);
        actions.appendChild(save);
        card.appendChild(title);
        card.appendChild(why1);
        card.appendChild(why2);
        card.appendChild(email.label);
        card.appendChild(confirm.label);
        card.appendChild(status);
        if (isAuto) card.appendChild(later);
        card.appendChild(actions);
        modal.appendChild(card);
        document.body.appendChild(modal);
        email.input.focus();
        document.addEventListener('keydown', onKeydown);

        cancel.addEventListener('click', function () { closeModal(isAuto); });
        modal.addEventListener('click', function (event) {
            if (event.target === modal) closeModal(isAuto);
        });

        function submit() {
            var a = email.input.value.trim();
            var b = confirm.input.value.trim();

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) {
                status.textContent = 'Informe um e-mail válido.';
                email.input.focus();
                return;
            }
            if (a.toLowerCase() !== b.toLowerCase()) {
                status.textContent = 'Os e-mails não coincidem.';
                confirm.input.focus();
                return;
            }

            save.disabled = true;
            cancel.disabled = true;
            status.textContent = 'Salvando...';

            sendJson('/teacher/email', { email: a, emailConfirm: b }).then(function (result) {
                if (result.ok && result.data.success) {
                    root.setAttribute('data-has-email', '1');
                    root.setAttribute('data-needs-email', '0');
                    if (menuItem) menuItem.textContent = 'Alterar e-mail de recuperação';
                    closeModal(false);
                    showNotice(hasEmail ? 'E-mail atualizado.' : 'E-mail cadastrado.');
                } else {
                    status.textContent = (result.data && result.data.message) || 'Não foi possível salvar o e-mail.';
                    save.disabled = false;
                    cancel.disabled = false;
                }
            }).catch(function () {
                status.textContent = 'Sem conexão com o servidor. Tente de novo.';
                save.disabled = false;
                cancel.disabled = false;
            });
        }

        save.addEventListener('click', submit);
        [email.input, confirm.input].forEach(function (input) {
            input.addEventListener('keydown', function (event) {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    submit();
                }
            });
        });
    }

    // Pelo menu do perfil, quem disse "Agora não" pode cadastrar quando quiser.
    if (menuItem) {
        menuItem.addEventListener('click', function () {
            menu.hidden = true;
            avatarButton.setAttribute('aria-expanded', 'false');
            openModal(false);
        });
    }

    if (root.getAttribute('data-needs-email') === '1') {
        setTimeout(function () { openModal(true); }, 700);
    }
})();
