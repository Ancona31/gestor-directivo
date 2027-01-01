import { anotada, type Llave } from "./llaves";
import { leerSenales } from "./momento-seguro";
import { anunciarSesionCerrada } from "./sesion-cerrada";

/**
 * De quién es la pestaña. Regla: lo guardado se borra cuando entra otra persona o cuando la persona
 * sale a propósito, y nunca se pierde sin decirlo. Si se bloquea o la sesión termina sin que lo pida,
 * se queda para ella: nada lo lee ni lo pinta hasta que vuelva a entrar.
 *
 * - Quién está: la cookie COOKIE_PERSONA, un resumen que no dice quién es. La pone el proxy con lo
 *   que ya leyó para dejar pasar (solo donde se elige el nombre sin PIN pregunta quién se eligió) y,
 *   en la computadora del piso, el PIN. Al terminar la sesión, el proxy la quita: no hay nadie.
 * - De quién es lo guardado: la marca que lleva cada almacén. Se compara antes de cada lectura, así
 *   que lo de otra persona se borra antes de poder pintarse.
 * - De quién es lo que este documento ya enseñó: `documento`. Si cambia (también desde otra pestaña),
 *   hay carga completa: es lo único que quita la memoria y las pantallas que Next conserva ocultas.
 *
 * El almacenamiento se usa solo por `casilla()`; las llaves se anotan en llaves.ts.
 */
export const COOKIE_PERSONA = "gd_persona";
/** Como la de la apariencia: la lee el navegador; no abre nada. */
export const OPCIONES_COOKIE_PERSONA = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
} as const;
/** Entró alguien sin que se sepa quién. */
export const SIN_NOMBRE = "sin-nombre";
/** Se mandó el PIN de alguien («por-saberse.<quién>») y aún no contesta: ni se enseña ni se borra. */
const POR_SABERSE = "por-saberse";
const porSaberse = (quien: string | null | undefined) =>
  quien === POR_SABERSE || Boolean(quien?.startsWith(`${POR_SABERSE}.`));
/** El dispositivo está abierto: quién entró, si el PIN sin respuesta solo pudo ser de una persona. */
export const quienEntro = (quien: string | null | undefined): string | null =>
  !quien ? null : porSaberse(quien) ? quien.slice(POR_SABERSE.length + 1) || SIN_NOMBRE : quien;
/** En cada almacén: de quién es lo que hay. */
export const MARCA = "gd:de-quien";

/** Se borró algo a medias de esta pestaña porque la persona salió en otra: falta decírselo. */
const SE_BORRO: Llave = "gd:se-borro";

export type Donde = "sesion" | "local";

let documentoDe: string | null = null;
let saliendo = false;
/** A dónde va el documento que ya se soltó. */
let adonde = "/";
/** Cuánto se espera a que llegue la página que la persona ya pidió. */
const ESPERA_A_LO_PEDIDO_MS = 10_000;
/** Lo que tarda en saberse que la pidió: el aviso llega después que el toque. */
const POR_SI_YA_PIDIO_MS = 150;
/** Hasta cuándo se espera; 0: no pidió otra. */
let pidioOtraHasta = 0;
/** Ya tapado, falta cargar `adonde`. */
let espera: ReturnType<typeof setTimeout> | undefined;
function irEn(ms: number) {
  clearTimeout(espera);
  espera = setTimeout(() => {
    espera = undefined;
    window.location.replace(adonde);
  }, ms);
}
/** Este documento está en la pantalla donde se pone el PIN. */
let entrando = false;
let tapar: () => void = () => {};

function almacen(donde: Donde): Storage | null {
  try {
    return donde === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

/** De quién es este documento desde que enseñó algo; null si todavía no es de nadie. No cambia mientras dura. */
export const personaDelDocumento = (): string | null => documentoDe;

function quienEsta(): string | null {
  if (typeof document === "undefined") return null;
  return document.cookie.match(new RegExp(`(?:^|; )${COOKIE_PERSONA}=([^;]*)`))?.[1] || null;
}

function anotarQuien(quien: string | null) {
  const { path, maxAge, sameSite } = OPCIONES_COOKIE_PERSONA;
  document.cookie = `${COOKIE_PERSONA}=${quien ?? ""}; Path=${path}; Max-Age=${quien ? maxAge : 0}; SameSite=${sameSite}`;
}

/** Borra todo menos lo del equipo. Con `quien`, queda a su nombre: a las otras pestañas les llega un solo aviso. */
function vaciar(a: Storage | null, quien?: string) {
  try {
    for (const llave of Object.keys(a ?? {}))
      if (anotada(llave)?.de !== "equipo" && !(quien && llave === MARCA)) a!.removeItem(llave);
    if (quien) a?.setItem(MARCA, quien);
  } catch {
    /* bloqueado: no hay nada guardado */
  }
}

function marcaDe(donde: Donde): string | null {
  try {
    return almacen(donde)?.getItem(MARCA) ?? null;
  } catch {
    return null;
  }
}

/** Este documento enseñó lo de alguien que ya no es quien está (o que ya salió). */
const esOtra = (quien: string | null) => documentoDe !== null && quien !== documentoDe;

/** Lo que hay en este almacén, ¿se le puede enseñar a quien está? Lo de otra persona se borra. */
function esSuyo(a: Storage): boolean {
  if (saliendo) return false;
  const quien = quienEsta();
  if (porSaberse(quien)) return false;
  if (esOtra(quien)) {
    yaNoEsSuyo(quien);
    return false;
  }
  const marca = a.getItem(MARCA);
  if (quien === null || marca === quien) return marca === quien;
  if (marca === null) a.setItem(MARCA, quien);
  else vaciar(a, quien);
  return true;
}

export function revisar() {
  if (saliendo) return;
  const quien = quienEsta();
  if (porSaberse(quien) && entrando) return;
  if (esOtra(quien)) return yaNoEsSuyo(quien);
  for (const donde of ["sesion", "local"] as const)
    try {
      const a = almacen(donde);
      if (a) esSuyo(a);
    } catch {
      /* bloqueado o lleno: no hay nada que cuidar */
    }
}

/** Lo que este documento enseñó ya no es de quien está: se tapa y se empieza en su portada. */
function yaNoEsSuyo(quien: string | null) {
  // No se sabe quién entró: lo dirá la carga completa.
  if (porSaberse(quien)) return soltarPestana("/");
  if (quien !== null) {
    olvidar();
    return soltarPestana("/");
  }
  // Nadie. Si lo que comparten las pestañas sigue siendo suyo, no salió: la sesión terminó sola.
  // La misma dirección, con carga completa: el servidor manda a la entrada que le toca.
  if (marcaDe("local") === documentoDe)
    return soltarPestana(window.location.pathname + window.location.search);
  salioEnOtra();
}

/** La persona salió a propósito en otra pestaña: aquí también se borra, y si había algo a medias se dice. */
function salioEnOtra() {
  const habia = hayAlgoAMedias();
  vaciar(almacen("sesion"));
  try {
    if (habia) almacen("sesion")?.setItem(SE_BORRO, "1");
  } catch {
    /* bloqueado: no se podrá decir */
  }
  soltarPestana("/");
}

function hayAlgoAMedias(): boolean {
  try {
    if (Object.keys(almacen("sesion") ?? {}).some((k) => anotada(k)?.escrito)) return true;
    const s = leerSenales();
    return s.camposAMedioEscribir + s.enviosEnCurso + s.capturasEnCurso > 0;
  } catch {
    return false;
  }
}

/** Salir a propósito de la cuenta o de la persona: vacía la pestaña y carga `destino` completo. */
export function dejarPestana(destino: string) {
  olvidar();
  soltarPestana(destino, false);
}

/**
 * La sesión terminó sin que la persona lo pidiera: este documento ya no lee, guarda ni enseña nada, y
 * carga `destino` completo. Lo guardado se queda para ella; si entra otra persona, se borra.
 *
 * Si la persona ya pidió otra página, esa es la carga completa: aquí solo se tapa, y `destino` queda por
 * si no llega.
 */
export function soltarPestana(destino: string, conCubierta = true) {
  if (saliendo) return;
  saliendo = true;
  adonde = destino;
  // Ya no escribe en el historial: una dirección anotada mientras se pide la carga completa deja «atrás»
  // sin respuesta en la página que sigue.
  window.history.pushState = window.history.replaceState = () => {};
  // Puede llamarse al pintar: lo que avisa a otros va después.
  queueMicrotask(() => {
    if (conCubierta) tapar();
    anunciarSesionCerrada();
    if (conCubierta) irEn(Math.max(POR_SI_YA_PIDIO_MS, pidioOtraHasta - Date.now()));
    else window.location.replace(destino);
  });
}

/** Borra lo de la persona de esta pestaña; de lo que comparten las pestañas, solo si es suyo. */
function olvidar() {
  const suya = documentoDe ?? marcaDe("sesion");
  vaciar(almacen("sesion"));
  if (suya === null || [null, suya].includes(marcaDe("local"))) vaciar(almacen("local"));
  if (suya === null || quienEsta() === suya) anotarQuien(null);
}

/**
 * El servidor trajo hasta la entrada porque la sesión terminó: si este documento enseñó algo, se
 * vuelve a cargar. Una entrada abierta de cero no enseñó nada.
 */
export function terminoLaSesion(aqui: string) {
  if (documentoDe === null) return;
  // Una precarga pudo traer aquí sin que el proxy la quitara.
  if (quienEsta() === documentoDe) anotarQuien(null);
  soltarPestana(aqui);
}

/** Esta pantalla ya enseña lo de quien está: desde aquí, otra persona es otra carga. */
export function enPantalla() {
  if (saliendo) return;
  entrando = false;
  olvidarSeBorro();
  let quien = quienEsta();
  // El PIN entró sin que llegara la respuesta. Lo normal es que ya lo haya anotado el proxy.
  if (porSaberse(quien) && documentoDe === null) anotarQuien((quien = quienEntro(quien)));
  revisar();
  if (documentoDe === null) documentoDe = quien;
}

const seBorro = () => casilla(SE_BORRO);
/** ¿Falta decir que se borró lo que había a medias aquí? */
export const hayQueDecirQueSeBorro = () => seBorro().leer() !== null;
export const olvidarSeBorro = () => seBorro().quitar();

/**
 * En la computadora del piso, antes de mandar el PIN de `candidata`. Lo que devuelve se llama con
 * quien entró, con null si no entró nadie; si no llega la respuesta, no se llama.
 */
export function porEntrar(candidata?: string): (quien: string | null) => void {
  entrando = true;
  const antes = quienEsta();
  const ahora = candidata ? `${POR_SABERSE}.${candidata}` : POR_SABERSE;
  // Quedó otro PIN sin respuesta: ya no se sabe de cuál de las dos es.
  anotarQuien(porSaberse(antes) && antes !== ahora ? POR_SABERSE : ahora);
  return (quien) => {
    anotarQuien(quien ?? antes);
    if (!quien) return;
    if (!esOtra(quien)) return revisar();
    // Este documento enseñó lo de otra persona: lo que sigue es carga completa.
    for (const donde of ["sesion", "local"] as const) vaciar(almacen(donde), quien);
    saliendo = true;
  };
}

/** Se entera en el acto de lo que pase en otra pestaña o al volver a esta. */
export function vigilarPestana(alCambiar: () => void): () => void {
  tapar = alCambiar;
  const alMirar = () => {
    if (documentoDe !== null) revisar();
  };
  const alVolver = (e: PageTransitionEvent) => {
    // El navegador devolvió con «atrás» un documento del que ya se había salido.
    if (e.persisted && saliendo) {
      tapar();
      window.location.replace("/");
    } else alMirar();
  };
  const alPedirOtra = () => {
    pidioOtraHasta = Date.now() + ESPERA_A_LO_PEDIDO_MS;
    if (espera !== undefined) irEn(ESPERA_A_LO_PEDIDO_MS);
  };
  const alIrse = () => clearTimeout(espera);
  // «Atrás» dentro de un documento que ya se soltó detiene la carga completa: se vuelve a pedir.
  const alRegresar = () => {
    if (!saliendo) return;
    clearTimeout(espera);
    tapar();
    window.location.replace(adonde);
  };
  const alAlmacen = (e: StorageEvent) => {
    if (saliendo || e.key !== MARCA || e.storageArea !== almacen("local")) return;
    if (documentoDe === null || e.newValue === documentoDe) return revisar();
    const quien = quienEsta();
    if (e.newValue === null && [null, documentoDe].includes(quien)) return salioEnOtra();
    olvidar();
    soltarPestana("/");
  };
  window.addEventListener("storage", alAlmacen);
  window.addEventListener("pageshow", alVolver);
  window.addEventListener("beforeunload", alPedirOtra);
  window.addEventListener("pagehide", alIrse);
  window.addEventListener("popstate", alRegresar);
  window.addEventListener("focus", alMirar);
  document.addEventListener("visibilitychange", alMirar);
  return () => {
    window.removeEventListener("storage", alAlmacen);
    window.removeEventListener("pageshow", alVolver);
    window.removeEventListener("beforeunload", alPedirOtra);
    window.removeEventListener("pagehide", alIrse);
    window.removeEventListener("popstate", alRegresar);
    window.removeEventListener("focus", alMirar);
    document.removeEventListener("visibilitychange", alMirar);
  };
}

/**
 * Un lugar del almacenamiento. Nunca falla: bloqueado o lleno, no recuerda; y si lo que hay es de
 * otra persona, no existe.
 */
export function casilla(llave: Llave, en?: Donde) {
  const { de, en: suyo } = anotada(llave) ?? { de: "persona", en: "sesion" };
  const usar = <T>(f: (a: Storage) => T): T | null => {
    try {
      const a = almacen(en ?? (suyo === "local" ? "local" : "sesion"));
      return a && (de === "equipo" || esSuyo(a)) ? f(a) : null;
    } catch {
      return null;
    }
  };
  return {
    leer: () => usar((a) => a.getItem(llave)),
    poner: (valor: string) => void usar((a) => a.setItem(llave, valor)),
    quitar: () => void usar((a) => a.removeItem(llave)),
  };
}
