function flag(value) {
  if ([1, '1', true].includes(value)) return true;
  if ([0, '0', false].includes(value)) return false;
  return null;
}

export function facultyAccess(teacher) {
  if (teacher.deactivated_at) return 'disabled';
  const enabled = flag(teacher.active);
  if (enabled === false) return 'unprovisioned';
  if (enabled === null) return 'unknown';
  return 'enabled';
}

export function facultySetup(teacher) {
  if (facultyAccess(teacher) !== 'enabled') return null;
  const pending = flag(teacher.must_change_password);
  if (pending === null) return null;
  return pending ? 'pending' : 'configured';
}

export function facultyOnline(teacher) {
  return flag(teacher.online) === true;
}
