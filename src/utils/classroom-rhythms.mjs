import { scheduleRhythmKey } from './schedule-rhythms.mjs';

const firstNumber = /^\s*\d+\s*[.)]\s*/;

export function readClassroomRhythms(value, catalog) {
  const text = String(value ?? '').trim();
  if (!text) return [];

  const known = new Set(catalog.map(scheduleRhythmKey));
  const numbered = firstNumber.test(text);
  const parts = numbered
    ? text.replace(firstNumber, '').split(/\s*(?:[-–—,;]|\r?\n)\s*\d+\s*[.)]\s*/)
    : text.split(/\s*(?:[,;\r\n]|\s[-–—]\s)\s*/);

  return parts.flatMap(part => {
    const name = part.trim();
    if (!name) return [];
    if (numbered || known.has(scheduleRhythmKey(name))) return [name];
    const possibleNames = name.split(/\s+(?:e|&)\s+/i);
    return possibleNames.every(item => known.has(scheduleRhythmKey(item))) ? possibleNames : [name];
  });
}

export function writeClassroomRhythms(names) {
  return names.map((name, index) => `${index + 1}. ${name}`).join(' - ');
}
