import test from 'node:test';
import assert from 'node:assert/strict';

import { Queue } from '../src/renderer/js/queue.js';

/** Reproductor de mentira: solo los avisos y lo que la cola le pide. */
function reproductor({ crossfade = 0 } = {}) {
  const oyentes = new Map();
  const p = {
    crossfade,
    currentTime: 0,
    pausas: 0,
    puestas: [],
    on(evento, fn) {
      if (!oyentes.has(evento)) oyentes.set(evento, []);
      oyentes.get(evento).push(fn);
    },
    emitir(evento, datos = {}) {
      for (const fn of oyentes.get(evento) ?? []) fn(datos);
    },
    playTrack(track) {
      p.puestas.push(track.id);
      return Promise.resolve(true);
    },
    preload() {},
    pause() { p.pausas++; },
    stop() {},
    seek() {},
  };
  return p;
}

const pista = (id) => ({ id, url: `sounde-file://local/${id}`, title: id });

function montar(opciones) {
  const player = reproductor(opciones);
  const queue = new Queue(player);
  const fines = [];
  queue.on('end', (d) => fines.push(d));
  return { player, queue, fines };
}

test('el ultimo tema de la cola no se corta al llegar el punto de fundido', async () => {
  const { player, queue, fines } = montar({ crossfade: 4 });
  await queue.setContext([pista('unica')], { startIndex: 0 });

  // El fundido avisa cuatro segundos antes del final: ahi no hay nada a lo
  // que entrar, asi que la cancion tiene que seguir sonando.
  player.emitir('fadepoint');
  assert.equal(player.pausas, 0);
  assert.equal(fines.length, 0);
  assert.equal(queue.current.id, 'unica');

  // Solo el final de verdad cierra la cola.
  player.emitir('ended');
  assert.equal(player.pausas, 1);
  assert.deepEqual(fines, [{ reason: 'fin-de-cola' }]);
});

test('con un tema detras, el punto de fundido sigue avanzando la cola', async () => {
  const { player, queue } = montar({ crossfade: 4 });
  await queue.setContext([pista('uno'), pista('dos')], { startIndex: 0 });

  player.emitir('fadepoint');
  assert.equal(queue.current.id, 'dos');
  assert.equal(player.pausas, 0);
  assert.deepEqual(player.puestas, ['uno', 'dos']);
});

test('en la ultima pista, repetir todo vuelve a la primera con fundido', async () => {
  const { player, queue, fines } = montar({ crossfade: 4 });
  await queue.setContext([pista('uno'), pista('dos')], { startIndex: 1 });
  queue.setRepeat('all');

  player.emitir('fadepoint');
  assert.equal(queue.current.id, 'uno');
  assert.equal(player.pausas, 0);
  assert.equal(fines.length, 0);
  assert.deepEqual(player.puestas, ['dos', 'uno']);
});

test('con repetir una, el fundido repite la misma pista sin cerrar la cola', async () => {
  const { player, queue, fines } = montar({ crossfade: 4 });
  await queue.setContext([pista('unica')], { startIndex: 0 });
  queue.setRepeat('one');

  player.emitir('fadepoint');
  assert.equal(queue.current.id, 'unica');
  assert.equal(player.pausas, 0);
  assert.equal(fines.length, 0);
  assert.deepEqual(player.puestas, ['unica', 'unica']);
});

test('un indice invalido no borra ni mueve la primera pista ni cambia la que suena', async () => {
  const { player, queue } = montar();
  await queue.setContext([pista('uno'), pista('dos'), pista('tres')], { startIndex: 1 });

  // splice(NaN, 1) y splice(NaN, 0, pieza) actuaban sobre la posicion 0.
  assert.equal(queue.removeAt(Number.NaN), false);
  assert.equal(queue.removeAt(undefined), false);
  assert.deepEqual(queue.items.map((t) => t.id), ['uno', 'dos', 'tres']);

  assert.equal(queue.move(Number.NaN, 0), false);
  assert.equal(queue.move(0, undefined), false);
  assert.deepEqual(queue.items.map((t) => t.id), ['uno', 'dos', 'tres']);

  assert.equal(await queue.playAt(Number.NaN), false);
  assert.equal(queue.current.id, 'dos');
  assert.deepEqual(player.puestas, ['dos']);
});

test('las apariciones repetidas de la misma instancia se distinguen al quitar y mover', async () => {
  const { queue } = montar();
  const a = pista('a');
  const b = pista('b');
  const c = pista('c');
  await queue.setContext([a, b, a, c], { startIndex: 0 });

  // Quitar la segunda 'a' no debe borrar la primera del orden original.
  queue.removeAt(2);
  assert.deepEqual(queue.items.map((t) => t.id), ['a', 'b', 'c']);
  assert.deepEqual(queue.original.map((t) => t.id), ['a', 'b', 'c']);

  // Sonando la segunda 'a', mover otra fila no puede cambiar el indice a la
  // primera 'a' (mismo objeto track, entrada distinta).
  await queue.setContext([a, b, a, c], { startIndex: 2 });
  queue.move(1, 0);
  assert.deepEqual(queue.items.map((t) => t.id), ['b', 'a', 'a', 'c']);
  assert.equal(queue.index, 2);
  assert.equal(queue.current, a);
});

test('con la misma pista repetida, addNext y setShuffle respetan la ocurrencia actual', async () => {
  const { queue } = montar();
  const a = pista('a');
  const b = pista('b');
  const c = pista('c');
  await queue.setContext([a, a, c], { startIndex: 1 });

  queue.addNext([b]);
  assert.deepEqual(queue.items.map((t) => t.id), ['a', 'a', 'b', 'c']);
  assert.deepEqual(queue.original.map((t) => t.id), ['a', 'a', 'b', 'c']);
  assert.equal(queue.index, 1);

  queue.setShuffle(true);
  queue.setShuffle(false);
  assert.deepEqual(queue.items.map((t) => t.id), ['a', 'a', 'b', 'c']);
  assert.equal(queue.index, 1);
  assert.equal(queue.current, a);
});
