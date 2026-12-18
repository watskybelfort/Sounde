import test from 'node:test';
import assert from 'node:assert/strict';

import { pedirTexto } from '../src/renderer/js/dialogo.js';

/** Nodo de mentira: solo lo que usan dom.js y los dialogos. */
function crearNodo(tag) {
  const nodo = {
    tag,
    className: '',
    dataset: {},
    textContent: '',
    value: '',
    hidden: false,
    atributos: {},
    oyentes: {},
    hijos: [],
    padre: null,
    setAttribute(k, v) {
      this.atributos[k] = v;
      if (k === 'value') this.value = v;
      if (k === 'hidden') this.hidden = true;
    },
    addEventListener(tipo, fn) {
      (this.oyentes[tipo] ??= []).push(fn);
    },
    disparar(tipo, evento = {}) {
      for (const fn of this.oyentes[tipo] ?? []) {
        fn({
          target: this,
          preventDefault() {},
          stopPropagation() {},
          ...evento,
        });
      }
    },
    append(...nuevos) {
      for (const n of nuevos) {
        this.hijos.push(n);
        n.padre = this;
      }
    },
    remove() {
      if (this.padre) this.padre.hijos = this.padre.hijos.filter((h) => h !== this);
    },
    focus() {},
    select() {},
  };
  return nodo;
}

function documentoFalso() {
  const creados = [];
  const body = crearNodo('body');
  const doc = {
    body,
    createElement(tag) {
      const n = crearNodo(tag);
      creados.push(n);
      return n;
    },
    addEventListener() {},
    removeEventListener() {},
  };
  return { doc, creados, body };
}

test('un nombre vacio no cierra el dialogo y explica que falta', async () => {
  const { doc, creados, body } = documentoFalso();
  globalThis.document = doc;

  const promesa = pedirTexto({ titulo: 'Nueva lista', etiqueta: 'Nombre', valor: 'Lista nueva' });
  const campo = creados.find((n) => n.tag === 'input');
  const aceptar = creados.filter((n) => n.tag === 'button').at(-1);

  campo.value = '   ';
  aceptar.disparar('click');

  const error = creados.find((n) => n.className === 'dialogo__error');
  assert.equal(error.hidden, false);
  assert.match(error.textContent, /Escribe un nombre/);
  assert.equal(body.hijos.length, 1, 'el dialogo sigue abierto');

  campo.value = 'Mi lista';
  aceptar.disparar('click');

  assert.equal(await promesa, 'Mi lista');
  assert.equal(body.hijos.length, 0);
});
