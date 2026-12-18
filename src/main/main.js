'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const { JsonStore } = require('./store');
const { DEFAULT_SETTINGS, AUDIO_EXTENSIONS } = require('./defaults');
const { createMainWindow, setMiniPlayer } = require('./window');
const { registerIpc, paraCliente } = require('./ipc');
const servicios = require('./servicios');
const protocols = require('./protocols');
const { registerSchemes, registerHandlers } = protocols;
const { Library } = require('./library');
const { Collections } = require('./collections');
const taskbar = require('./taskbar');
const bandeja = require('./bandeja');
const m3u = require('./m3u');

const APP_URL = 'sounde://app/index.html';

// Una sola instancia: si el usuario abre un segundo archivo desde el
// Explorador, se lo pasamos a la ventana que ya esta abierta en vez de
// levantar un reproductor nuevo que compita por el audio.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  main();
}

let mainWindow = null;
let settings = null;
let library = null;
let collections = null;
/** Distingue "cerrar la ventana" de "salir del programa" con la bandeja puesta. */
let saliendo = false;
/** Archivos que llegaron de un doble clic antes de que hubiera ventana. */
const pendientes = [];

function main() {
  app.setAppUserModelId(identidadShell());
  app.commandLine.appendSwitch('force_high_performance_gpu');

  // Los privilegios de esquema hay que declararlos antes de que Chromium
  // arranque; despues de app.ready se ignoran en silencio.
  registerSchemes();

  app.on('second-instance', (_e, argv) => {
    const archivos = archivosDeArgv(argv);
    // El doble clic puede caer mientras la ventana todavia se esta creando.
    // Guardarlos es la diferencia entre que la cancion suene o se pierda en
    // silencio, que es el peor final posible para un doble clic.
    if (!mainWindow || mainWindow.isDestroyed()) {
      pendientes.push(...archivos);
      return;
    }
    alFrente(mainWindow);
    abrirArchivos(archivos);
  });

  app.whenReady().then(async () => {
    settings = new JsonStore(
      path.join(app.getPath('userData'), 'settings.json'),
      DEFAULT_SETTINGS,
    );

    registerHandlers();

    const libraryStore = new JsonStore(
      path.join(app.getPath('userData'), 'library.json'),
      { version: 1, tracks: [] },
    );
    library = new Library(libraryStore);

    // Sin volver a autorizar las carpetas guardadas, tras reiniciar la app
    // toda la biblioteca da 403 al intentar sonar.
    for (const carpeta of carpetasVigiladas()) protocols.allowRoot(carpeta);
    for (const track of library.all()) protocols.allowFile(track.path);

    // Almacen aparte del de la biblioteca: esta es la unica informacion que
    // el usuario no puede recuperar reescaneando el disco.
    const collectionsStore = new JsonStore(
      path.join(app.getPath('userData'), 'collections.json'),
      { version: 1, favorites: [], stats: {}, history: [], playlists: [] },
    );
    collections = new Collections(collectionsStore);

    registerIpc({ getWindow: () => mainWindow, settings, library, collections });

    mainWindow = createMainWindow(settings);
    mainWindow.loadURL(APP_URL);
    aBandejaAlCerrar(mainWindow);

    if (settings.get('miniPlayer')) {
      mainWindow.once('ready-to-show', () => setMiniPlayer(mainWindow, true));
    }

    if (process.argv.includes('--dev')) {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }

    mainWindow.webContents.once('did-finish-load', () => {
      abrirArchivos([...archivosDeArgv(process.argv), ...pendientes.splice(0)]);
      escaneoInicial();
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow(settings);
        mainWindow.loadURL(APP_URL);
        aBandejaAlCerrar(mainWindow);
      }
    });
  });

  app.on('window-all-closed', () => {
    cerrar();
    app.quit();
  });

  app.on('before-quit', () => {
    // A partir de aqui la X ya no esconde: se esta saliendo de verdad.
    saliendo = true;
    cerrar();
  });
}

/**
 * La identidad de la app para la shell de Windows.
 *
 * En desarrollo se usa OTRA a proposito. El AppUserModelId es lo que Windows
 * usa para decidir el icono y el nombre del boton de la barra de tareas, y lo
 * resuelve contra el ultimo ejecutable que reclamo esa identidad. `npm start`
 * corre sobre electron.exe: si reclamara la misma que la app instalada, la
 * deja apuntando ahi, y a partir de ese momento la Sounde INSTALADA sale en la
 * barra con el atomo gris y el nombre "Electron" por mucho que su ventana, su
 * .exe y sus accesos directos lleven el icono bueno.
 *
 * No es hipotetico: el registro de esta maquina tenia
 * com.mxrningstar.sounde -> node_modules\electron\dist\electron.exe con
 * displayName "Electron". Arrancar la app en desarrollo una sola vez bastaba
 * para romper el icono de la instalada.
 *
 * Y esa atadura no se suelta: no la quitan ni vaciar la cache de iconos, ni
 * reiniciar la shell, ni borrar las cachES del resolvedor del menu de inicio.
 * Por eso la identidad lleva sufijo: '.app' es una cadena que Windows no habia
 * visto nunca, asi que la resuelve de cero contra el ejecutable instalado. Se
 * comprobo antes de elegirla — con una identidad nueva el icono sale bien a la
 * primera, con la vieja sale el atomo pase lo que pase.
 *
 * El appId del instalador NO se toca a proposito: de el cuelgan las
 * asociaciones de archivo y la entrada de desinstalacion, y cambiarlo
 * obligaria a desinstalar, lo que se llevaria por delante el "abrir con
 * Sounde" de los .mp3.
 */
function identidadShell() {
  const base = 'com.mxrningstar.sounde';
  return app.isPackaged ? `${base}.app` : `${base}.dev`;
}

/**
 * Trae la ventana al frente de verdad.
 *
 * Windows no deja que un programa que esta de fondo se ponga delante por las
 * buenas: ese permiso lo tiene el proceso que el usuario acaba de lanzar (la
 * segunda instancia, que ya se murio), no el nuestro. Por eso focus() a secas
 * puede no hacer nada y la cancion acaba sonando detras del Explorador, que
 * desde fuera se ve igual que si el doble clic no hubiera funcionado. Pasar un
 * instante por TOPMOST si lo consigue, porque eso no pide el primer plano.
 */
function alFrente(win) {
  if (win.isMinimized()) win.restore();
  // Escondida en la bandeja, restore() no la saca: hay que mostrarla. Sin
  // esto, volver a abrir Sounde desde el menu de inicio no hace nada visible.
  if (!win.isVisible()) win.show();

  // El mini reproductor ya flota a proposito: ahi no hay nada que restaurar.
  const flotaba = win.isAlwaysOnTop();
  if (!flotaba) win.setAlwaysOnTop(true);
  win.focus();
  if (!flotaba) win.setAlwaysOnTop(false);
}

/**
 * Con la bandeja puesta, la X esconde la ventana en vez de cerrarla.
 *
 * Es lo que se quiere de un reproductor (la musica no tiene por que parar
 * porque hayas cerrado la ventana), pero no es lo que se espera de una ventana
 * cualquiera. Por eso el ajuste viene apagado y hay que pedirlo.
 */
function aBandejaAlCerrar(win) {
  win.on('close', (evento) => {
    if (saliendo || !settings?.get('minimizeToTray', false)) return;
    evento.preventDefault();
    win.hide();
  });
}

function cerrar() {
  if (settings) settings.save();
  if (library) library.persist();
  if (collections) collections.store.save();
  // Sin esto Windows deja el distintivo pegado al icono hasta que el hueco de
  // la barra de tareas se recicla, que puede tardar.
  taskbar.limpiar(mainWindow);
  bandeja.destruir();
}

/** Listas de reproduccion que tambien se pueden abrir desde el Explorador. */
const LISTA_EXTENSIONS = ['.m3u', '.m3u8'];

/**
 * Los archivos que llegan de "Abrir con..." vienen sueltos en argv, mezclados
 * con los flags de Chromium. Se filtra por extension conocida y existencia
 * real: cualquier otra cosa es un flag, no una cancion.
 */
function archivosDeArgv(argv = []) {
  const exts = new Set([...AUDIO_EXTENSIONS, ...LISTA_EXTENSIONS]);
  return argv
    .slice(1)
    .filter((a) => typeof a === 'string' && !a.startsWith('-'))
    .filter((a) => exts.has(path.extname(a).toLowerCase()))
    .filter((a) => {
      try {
        return fs.statSync(a).isFile();
      } catch {
        return false;
      }
    })
    .map((a) => path.resolve(a));
}

/**
 * Cambia cada .m3u por las canciones que lleva dentro.
 *
 * El instalador asocia las listas igual que el audio, asi que un doble clic
 * en una lista tiene que sonar. Sin esto, el archivo pasaria el filtro de
 * extension y luego la biblioteca lo rechazaria por no ser audio: doble clic
 * y no pasa nada, que es la peor forma de fallar.
 */
async function expandirListas(archivos) {
  const salida = [];
  for (const archivo of archivos) {
    if (!LISTA_EXTENSIONS.includes(path.extname(archivo).toLowerCase())) {
      salida.push(archivo);
      continue;
    }
    try {
      salida.push(...(await m3u.leer(archivo)));
    } catch (err) {
      console.error('[main] no pude leer la lista', archivo, '-', err.message);
    }
  }
  return salida;
}

/**
 * Las carpetas vigiladas, siempre como lista de textos.
 *
 * settings.json esta pensado para editarlo a mano, asi que `folders` puede
 * acabar siendo un numero o una cadena donde iba una lista. Recorrer eso al
 * arrancar lanzaba un TypeError dentro de `whenReady` y la app se quedaba sin
 * ventana, sin decir por que.
 */
function carpetasVigiladas() {
  const guardadas = settings?.get('folders', []);
  return Array.isArray(guardadas)
    ? guardadas.filter((f) => typeof f === 'string' && f.trim())
    : [];
}

/**
 * Escaneo al arrancar.
 *
 * Es incremental, asi que sobre una biblioteca ya vista cuesta milisegundos.
 * Sin esto, la musica que el usuario haya anadido a sus carpetas con la app
 * cerrada no aparece hasta que se acuerde de pulsar "volver a escanear", que
 * no se le va a ocurrir a nadie.
 */
async function escaneoInicial() {
  const folders = carpetasVigiladas();
  if (!folders.length || !library) return;

  const enviar = (canal, datos) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(canal, datos);
  };

  try {
    await library.scan(folders, (p) => enviar('library:progress', p));
  } catch (err) {
    console.error('[main] el escaneo inicial fallo:', err.message);
  }
  for (const track of library.all()) protocols.allowFile(track.path);
  servicios.olvidarIndice();
  enviar('library:changed', { total: library.size() });
}

async function abrirArchivos(files) {
  if (!files.length || !library || !mainWindow || mainWindow.isDestroyed()) return;
  const tracks = await library.addFiles(await expandirListas(files));
  if (!tracks.length) return;
  mainWindow.webContents.send('app:open-files', tracks.map(paraCliente));

  // Abrir desde el Explorador mete la cancion en la biblioteca igual que
  // soltarla en la ventana, asi que hay que avisar de que cambio. Sin esto
  // sonaba pero no salia en la lista hasta reiniciar la app: parecia que
  // abrirla con Sounde ya puesto "no habia hecho nada".
  servicios.olvidarIndice();
  mainWindow.webContents.send('library:changed', { total: library.size() });
}
