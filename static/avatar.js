(function () {
    'use strict';

    var root = document.getElementById('profileRoot');
    if (!root) return;

    var button = document.getElementById('profileButton');
    var avatar = button.querySelector('.profile-avatar');
    var menu = document.getElementById('profileMenu');
    var chooseBtn = document.getElementById('profileChoose');
    var chooseLabel = chooseBtn.querySelector('span');
    var removeBtn = document.getElementById('profileRemove');
    var fileInput = document.getElementById('profileFile');
    var teacherId = root.getAttribute('data-teacher-id');
    var csrf = root.getAttribute('data-csrf');
    var initial = root.getAttribute('data-initial') || '?';

    var SIZE = 256;
    var MAX_INPUT_BYTES = 10 * 1024 * 1024;
    var MAX_OUTPUT_BYTES = 60 * 1024;
    var modal = null;

    function setMenuOpen(open) {
        menu.hidden = !open;
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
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

    // Recorta o centro da imagem em um quadrado SIZE x SIZE (fundo branco para PNG/WebP transparentes).
    function renderSquare(img) {
        var canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.imageSmoothingQuality = 'high';
        var side = Math.min(img.naturalWidth, img.naturalHeight);
        var sx = (img.naturalWidth - side) / 2;
        var sy = (img.naturalHeight - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);
        return canvas;
    }

    // Reduz a qualidade até caber no limite do servidor (64 KB; aqui usamos 60 KB de margem).
    function encodeJpeg(canvas) {
        var qualities = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4];
        for (var i = 0; i < qualities.length; i++) {
            var dataUrl = canvas.toDataURL('image/jpeg', qualities[i]);
            var base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
            var padding = (base64.match(/=+$/) || [''])[0].length;
            var bytes = Math.floor(base64.length * 3 / 4) - padding;
            if (bytes <= MAX_OUTPUT_BYTES) return dataUrl;
        }
        return null;
    }

    function closeModal() {
        if (!modal) return;
        modal.remove();
        modal = null;
        button.focus();
    }

    function openModal(canvas) {
        closeModal();

        modal = document.createElement('div');
        modal.className = 'photo-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Foto de perfil');

        var card = document.createElement('div');
        card.className = 'photo-modal-card';

        var title = document.createElement('h2');
        title.textContent = 'Sua foto de perfil';

        canvas.className = 'photo-modal-preview';

        var hint = document.createElement('p');
        hint.className = 'photo-modal-hint';
        hint.textContent = 'A foto é cortada no centro, em formato redondo.';

        var status = document.createElement('p');
        status.className = 'photo-modal-status';
        status.setAttribute('aria-live', 'polite');

        var actions = document.createElement('div');
        actions.className = 'photo-modal-actions';

        var cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'photo-cancel';
        cancel.textContent = 'Cancelar';

        var save = document.createElement('button');
        save.type = 'button';
        save.className = 'photo-save';
        save.textContent = 'Salvar foto';

        actions.appendChild(cancel);
        actions.appendChild(save);
        card.appendChild(title);
        card.appendChild(canvas);
        card.appendChild(hint);
        card.appendChild(status);
        card.appendChild(actions);
        modal.appendChild(card);
        document.body.appendChild(modal);
        save.focus();

        cancel.addEventListener('click', closeModal);
        modal.addEventListener('click', function (event) {
            if (event.target === modal) closeModal();
        });

        save.addEventListener('click', function () {
            var dataUrl = encodeJpeg(canvas);
            if (!dataUrl) {
                status.textContent = 'Não foi possível reduzir a imagem o bastante. Tente outra foto.';
                return;
            }

            save.disabled = true;
            cancel.disabled = true;
            status.textContent = 'Salvando...';

            sendJson('/teacher/foto', { image: dataUrl }).then(function (result) {
                if (result.ok && result.data.success) {
                    applyPhoto(result.data.version);
                    closeModal();
                    showNotice('Foto atualizada.');
                } else {
                    status.textContent = (result.data && result.data.message) || 'Não foi possível salvar a foto.';
                    save.disabled = false;
                    cancel.disabled = false;
                }
            }).catch(function () {
                status.textContent = 'Sem conexão com o servidor. Tente de novo.';
                save.disabled = false;
                cancel.disabled = false;
            });
        });
    }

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

    function applyPhoto(version) {
        avatar.textContent = '';
        var img = document.createElement('img');
        img.alt = '';
        img.src = '/teacher/foto/' + encodeURIComponent(teacherId) + '?v=' + encodeURIComponent(version);
        avatar.appendChild(img);
        chooseLabel.textContent = 'Trocar foto';
        removeBtn.hidden = false;
    }

    function clearPhoto() {
        avatar.textContent = '';
        var span = document.createElement('span');
        span.textContent = initial;
        avatar.appendChild(span);
        chooseLabel.textContent = 'Adicionar foto';
        removeBtn.hidden = true;
    }

    button.addEventListener('click', function (event) {
        event.stopPropagation();
        setMenuOpen(menu.hidden);
    });

    document.addEventListener('click', function (event) {
        if (!root.contains(event.target)) setMenuOpen(false);
    });

    root.addEventListener('focusout', function (event) {
        if (event.relatedTarget && !root.contains(event.relatedTarget)) setMenuOpen(false);
    });

    document.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        if (!menu.hidden) {
            setMenuOpen(false);
            button.focus();
        }
        closeModal();
    });

    chooseBtn.addEventListener('click', function () {
        setMenuOpen(false);
        button.focus();
        fileInput.value = '';
        fileInput.click();
    });

    removeBtn.addEventListener('click', function () {
        setMenuOpen(false);
        button.focus();
        if (!window.confirm('Remover sua foto de perfil?')) return;

        sendJson('/teacher/foto/remover', {}).then(function (result) {
            if (result.ok && result.data.success) {
                clearPhoto();
                showNotice('Foto removida.');
            } else {
                showNotice((result.data && result.data.message) || 'Não foi possível remover a foto.');
            }
        }).catch(function () {
            showNotice('Sem conexão com o servidor.');
        });
    });

    fileInput.addEventListener('change', function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;

        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
            showNotice('Escolha uma imagem JPG, PNG ou WebP.');
            return;
        }
        if (file.size > MAX_INPUT_BYTES) {
            showNotice('A imagem passa de 10 MB. Escolha uma menor.');
            return;
        }

        // FileReader gera um data URL (permitido pelo CSP; blob: não é).
        var reader = new FileReader();
        reader.onload = function () {
            var img = new Image();
            img.onload = function () { openModal(renderSquare(img)); };
            img.onerror = function () { showNotice('Não foi possível abrir essa imagem.'); };
            img.src = reader.result;
        };
        reader.onerror = function () { showNotice('Não foi possível ler o arquivo.'); };
        reader.readAsDataURL(file);
    });
})();
