const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { mediaDir } = require('../db/gallery');

const extensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

function photoFiles(albumId, entryId, key, mime) {
  const extension = extensions[mime];
  if (!Number.isSafeInteger(albumId) || albumId <= 0 || !Number.isSafeInteger(entryId) || entryId <= 0
    || typeof key !== 'string' || !/^[\da-f-]{36}$|^legado-\d+$/.test(key) || !extension) {
    throw new Error('Metadados inválidos para o arquivo da galeria.');
  }
  const base = path.join(mediaDir, 'album-' + albumId, 'apresentacao-' + entryId);
  return {
    original: path.join(base, 'originais', key + extension),
    thumb: path.join(base, 'miniaturas', key + '.jpg'),
  };
}

function removeFile(file) {
  try { fs.unlinkSync(file); }
  catch (error) { if (error.code !== 'ENOENT') console.warn('Não foi possível remover arquivo da galeria:', error.code); }
}

function writeFile(destination, bytes) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temp = destination + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, bytes, { flag: 'wx', flush: true });
    fs.renameSync(temp, destination);
  } catch (error) {
    removeFile(temp);
    throw error;
  }
}

module.exports = { photoFiles, writeFile, removeFile };
