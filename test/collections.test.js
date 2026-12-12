'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { Collections } = require('../src/main/collections');

/** Almacen en memoria con la misma cara que JsonStore. */
function almacen(inicial = {}) {
  const datos = { ...inicial };
  return {
    datos,
    get: (clave, porDefecto) => (datos[clave] === undefined ? porDefecto : datos[clave]),
    merge: (parche) => Object.assign(datos, parche),
  };
}

test('alternar un favorito lo pone y lo quita, y se guarda', () => {
  const store = almacen();
  const colecciones = new Collections(store);

  assert.equal(colecciones.toggleFavorite('a'), true);
  assert.equal(colecciones.isFavorite('a'), true);
  assert.deepEqual(store.datos.favorites, ['a']);

  assert.equal(colecciones.toggleFavorite('a'), false);
  assert.equal(colecciones.isFavorite('a'), false);

  // Un id vacio no debe crear un favorito fantasma.
  assert.equal(colecciones.toggleFavorite(''), false);
  assert.equal(colecciones.favoriteIds().length, 0);
});

test('cada escucha suma y conserva la primera y la ultima vez', () => {
  const colecciones = new Collections(almacen());

  colecciones.played('a', 1000);
  colecciones.played('b', 2000);
  colecciones.played('a', 3000);

  assert.deepEqual(colecciones.statsOf('a'), { plays: 2, firstPlayed: 1000, lastPlayed: 3000 });
  // Lo mas reciente primero, sin repetir.
  assert.deepEqual(colecciones.recentIds(), ['a', 'b']);
  assert.equal(colecciones.recentIds(1).length, 1);
});

test('prune quita de favoritos, estadisticas e historial lo que ya no existe', () => {
  const colecciones = new Collections(almacen());
  colecciones.toggleFavorite('a');
  colecciones.toggleFavorite('b');
  colecciones.played('a', 1000);
  colecciones.played('b', 2000);
  colecciones.played('a', 3000);

  const cambios = colecciones.prune(new Set(['a']));

  assert.equal(cambios, 3); // un favorito, una estadistica y la escucha de 'b'
  assert.deepEqual(colecciones.favoriteIds(), ['a']);
  assert.equal(colecciones.statsOf('b'), null);
  assert.deepEqual(colecciones.recentIds(), ['a']);
});

test('dos listas no pueden llamarse igual', () => {
  const colecciones = new Collections(almacen());

  assert.equal(colecciones.createPlaylist('Rock').name, 'Rock');
  assert.equal(colecciones.createPlaylist('rock').name, 'rock 2');
  assert.equal(colecciones.createPlaylist('  ').name, 'Lista nueva');
});

test('añadir a una lista no repite pistas y dice cuantas repetia', () => {
  const colecciones = new Collections(almacen());
  const lista = colecciones.createPlaylist('Mix', ['a', 'b']);

  const resultado = colecciones.addToPlaylist(lista.id, ['b', 'c', 'c', 'a']);

  assert.equal(resultado.anadidas, 1);
  assert.equal(resultado.repetidas, 3);
  assert.deepEqual(colecciones.findPlaylist(lista.id).tracks, ['a', 'b', 'c']);
});

test('mover una pista fuera de rango cae al extremo en vez de romper la lista', () => {
  const colecciones = new Collections(almacen());
  const lista = colecciones.createPlaylist('Mix', ['a', 'b', 'c']);

  colecciones.movePlaylistTrack(lista.id, 0, 99);
  assert.deepEqual(colecciones.findPlaylist(lista.id).tracks, ['b', 'c', 'a']);

  // Un origen que no existe no cambia el orden.
  colecciones.movePlaylistTrack(lista.id, 99, 0);
  assert.deepEqual(colecciones.findPlaylist(lista.id).tracks, ['b', 'c', 'a']);
});

test('un indice que no es un numero no borra ni mueve la primera pista', () => {
  const colecciones = new Collections(almacen());
  const lista = colecciones.createPlaylist('Mix', ['a', 'b', 'c']);

  // splice(NaN, 1) y splice(NaN, 0, pieza) actuaban sobre la posicion 0.
  assert.equal(colecciones.removeFromPlaylist(lista.id, undefined), null);
  assert.deepEqual(colecciones.findPlaylist(lista.id).tracks, ['a', 'b', 'c']);

  colecciones.movePlaylistTrack(lista.id, undefined, 2);
  assert.deepEqual(colecciones.findPlaylist(lista.id).tracks, ['a', 'b', 'c']);

  colecciones.movePlaylistTrack(lista.id, 1, undefined);
  assert.deepEqual(colecciones.findPlaylist(lista.id).tracks, ['a', 'b', 'c']);
});

test('un limite de recientes que no es un numero usa el valor por defecto', () => {
  const colecciones = new Collections(almacen());
  colecciones.played('a', 1000);
  colecciones.played('b', 2000);

  assert.deepEqual(colecciones.recentIds('muchas'), ['b', 'a']);
  assert.deepEqual(colecciones.recentIds(Number.NaN), ['b', 'a']);
});

test('una lista nueva de cero no inventa pistas repetidas', () => {
  const colecciones = new Collections(almacen());
  const lista = colecciones.createPlaylist('Mix', ['a', 'a', 'b']);

  assert.deepEqual(colecciones.findPlaylist(lista.id).tracks, ['a', 'b']);
});
