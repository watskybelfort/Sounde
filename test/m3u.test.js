'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const m3u = require('../src/main/m3u');

async function carpeta(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sounde-m3u-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('serializar escribe cabecera, EXTINF con segundos redondeados y ruta relativa', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'listas', 'rock.m3u');
  const texto = m3u.serializar(
    [{ artist: 'Ana', title: 'Tema', duration: 182.6, path: path.join(dir, 'musica', 'a.mp3') }],
    destino,
  );

  const lineas = texto.split('\r\n');
  assert.equal(lineas[0], '#EXTM3U');
  assert.equal(lineas[1], '#EXTINF:183,Ana - Tema');
  assert.equal(lineas[2], '../musica/a.mp3');
  // Sin salto final, algunos lectores se comen la ultima entrada.
  assert.equal(texto.endsWith('\r\n'), true);
});

test('escribir y leer una lista devuelve las mismas rutas absolutas', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'lista.m3u');
  const pistas = [
    { artist: 'Ana', title: 'Uno', duration: 10, path: path.join(dir, 'musica', 'uno.mp3') },
    { artist: 'Beto', title: 'Dos', duration: 20, path: path.join(dir, 'musica', 'dos.flac') },
  ];

  await m3u.escribir(destino, pistas);

  assert.deepEqual(await m3u.leer(destino), pistas.map((p) => p.path));
});

test('leer se salta el BOM, los comentarios y las direcciones remotas', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'lista.m3u8');
  await fs.writeFile(
    destino,
    '\ufeff#EXTM3U\r\n#EXTINF:10,Ana - Tema\r\nsub/a.mp3\r\nhttps://example.com/x.mp3\r\n#nota\r\n\r\n',
    'utf8',
  );

  assert.deepEqual(await m3u.leer(destino), [path.resolve(dir, 'sub', 'a.mp3')]);
});

test('una ruta absoluta dentro de la lista se respeta tal cual', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'lista.m3u');
  const absoluta = path.join(dir, 'otro-sitio', 'b.mp3');
  await fs.writeFile(destino, `${absoluta}\r\n`, 'utf8');

  assert.deepEqual(await m3u.leer(destino), [absoluta]);
});
