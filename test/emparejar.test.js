'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  construirIndice,
  emparejar,
  emparejarLista,
  tituloClave,
} = require('../src/main/servicios/emparejar');

const pista = (id, title, artist, extra = {}) => ({
  id,
  title,
  artist,
  duration: 200,
  ...extra,
});

test('el titulo ignora acentos y coletillas de edicion, pero no versiones distintas', () => {
  assert.equal(tituloClave('Canción - Remastered 2011'), 'cancion');
  assert.equal(tituloClave('Song - Radio Edit'), 'song');
  assert.equal(tituloClave('Song (feat. Otra)'), 'song');
  assert.equal(tituloClave('Song (Live)'), 'song live');
});

test('no empareja el mismo titulo con otro artista ni una duracion muy distinta', () => {
  const indice = construirIndice([
    pista('estudio', 'Hold On', 'Artista A', { duration: 200 }),
  ]);

  // Mismo titulo, otro artista: no es la misma cancion.
  assert.equal(
    emparejar({ title: 'Hold On', artists: ['Artista B'], duration: 200 }, indice),
    null,
  );

  // Mismo titulo y artista, pero un directo de otra duracion: no se enlaza.
  assert.equal(
    emparejar({ title: 'Hold On', artists: ['Artista A'], duration: 320 }, indice),
    null,
  );
});

test('empareja por artista y duracion, y distingue la confianza exacta de la probable', () => {
  const indice = construirIndice([
    pista('local', 'Song', 'Artista A', {
      duration: 200,
      album: 'Album Uno',
    }),
  ]);

  const exacta = emparejar({
    title: 'Song - Remastered 2011',
    artists: ['Artista A'],
    album: 'Album Uno',
    duration: 200.5,
  }, indice);
  assert.equal(exacta.track.id, 'local');
  assert.equal(exacta.confianza, 'exacta');

  const probable = emparejar({
    title: 'Song',
    artists: ['Artista A'],
    album: 'Otro Album',
    duration: 200,
  }, indice);
  assert.equal(probable.track.id, 'local');
  assert.equal(probable.confianza, 'probable');
});

test('emparejarLista conserva el orden original y marca las que faltan', () => {
  const indice = construirIndice([
    pista('local', 'Song', 'Artista A'),
  ]);

  const remotas = [
    { id: 'r1', title: 'Otra', artists: ['Artista B'], duration: 200 },
    { id: 'r2', title: 'Song', artists: ['Artista A'], duration: 200 },
  ];
  const resultado = emparejarLista(remotas, indice);

  assert.deepEqual(resultado.items.map((i) => i.id), ['r1', 'r2']);
  assert.equal(resultado.items[0].local, null);
  assert.equal(resultado.items[1].local, 'local');
  assert.equal(resultado.encontradas, 1);
  assert.equal(resultado.faltan, 1);
});
