'use strict';

/**
 * Lector de etiquetas compartido.
 *
 * music-metadata v11 es solo ESM y el proceso principal es CommonJS, asi que
 * entra por import() dinamico. Se cachea porque la primera carga cuesta, y se
 * cachea aqui — y no una vez por modulo, como estaba — para que la biblioteca
 * y las letras no carguen cada una su copia ni repitan el mismo codigo.
 */

let _parseFile = null;

async function getParseFile() {
  if (!_parseFile) {
    const mod = await import('music-metadata');
    _parseFile = mod.parseFile;
  }
  return _parseFile;
}

module.exports = { getParseFile };
