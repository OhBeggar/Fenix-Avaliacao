export const scheduleLevelLabels = Object.freeze({
  iniciante: 'Iniciante', intermediario: 'Intermediário', avancado: 'Avançado',
});

const levels = { I: 'iniciante', II: 'intermediario', III: 'avancado' };

export function describeScheduleRhythms(title) {
  const entries = title.trim().split(/\s+(?:e|&)\s+/i).map(part => {
    const match = part.match(/^(.+?)\s+([IVX]+)$/i);
    return match
      ? { name: match[1], level: levels[match[2].toUpperCase()] }
      : { name: part };
  });
  const sharedLevel = entries[0].level;
  const level = sharedLevel && entries.every(entry => entry.level === sharedLevel)
    ? scheduleLevelLabels[sharedLevel]
    : entries.filter(entry => entry.level).map(entry => `${entry.name} (${scheduleLevelLabels[entry.level]})`).join(' · ');

  return { entries, names: entries.map(entry => entry.name), level };
}

export function matchesScheduleRhythm(entries, rhythmKey, level) {
  return entries.some(entry => (!rhythmKey || scheduleRhythmKey(entry.name) === rhythmKey) && (!level || entry.level === level));
}

export function scheduleRhythmKey(name) {
  const key = name.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return key === 'samba' ? 'samba de gafieira' : key;
}
