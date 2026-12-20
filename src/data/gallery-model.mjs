import { showAlbums } from './show-albums.mjs';
import { galleryAlbumDate } from '../../static/gallery-order.mjs';

export function youtubeId(value) {
  if (typeof value !== 'string') return null;
  if (/^[\w-]{11}$/.test(value)) return value;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const hosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'];
  const segments = url.pathname.split('/').filter(Boolean);
  const id = url.hostname === 'youtu.be' && segments.length === 1 ? segments[0]
    : hosts.includes(url.hostname) && url.pathname === '/watch' ? url.searchParams.get('v')
    : hosts.includes(url.hostname) && ['shorts', 'embed', 'live'].includes(segments[0]) && segments.length === 2 ? segments[1] : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function describeVideo(id, title, embed) {
  return {
    youtubeId: id, title, embed: Boolean(embed),
    href: 'https://www.youtube.com/watch?v=' + id,
    thumbnail: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
  };
}

export const defaultCover = {
  src: '/assets/mostra4/26-foto-final.jpg',
  alt: 'Elenco da IV Mostra de Danças Fênix no palco da Livraria Paim.',
};

export function galleryAlbum(album, entries) {
  const coverEntry = entries.find(entry => entry.id === album.coverEntry) ?? entries[0];
  return {
    ...album, entries, cover: coverEntry?.cover ?? defaultCover,
    dateKey: galleryAlbumDate(album.date),
    photoCount: entries.reduce((count, entry) => count + entry.photos.length, 0),
    videoCount: entries.filter(entry => entry.video).length,
  };
}

export const archiveAlbums = showAlbums.map((album) => {
  const groups = [];
  const cover = album.cover.src;
  let reception;
  for (const photo of album.photos) {
    const id = youtubeId(photo.link);
    const image = { id: photo.src, src: photo.src, thumbnail: photo.src, alt: photo.alt };
    if (photo.titulo.startsWith('Recepção ·')) {
      reception ??= { id: 'recepcao', title: 'Recepção', photos: [], cover: image, video: null };
      reception.photos.push(image);
      continue;
    }
    groups.push({
      id: photo.num ?? photo.src, title: photo.titulo, photos: [image], cover: image,
      video: id ? describeVideo(id, photo.titulo, Boolean(photo.videoId)) : null,
    });
  }
  if (reception) groups.push(reception);
  return galleryAlbum({
    slug: album.slug, title: album.title, date: album.date, venue: album.venue,
    coverEntry: groups.find(entry => entry.cover.src === cover)?.id,
  }, groups);
});
