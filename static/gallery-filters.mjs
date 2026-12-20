import { compareAlbumDates, galleryOrder } from './gallery-order.mjs';

const list = document.querySelector('.gallery-albums[data-order]');
const dialog = document.querySelector('#gallery-order-dialog');
const trigger = document.querySelector('#gallery-order-trigger');
const form = dialog?.querySelector('form');
const label = trigger?.querySelector('[data-order-label]');
const date = item => item.dataset.albumDate === '' ? null : Number(item.dataset.albumDate);
const order = galleryOrder(new URLSearchParams(location.search).get('ordem'));
const returnLink = document.querySelector('.gallery-return');
if (returnLink && order === 'crescente') returnLink.href = '/galeria/?ordem=crescente';

// A cópia estática também aplica a ordenação presente no endereço.
if (list && list.dataset.order !== order) {
  const items = Array.from(list.children);
  items.sort((a, b) => compareAlbumDates(date(a), date(b), order));
  list.append(...items);
  list.dataset.order = order;
  for (const item of items) {
    const link = item.querySelector('a');
    const url = new URL(link.href);
    if (order === 'crescente') url.searchParams.set('ordem', order);
    else url.searchParams.delete('ordem');
    link.href = url.pathname + url.search;
  }
}
if (label) label.textContent = order === 'crescente' ? 'Mais antigos primeiro' : 'Mais recentes primeiro';

const closeButton = dialog?.querySelector('[data-order-close]');
if (trigger && typeof dialog?.showModal === 'function') {
  trigger.hidden = false;
  trigger.addEventListener('click', () => {
    form.elements.ordem.value = order;
    dialog.showModal();
  });
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => trigger.focus({ preventScroll: true }));
  let downOutside = false;
  dialog.addEventListener('pointerdown', event => { downOutside = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (downOutside && event.target === dialog) dialog.close();
  });
}
