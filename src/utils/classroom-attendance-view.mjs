import { minimumAttendance } from './attendance-math.mjs';

export function classroomAttendanceView(total, summaries) {
  const rows = {};
  let count = 0;
  let sum = 0;
  let riskCount = 0;
  const emptyLabel = total > 0 ? 'Frequência não informada' : 'Sem aulas contabilizadas';

  for (const [id, summary] of Object.entries(summaries)) {
    if (summary.source === 'attendance' && Number.isFinite(summary.percentage)) {
      const eligible = summary.percentage >= minimumAttendance;
      count += 1;
      sum += summary.percentage;
      if (!eligible) riskCount += 1;
      rows[id] = {
        state: eligible ? 'sufficient' : 'insufficient',
        label: summary.label,
        detail: `${summary.present} presença(s), ${summary.absent} falta(s)`,
      };
    } else if (summary.source === 'manual' && summary.percentage > 0) {
      // O cadastro legado usa 0% como valor inicial e não registra se foi preenchido manualmente.
      rows[id] = { state: 'manual', label: summary.label, detail: 'Frequência informada manualmente' };
    } else {
      rows[id] = { state: 'pending', label: '—', detail: emptyLabel };
    }
  }

  return {
    rows,
    average: count ? `${Math.round(sum / count)}%` : '—',
    riskCount: count ? riskCount : '—',
    emptyLabel: count ? '' : emptyLabel,
  };
}

