<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';

  let props: { form: HTMLFormElement } = $props();
  const form = untrack(() => props.form);
  const panels = [...form.querySelectorAll<HTMLFieldSetElement>('[data-registration-step]')];
  const progress = form.querySelector<HTMLOListElement>('[data-registration-progress]')!;
  const fallback = form.querySelector<HTMLButtonElement>('[data-registration-fallback]')!;
  const minimumExtra = Number(form.dataset.minExtra);
  const extraDays = [...form.querySelectorAll<HTMLInputElement>('[data-extra-day]')];

  let step = $state(0);
  let busy = $state(false);
  let extraCount = $state(0);
  let review = $state<{ label: string; value: string }[]>([]);
  let reviewTitle = $state<HTMLHeadingElement>();

  function countExtra() {
    extraCount = extraDays.filter(day => day.checked).length;
    extraDays[0]?.setCustomValidity(extraCount < minimumExtra
      ? `Escolha pelo menos ${minimumExtra} ${minimumExtra === 1 ? 'dia adicional' : 'dias adicionais'}.`
      : '');
  }

  function showStep(next: number) {
    step = next;
    panels.forEach((panel, index) => { panel.hidden = index !== next; });
    [...progress.children].forEach((item, index) => {
      if (index === next) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
  }

  async function focusHeading() {
    await tick();
    const heading = panels[step]?.querySelector('legend') ?? reviewTitle;
    heading?.focus();
  }

  function firstInvalid(index: number) {
    return [...panels[index].querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')]
      .find(field => !field.validity.valid);
  }

  function updateReview() {
    const fields = new FormData(form);
    const date = String(fields.get('birthDate')).split('-').reverse().join('/');
    const sex = form.querySelector<HTMLSelectElement>('select[name="sex"]')?.selectedOptions[0]?.textContent;
    const days = [...form.querySelectorAll<HTMLInputElement>('input[name="days"]:checked')]
      .map(field => field.closest('label')?.querySelector('strong')?.textContent?.replace(/\s*\*$/, ''))
      .filter(Boolean);
    review = [
      { label: 'Nome completo', value: String(fields.get('name')).trim() },
      { label: 'Data de nascimento', value: date },
      { label: 'Sexo', value: sex || '' },
      { label: 'Celular', value: String(fields.get('phone')).trim() },
      { label: 'E-mail', value: String(fields.get('email')).trim() || 'Não informado' },
      { label: 'Dias selecionados', value: days.join(', ') || 'Nenhum dia adicional selecionado' },
    ];
  }

  function nextStep() {
    countExtra();
    const invalid = firstInvalid(step);
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    if (step === 1) updateReview();
    showStep(step + 1);
    void focusHeading();
  }

  function handleSubmit(event: SubmitEvent) {
    if (busy) {
      event.preventDefault();
      return;
    }
    if (step < panels.length) {
      event.preventDefault();
      nextStep();
      return;
    }
    countExtra();
    for (let index = 0; index < panels.length; index += 1) {
      const invalid = firstInvalid(index);
      if (invalid) {
        event.preventDefault();
        showStep(index);
        invalid.reportValidity();
        return;
      }
    }
    busy = true;
    form.setAttribute('aria-busy', 'true');
  }

  onMount(() => {
    function resetSubmission() {
      busy = false;
      form.removeAttribute('aria-busy');
    }
    form.noValidate = true;
    progress.hidden = false;
    fallback.hidden = true;
    panels.forEach(panel => { panel.querySelector('legend')!.tabIndex = -1; });
    form.addEventListener('submit', handleSubmit);
    form.addEventListener('change', countExtra);
    window.addEventListener('pageshow', resetSubmission);
    countExtra();
    showStep(0);

    return () => {
      form.removeEventListener('submit', handleSubmit);
      form.removeEventListener('change', countExtra);
      window.removeEventListener('pageshow', resetSubmission);
      resetSubmission();
      form.noValidate = false;
      progress.hidden = true;
      fallback.hidden = false;
      panels.forEach(panel => { panel.hidden = false; });
      extraDays[0]?.setCustomValidity('');
    };
  });
</script>

{#if step === 1 && minimumExtra > 0}
  <p class="availability-feedback" aria-live="polite">Dias adicionais selecionados: {extraCount} de {minimumExtra}.</p>
{:else if step === 2}
  <div class="review">
    <h3 tabindex="-1" bind:this={reviewTitle}>Confira seus dados</h3>
    <dl class="dates">
      {#each review as { label, value } (label)}
        <div><dt>{label}</dt><dd>{value}</dd></div>
      {/each}
    </dl>
  </div>
{/if}

<div class="wizard-actions">
  {#if step > 0}
    <button class="secondary" type="button" disabled={busy} onclick={() => { showStep(step - 1); void focusHeading(); }}>Voltar</button>
  {/if}
  {#if step < 2}
    <button class="primary" type="button" onclick={nextStep}>{step === 0 ? 'Continuar' : 'Revisar inscrição'} <span aria-hidden="true">→</span></button>
  {:else}
    <button class="primary" type="submit" disabled={busy}>{busy ? 'Enviando inscrição…' : 'Enviar inscrição'}</button>
  {/if}
</div>
