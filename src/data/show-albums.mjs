import { SLIDE_SETS, SLIDES } from '../../svelte/pages/landing-data.js';

const albumDetails = {
  iv: {
    date: '18 e 19 de outubro de 2024',
    venue: 'Auditório da Livraria Paim',
    coverNumber: '26',
  },
  iii: {
    date: '30 de setembro de 2023',
    venue: 'Teatro da Livraria Paim',
    coverNumber: '13',
  },
};

const ivHighlights = {
  '10': {
    src: '/assets/mostra4/galeria-jfm-8068.jpg',
    alt: 'Três dançarinas de figurino preto apresentam Zouk Lady Style no palco da IV Mostra.',
  },
  '18': {
    src: '/assets/mostra4/galeria-jfm-8926.jpg',
    alt: 'Casais dançam samba de frente para o público com figurinos vermelhos, brancos e azuis.',
  },
};

const receptionPhotos = [
  {
    src: '/assets/mostra4/galeria-jfm-0809.jpg',
    titulo: 'Recepção · Retrato em grupo',
    alt: 'Três participantes posam entre cortinas vermelhas na recepção da IV Mostra.',
  },
  {
    src: '/assets/mostra4/galeria-jfm-1190.jpg',
    titulo: 'Recepção · Figurinos azuis',
    alt: 'Três dançarinas com figurinos azuis posam juntas na recepção da IV Mostra.',
  },
  {
    src: '/assets/mostra4/galeria-jfm-1384.jpg',
    titulo: 'Recepção · Retrato em dupla',
    alt: 'Duas pessoas posam de mãos dadas em frente às cortinas vermelhas na recepção da IV Mostra.',
  },
];

// A incorporação é liberada por vídeo pelo YouTube.
const embeddableVideoIds = new Set(['Drkx3aNM5jc', '-0foeAFMaCY']);

function youtubeEmbedId(link) {
  if (!link) return null;
  const match = link.match(/^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})(?:&|$)/);
  const videoId = match?.[1];
  return embeddableVideoIds.has(videoId) ? videoId : null;
}

export const showAlbums = SLIDE_SETS.filter(set => Object.hasOwn(albumDetails, set.id)).map(set => {
  const { date, venue, coverNumber } = albumDetails[set.id];
  const presentationPhotos = SLIDES.filter(photo => photo.set === set.id);
  const photos = set.id === 'iv'
    ? [...presentationPhotos.map(photo => ({ ...photo, ...ivHighlights[photo.num] })), ...receptionPhotos]
    : presentationPhotos.map(photo => ({ ...photo, videoId: youtubeEmbedId(photo.link) }));
  return {
    slug: `mostra-${set.id}`,
    title: `${set.rotulo} de Danças`,
    date,
    venue,
    cover: photos.find(photo => photo.num === coverNumber) ?? photos[0],
    photos,
    hasVideos: photos.some(photo => photo.link),
    hasEmbeddedVideos: photos.some(photo => photo.videoId),
  };
});
