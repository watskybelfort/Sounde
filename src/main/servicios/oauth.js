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

module.exports = { mensajeDeToken, mensajeDeRetorno };
