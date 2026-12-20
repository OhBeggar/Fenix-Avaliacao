export function mountBulkCandidates(form, afterSave) {
  const fields = form.querySelector('fieldset');
  const previewPanel = form.querySelector('[data-bulk-preview]');
  const heading = previewPanel.querySelector('h4');
  const summary = previewPanel.querySelector('[data-bulk-summary]');
  const list = previewPanel.querySelector('ul');
  const saveButton = previewPanel.querySelector('button');
  const feedback = form.querySelector('[role="status"]');
  let preview;
  let busy = false;

  function clearPreview() {
    preview = undefined;
    previewPanel.hidden = true;
    feedback.textContent = '';
  }

  function showPreview(value) {
    preview = value;
    const ready = value.rows.filter(row => !row.reason).length;
    const skipped = value.rows.length - ready;
    summary.textContent = `${value.turmaName} · ${value.status} · ${ready} para cadastrar · ${skipped} a ignorar`;
    list.replaceChildren(...value.rows.map(({ name, gender, reason }) => {
      const item = document.createElement('li');
      const label = document.createElement('strong');
      const detail = document.createElement('span');
      label.textContent = name || 'Linha sem nome';
      detail.textContent = reason || (gender === 'male' ? 'Cavalheiro' : 'Dama');
      item.classList.toggle('bulk-skipped', Boolean(reason));
      item.append(label, detail);
      return item;
    }));
    saveButton.hidden = ready === 0;
    saveButton.textContent = ready === 1 ? 'Cadastrar 1 aluno' : `Cadastrar ${ready} alunos`;
    previewPanel.hidden = false;
    heading.focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const saving = event.submitter === saveButton;
    if (saving && !preview) return;
    const data = new URLSearchParams(new FormData(form));
    if (saving) data.set('revision', preview.revision);
    busy = true;
    fields.disabled = true;
    saveButton.disabled = true;
    feedback.textContent = saving ? 'Salvando cadastro…' : 'Conferindo lista…';

    try {
      const response = await fetch(saving ? '/admin/candidate/bulk' : form.action, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        body: data,
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 409 && result.preview) {
        showPreview(result.preview);
        feedback.textContent = result.message;
      } else if (!response.ok || !result.ok) {
        throw new Error(result.message || 'Não foi possível concluir. Tente novamente.');
      } else if (saving) {
        form.elements.namedItem('names').value = '';
        clearPreview();
        feedback.textContent = result.message;
        afterSave?.(result);
      } else {
        feedback.textContent = '';
        showPreview(result.preview);
      }
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      busy = false;
      fields.disabled = false;
      saveButton.disabled = false;
      if (previewPanel.hidden) form.elements.namedItem('names').focus();
    }
  }

  form.addEventListener('input', clearPreview);
  form.addEventListener('change', clearPreview);
  form.addEventListener('submit', submit);
  return {
    destroy() {
      form.removeEventListener('input', clearPreview);
      form.removeEventListener('change', clearPreview);
      form.removeEventListener('submit', submit);
    },
  };
}
