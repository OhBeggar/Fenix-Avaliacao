const assert = require('node:assert/strict');
const { test } = require('node:test');
const catalog = require('../src/data/ritmos.json').map(({ nome }) => nome);
const { readClassroomRhythms, writeClassroomRhythms } = require('../src/utils/classroom-rhythms.mjs');

test('o editor reconhece as sequências antigas sem alterar nomes ou ordem', () => {
  const expected = ['Forró', 'Bolero', 'Bachata', 'Samba'];
  assert.deepEqual(readClassroomRhythms('Forró, Bolero, Bachata e Samba', catalog), expected);
  assert.deepEqual(readClassroomRhythms('1.Forró - 2.Bolero - 3.Bachata - 4.Samba', catalog), expected);
  assert.deepEqual(readClassroomRhythms('Forró e Bolero', catalog), ['Forró', 'Bolero']);
});

test('a sequência salva preserva ritmos fora do catálogo e nomes compostos', () => {
  const ordered = ['Samba de Gafieira', 'Ritmo de abertura e encerramento', 'Zouk'];
  assert.deepEqual(readClassroomRhythms(writeClassroomRhythms(ordered), catalog), ordered);
  assert.deepEqual(readClassroomRhythms('Ritmo de abertura e encerramento', catalog), [ordered[1]]);
  assert.deepEqual(readClassroomRhythms('', catalog), []);
});
