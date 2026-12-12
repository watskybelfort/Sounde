'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');

/**
 * Lectura y escritura de listas m3u / m3u8.
 *
 * El formato es un archivo de texto con una ruta por linea y, opcionalmente,
 * lineas #EXTINF con duracion y titulo. Es el unico formato que entienden
 * todos los reproductores, asi que es la puerta de entrada y salida natural
 * de las listas.
 */

/**
 * Las rutas se escriben relativas al archivo de la lista siempre que se
 * pueda. Con rutas absolutas, mover la carpeta de musica o llevarse la lista
 * a otro equipo la deja apuntando a la nada.
 */
function serializar(pistas, destino) {
  if (!Array.isArray(pistas)) throw new Error('La lista de pistas no es valida.');
  if (typeof destino !== 'string' || !destino.trim()) throw new Error('Falta la ruta donde guardar la lista.');

  const dir = path.dirname(destino);
  const lineas = ['#EXTM3U'];

  for (const t of pistas) {
    // Sin ruta, path.relative revienta con un TypeError del propio Node que no
    // dice nada util. Mejor rechazarlo aqui con algo que se pueda entender.
    if (!t || typeof t.path !== 'string' || !t.path.trim()) {
      throw new Error('Hay una pista sin ruta de archivo en la lista.');
    }
    const segundos = Math.round(t.duration || 0);
    lineas.push(`#EXTINF:${segundos},${t.artist} - ${t.title}`);
    lineas.push(rutaRelativa(dir, t.path));
  }

  // Terminar en salto de linea: algunos lectores se comen la ultima entrada
  // si el archivo acaba sin el.
  return `${lineas.join('\r\n')}\r\n`;
}

function rutaRelativa(dir, absoluta) {
  const rel = path.relative(dir, absoluta);
  // Un `..` al principio es lo normal y correcto: la lista casi nunca esta
  // dentro de la carpeta de musica. Lo unico que hay que descartar es que
  // esten en unidades distintas, y ahi path.relative ya devuelve una ruta
  // absoluta porque no existe camino relativo entre C: y D:.
  if (!rel || path.isAbsolute(rel)) return absoluta;
  // Barras normales aunque estemos en Windows: es lo que espera el formato y
  // lo que sabe leer cualquier otro reproductor.
  return rel.split(path.sep).join('/');
}

async function escribir(destino, pistas) {
  await fsp.writeFile(destino, serializar(pistas, destino), 'utf8');
  return { archivo: destino, pistas: pistas.length };
}

/**
 * Devuelve las rutas absolutas que contiene la lista, en su orden.
 * Se ignoran comentarios y URLs remotas: esto es un reproductor local.
 */
async function leer(origen) {
  if (typeof origen !== 'string' || !origen.trim()) {
    throw new Error('Falta la ruta de la lista que hay que leer.');
  }

  let bytes;
  try {
    bytes = await fsp.readFile(origen);
  } catch (err) {
    // Los errores del sistema llegan en ingles y con el codigo delante
    // ("ENOENT: no such file or directory, open ..."). En el dialogo de
    // importar eso es lo unico que veria el usuario, asi que se traducen los
    // casos reales: archivo borrado o movido, carpeta elegida por error y
    // falta de permisos.
    throw new Error(motivoDeLectura(err));
  }
  const bruto = decodificar(bytes);
  const dir = path.dirname(origen);
  const salida = [];

  // Se aceptan los tres finales de linea. Un archivo guardado en un Mac
  // antiguo usa solo \r; dejarlo entero como una unica linea convierte la
  // lista en una ruta imposible de encontrar.
  for (const linea of bruto.split(/\r\n|\r|\n/)) {
    const texto = linea.trim();
    if (!texto || texto.startsWith('#')) continue;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(texto)) continue;
    salida.push(path.resolve(dir, texto.split('/').join(path.sep)));
  }

  return salida;
}

/**
 * Convierte los bytes del archivo en texto.
 *
 * Leerlos siempre como UTF-8 deja fuera dos archivos reales: los que el Bloc
 * de notas guarda como UTF-16 al elegir "Unicode", que se convierten en rutas
 * llenas de caracteres nulos, y los antiguos de la pagina de codigos de
 * Windows, donde los acentos se vuelven U+FFFD. En los dos casos la
 * importacion acababa con una lista vacia sin decir por que.
 */
function decodificar(bytes) {
  // BOM de UTF-16: FF FE es little endian y FE FF big endian.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return sinBom(bytes.subarray(2).toString('utf16le'));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff && bytes.length % 2 === 0) {
    return sinBom(Buffer.from(bytes.subarray(2)).swap16().toString('utf16le'));
  }

  const utf8 = bytes.toString('utf8');
  // U+FFFD es lo que deja un byte que no era UTF-8 valido. Se relee como
  // latin1, que acierta los acentos del espanol y no empeora el resto; es la
  // misma regla que usa el lector de letras .lrc.
  if (utf8.includes('\uFFFD') && !utf8.includes('\0')) {
    return sinBom(bytes.toString('latin1'));
  }

  // Un caracter nulo no aparece en una lista de texto. Si esta aqui, el
  // archivo es binario o es UTF-16 sin BOM: mejor decirlo que importar una
  // lista vacia y dejar al usuario adivinando.
  if (utf8.includes('\0')) {
    throw new Error(
      'El archivo no parece una lista de texto. '
      + 'Guardalo de nuevo como UTF-8 o UTF-16 desde el editor.',
    );
  }

  return sinBom(utf8);
}

const sinBom = (texto) => texto.replace(/^\uFEFF/, '');

/**
 * Traduce los fallos de lectura que de verdad se ven al importar.
 *
 * El resto conserva el mensaje original: ocultar informacion desconocida
 * seria peor que mostrarla en ingles.
 */
function motivoDeLectura(err) {
  const codigo = err?.code;
  if (codigo === 'ENOENT') return 'El archivo de la lista ya no existe.';
  if (codigo === 'EACCES' || codigo === 'EPERM') return 'No hay permiso para leer ese archivo.';
  if (codigo === 'EISDIR') return 'Esa ruta es una carpeta, no un archivo de lista.';
  if (codigo === 'ENOTDIR') return 'La ruta de la lista no es valida.';
  return `No se pudo leer la lista: ${(err?.message || 'error desconocido').replace(/[.!?]+$/, '')}.`;
}

module.exports = { serializar, escribir, leer };
