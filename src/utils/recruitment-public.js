const statusCopy = {
  'no-edition': { label: 'Sem edição publicada', detail: 'As datas da próxima seleção serão divulgadas aqui.' },
  upcoming: { label: 'Inscrições em breve', detail: 'Consulte o cronograma e confira os requisitos da edição.', action: 'Ver cronograma', href: '#cronograma' },
  open: { label: 'Inscrições abertas', action: 'Fazer inscrição', href: '#inscricao' },
  'registration-closed': { label: 'Inscrições encerradas', detail: 'Se você se inscreveu, confira onde e quando será a seleção.', action: 'Ver orientações', href: '#informacoes' },
  audition: { label: 'Seleção presencial', detail: 'Tenha seu comprovante em mãos para registrar a presença.', action: 'Ver local da seleção', href: '#informacoes' },
  awaiting: { label: 'Aguardando divulgação', action: 'Acompanhar resultado', href: '#resultado' },
  results: { label: 'Resultado disponível', detail: 'Confira o resultado oficial da edição.', action: 'Consultar resultado', href: '#resultado' },
  completed: { label: 'Edição concluída', detail: 'A lista oficial desta edição já foi divulgada.', action: 'Ver resultado', href: '#resultado' },
  'results-closed': { label: 'Consulta encerrada', detail: 'A consulta pública do resultado foi encerrada no início das aulas internas.', action: 'Falar com a Secretaria', href: '#resultado' },
  receipt: { label: 'Inscrição confirmada', action: 'Ver comprovante', href: '#comprovante' },
};

// The database stores Rio Branco wall time. UTC here formats its calendar fields
// without shifting them to the time zone of the web server.
const longDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const format = (value, compact = false) => (compact ? shortDate : longDate).format(Date.parse(value + 'Z'));

function selectionView(edition, receipt) {
  const stage = receipt ? 'receipt' : edition?.stage || 'no-edition';
  const status = statusCopy[stage];
  if (!edition || receipt) return { stage, status, format };

  const active = ['upcoming', 'open'].includes(stage) ? 0
    : stage === 'registration-closed' || stage === 'audition' || (stage === 'awaiting' && edition.phase === 'published') ? 1
    : stage === 'awaiting' && edition.phase === 'selection' ? 2
    : 3;
  // A consulta encerrada fecha o ciclo: todas as etapas ficam concluidas.
  const finished = stage === 'completed' || stage === 'results-closed';
  const steps = [
    { label: 'Inscrições', dates: [edition.opensAt, edition.closesAt] },
    { label: 'Seleção presencial', dates: [edition.auditionAt] },
    // A analise nao tem data propria: ela acontece depois da selecao, entao
    // usa a data da selecao como referencia de conclusao.
    { label: 'Análise', dates: [], doneAt: edition.auditionAt, detail: 'Após a seleção' },
    { label: 'Divulgação', dates: [edition.resultsAt] },
  ].map((step, index) => {
    const doneAt = step.doneAt ?? (step.dates.length ? step.dates[step.dates.length - 1] : null);
    return {
      ...step,
      state: index === active && !finished ? 'current'
        : (index < active || finished) && doneAt && doneAt <= edition.now ? 'done'
        : 'pending',
    };
  });
  const deadline = stage === 'open' ? edition.closesAt : stage === 'upcoming' ? edition.opensAt : stage === 'awaiting' ? edition.resultsAt : null;
  const remainingMs = deadline && (Date.parse(deadline + 'Z') - Date.parse(edition.now + 'Z') - edition.millisecondsIntoMinute);
  return {
    stage, status, format, steps,
    countdown: remainingMs > 0 && remainingMs <= 3 * 86_400_000 ? remainingMs : null,
    countdownLabel: stage === 'open' ? 'Encerramento previsto em' : stage === 'upcoming' ? 'Abertura prevista em' : 'Divulgação prevista em',
    finalized: edition.phase === 'closed',
  };
}

module.exports = { selectionView, format };
