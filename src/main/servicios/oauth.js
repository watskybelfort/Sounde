'use strict';

/**
 * Traduce los errores de OAuth que se ven al conectar una cuenta.
 *
 * Los proveedores contestan en ingles y con codigos ("invalid_client",
 * "The OAuth client was not found."). En el panel de Ajustes eso se lee como
 * un fallo de Sounde y no como lo que es: casi siempre el Client ID esta mal
 * copiado. Los codigos conocidos se explican en espanol; lo que no se
 * reconoce conserva el detalle original para no ocultar informacion.
 */
function mensajeDeToken(datos, proveedor, status) {
  const bruto = String(datos?.error ?? '').trim();
  const codigo = bruto.toLowerCase();
  const detalle = String(datos?.error_description ?? '').trim();

  if (codigo === 'invalid_client') {
    return `${proveedor} no reconoce ese Client ID. Revisa que lo hayas copiado entero.`;
  }
  if (codigo === 'redirect_uri_mismatch') {
    return `La URI de retorno no coincide con la que tienes registrada en ${proveedor}.`;
  }
  if (codigo === 'unauthorized_client') {
    return `La aplicacion de ${proveedor} no tiene permitido este tipo de acceso.`;
  }
  if (codigo === 'invalid_grant') {
    return 'El codigo de autorizacion ha caducado o ya se habia usado. Vuelve a intentarlo.';
  }
  if (codigo === 'invalid_scope') {
    return `${proveedor} no ha aceptado los permisos que pide Sounde.`;
  }
  if (codigo === 'access_denied') {
    return 'Has cancelado la conexion.';
  }
  return detalle || bruto || `${proveedor} devolvio ${status}`;
}

/** Lo mismo para el `error` que el navegador devuelve en la URL de retorno. */
function mensajeDeRetorno(error, proveedor) {
  const bruto = String(error ?? '').trim();
  const codigo = bruto.toLowerCase();

  if (codigo === 'access_denied') return 'Has cancelado la conexion.';
  if (codigo === 'invalid_scope') return `${proveedor} no ha aceptado los permisos que pide Sounde.`;
  if (codigo === 'invalid_request') return `${proveedor} ha rechazado la peticion de autorizacion.`;
  if (codigo === 'server_error' || codigo === 'temporarily_unavailable') {
    return `${proveedor} no ha podido responder ahora mismo. Vuelve a intentarlo.`;
  }
  return bruto;
}

/**
 * La pestana que ve el usuario al volver del navegador.
 *
 * Antes estaba copiada en los dos auth.js; cualquier cambio en el texto o en
 * el escapado habia que hacerlo dos veces.
 */
function paginaDeRetorno(fallo) {
  const titulo = fallo ? 'No se pudo conectar' : 'Cuenta conectada';
  const texto = fallo
    ? escapar(fallo)
    : 'Ya puedes cerrar esta pestaña y volver a Sounde.';
  return `<!doctype html><html lang="es"><meta charset="utf-8">
<title>Sounde</title>
<style>
  body { margin:0; display:grid; place-items:center; min-height:100vh;
         background:#0E1116; color:#E8EAF0;
         font:16px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif; }
  main { text-align:center; padding:2rem; }
  h1 { font-size:1.5rem; font-weight:600; margin:0 0 .5rem; }
  p { margin:0; color:#9AA3B2; }
</style>
<main><h1>${titulo}</h1><p>${texto}</p></main>`;
}

const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
));

/**
 * Revisa un Client ID pegado en Ajustes antes de guardarlo.
 *
 * Devuelve '' si se puede guardar (vacio incluido: borrar el campo es una
 * accion valida) o el motivo por el que no. Sin esta comprobacion, pegar
 * `"mi-id.apps.googleusercontent.com"` con las comillas del panel o la
 * direccion de la pagina entera se guardaba tal cual, se cerraba la sesion
 * anterior y el fallo solo aparecia al conectar, con un mensaje que hablaba
 * de un Client ID que el usuario creia haber copiado bien.
 */
function motivoClientIdInvalido(valor) {
  const texto = String(valor ?? '').trim();
  if (!texto) return '';
  if (/\s/.test(texto)) {
    return 'El Client ID no puede tener espacios. Copialo entero, sin texto ni comillas alrededor.';
  }
  if (/["'<>]/.test(texto)) {
    return 'Quita las comillas o los signos de alrededor: pega solo el Client ID.';
  }
  if (texto.includes('://')) {
    return 'Pega solo el Client ID, no la direccion web del panel.';
  }
  return '';
}

module.exports = { mensajeDeToken, mensajeDeRetorno, paginaDeRetorno, motivoClientIdInvalido };
