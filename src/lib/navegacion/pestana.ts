import { anotada, type Llave } from "./llaves";
import { anunciarSesionCerrada } from "./sesion-cerrada";

/**
 * De quién es la pestaña. Regla: al salir o cambiar de persona, la pestaña no conserva nada de la
 * cuenta anterior; al bloquearse sí, porque quien vuelve retoma lo que dejó a medias.
 *
 * - Quién está: la cookie COOKIE_PERSONA, un resumen que no dice quién es. La pone el proxy con lo
 *   que ya leyó para dejar pasar (sin viajes de más) y, en la computadora del piso, el PIN.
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
/** Se mandó el PIN y aún no contesta: ni se enseña lo guardado ni se borra. */
const POR_SABERSE = "por-saberse";
/** En cada almacén: de quién es lo que hay. */
export const MARCA = "gd:de-quien";

export type Donde = "sesion" | "local";

let documentoDe: string | null = null;
let saliendo = false;
let tapar: () => void = () => {};

function almacen(donde: Donde): Storage | null {
  try {
    return donde === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function quienEsta(): string | null {
  if (typeof document === "undefined") return null;
  return document.cookie.match(new RegExp(`(?:^|; )${COOKIE_PERSONA}=([^;]*)`))?.[1] || null;
}

function anotarQuien(quien: string | null) {
  const { path, maxAge, sameSite } = OPCIONES_COOKIE_PERSONA;
  document.cookie = `${COOKIE_PERSONA}=${quien ?? ""}; Path=${path}; Max-Age=${quien ? maxAge : 0}; SameSite=${sameSite}`;
}

/** Borra todo menos lo del equipo. */
function vaciar(a: Storage | null) {
  try {
    for (const llave of Object.keys(a ?? {}))
      if (anotada(llave)?.de !== "equipo") a!.removeItem(llave);
  } catch {
    /* bloqueado: no hay nada guardado */
  }
}

/** Este documento enseñó lo de alguien que ya no es quien está (o que ya salió). */
const esOtra = (quien: string | null) =>
  documentoDe !== null && quien !== documentoDe && quien !== POR_SABERSE;

/** Lo que hay en este almacén, ¿se le puede enseñar a quien está? Lo de otra persona se borra. */
function esSuyo(a: Storage): boolean {
  if (saliendo) return false;
  const quien = quienEsta();
  if (esOtra(quien)) {
    cambioLaPersona();
    return false;
  }
  if (quien === POR_SABERSE) return documentoDe !== null;
  const marca = a.getItem(MARCA);
  if (quien === null || marca === quien) return marca === quien;
  if (marca !== null) vaciar(a);
  a.setItem(MARCA, quien);
  return true;
}

function revisar() {
  if (saliendo) return;
  if (esOtra(quienEsta())) return cambioLaPersona();
  for (const donde of ["sesion", "local"] as const)
    try {
      const a = almacen(donde);
      if (a) esSuyo(a);
    } catch {
      /* bloqueado o lleno: no hay nada que cuidar */
    }
}

/** Lo que este documento enseñó ya no es de quien está: se borra y se empieza en su portada. */
function cambioLaPersona() {
  if (saliendo) return;
  dejarPestana("/", () => tapar());
}

/**
 * Salir de la cuenta o de la persona: vacía la pestaña y carga `destino` completo. Bloquear no pasa
 * por aquí.
 */
export function dejarPestana(destino: string, antes?: () => void) {
  saliendo = true;
  olvidar();
  // Puede llamarse al pintar: lo que avisa a otros va después.
  queueMicrotask(() => {
    antes?.();
    anunciarSesionCerrada();
    window.location.replace(destino);
  });
}

/** Borra lo de la persona de esta pestaña; de lo que comparten las pestañas, solo si es suyo. */
function olvidar() {
  const sesion = almacen("sesion");
  const local = almacen("local");
  const de = (a: Storage | null) => {
    try {
      return a?.getItem(MARCA) ?? null;
    } catch {
      return null;
    }
  };
  const suya = documentoDe ?? de(sesion);
  vaciar(sesion);
  if (suya === null || [null, suya].includes(de(local))) vaciar(local);
  if (suya === null || quienEsta() === suya) anotarQuien(null);
}

/**
 * La sesión terminó y la app llegó sola a la entrada: se vacía y, si este documento enseñó algo, se
 * vuelve a cargar.
 */
export function terminoLaSesion(aqui: string) {
  if (documentoDe !== null) return dejarPestana(aqui);
  olvidar();
}

/** Esta pantalla ya enseña lo de quien está: desde aquí, otra persona es otra carga. */
export function enPantalla() {
  if (saliendo) return;
  let quien = quienEsta();
  // El PIN pudo haber entrado sin que llegara la respuesta: no se sabe de quién es.
  if (quien === POR_SABERSE && documentoDe === null) anotarQuien((quien = SIN_NOMBRE));
  revisar();
  if (documentoDe === null) documentoDe = quien;
}

/** Quien está va a elegir su nombre: lo de antes ya no cuenta. */
export function vaciarPestana() {
  for (const donde of ["sesion", "local"] as const) vaciar(almacen(donde));
}

/**
 * En la computadora del piso, antes de mandar el PIN. Lo que devuelve se llama con quien entró, con
 * null si no entró nadie; si no llega la respuesta, no se llama.
 */
export function porEntrar(): (quien: string | null) => void {
  const antes = quienEsta();
  anotarQuien(POR_SABERSE);
  return (quien) => {
    anotarQuien(quien ?? antes);
    if (!quien) return;
    if (!esOtra(quien)) return revisar();
    // Este documento enseñó lo de otra persona: lo que sigue es carga completa.
    vaciarPestana();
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
  const alAlmacen = (e: StorageEvent) => {
    if (e.key !== MARCA || e.storageArea !== almacen("local")) return;
    if (documentoDe !== null && e.newValue !== documentoDe) cambioLaPersona();
  };
  window.addEventListener("storage", alAlmacen);
  window.addEventListener("pageshow", alVolver);
  window.addEventListener("focus", alMirar);
  document.addEventListener("visibilitychange", alMirar);
  return () => {
    window.removeEventListener("storage", alAlmacen);
    window.removeEventListener("pageshow", alVolver);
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
