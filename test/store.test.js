'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { JsonStore } = require('../src/main/store');

async function archivo(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sounde-store-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return path.join(dir, 'ajustes.json');
}

test('un archivo que no existe arranca con los valores por defecto', async (t) => {
  const store = new JsonStore(await archivo(t), { volume: 0.8, view: 'canciones' });

  assert.equal(store.get('volume'), 0.8);
  assert.equal(store.get('view'), 'canciones');
});

test('un BOM al principio no impide leer el archivo', async (t) => {
  const destino = await archivo(t);
  await fs.writeFile(destino, '\ufeff{"volume": 0.3}', 'utf8');

  const store = new JsonStore(destino, { volume: 0.8, view: 'canciones' });

  assert.equal(store.get('volume'), 0.3);
  // Lo que no venia en el archivo sigue en su valor por defecto.
  assert.equal(store.get('view'), 'canciones');
});

test('un JSON roto no tumba el arranque: se vuelve a los valores por defecto', async (t) => {
  const destino = await archivo(t);
  await fs.writeFile(destino, '{"volume": 0.3', 'utf8');

  const store = new JsonStore(destino, { volume: 0.8 });

  assert.equal(store.get('volume'), 0.8);
});

test('guardar escribe el archivo, no deja temporal y se puede releer', async (t) => {
  const destino = await archivo(t);
  const store = new JsonStore(destino, { volume: 0.8 });
  store.set('volume', 0.25);
  store.save();

  const guardado = JSON.parse(await fs.readFile(destino, 'utf8'));
  assert.equal(guardado.volume, 0.25);
  await assert.rejects(fs.access(`${destino}.tmp`));

  const releido = new JsonStore(destino, { volume: 0.8 });
  assert.equal(releido.get('volume'), 0.25);
});
