import type { ReactNode } from "react";

/**
 * Lo último que se vio de cada módulo del piso (Resumen, Censo, Pase…), para enseñarlo de inmediato
 * al volver mientras llega lo de ahora (AlInstante.tsx). El servidor se consulta siempre: esto solo
 * ocupa el lugar del esqueleto.
 *
 * Solo en la memoria de esta pestaña, y de UNA persona en UN servicio: se borra al bloquearse, al
 * salir, al pasar por cualquier pantalla de entrada (también si pasó en otra pestaña) y en cuanto el
 * servidor dice que quien mira es otro. Pasado un rato tampoco se enseña.
 *
 * Tampoco se enseña lo de antes de lo que uno mismo acaba de guardar: un pendiente ya palomeado que
 * reaparece, o un «grave» que no se ve, haría dudar si se guardó. Ahí, el esqueleto de siempre.
 */
const VIGENCIA_MS = 15 * 60_000;
/** Direcciones distintas que se recuerdan (cada ficha abierta desde el censo es una). */
const CUANTAS = 8;
const CANAL = "gestor:modulos";

/**
 * Lo que se arma al abrirlo, no con cada lectura: sin memoria. Modo pendientes propone una tanda, y
 * «Programar» llega a Quirófano con alguien tomado.
 */
const SIN_MEMORIA = /[?&](vista=modo(&|$)|programar=)/;

/** `datos`: lo que la pantalla volvió a leer después sin volver a pedirse ella (`empezarRelectura`). */
interface Visto {
  nodo: ReactNode;
  datos?: unknown;
  en: number;
}
const vistos = new Map<string, Visto>();
/** Cuántas veces quien mira ha empezado a guardar algo. */
let guardados = 0;
let deQuien: string | null = null;
let epoca = 0;
/** Lo último que llegó se leyó completo. */
let completo = false;

/** Cambia cada vez que se borra: lo que se leyó antes de borrar ya no se guarda. */
export const epocaDeModulos = () => epoca;

function borrar() {
  vistos.clear();
  deQuien = null;
  epoca += 1;
}

const canal =
  typeof window !== "undefined" && "BroadcastChannel" in window
    ? new BroadcastChannel(CANAL)
    : null;
// Otra pestaña de este navegador se bloqueó o cambió de persona: la sesión es la misma.
canal?.addEventListener("message", borrar);

/** Se bloqueó, salió o puede entrar otra persona. */
export function olvidarModulos() {
  borrar();
  canal?.postMessage(null);
}

/** Quien mira empieza a guardar algo: lo leído antes, en cualquier módulo, ya no se enseña. */
export function olvidarPorCambioPropio() {
  vistos.clear();
  guardados += 1;
}

let ajeno = false;
/** El en vivo va a releer la pantalla por lo que hizo otra persona. */
export function vieneRefrescoAjeno() {
  ajeno = true;
}
/**
 * La pantalla se releyó sin cambiar de visita: si no fue por el en vivo, fue por algo que guardó quien
 * mira (también lo que no pasa por `guardarAccion`).
 */
export function llegoRefresco() {
  if (!ajeno) olvidarPorCambioPropio();
  ajeno = false;
}

/**
 * Quien mira, según el servidor: si no es la persona de antes, lo de antes no existe. Y si lo que
 * llegó se leyó completo: una pantalla con algo que falló no se recuerda.
 */
export function modulosDe(clave: string, leidoCompleto: boolean) {
  completo = leidoCompleto;
  if (deQuien === clave) return;
  if (deQuien !== null) borrar();
  deQuien = clave;
}

export function recordarModulo(direccion: string, nodo: ReactNode, deEpoca: number) {
  if (deEpoca !== epoca || deQuien === null || !completo || SIN_MEMORIA.test(direccion)) return;
  guardar(direccion, { nodo, en: Date.now() });
}

function guardar(direccion: string, v: Visto) {
  vistos.delete(direccion);
  vistos.set(direccion, v);
  // La más vieja es la primera que se guardó.
  if (vistos.size > CUANTAS) vistos.delete(vistos.keys().next().value!);
}

/**
 * Para la pantalla que relee solo sus datos: se llama ANTES de leer y devuelve con qué recordarlos junto
 * a su nodo. Si mientras leía se guardó algo, o la sesión dejó de ser la misma, no se recuerdan.
 */
export function empezarRelectura() {
  const [deEpoca, deGuardados] = [epoca, guardados];
  return (direccion: string, nodo: ReactNode, datos: unknown) => {
    if (deEpoca !== epoca || deGuardados !== guardados || deQuien === null) return;
    if (!SIN_MEMORIA.test(direccion)) guardar(direccion, { nodo, datos, en: Date.now() });
  };
}

export function ultimoDeModulo(direccion: string): Visto | null {
  const v = vistos.get(direccion);
  if (!v) return null;
  if (Date.now() - v.en <= VIGENCIA_MS) return v;
  vistos.delete(direccion);
  return null;
}
