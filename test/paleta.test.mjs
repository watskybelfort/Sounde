import test from 'node:test';
import assert from 'node:assert/strict';

import { crearPaleta } from '../src/renderer/js/paleta.js';

const LADO = 48;

// Colores solidos para las portadas de mentira: rojo y azul dan acentos
// bien distintos, asi que se ve de un vistazo cual ha ganado.
const PIXELES = {
  'portada://roja': [255, 0, 0, 255],
  'portada://azul': [0, 0, 255, 255],
};

function pixelesDe(color) {
  const data = new Uint8ClampedArray(LADO * LADO * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = color[0];
    data[i + 1] = color[1];
    data[i + 2] = color[2];
    data[i + 3] = color[3];
  }
  return { data };
}

/**
 * Entorno minimo para crearPaleta en Node: raiz, estilos, lienzo e imagenes
 * cuyo decode() se resuelve a mano para reproducir carreras de carga.
 */
function entorno(t) {
  const propiedades = new Map();
  const pendientes = new Map();
  let imagenActual = null;

  const raiz = {
    style: {
      setProperty(nombre, valor) { propiedades.set(nombre, valor); },
    },
  };

  class ImagenFalsa {
    constructor() {
      this.src = '';
      this.crossOrigin = '';
    }
    decode() {
      return new Promise((resolver) => {
        pendientes.set(this.src, () => resolver());
      });
    }
  }

  const ctx = {
    clearRect() {},
    drawImage(imagen) { imagenActual = imagen; },
    getImageData() { return pixelesDe(PIXELES[imagenActual.src]); },
  };

  const antes = {
    document: globalThis.document,
    getComputedStyle: globalThis.getComputedStyle,
    Image: globalThis.Image,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };

  globalThis.document = {
    documentElement: raiz,
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext() { return ctx; },
      };
    },
  };
  globalThis.getComputedStyle = () => ({
    getPropertyValue: (nombre) => (nombre === '--dur-paleta' ? '0' : ''),
  });
  globalThis.Image = ImagenFalsa;
  globalThis.cancelAnimationFrame = () => {};

  t.after(() => {
    globalThis.document = antes.document;
    globalThis.getComputedStyle = antes.getComputedStyle;
    globalThis.Image = antes.Image;
    globalThis.cancelAnimationFrame = antes.cancelAnimationFrame;
  });

  const paleta = crearPaleta({ ajustes: { adaptiveColor: true, accentFallback: '#7A2AF7' } });
  const inicial = paleta.hexActual;
  const soltar = async (url) => {
    const resolver = pendientes.get(url);
    assert.ok(resolver, `no habia una carga pendiente para ${url}`);
    resolver();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { paleta, inicial, soltar };
}

test('una caratula que tarda no pisa el color de la cancion que ya sono', async (t) => {
  const { paleta, soltar } = entorno(t);

  // La primera cancion empieza a cargar su portada, pero aun no ha llegado.
  const vieja = paleta.aplicar({ artUrl: 'portada://roja' });
  assert.equal(paleta.hexActual, '#7A2AF7'); // sigue el color de respaldo

  // Suena la segunda: su portada carga primero y pinta el azul.
  const nueva = paleta.aplicar({ artUrl: 'portada://azul' });
  await soltar('portada://azul');
  await nueva;
  const azul = paleta.hexActual;
  assert.notEqual(azul, '#7A2AF7');

  // Ahora llega por fin la caratula roja, ya tarde: no debe pisar el azul.
  await soltar('portada://roja');
  await vieja;
  assert.equal(paleta.hexActual, azul);
});

test('fijar congela el color y soltar vuelve a seguir la caratula', async (t) => {
  const { paleta, inicial, soltar } = entorno(t);

  // Con una carga en marcha, fijar descarta el resultado que llegue despues.
  const enMarcha = paleta.aplicar({ artUrl: 'portada://roja' });
  assert.equal(paleta.fijar(), inicial);
  assert.equal(paleta.adaptativo, false);

  await soltar('portada://roja');
  await enMarcha;
  assert.equal(paleta.hexActual, inicial);

  // Mientras esta fijada, una pista nueva no cambia nada.
  await paleta.aplicar({ artUrl: 'portada://azul' });
  assert.equal(paleta.hexActual, inicial);

  // Al soltarla vuelve a seguir la caratula de la pista que suena.
  paleta.soltar({ artUrl: 'portada://azul' });
  assert.equal(paleta.adaptativo, true);
  await soltar('portada://azul');
  assert.notEqual(paleta.hexActual, inicial);
});
