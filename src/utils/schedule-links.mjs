const sharedFilters = ['dia', 'ritmo', 'nivel'];

export function updateScheduleQuery(params, filters) {
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
}

export function sharedScheduleFilters(params) {
  return Object.fromEntries(sharedFilters.map(name => [name, params.get(name) ?? '']));
}

export function scheduleLink(path, filters, anchor = '') {
  const params = new URLSearchParams();
  updateScheduleQuery(params, filters);
  return `${path}${params.size ? '?' + params : ''}${anchor}`;
}
