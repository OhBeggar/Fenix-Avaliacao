import { mount } from 'svelte';

export function mountPage(Component, pageName) {
  const target = document.getElementById(`${pageName}-app`);
  const dataElement = document.getElementById(`${pageName}-data`);
  if (!target || !dataElement) return;

  try {
    const data = JSON.parse(dataElement.textContent || '{}');
    mount(Component, { target, props: { data } });
  } catch (error) {
    console.error(`Não foi possível iniciar a página ${pageName}.`, error);
    target.textContent = 'Não foi possível carregar esta página. Atualize-a para tentar novamente.';
  }
}
