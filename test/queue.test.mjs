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
