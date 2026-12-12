'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { parsearLrc, buscar, olvidar } = require('../src/main/letras');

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

test('la letra se cachea por pista y olvidar() la vuelve a leer del disco', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sounde-letras-'));
  try {
    const audio = path.join(dir, 'tema.mp3');
    const lrc = path.join(dir, 'tema.lrc');
    await fsp.writeFile(audio, '');
    await fsp.writeFile(lrc, '[00:01.00]Primera version', 'utf8');

    // Id propio: el cache es del modulo y no debe chocar con otras pruebas.
    const track = { id: 'prueba-cache-letras', path: audio };

    const primera = await buscar(track);
    assert.equal(primera.lineas[0].texto, 'Primera version');

    // Cambiar el .lrc no se nota mientras siga en cache: ese es justo el
    // motivo de que haya que olvidarla al volver a escanear.
    await fsp.writeFile(lrc, '[00:01.00]Version corregida', 'utf8');
    const cacheada = await buscar(track);
    assert.equal(cacheada.lineas[0].texto, 'Primera version');

    olvidar(track.id);
    const releida = await buscar(track);
    assert.equal(releida.lineas[0].texto, 'Version corregida');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
