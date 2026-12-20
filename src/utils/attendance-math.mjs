export const minimumAttendance = 80;

export function roundOneDecimal(value) {
  const scaled = value * 10;
  // Compensa o erro de representação nos valores que terminam em meio décimo.
  return Math.round(scaled + Number.EPSILON * Math.abs(scaled)) / 10;
}

export function calculateAttendance(presences, total) {
  const present = Math.min(presences, total);
  const percentage = (present / total) * 100;
  const rounded = roundOneDecimal(percentage);
  const displayed = percentage < minimumAttendance && rounded >= minimumAttendance
    ? Math.floor(percentage * 100) / 100
    : rounded;
  return { present, absent: total - present, percentage, label: `${displayed}%`, total, source: 'attendance' };
}
