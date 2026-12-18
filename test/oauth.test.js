'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { mensajeDeToken, mensajeDeRetorno, motivoClientIdInvalido } = require('../src/main/servicios/oauth');

test('los codigos OAuth habituales se explican en espanol', () => {
  const invalido = mensajeDeToken(
    { error: 'invalid_client', error_description: 'Invalid client' },
    'Spotify',
    401,
  );
  assert.match(invalido, /no reconoce ese Client ID/);
  assert.doesNotMatch(invalido, /Invalid client/);

  assert.match(
    mensajeDeToken({ error: 'redirect_uri_mismatch' }, 'Google', 400),
    /URI de retorno/,
  );
  assert.match(mensajeDeToken({ error: 'invalid_grant' }, 'Google', 400), /caducado/);
  assert.match(mensajeDeToken({ error: 'invalid_scope' }, 'Spotify', 400), /permisos/);
  assert.match(mensajeDeToken({ error: 'unauthorized_client' }, 'Spotify', 400), /no tiene permitido/);
  assert.match(mensajeDeToken({ error: 'access_denied' }, 'Spotify', 400), /cancelado/);
});

test('un error OAuth desconocido conserva el detalle original del proveedor', () => {
  assert.equal(
    mensajeDeToken({ error: 'raro', error_description: 'Algo raro paso' }, 'Spotify', 400),
    'Algo raro paso',
  );
  assert.equal(mensajeDeToken({ error: 'raro' }, 'Google', 500), 'raro');
  assert.equal(mensajeDeToken({}, 'Spotify', 502), 'Spotify devolvio 502');
});

test('los errores que llegan en la URL de retorno tambien se traducen', () => {
  assert.equal(mensajeDeRetorno('access_denied', 'Spotify'), 'Has cancelado la conexion.');
  assert.match(mensajeDeRetorno('invalid_scope', 'Google'), /permisos/);
  assert.match(mensajeDeRetorno('invalid_request', 'Spotify'), /rechazado la peticion/);
  assert.match(mensajeDeRetorno('server_error', 'Google'), /no ha podido responder/);
  assert.equal(mensajeDeRetorno('otro_codigo', 'Spotify'), 'otro_codigo');
});

test('un Client ID mal pegado se detecta antes de guardarlo', () => {
  // Vacio es valido: borrar el campo es la forma de quitar la aplicacion.
  assert.equal(motivoClientIdInvalido(''), '');
  assert.equal(motivoClientIdInvalido('   '), '');
  assert.equal(motivoClientIdInvalido('123-abc.apps.googleusercontent.com'), '');
  assert.equal(motivoClientIdInvalido('  d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6  '), '');

  assert.match(motivoClientIdInvalido('Client ID: abc123'), /espacios/);
  assert.match(motivoClientIdInvalido('"abc123.apps.googleusercontent.com"'), /comillas/);
  assert.match(motivoClientIdInvalido('https://console.cloud.google.com/apis/credentials'), /direccion web/);
});
