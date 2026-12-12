import test from 'node:test';
import assert from 'node:assert/strict';

import { initAtajos } from '../src/renderer/js/atajos.js';

/** Documento de mentira: solo lo que mira initAtajos. */
function documento() {
  const teclas = [];
  return {
    activeElement: null,
    addEventListener(tipo, fn) {
      if (tipo === 'keydown') teclas.push(fn);
    },
    querySelector() {
      return null;
    },
    get manejador() {
      return teclas[teclas.length - 1];
    },
  };
}

function tecla(extra = {}) {
  return {
    key: 'ArrowDown',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    ...extra,
  };
}

test('una flecha que ya consumio la lista no cambia ademas el volumen', () => {
  const doc = documento();
  globalThis.document = doc;

  let veces = 0;
  initAtajos([{ id: 'volumen', tecla: { key: 'ArrowDown' }, ejecutar: () => veces++ }]);

  // Tecla libre: el atajo global responde.
  doc.manejador(tecla());
  assert.equal(veces, 1);

  // La misma tecla, pero la lista de canciones ya la ha usado para moverse.
  doc.manejador(tecla({ defaultPrevented: true }));
  assert.equal(veces, 1);
});
