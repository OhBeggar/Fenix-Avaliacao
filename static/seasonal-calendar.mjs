const DAY_MS = 86_400_000;
const schoolCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Rio_Branco', year: 'numeric', month: '2-digit', day: '2-digit',
});

const fixedDates = {
  '01-01': 'ano-novo',
  '03-08': 'dia-da-mulher',
  '04-29': 'dia-internacional-da-danca',
  '06-12': 'dia-dos-namorados',
  '09-28': 'aniversario-fenix',
  '10-01': 'dia-da-musica',
  '10-15': 'dia-dos-professores',
  '10-31': 'dia-das-bruxas',
  '11-20': 'consciencia-negra',
  '12-02': 'dia-do-samba',
  '12-11': 'dia-do-tango',
  '12-13': 'dia-do-forro',
  '12-31': 'ano-novo',
};

function schoolDate(now) {
  const parts = Object.fromEntries(schoolCalendar.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function easterDate(year) {
  // Algoritmo gregoriano de Oudin, publicado pelo U.S. Naval Observatory.
  // https://aa.usno.navy.mil/faq/easter
  const divide = (value, divisor) => Math.trunc(value / divisor);
  const century = divide(year, 100);
  const lunarCycle = year % 19;
  const correction = divide(century - 17, 25);
  let epact = (century - divide(century, 4) - divide(century - correction, 3) + 19 * lunarCycle + 15) % 30;
  const adjustment = divide(epact, 28);
  epact -= adjustment * (1 - adjustment * divide(29, epact + 1) * divide(21 - lunarCycle, 11));
  const weekday = (year + divide(year, 4) + epact + 2 - century + divide(century, 4)) % 7;
  const offset = epact - weekday;
  const month = 3 + divide(offset + 40, 44);
  const day = offset + 28 - 31 * divide(month, 4);
  return Date.UTC(year, month - 1, day);
}

export function seasonalTheme(now = new Date()) {
  const today = schoolDate(now);
  const monthAndDay = today.slice(5);
  if (Object.hasOwn(fixedDates, monthAndDay)) return fixedDates[monthAndDay];
  if (monthAndDay >= '06-16' && monthAndDay <= '06-30') return 'sao-joao';
  if (monthAndDay >= '12-15' && monthAndDay <= '12-25') return 'natal';

  const date = new Date(`${today}T00:00:00Z`);
  if (date.getUTCMonth() === 4 && date.getUTCDay() === 0 && date.getUTCDate() >= 8 && date.getUTCDate() <= 14) return 'dia-das-maes';
  if (monthAndDay >= '08-08' && monthAndDay <= '08-14' && date.getUTCDay() === 0) return 'dia-dos-pais';
  const easter = easterDate(Number(today.slice(0, 4)));
  const day = date.getTime();
  if (day === easter) return 'pascoa';
  const ashWednesday = easter - 46 * DAY_MS;
  const carnivalFriday = ashWednesday - 5 * DAY_MS;
  return day >= carnivalFriday && day <= ashWednesday ? 'carnaval' : null;
}
