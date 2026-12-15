import test from 'node:test';
import assert from 'node:assert/strict';

import { crearTemporizador, formatoCuenta } from '../src/renderer/js/temporizador.js';

/** Motor de mentira: solo lo que toca el temporizador. */
function motor() {
  const oyentes = new Map();
  const player = {
    apagados: [],
    cancelados: 0,
    apagar(segundos) {
      player.apagados.push(segundos);
      return Promise.resolve();
    },
    cancelarApagado() {
      player.cancelados++;
    },
  };
  const queue = {
    on(evento, fn) {
      if (!oyentes.has(evento)) oyentes.set(evento, new Set());
      oyentes.get(evento).add(fn);
      return () => oyentes.get(evento).delete(fn);
    },
    emitir(evento, datos) {
      for (const fn of oyentes.get(evento) ?? []) fn(datos);
    },
  };
  return { player, queue };
}

test('la cuenta atras se escribe en minutos, y en horas cuando toca', () => {
  assert.equal(formatoCuenta(0), '0:00');
  assert.equal(formatoCuenta(42_000), '0:42');
  assert.equal(formatoCuenta(59_500), '1:00'); // redondea hacia arriba
  assert.equal(formatoCuenta(3_600_000), '1:00:00');
  assert.equal(formatoCuenta(3_661_000), '1:01:01');
  assert.equal(formatoCuenta(-5000), '0:00');
});

test('cancelar durante el fundido devuelve el volumen y no deja oyentes', async () => {
  const { player, queue } = motor();
  const temporizador = crearTemporizador({ player, queue });

  assert.equal(temporizador.cancelar(), false); // ya estaba apagado
  assert.equal(player.cancelados, 0);

  temporizador.alTerminarLaPista();
  assert.equal(temporizador.activo, true);
  assert.equal(temporizador.modo, 'pista');

  const antes = player.cancelados;
  assert.equal(temporizador.cancelar(), true);
  assert.equal(player.cancelados, antes + 1);
  assert.equal(temporizador.activo, false);

  // Ya no hay oyente: entrar en otra pista no apaga nada.
  queue.emitir('track', {});
  assert.deepEqual(player.apagados, []);
});

test('con "al terminar la pista" apaga cuando entra la siguiente, con fundido', async () => {
  const { player, queue } = motor();
  const temporizador = crearTemporizador({ player, queue });

  temporizador.alTerminarLaPista();
  assert.deepEqual(player.apagados, []); // todavia suena la que estaba

  // Se engancha a la cola, no al 'ended' del reproductor: con fundido
  // cruzado el siguiente tema ya ha empezado cuando termina el anterior.
  queue.emitir('track', {});
  await Promise.resolve();

  assert.deepEqual(player.apagados, [8]);
  assert.equal(temporizador.modo, 'off');
});

test('con "al terminar la pista", si la cola acaba sin siguiente, el temporizador se apaga', () => {
  const { player, queue } = motor();
  const temporizador = crearTemporizador({ player, queue });
  const avisos = [];
  temporizador.on('cambio', (datos) => avisos.push(datos));

  temporizador.alTerminarLaPista();
  queue.emitir('end', { reason: 'fin-de-cola' });

  // No hay otra pista que vaya a sonar: la cola ya se ha cerrado y el
  // temporizador no debe quedarse puesto esperando una que no va a llegar.
  assert.equal(temporizador.modo, 'off');
  assert.equal(temporizador.activo, false);
  assert.equal(avisos.at(-1).activo, false);
  assert.deepEqual(player.apagados, []);

  // Y ya no reacciona a una pista posterior.
  queue.emitir('track', {});
  assert.deepEqual(player.apagados, []);
});

test('por minutos apaga al vencer y va avisando de lo que queda', async (t) => {
  const { player, queue } = motor();
  const temporizador = crearTemporizador({ player, queue });
  const avisos = [];
  temporizador.on('cambio', (datos) => avisos.push(datos));

  let ahora = 1_000_000;
  const relojReal = Date.now;
  Date.now = () => ahora;
  t.after(() => {
    Date.now = relojReal;
  });
  t.mock.timers.enable({ apis: ['setInterval'] });

  temporizador.porMinutos(1);
  assert.equal(temporizador.modo, 'minutos');
  assert.equal(temporizador.restanteMs, 60_000);
  assert.equal(avisos.at(-1).activo, true);

  ahora += 59_000;
  t.mock.timers.tick(1000);
  assert.equal(temporizador.activo, true);
  assert.equal(temporizador.restanteMs, 1000);

  ahora += 1000;
  t.mock.timers.tick(1000);
  await Promise.resolve();

  assert.equal(temporizador.modo, 'off');
  assert.deepEqual(player.apagados, [8]);
  assert.equal(avisos.at(-1).activo, false);
});
