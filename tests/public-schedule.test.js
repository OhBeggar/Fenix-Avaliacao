const test = require('node:test');
const { scheduleLink, sharedScheduleFilters, updateScheduleQuery } = require('../src/utils/schedule-links.mjs');

test('a navegação dos horários leva os filtros compartilhados e mantém a âncora de retorno', () => {
  const filters = sharedScheduleFilters(new URLSearchParams('dia=S%C3%A1bado&ritmo=Forr%C3%B3&nivel=iniciante&hora=15%3A00'));
  assert.equal(scheduleLink('/horarios/', { status: 'todas', ...filters }), '/horarios/?status=todas&dia=S%C3%A1bado&ritmo=Forr%C3%B3&nivel=iniciante');
  assert.equal(scheduleLink('/', filters, '#horarios'), '/?dia=S%C3%A1bado&ritmo=Forr%C3%B3&nivel=iniciante#horarios');
  const params = new URLSearchParams('ritmo=Forr%C3%B3&preview-tema=teste');
  updateScheduleQuery(params, { ritmo: '' });
  assert.equal(params.toString(), 'preview-tema=teste');
});
const assert = require('node:assert/strict');
const { publicSchedule, recentlyStartedClasses } = require('../src/data/november-classes.mjs');
const { describeScheduleRhythms, matchesScheduleRhythm, scheduleRhythmKey } = require('../src/utils/schedule-rhythms.mjs');

const classes = [
  { id: 1, start: '21/11/2026', status: 'open' },
  { id: 2, start: '21/11/2026', status: 'module' },
  { id: 3, start: '21/11/2026', status: 'closed' },
];

test('turmas novas e módulos abrem juntos na data de início em Rio Branco', () => {
  const overnight = new Date('2026-11-21T04:59:59Z');
  assert.deepEqual(publicSchedule(overnight, classes), [classes[2]]);
  assert.deepEqual(recentlyStartedClasses(overnight, classes), []);

  const start = new Date('2026-11-21T05:00:00Z');
  assert.deepEqual(publicSchedule(start, classes), classes);
  assert.deepEqual(recentlyStartedClasses(start, classes), classes.slice(0, 2));
});

test('turmas novas e módulos fecham ao completar 30 dias e permanecem na grade', () => {
  const lastMoment = new Date('2026-12-21T04:59:59Z');
  assert.deepEqual(recentlyStartedClasses(lastMoment, classes), classes.slice(0, 2));

  const deadline = new Date('2026-12-21T05:00:00Z');
  assert.deepEqual(recentlyStartedClasses(deadline, classes), []);
  assert.deepEqual(publicSchedule(deadline, classes), classes.map(item => ({ ...item, status: 'closed' })));
});

test('a grade explica o nível de cada ritmo, inclusive nas turmas combinadas', () => {
  const forro = describeScheduleRhythms('Forró I');
  assert.deepEqual(forro.names, ['Forró']);
  assert.equal(forro.level, 'Iniciante');
  assert.equal(describeScheduleRhythms('Salsa II').level, 'Intermediário');
  assert.equal(describeScheduleRhythms('Samba III').level, 'Avançado');
  assert.equal(describeScheduleRhythms('Zouk II e Bachata II').level, 'Intermediário');
  const mixed = describeScheduleRhythms('Bolero I & Samba III');
  assert.deepEqual(mixed.names, ['Bolero', 'Samba']);
  assert.equal(mixed.level, 'Bolero (Iniciante) · Samba (Avançado)');
  assert.equal(describeScheduleRhythms('Samba no Pé Feminino').level, '');
});

test('os filtros aceitam a grafia da grade e a grafia usada no catálogo', () => {
  assert.equal(scheduleRhythmKey('Forro'), scheduleRhythmKey('Forró'));
  assert.equal(scheduleRhythmKey('Samba'), scheduleRhythmKey('Samba de Gafieira'));
  assert.notEqual(scheduleRhythmKey('Samba no Pé Feminino'), scheduleRhythmKey('Samba de Gafieira'));
});

test('os filtros de ritmo e nível precisam corresponder à mesma parte da turma combinada', () => {
  const { entries } = describeScheduleRhythms('Bolero I & Samba III');
  assert.equal(matchesScheduleRhythm(entries, 'bolero', 'iniciante'), true);
  assert.equal(matchesScheduleRhythm(entries, 'samba de gafieira', 'avancado'), true);
  assert.equal(matchesScheduleRhythm(entries, 'samba de gafieira', 'iniciante'), false);
  assert.equal(matchesScheduleRhythm(entries, 'bolero', 'avancado'), false);
  assert.equal(matchesScheduleRhythm(entries, '', 'avancado'), true);
  const unclassified = describeScheduleRhythms('Forró IV').entries;
  assert.equal(matchesScheduleRhythm(unclassified, 'forro', 'avancado'), false);
  assert.equal(matchesScheduleRhythm(unclassified, 'forro', ''), true);
});
