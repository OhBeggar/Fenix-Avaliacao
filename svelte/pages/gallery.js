import { mount } from 'svelte';
import GalleryGrid from './GalleryGrid.svelte';

const target = document.getElementById('gallery-app');
if (target && typeof HTMLDialogElement.prototype.showModal === 'function') {
  const entries = JSON.parse(document.getElementById('gallery-data').textContent);
  mount(GalleryGrid, { target, props: { entries } });
  document.getElementById('gallery-initial')?.remove();
}
