import { schoolDate } from '../utils/event-calendar.mjs';

export const scheduleMonth = 'Novembro de 2026';

// As duplas, salas e níveis são da grade mensal fornecida pela escola.
const rows = [
  [618, 'Bolero I e Samba III', 2, 'João e Danielle', 'Terça', '18:00–19:00', '02/09/2026', 'closed'],
  [662, 'Calypso I', 2, 'Pedro e Gleicy', 'Sábado', '15:00–16:00', '03/10/2026', 'closed'],
  [675, 'Samba II e Bolero II', 2, 'João e Janaína', 'Quinta', '18:00–19:00', '05/11/2026', 'module'],
  [683, 'Samba I e Bolero I', 4, 'Jhonata e Eduarda', 'Sábado', '17:00–18:00', '05/04/2025', 'closed'],
  [687, 'Forró III', 4, 'Felipe Costa e Eduarda', 'Sábado', '16:00–17:00', '06/06/2026', 'closed'],
  [718, 'Forró II', 4, 'João e Janaína', 'Quarta', '18:00–19:00', '07/01/2026', 'closed'],
  [719, 'Calypso II', 4, 'Felipe Costa e Eduarda', 'Quinta', '19:00–20:00', '03/09/2026', 'closed'],
  [722, 'Zouk II e Bachata II', 1, 'João e Paola', 'Sábado', '17:00–18:00', '07/11/2026', 'module'],
  [733, 'Forró I e Bolero I', 3, 'Jhonata e Rivana', 'Sábado', '16:00–17:00', '02/05/2026', 'closed'],
  [735, 'Bachata I', 2, 'Pedro e Gleicy', 'Sábado', '17:00–18:00', '03/10/2026', 'closed'],
  [739, 'Forró I', 3, 'João e Janaína', 'Terça', '19:00–20:00', '02/06/2026', 'closed'],
  [740, 'Forró I', 1, 'Matheus e Gleiciane', 'Quinta', '18:00–19:00', '05/11/2026', 'open'],
  [741, 'Forró I', 1, 'Matheus e Gleiciane', 'Quinta', '19:00–20:00', '02/10/2026', 'closed'],
  [742, 'Zouk I e Bachata I', 1, 'João e Janaína', 'Quarta', '19:00–20:00', '03/06/2026', 'closed'],
  [743, 'Samba I e Bachata I', 1, 'João e Paola', 'Sábado', '15:00–16:00', '04/07/2026', 'closed'],
  [744, 'Tango I', 1, 'João e Paola', 'Sábado', '16:00–17:00', '04/07/2026', 'closed'],
  [745, 'Forró I', 4, 'Leandro e Thays', 'Quarta', '19:00–20:00', '05/08/2026', 'closed'],
  [746, 'Forró I e Bolero I', 4, 'Jhonata e Eduarda', 'Segunda', '19:00–20:00', '03/08/2026', 'closed'],
  [748, 'Samba no Pé Feminino', 4, 'Eduarda e Rivana', 'Sábado', '18:00–19:00', '01/08/2026', 'closed'],
  [749, 'Bachata I', 1, 'Leandro e Thays', 'Quarta', '18:00–19:00', '07/10/2026', 'closed'],
  [750, 'Forró I', 3, 'Leandro e Danielle', 'Segunda', '19:00–20:00', '09/11/2026', 'open'],
  [751, 'Bachata I', 3, 'Rodrigo e Rivana', 'Sábado', '15:00–16:00', '07/11/2026', 'open'],
  [752, 'Forró I', 2, 'Pedro e Bruna', 'Quarta', '18:00–19:00', '07/10/2026', 'closed'],
  [753, 'Forró I', 2, 'Pedro e Gleicy', 'Sábado', '16:00–17:00', '03/10/2026', 'closed'],
  [754, 'Forró I e Bolero I', 4, 'Jhonata e Eduarda', 'Sábado', '15:00–16:00', '07/11/2026', 'open'],
  [755, 'Kizomba I e Zouk I', 4, 'Jhonata e Eduarda', 'Terça', '19:00–20:00', '06/10/2026', 'closed'],
  [756, 'Forró I', 2, 'Pedro e Bruna', 'Quarta', '19:00–20:00', '04/11/2026', 'open'],
  [757, 'Forró I', 1, 'Leandro e Thays', 'Sábado', '14:00–15:00', '07/11/2026', 'open'],
  [758, 'Bachata II', 1, 'Leandro e Bruna', 'Terça', '18:00–19:00', '03/11/2026', 'open'],
  [759, 'Forró I e Bolero I', 3, 'Matheus e Rivana', 'Sábado', '17:00–18:00', '07/11/2026', 'open'],
];

export const week = Object.freeze(['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']);

export function sortSchedule(source) {
  return [...source].sort((a, b) => week.indexOf(a.day) - week.indexOf(b.day) || a.time.localeCompare(b.time) || a.id - b.id);
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', {
  year: 'numeric', month: 'long', timeZone: 'America/Rio_Branco',
});

export function scheduleMonthFor(now = new Date()) {
  return monthFormatter.format(now);
}

export const classes = sortSchedule(rows.map(([id, rhythm, room, teachers, day, time, start, status]) => ({
  id, rhythm, room, teachers, day, time, start, status,
})));

const dayMs = 86_400_000;
export const enrollmentDays = 30;

export function acceptsEnrollment(status) {
  return status === 'open' || status === 'module';
}

export function publicSchedule(now = new Date(), source = classes) {
  const today = Date.parse(`${schoolDate(now)}T00:00:00Z`);

  return source.flatMap(item => {
    if (!acceptsEnrollment(item.status)) return [item];
    const start = Date.parse(`${item.start.split('/').reverse().join('-')}T00:00:00Z`);
    const ageInDays = (today - start) / dayMs;
    if (ageInDays < 0) return [];
    return [ageInDays < enrollmentDays ? item : { ...item, status: 'closed' }];
  });
}

export function recentlyStartedClasses(now = new Date(), source = classes) {
  return publicSchedule(now, source).filter(item => acceptsEnrollment(item.status));
}
