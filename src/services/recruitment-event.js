/**
 * A selecao de bolsistas entra na agenda da Fenix como evento durante todo o
 * ciclo: inscricoes abertas, resultado previsto e resultado publicado.
 *
 * O evento e derivado da edicao a cada leitura, nunca gravado na agenda: ele
 * nasce quando a janela de inscricao abre e some sozinho quando o ciclo
 * acaba, sem depender de ninguem editar evento nenhum.
 */
const { publicEdition, RESULT_CONSULTATION_DAYS } = require('./recruitment-service');
const { format } = require('../utils/recruitment-public');
const { schoolDate } = require('../utils/event-calendar.mjs');

const RECRUITMENT_EVENT_ID = 'bolsistas';
const RECRUITMENT_EVENT_PATH = '/seja-bolsista';
const RECRUITMENT_EVENT_CALENDAR = '/eventos/bolsistas/calendario.ics';
// O destaque do resultado sai da agenda na mesma hora em que a consulta
// publica se encerra: no inicio das aulas internas.
const RESULT_WINDOW_DAYS = RESULT_CONSULTATION_DAYS;

function splitInstant(value) {
  if (typeof value !== 'string') return ['', ''];
  const [date, time = ''] = value.split('T');
  return [date, time.slice(0, 5)];
}

function deadlineLabel(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    return format(value, true);
  } catch {
    return '';
  }
}

function resultPath(editionId) {
  return `${RECRUITMENT_EVENT_PATH}?edicao=${editionId}#resultado`;
}

/**
 * Devolve o evento da selecao enquanto ela estiver em cena, ou null.
 */
function selectionEvent() {
  let edition = null;
  try {
    edition = publicEdition();
  } catch {
    return null;
  }
  if (!edition) return null;

  const stage = edition.stage;
  const [auditionDate, auditionTime] = splitInstant(edition.auditionAt);
  const [closingDate, closingTime] = splitInstant(edition.closesAt);
  const [resultsDate, resultsTime] = splitInstant(edition.resultsAt);

  const base = {
    id: RECRUITMENT_EVENT_ID,
    recruitment: true,
    title: edition.title,
    venue: edition.venue,
    price: '',
    hasPoster: false,
    revision: edition.id,
    stage,
  };

  if (stage === 'open') {
    // A data do evento e a selecao presencial; a inscricao e o prazo.
    const date = auditionDate && auditionDate >= schoolDate() ? auditionDate : closingDate;
    const time = auditionDate === date ? auditionTime : closingTime;
    if (!date) return null;
    const deadline = deadlineLabel(edition.closesAt);
    return {
      ...base,
      date,
      time: time || '19:00',
      description: 'Inscrições abertas para a seleção de bolsistas do Centro de Danças Fênix.',
      note: [deadline ? `Inscrições até ${deadline}` : '', 'Seleção presencial na escola'].filter(Boolean).join(' · '),
      kicker: 'Inscrições abertas',
      action: 'Fazer inscrição',
      href: RECRUITMENT_EVENT_PATH,
      calendar: RECRUITMENT_EVENT_CALENDAR,
    };
  }

  if (stage === 'awaiting') {
    if (!resultsDate) return null;
    const audition = deadlineLabel(edition.auditionAt);
    return {
      ...base,
      date: resultsDate,
      time: resultsTime || '07:00',
      description: 'Seleção de bolsistas do Centro de Danças Fênix: acompanhe a divulgação do resultado.',
      note: [audition ? `Seleção presencial em ${audition}` : '', 'Resultado previsto'].filter(Boolean).join(' · '),
      kicker: 'Resultado previsto',
      action: 'Ver quando sai',
      href: resultPath(edition.id),
      calendar: RECRUITMENT_EVENT_CALENDAR,
    };
  }

  if (stage === 'results' || stage === 'completed') {
    if (!resultsDate) return null;
    // O estagio 'results-closed' (consulta encerrada) ja cobre o fim da
    // janela: o resultado sai da agenda junto com a consulta.
    const published = deadlineLabel(edition.resultsAt);
    return {
      ...base,
      date: resultsDate,
      time: resultsTime || '07:00',
      description: 'Resultado da seleção de bolsistas do Centro de Danças Fênix.',
      note: [published ? `Resultado divulgado em ${published}` : '', 'Consulte o resultado oficial'].filter(Boolean).join(' · '),
      kicker: 'Resultado disponível',
      action: 'Ver resultado',
      href: resultPath(edition.id),
    };
  }

  return null;
}

/**
 * Junta o evento da selecao aos eventos publicados, na frente da agenda.
 */
function withRecruitmentEvent(events) {
  const recruitment = selectionEvent();
  return recruitment ? [recruitment, ...events] : events;
}

module.exports = {
  selectionEvent, withRecruitmentEvent,
  RECRUITMENT_EVENT_ID, RECRUITMENT_EVENT_PATH, RESULT_WINDOW_DAYS,
};
