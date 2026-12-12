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

test('una lista guardada como UTF-16 (Bloc de notas) se lee bien', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'lista.m3u');
  const texto = '#EXTM3U\r\nsub/canci\u00f3n.mp3\r\n';
  // FF FE es el BOM que pone el Bloc de notas al elegir "Unicode".
  await fs.writeFile(
    destino,
    Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(texto, 'utf16le')]),
  );

  assert.deepEqual(await m3u.leer(destino), [path.resolve(dir, 'sub', 'canci\u00f3n.mp3')]);
});

test('una lista antigua de Windows con acentos no se corrompe', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'lista.m3u');
  // E9 es "é" en la pagina de codigos de Windows; leerlo como UTF-8 lo
  // convertiria en U+FFFD y la ruta no existiria.
  await fs.writeFile(destino, Buffer.from('#EXTM3U\r\ncaf\xe9.mp3\r\n', 'latin1'));

  assert.deepEqual(await m3u.leer(destino), [path.resolve(dir, 'caf\u00e9.mp3')]);
});

test('una lista con finales de linea antiguos (solo \\r) se separa bien', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'lista.m3u');
  await fs.writeFile(destino, '#EXTM3U\rsub/a.mp3\rsub/b.mp3\r', 'utf8');

  assert.deepEqual(await m3u.leer(destino), [
    path.resolve(dir, 'sub', 'a.mp3'),
    path.resolve(dir, 'sub', 'b.mp3'),
  ]);
});

test('un archivo binario se rechaza con un mensaje claro en vez de dar una lista vacia', async (t) => {
  const dir = await carpeta(t);
  const destino = path.join(dir, 'lista.m3u');
  await fs.writeFile(destino, Buffer.from([0x4d, 0x5a, 0x00, 0x00, 0x01, 0x02]));

  await assert.rejects(m3u.leer(destino), /no parece una lista de texto/);
});

test('una ruta vacia y una lista de pistas que no es un array se rechazan', async () => {
  await assert.rejects(m3u.leer(''), /Falta la ruta de la lista/);
  assert.throws(() => m3u.serializar(null, '/tmp/lista.m3u'), /no es valida/);
  assert.throws(() => m3u.serializar([], ''), /Falta la ruta/);
});

test('una lista que ya no existe y una carpeta se rechazan con un mensaje entendible', async (t) => {
  const dir = await carpeta(t);

  // Antes salia el mensaje crudo del sistema ("ENOENT: no such file or
  // directory, open ...") en el dialogo de importar.
  await assert.rejects(m3u.leer(path.join(dir, 'no-existe.m3u')), /ya no existe/);
  // Elegir una carpeta en vez del archivo daba EISDIR sin traducir.
  await assert.rejects(m3u.leer(dir), /es una carpeta/);
});

test('serializar rechaza una pista sin ruta en vez de fallar dentro de path.relative', () => {
  assert.throws(
    () => m3u.serializar([{ artist: 'Ana', title: 'Tema' }], '/tmp/lista.m3u'),
    /sin ruta de archivo/,
  );
});
