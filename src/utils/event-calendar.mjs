const schoolCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Rio_Branco', year: 'numeric', month: '2-digit', day: '2-digit',
});

// O Requerimento nº 198/2018 registra o aniversário de 20 anos em 28 de setembro.
const schoolFoundingDate = '1998-09-28';
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function schoolDate(now = new Date()) {
  const { year, month, day } = Object.fromEntries(schoolCalendar.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${year}-${month}-${day}`;
}

export function schoolAge(now = new Date()) {
  const today = schoolDate(now);
  const years = Number(today.slice(0, 4)) - Number(schoolFoundingDate.slice(0, 4));
  return years - Number(today.slice(5) < schoolFoundingDate.slice(5));
}

function lastSaturday(year, month) {
  const date = new Date(Date.UTC(year, month, 0));
  const daysSinceSaturday = (date.getUTCDay() + 1) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceSaturday);
  return date.toISOString().slice(0, 10);
}

export function nextBallDate(now = new Date()) {
  const today = schoolDate(now);
  const [year, month] = today.split('-').map(Number);
  const date = lastSaturday(year, month);
  return today <= date ? date : lastSaturday(year, month + 1);
}

export function formatEventDate(date) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'long' })
    .format(new Date(`${date}T00:00:00Z`));
}

export function monthlyBallForecast(now = new Date()) {
  const date = nextBallDate(now);
  return {
    date,
    dateLabel: formatEventDate(date),
    title: 'Baile mensal da Fênix',
    status: 'Aguardando confirmação',
    description: 'O baile costuma acontecer no último sábado do mês. Acompanhe a divulgação oficial para conferir o tema, o horário e o local desta edição.',
  };
}

export function formatEventPrice(price) {
  const original = String(price ?? '').trim();
  const amount = original.replace(/^R\$\s*/i, '');
  const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(amount)
    ?? /^(\d+)\.(\d{1,2})$/.exec(amount);
  if (!match) return original;

  const whole = BigInt(match[1].replaceAll('.', ''));
  const cents = (match[2] ?? '').padEnd(2, '0');
  return reais.formatToParts(whole).map(({ type, value }) => {
    if (type === 'fraction') return cents;
    return type === 'literal' ? ' ' : value;
  }).join('');
}

export function eventStart(date, time) {
  return `${date}T${time}:00-05:00`;
}

export function eventCountdown(date, now = new Date()) {
  const days = (Date.parse(date) - Date.parse(schoolDate(now))) / 86_400_000;
  if (days === 0) return 'É hoje';
  if (days === 1) return 'É amanhã';
  return days > 1 ? `Faltam ${days} dias` : '';
}
