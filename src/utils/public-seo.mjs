const defaultOrigin = 'https://ohbeggar.us.kg';

export const publicIndexPaths = [
  '/', '/audicao/', '/horarios/', '/eventos/', '/nossa-historia/', '/equipe/',
  '/galeria/', '/galeria/mostra-iii/', '/galeria/mostra-iv/', '/seja-bolsista',
];

export function publicSiteOrigin(baseUrl) {
  try {
    const url = new URL(baseUrl);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.origin;
  } catch {
    // Usa o endereço público atual quando não há configuração.
  }
  return defaultOrigin;
}

export function publicSeoFor(baseUrl) {
  const origin = publicSiteOrigin(baseUrl);
  return (pathname, {
    image = '/assets/mostra4/26-foto-final.jpg',
    imageAlt = 'Elenco da IV Mostra de Danças Fênix no palco da Livraria Paim.',
  } = {}) => ({
    canonicalUrl: new URL(pathname, origin).href,
    image: new URL(image, origin).href,
    imageAlt,
  });
}
