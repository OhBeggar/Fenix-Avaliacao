const months = [
  'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

export function galleryAlbumDate(value) {
  const text = String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const written = /^(\d{1,2})(?:\s+(?:e|a)\s+\d{1,2})?\s+de\s+([a-z]+)\s+de\s+(\d{4})$/.exec(text);

  let year, month, day;
  if (iso) [, year, month, day] = iso.map(Number);
  else if (br) [, day, month, year] = br.map(Number);
  else if (written) {
    day = Number(written[1]);
    month = months.indexOf(written[2]) + 1;
    year = Number(written[3]);
  } else return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return null;
  return year * 10_000 + month * 100 + day;
}

export function galleryOrder(value) {
  return value === 'crescente' ? 'crescente' : 'decrescente';
}

export function compareAlbumDates(first, second, order) {
  if (first == null) return second == null ? 0 : 1;
  if (second == null) return -1;
  return order === 'crescente' ? first - second : second - first;
}
