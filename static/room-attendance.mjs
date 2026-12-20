export function mountAttendanceSearch(container) {
  const input = container.querySelector('[data-attendance-search]');
  if (!input) return;

  const list = container.querySelector('[data-attendance-list]');
  const empty = container.querySelector('[data-attendance-empty]');
  const count = container.querySelector('[data-attendance-count]');
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();
  const rows = Array.from(list.querySelectorAll('[data-attendance-name]'), row => ({
    row, name: normalize(row.dataset.attendanceName),
  }));

  function filter() {
    const term = normalize(input.value);
    let visible = 0;
    for (const { row, name } of rows) {
      row.hidden = !name.includes(term);
      if (!row.hidden) visible++;
    }
    list.hidden = visible === 0;
    empty.hidden = visible !== 0;
    count.textContent = term ? `${visible} de ${rows.length} alunos`
      : `${rows.length} ${rows.length === 1 ? 'aluno' : 'alunos'}`;
  }

  input.addEventListener('input', filter);
  filter();
  return { destroy: () => input.removeEventListener('input', filter) };
}
