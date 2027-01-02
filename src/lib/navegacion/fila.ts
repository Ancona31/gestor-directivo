import type { LecturasAparte, NombreDeLectura } from "@/lib/servidor/lecturas-aparte";
import { alCambiarEnviosEnCamino, hayEnviosEnCamino } from "./acciones";
import { leerApi } from "./leer-api";
import { RUTA_DE_LECTURAS, vaPorPost } from "./ruta-de-lectura";

/**
 * Next manda las acciones de servidor de una en una: la siguiente sale cuando la anterior terminó. Los
 * guardados van en esa fila, y su orden importa. Las lecturas no deben hacerlos esperar:
 *
 *  - `leerAparte`: lo que la pantalla lee sola (el en vivo, los sondeos, al montar o al ponerse al día)
 *    va por su ruta, fuera de la fila.
 *  - `soloLeer`: lo que se lee por un toque (abrir una hoja, buscar) sigue en la fila, con tope.
 *
 * El tope corta la petición, que es lo único que libera la fila. Solo lo llevan las lecturas: un
 * guardado nunca se corta, porque pudo llegar a la base.
 */
export const TOPE_LECTURA_MS = 8_000;

/**
 * El id con que Next manda una acción. Solo se sabe con una pieza interna de Next, que lib/ no importa:
 * la pone `src/instrumentation-client.ts`. Sin ella, o si Next cambia, las lecturas van sin tope.
 */
let idDeAccion: (accion: unknown) => Promise<string | null> = () => Promise.resolve(null);
export const ponerIdDeAccion = (f: typeof idDeAccion) => void (idDeAccion = f);

/** Las acciones que solo leen, y sus ids: lo único a lo que se le pone tope. */
const conocidas = new WeakSet<object>();
const lecturas = new Set<string>();
/** Las que guardan sin cambiar lo que se ve en otra pantalla (`sinCambiarLoVisto`): sin tope. */
const calladas = new Set<string>();
let aprendiendo: Promise<unknown> | null = null;

let vigilada = false;
let enVuelo = 0;
let terminadas = 0;
const oyentes = new Set<() => void>();

const alGuardar = new Set<() => void>();
/**
 * Avisa al salir y al terminar cada acción que no es una lectura conocida (`soloLeer`) ni de las que no
 * cambian lo que se ve (`sinCambiarLoVisto`): pudo guardar algo. También las que no pasan por `guardarAccion`, que son las de Quirófano.
 */
export function alPasarUnGuardado(f: () => void): () => void {
  vigilarFila();
  alGuardar.add(f);
  return () => alGuardar.delete(f);
}

/** Mira pasar las acciones: les pone el tope a las lecturas y cuenta las que van y las que terminan. */
export function vigilarFila(): void {
  if (vigilada || typeof window === "undefined") return;
  vigilada = true;
  const original = window.fetch;
  window.fetch = async (entrada, init) => {
    const id = init?.method === "POST" ? new Headers(init.headers).get("next-action") : null;
    if (id === null) return original(entrada, init);
    enVuelo += 1;
    let avisa = false;
    try {
      if (aprendiendo) await aprendiendo;
      const guarda = !lecturas.has(id);
      avisa = guarda && !calladas.has(id);
      if (avisa) for (const f of alGuardar) f();
      return await original(
        entrada,
        guarda ? init : { ...init, signal: AbortSignal.timeout(TOPE_LECTURA_MS) },
      );
    } finally {
      enVuelo -= 1;
      terminadas += 1;
      if (avisa) for (const f of alGuardar) f();
      for (const f of oyentes) f();
    }
  };
}

/** Averigua el id de la acción la primera vez; mientras, las que salen esperan a saberlo. */
function aprender(accion: object, en: Set<string>): void {
  vigilarFila();
  if (conocidas.has(accion)) return;
  conocidas.add(accion);
  const esta = Promise.all([aprendiendo, idDeAccion(accion).catch(() => null)]).then(([, id]) => {
    if (id !== null) en.add(id);
    if (aprendiendo === esta) aprendiendo = null;
  });
  aprendiendo = esta;
}

/** Una acción que nunca escribe, con tope. Si no contesta a tiempo, falla como sin conexión. */
export function soloLeer<A extends unknown[], R>(
  accion: (...args: A) => Promise<R>,
  ...args: A
): Promise<R> {
  aprender(accion, lecturas);
  return accion(...args);
}

/**
 * Una acción que guarda algo que no cambia lo que se ve en las demás pantallas (marcar como visto): va
 * como cualquier guardado, sin tope, pero no avisa a `alPasarUnGuardado`. Ante la duda, no usarla.
 */
export function sinCambiarLoVisto<A extends unknown[], R>(
  accion: (...args: A) => Promise<R>,
  ...args: A
): Promise<R> {
  aprender(accion, calladas);
  return accion(...args);
}

/** `soloLeer` para pasarla como propiedad (un buscador). Fuera del componente: siempre la misma. */
export const conTope =
  <A extends unknown[], R>(accion: (...args: A) => Promise<R>) =>
  (...args: A): Promise<R> =>
    soloLeer(accion, ...args);

const libre = () => enVuelo === 0 && !hayEnviosEnCamino();

/** Espera a que no haya guardados en camino: lo que se lea ya los trae. */
function sinGuardados(): Promise<void> {
  if (libre()) return Promise.resolve();
  return new Promise((seguir) => {
    const mirar = () => {
      if (!libre()) return;
      oyentes.delete(mirar);
      dejar();
      seguir();
    };
    const dejar = alCambiarEnviosEnCamino(mirar);
    oyentes.add(mirar);
  });
}

/** Cuántas veces se repite una lectura a la que se le cruzó un guardado. */
const REPETIR = 3;

/** No dependen de lo guardado: no esperan, ni se repiten. */
const NO_ESPERAN: ReadonlySet<NombreDeLectura> = new Set<NombreDeLectura>([
  "canalDelPiso",
  "canalDeQuirofano",
  "canalesDeCambios",
  "enviosPorConfirmar",
]);

/** Pregunta afuera, por varios envíos: tarda más, y fuera de la fila no estorba. */
const TOPES: Partial<Record<NombreDeLectura, number>> = { enviosPorConfirmar: 30_000 };

/**
 * Lee por su ruta (`/api/lecturas/<nombre>`), sin ocupar la fila de los guardados y con tope. Lo que se
 * pinta es lo mismo que si fuera en la fila: espera a los guardados en camino y, si uno terminó
 * mientras leía, lee otra vez. Rechaza si no hay respuesta.
 */
export async function leerAparte<N extends NombreDeLectura>(
  nombre: N,
  ...[datos]: Parameters<LecturasAparte[N]> extends [unknown, infer D] ? [D] : []
): Promise<Awaited<ReturnType<LecturasAparte[N]>>> {
  vigilarFila();
  const espera = !NO_ESPERAN.has(nombre);
  const consulta = datos === undefined ? "" : `?d=${encodeURIComponent(JSON.stringify(datos))}`;
  for (let vez = 1; ; vez++) {
    if (espera) await sinGuardados();
    const antes = terminadas;
    const r = await leerApi(
      `${RUTA_DE_LECTURAS}/${nombre}${consulta}`,
      AbortSignal.timeout(TOPES[nombre] ?? TOPE_LECTURA_MS),
      vaPorPost(nombre) ? "POST" : "GET",
    );
    const { valor } = (await r.json()) as { valor: Awaited<ReturnType<LecturasAparte[N]>> };
    if (!espera || antes === terminadas || vez === REPETIR) return valor;
  }
}
