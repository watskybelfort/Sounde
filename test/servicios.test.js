'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const Module = require('node:module');

// servicios/index.js arrastra protocols.js, que pide `electron` al cargarse.
// En `node --test` no hay Electron: se sustituye por lo minimo que necesita.
const cargarOriginal = Module._load;
Module._load = function (peticion, padre, esPrincipal) {
  if (peticion === 'electron') return { protocol: {}, app: { getPath: () => os.tmpdir() } };
  return cargarOriginal.call(this, peticion, padre, esPrincipal);
};

let servicios;
try {
  servicios = require('../src/main/servicios');
} finally {
  Module._load = cargarOriginal;
}

/** Servicio de mentira: solo guarda lo que se le pide y cuenta lo que limpia. */
function registrarFalso(id, clientIdInicial = 'ID-que-funciona') {
  const estado = {
    clientId: clientIdInicial,
    desconectados: 0,
    limpiados: 0,
    guardados: [],
  };
  const cred = {
    getClientId: () => estado.clientId,
    setClientId: (valor) => { estado.guardados.push(valor); estado.clientId = valor; },
    getClientSecret: () => '',
    hayCuenta: () => false,
    getPerfil: () => null,
    desconectar: () => { estado.desconectados++; },
  };
  const catalogo = {
    resumen: () => ({}),
    limpiar: () => { estado.limpiados++; },
  };
  const auth = { conectar: async () => {} };
  const servicio = servicios.registrar({ id, nombre: 'Demo', auth, catalogo, cred });
  return { servicio, estado };
}

test('un Client ID con espacios no se guarda ni cierra la sesion que funcionaba', () => {
  const { servicio, estado } = registrarFalso('demo-invalido');

  const res = servicio.setClientId('ID con espacios');

  assert.match(res.error, /espacios/);
  assert.equal(estado.clientId, 'ID-que-funciona');
  assert.deepEqual(estado.guardados, []);
  assert.equal(estado.desconectados, 0);
  assert.equal(estado.limpiados, 0);
});

test('un Client ID valido se guarda sin espacios y cambia la sesion anterior', () => {
  const { servicio, estado } = registrarFalso('demo-valido');

  const res = servicio.setClientId('  ID-nuevo  ');

  assert.equal(res.error, undefined);
  assert.equal(estado.clientId, 'ID-nuevo');
  assert.deepEqual(estado.guardados, ['ID-nuevo']);
  assert.equal(estado.desconectados, 1);
  assert.equal(estado.limpiados, 1);
});
