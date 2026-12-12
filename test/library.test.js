'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

// library.js arrastra protocols.js, que pide `electron` al cargarse. En
// `node --test` no hay Electron: se sustituye por lo minimo que protocols
// usa arriba (los esquemas solo se registran con la app ya arrancada).
const cargarOriginal = Module._load;
Module._load = function (peticion, padre, esPrincipal) {
  if (peticion === 'electron') return { protocol: {}, app: { getPath: () => os.tmpdir() } };
  return cargarOriginal.call(this, peticion, padre, esPrincipal);
};

let Library;
let idDe;
try {
  ({ Library, idDe } = require('../src/main/library'));
} finally {
  Module._load = cargarOriginal;
}

/** Almacen en memoria con la misma cara que JsonStore. */
function almacen(inicial = {}) {
  const datos = { ...inicial };
  const store = {
    datos,
    guardados: 0,
    get: (clave, porDefecto) => (datos[clave] === undefined ? porDefecto : datos[clave]),
    merge: (parche) => Object.assign(datos, parche),
    save: () => { store.guardados++; },
  };
  return store;
}

function pista(id, file) {
  return { id, path: file, mtimeMs: 1, size: 1, title: id, artist: 'Ana' };
}

async function carpeta(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sounde-library-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('dropFolder suelta solo la musica de esa carpeta y dice cuantas eran', async (t) => {
  const dir = await carpeta(t);
  const dentro = path.join(dir, 'discos');
  const fuera = path.join(dir, 'sueltas');
  const parecida = path.join(dir, 'discos2');
  await fs.mkdir(dentro, { recursive: true });
  await fs.mkdir(fuera, { recursive: true });

  const store = almacen({
    tracks: [
      pista('a', path.join(dentro, 'a.mp3')),
      pista('b', path.join(dentro, 'sub', 'b.flac')),
      pista('c', path.join(fuera, 'c.mp3')),
      // Un nombre que empieza igual no es la misma carpeta.
      pista('d', path.join(parecida, 'd.mp3')),
    ],
  });
  const library = new Library(store);

  assert.equal(library.dropFolder(dentro), 2);
  assert.equal(library.get('a'), null);
  assert.equal(library.get('b'), null);
  assert.equal(library.get('c')?.id, 'c');
  assert.equal(library.get('d')?.id, 'd');
  assert.equal(library.size(), 2);

  // Lo quitado se guarda, o al reiniciar volveria a aparecer.
  assert.equal(store.guardados, 1);
  assert.deepEqual(store.datos.tracks.map((p) => p.id).sort(), ['c', 'd']);

  // Una carpeta sin musica no reescribe el archivo para nada.
  assert.equal(library.dropFolder(path.join(dir, 'vacia')), 0);
  assert.equal(store.guardados, 1);
});

test('dropFolder sin carpeta no toca la biblioteca', () => {
  const store = almacen({ tracks: [pista('a', path.join(os.tmpdir(), 'musica', 'a.mp3'))] });
  const library = new Library(store);

  assert.equal(library.dropFolder(''), 0);
  assert.equal(library.dropFolder(null), 0);
  assert.equal(library.dropFolder(undefined), 0);
  assert.equal(library.size(), 1);
  assert.equal(store.guardados, 0);
});

test('escanear con carpetas que no son una lista de rutas no toca nada', async () => {
  const store = almacen({ tracks: [pista('a', path.join(os.tmpdir(), 'musica', 'a.mp3'))] });
  const library = new Library(store);

  // settings.json se edita a mano: una cadena donde iba una lista se
  // recorria caracter a caracter y el escaneo acababa sin hacer nada.
  assert.deepEqual(await library.scan('C:\\Musica'), { ok: false, reason: 'carpetas-invalidas' });
  assert.deepEqual(await library.scan([42]), { ok: false, reason: 'carpetas-invalidas' });
  assert.deepEqual(await library.scan(['  ']), { ok: false, reason: 'carpetas-invalidas' });
  assert.equal(library.size(), 1);
  assert.equal(store.guardados, 0);
});

test('escanear no borra las pistas que viven fuera de las carpetas vigiladas', async (t) => {
  const dir = await carpeta(t);
  const vigilada = path.join(dir, 'vigilada');
  const fuera = path.join(dir, 'fuera');
  await fs.mkdir(vigilada, { recursive: true });
  await fs.mkdir(fuera, { recursive: true });

  const dentro = path.join(vigilada, 'dentro.mp3');
  const suelta = path.join(fuera, 'suelta.mp3');
  const fantasma = path.join(vigilada, 'borrada.mp3');
  await fs.writeFile(dentro, '');
  await fs.writeFile(suelta, '');
  const stat = await fs.stat(dentro);

  // Los ids son el hash de la ruta: es lo que hace que el escaneo reconozca
  // una pista como la misma y no la vuelva a parsear.
  const idDentro = idDe(dentro);
  const idSuelta = idDe(suelta);
  const idFantasma = idDe(fantasma);

  const store = almacen({
    tracks: [
      // Sin cambios desde el ultimo escaneo: no se vuelve a parsear.
      { ...pista(idDentro, dentro), mtimeMs: stat.mtimeMs, size: stat.size },
      // Llego por una lista m3u o por "Abrir con...": vive fuera de lo vigilado.
      pista(idSuelta, suelta),
      // Estaba en la carpeta pero ya no hay archivo: esta si debe salir.
      pista(idFantasma, fantasma),
    ],
  });
  const library = new Library(store);

  const res = await library.scan([vigilada]);

  assert.equal(res.ok, true);
  assert.equal(res.eliminados, 1);
  assert.equal(library.get(idSuelta)?.id, idSuelta);
  assert.equal(library.get(idFantasma), null);
  assert.equal(library.size(), 2);
});
