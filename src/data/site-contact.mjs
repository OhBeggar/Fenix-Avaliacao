const whatsappNumber = '5568999552575';
const mapsDestination = 'Centro de Danças Fênix, Rua Rio Grande do Sul, 182, Centro, Rio Branco, AC';
export const businessPhone = '+' + whatsappNumber;
export const whatsappLabel = '(68) 99955-2575';
export const mapsUrl = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(mapsDestination);
export const reviewsUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mapsDestination);

function whatsappLink(message) {
  return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
}

export const whatsappUrl = whatsappLink(
  'Olá! Vim pelo site do Centro de Danças Fênix e gostaria de saber mais sobre as aulas de dança de salão. Como faço para experimentar uma aula?'
);

export const whatsappPrivateUrl = whatsappLink(
  'Olá! Vim pelo site do Centro de Danças Fênix e gostaria de saber como funcionam as aulas particulares de dança de salão. Quais horários estão disponíveis?'
);

export const whatsappScheduleUrl = whatsappLink(
  'Olá! Vim pelo site do Centro de Danças Fênix. Quais são os horários das próximas turmas de iniciantes?'
);

export const whatsappTrialUrl = whatsappLink(
  'Olá! Vim pelo site da Fênix e gostaria de agendar uma aula experimental gratuita. Quais horários estão disponíveis?'
);

export function whatsappRhythmUrl(rhythm) {
  return whatsappLink(`Olá! Gostaria de saber se há turmas de ${rhythm} na Fênix e quais são os horários.`);
}

export function whatsappClassUrl({ id, rhythm, status }) {
  if (status === 'module') {
    return whatsappLink(`Olá! Gostaria de saber como fazer a matrícula no novo módulo da turma ${id} de ${rhythm}.`);
  }
  return whatsappLink(`Olá! Gostaria de agendar uma aula experimental na turma ${id} de ${rhythm} e saber como fazer a matrícula.`);
}

export function whatsappClassAction(status) {
  return status === 'module' ? 'Consultar matrícula no módulo' : 'Agendar aula experimental';
}

export const socialProfiles = [
  { id: 'instagram', label: 'Instagram', href: 'https://www.instagram.com/centrodedancasfenix/' },
  { id: 'facebook', label: 'Facebook', href: 'https://www.facebook.com/centrodedancasfenixoficial/' },
  { id: 'youtube', label: 'YouTube', href: 'https://www.youtube.com/c/centrodedancasfenix' },
  { id: 'whatsapp', label: 'WhatsApp', href: whatsappUrl },
];

const [instagram, facebook, youtube] = socialProfiles;

export const socialCards = [
  { ...instagram, handle: '@centrodedancasfenix', description: 'Turmas, aulas e bastidores da escola' },
  { ...facebook, handle: '/centrodedancasfenixoficial', description: 'Agenda de bailes, mostras e inscrições' },
  { ...youtube, handle: '@CentrodeDançasFênix', description: 'Vídeos de mostras e apresentações' },
];

const compactCount = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const wholeCount = new Intl.NumberFormat('pt-BR');
const countLabels = {
  instagram: [
    { key: 'followers', singular: 'seguidor', plural: 'seguidores', format: compactCount },
    { key: 'posts', singular: 'publicação', plural: 'publicações', format: wholeCount },
  ],
  youtube: [
    { key: 'subscribers', singular: 'inscrito', plural: 'inscritos', format: compactCount },
    { key: 'videos', singular: 'vídeo', plural: 'vídeos', format: wholeCount },
  ],
};

export function formatSocialCounts(metrics, network) {
  const counts = metrics?.[network];
  if (!counts) return [];
  return (countLabels[network] ?? []).flatMap(({ key, singular, plural, format }) => {
    const count = counts[key];
    return Number.isSafeInteger(count)
      ? [{ value: format.format(count), label: count === 1 ? singular : plural }]
      : [];
  });
}

export const beginnerQuestions = [
  {
    question: 'Preciso ter experiência?',
    answer: 'As turmas de iniciantes começam pela base do forró e do bolero. A primeira aula experimental é gratuita.',
  },
  {
    question: 'Posso ir sem par?',
    answer: 'Avise a equipe ao agendar. Ela pode orientar você sobre como a turma escolhida organiza as duplas.',
  },
  {
    question: 'Que roupa posso usar?',
    answer: 'Prefira uma roupa que deixe você se movimentar e um calçado firme e confortável.',
  },
];
