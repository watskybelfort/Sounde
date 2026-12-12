'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parsearLrc } = require('../src/main/letras');

test('las etiquetas de cabecera y las marcas de palabra no ensucian el texto', () => {
  const letra = parsearLrc(
    [
      '[ti:No me esperes]',
      '[ar:Ana]',
      '[00:12.34]<00:12.34>Hola',
      '[00:09.00]Primero',
    ].join('\r\n'),
  );

  assert.equal(letra.sincronizada, true);
  // Se ordena por tiempo aunque en el archivo vengan al reves.
  assert.deepEqual(letra.lineas, [
    { t: 9, texto: 'Primero' },
    { t: 12.34, texto: 'Hola' },
  ]);
});

test('una linea con varios tiempos cuenta como una entrada por tiempo', () => {
  const letra = parsearLrc('[00:42.10][01:58.30]No me esperes');

  assert.deepEqual(letra.lineas, [
    { t: 42.1, texto: 'No me esperes' },
    { t: 118.3, texto: 'No me esperes' },
  ]);
});

test('el offset positivo adelanta la letra y el negativo la retrasa', () => {
  assert.equal(parsearLrc('[offset:+250]\n[01:00.00]Hola').lineas[0].t, 59.75);
  assert.equal(parsearLrc('[offset:-250]\n[01:00.00]Hola').lineas[0].t, 60.25);
});

test('minutos de tres cifras y el separador con dos puntos tambien valen', () => {
  const letra = parsearLrc('[100:00:50]Larga');

  assert.equal(letra.lineas[0].t, 6000.5);
});

test('un texto sin ningun tiempo no es una letra sincronizada', () => {
  assert.equal(parsearLrc('Hola\nMundo'), null);
  assert.equal(parsearLrc('[ti:Solo etiquetas]'), null);
  assert.equal(parsearLrc('   '), null);
});

test('las lineas sueltas no se cuelan entre las que llevan tiempo', () => {
  // Mezclarlas las dejaria pegadas al principio sin poder seguirlas.
  const letra = parsearLrc('[00:10.00]Con tiempo\nsuelta sin tiempo');

  assert.deepEqual(letra.lineas, [{ t: 10, texto: 'Con tiempo' }]);
});
