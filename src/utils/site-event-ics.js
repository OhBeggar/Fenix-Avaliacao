const { eventStart } = require('./event-calendar.mjs');

function calendarText(value) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[;,]/g, '\\$&');
}

function foldCalendarLine(line) {
  let folded = '';
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      folded += '\r\n ';
      bytes = 1;
    }
    folded += char;
    bytes += size;
  }
  return folded;
}

function calendarDate(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function createEventCalendar(event, url, now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Centro de Dancas Fenix//Agenda//PT-BR',
    'BEGIN:VEVENT',
    `UID:fenix-evento-${event.id}@ohbeggar.us.kg`,
    `SEQUENCE:${event.revision}`,
    `DTSTAMP:${calendarDate(now)}`,
    `DTSTART:${calendarDate(new Date(eventStart(event.date, event.time)))}`,
    `SUMMARY:${calendarText(event.title)}`,
    `LOCATION:${calendarText(event.venue)}`,
    `DESCRIPTION:${calendarText([event.description, event.note].filter(Boolean).join('\n'))}`,
    `URL:${url}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldCalendarLine).join('\r\n') + '\r\n';
}

module.exports = { createEventCalendar };
