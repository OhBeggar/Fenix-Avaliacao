import { mount } from 'svelte';
import PublicRegistrationWizard from './PublicRegistrationWizard.svelte';
import PublicSelectionCountdown from './PublicSelectionCountdown.svelte';
import PublicApprovedList from './PublicApprovedList.svelte';

const wizard = document.getElementById('registration-wizard-app');
if (wizard) {
  mount(PublicRegistrationWizard, { target: wizard, props: { form: wizard.closest('form') } });
}

const countdown = document.getElementById('selection-countdown');
if (countdown) {
  const { remaining, label, refresh } = countdown.dataset;
  mount(PublicSelectionCountdown, {
    target: countdown,
    props: { remaining: Number(remaining), label, refresh: refresh === 'true' },
  });
}

const nameSearch = document.getElementById('public-name-search');
if (nameSearch) {
  const items = [...nameSearch.parentElement.querySelectorAll('.approved-names li')];
  if (items.length >= 8) mount(PublicApprovedList, { target: nameSearch, props: { items } });
}

const share = document.getElementById('public-result-share');
if (share) {
  mount(PublicApprovedList, { target: share, props: { path: share.dataset.path } });
}
