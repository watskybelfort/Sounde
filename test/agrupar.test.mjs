import test from 'node:test';
import assert from 'node:assert/strict';

import { agruparAlbumes, agruparArtistas } from '../src/renderer/js/agrupar.js';

let n = 0;
const pista = (extra = {}) => ({
  id: `p${++n}`,
  title: 'Tema',
  artist: 'Ana',
  albumArtist: 'Ana',
  album: 'Disco',
  year: 2000,
  discNo: 1,
  trackNo: 1,
  duration: 180,
  artUrl: null,
  ...extra,
});

test('dos discos con el mismo titulo no se funden si cambia el artista de album', () => {
  const albumes = agruparAlbumes([
    pista({ albumArtist: 'Ana', album: 'Greatest Hits' }),
    pista({ albumArtist: 'Beto', album: 'Greatest Hits' }),
  ]);

  assert.equal(albumes.length, 2);
  assert.deepEqual(albumes.map((a) => a.artista).sort(), ['Ana', 'Beto']);
});

test('un disco con colaboraciones sigue siendo un solo album', () => {
  const albumes = agruparAlbumes([
    pista({ albumArtist: 'Ana', artist: 'Ana' }),
    pista({ albumArtist: 'Ana', artist: 'Ana feat. Beto' }),
  ]);

  assert.equal(albumes.length, 1);
  assert.equal(albumes[0].artista, 'Ana');
  assert.equal(albumes[0].pistas.length, 2);
});

test('la clave no deja que dos etiquetas distintas choquen al concatenarse', () => {
  // Con "a" + "bc" y "ab" + "c" la clave sin separador daria "abc" en los dos.
  const albumes = agruparAlbumes([
    pista({ albumArtist: 'a', album: 'bc' }),
    pista({ albumArtist: 'ab', album: 'c' }),
  ]);

  assert.equal(albumes.length, 2);
});

test('mayusculas y minusculas del mismo album caen juntas', () => {
  const albumes = agruparAlbumes([
    pista({ albumArtist: 'Ana', album: 'ROCK' }),
    pista({ albumArtist: 'ana', album: 'rock' }),
  ]);

  assert.equal(albumes.length, 1);
});

test('las pistas se ordenan por disco y numero de pista', () => {
  const [album] = agruparAlbumes([
    pista({ discNo: 2, trackNo: 1, title: 'Disco 2, corte 1' }),
    pista({ discNo: 1, trackNo: 3, title: 'Disco 1, corte 3' }),
    pista({ discNo: 1, trackNo: 1, title: 'Disco 1, corte 1' }),
  ]);

  assert.deepEqual(album.pistas.map((p) => p.title), [
    'Disco 1, corte 1',
    'Disco 1, corte 3',
    'Disco 2, corte 1',
  ]);
});

test('la caratula y el año salen de cualquier pista, y la duracion se suma', () => {
  const [album] = agruparAlbumes([
    pista({ trackNo: 1, year: null, duration: 100 }),
    pista({ trackNo: 2, year: 1997, artUrl: 'portada.jpg', duration: 50 }),
  ]);

  assert.equal(album.artUrl, 'portada.jpg');
  assert.equal(album.year, 1997);
  assert.equal(album.duracion, 150);
});

test('sin etiquetas sigue habiendo album y artista con nombre', () => {
  const [album] = agruparAlbumes([
    pista({ album: '', albumArtist: '', artist: '' }),
  ]);

  assert.equal(album.titulo, 'Album desconocido');
  assert.equal(album.artista, 'Artista desconocido');
});

test('cada artista lleva sus discos y sus pistas en orden', () => {
  const artistas = agruparArtistas([
    pista({ albumArtist: 'Beto', album: 'Primero', trackNo: 1 }),
    pista({ albumArtist: 'Ana', album: 'Zeta', trackNo: 2 }),
    pista({ albumArtist: 'Ana', album: 'Alfa', trackNo: 1 }),
    pista({ albumArtist: 'Ana', album: 'Alfa', trackNo: 2 }),
  ]);

  assert.deepEqual(artistas.map((a) => a.nombre), ['Ana', 'Beto']);

  const ana = artistas[0];
  assert.equal(ana.pistas.length, 3);
  assert.deepEqual(ana.albumes.map((a) => a.titulo), ['Alfa', 'Zeta']);
  assert.deepEqual(ana.pistas.map((p) => p.album), ['Alfa', 'Alfa', 'Zeta']);
});
