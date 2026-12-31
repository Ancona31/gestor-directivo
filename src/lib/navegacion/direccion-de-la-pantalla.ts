import {
  laPusoUnaPantalla,
  llegoNext,
  normal,
  olvidarPropia,
  verPuesta,
  vigente,
} from "./direccion-propia";
import { leerSenales, OPCIONES_EN_VIVO } from "./momento-seguro";

/**
 * La dirección con que Next armó la pantalla: la de la carga o la de la última navegación (la anota
 * src/instrumentation-client.ts). Deja de ser la de la barra si una navegación aún va en camino, si la
 * pantalla la cambió sin navegar (direccion-propia.ts; Mi servicio, Personas) o si el servidor llevó a otra.
 */
let deLaPantalla: string | null = typeof window === "undefined" ? null : window.location.href;
/** De dónde se salió y cuándo, mientras la navegación no llega. */
let salida: { de: string; en: number } | null = null;
/** La de la pantalla que se ve, por si el toque se cancela (`anotarCancelacion`). */
let antesDelToque = deLaPantalla;
let regreso = false;
/** Al llegar hay que releer: se volvió con «atrás», o algo cambió con la navegación en camino. */
let porReleer = false;
let pedirla = () => {};
/** Sin red, la lectura de esta pantalla esperó (sin-red.ts) y ya llegó: está al día. */
let leidaTrasEsperar = false;
export const anotarLeidaTrasEsperar = () => void (leidaTrasEsperar = true);
export const yaSeLeyo = () => leidaTrasEsperar;
/** Direcciones con que se armó alguna pantalla, y las que puso una pantalla sin navegar. */
const armadas = new Set(deLaPantalla === null ? [] : [deLaPantalla]);
const cambiadas = new Set<string>();

/** Una navegación que no llega (el servidor devolvió a la misma pantalla) no detiene la lectura más de esto. */
const TOPE_EN_CAMINO_MS = 10_000;

/**
 * Para saber si hay un envío en curso, aquí sí cuenta el botón «cargando» de una hoja ya cerrada: no detiene
 * la lectura, pero su guardado puede ir en camino y no se debe adelantar al siguiente.
 */
const PARA_HACER_FILA = { ...OPCIONES_EN_VIVO, botonesDeLoCerradoNoCuentan: false };

export function anotarNavegacion(url: string, tipo: string) {
  const href = new URL(url, window.location.href).href;
  if (!enCamino()) antesDelToque = deLaPantalla;
  leidaTrasEsperar = false;
  regreso = tipo === "traverse";
  porReleer = regreso;
  // «Atrás» vuelve a una dirección que la pantalla pudo haber cambiado: no se sabe hasta llegar.
  deLaPantalla = regreso ? null : href;
  salida = regreso ? null : { de: window.location.href, en: Date.now() };
  if (regreso) return;
  armadas.add(href);
  olvidarPropia(href, tipo === "replace");
}

/**
 * Cambió la dirección de Next, `deNext` (AlVolver.tsx). Contesta si hay que releer lo que se ve. Al volver
 * a una que puso la pantalla llega dos veces: con esa y con la que sí se leyó. Se relee en la segunda.
 */
export function anotarLlegada(deNext = window.location.href): boolean {
  // Se volvió antes de atender esta llegada: es la de la pantalla que se deja, y el aviso es de la otra.
  if (regreso && vigente(verPuesta(), normal(deNext)) !== normal(window.location.href))
    return false;
  const vuelta = llegoNext(normal(deNext));
  if (vuelta === "sanando") return false;
  if (vuelta === "sanada") {
    deLaPantalla = null;
    salida = null;
    regreso = porReleer = false;
    return true;
  }
  const aqui = window.location.href;
  salida = null;
  if (regreso)
    deLaPantalla =
      armadas.has(aqui) && !cambiadas.has(aqui) && !laPusoUnaPantalla(aqui) ? aqui : null;
  else if (deLaPantalla !== aqui) cambiadas.add(aqui);
  regreso = false;
  const releer = porReleer;
  porReleer = false;
  return releer;
}

/** La pantalla cambió su dirección antes de pedir la relectura que se le dijo: le sigue tocando. */
export const devolverRelectura = () => void (porReleer = true);

/** El toque a otra pantalla se canceló (sin-red.ts): se sigue en esta, y lo que esperaba a que llegara se pide ya. */
export function anotarCancelacion() {
  salida = null;
  deLaPantalla = antesDelToque;
  if (!porReleer) return;
  porReleer = false;
  pedirla();
}

/** ¿Ir a la dirección de la barra es releer, tal cual, la pantalla que se ve? Con ancla no: Next la repite. */
export const mismaDireccion = () => deLaPantalla === window.location.href && !window.location.hash;

/** ¿Un toque a otra pantalla aún no llega? */
const enCamino = () =>
  salida !== null &&
  salida.de === window.location.href &&
  salida.de !== deLaPantalla &&
  Date.now() - salida.en < TOPE_EN_CAMINO_MS;

/**
 * Relee la página sin detener a quien ya va a otra. `router.refresh` vuelve a pedir también los marcos
 * comunes (`layout.tsx`, sin datos): tocar otro módulo mientras tanto no respondía hasta que contestara
 * esa lectura. Ir a la misma dirección relee solo la página, pero `refresh` si:
 *  - la pantalla no se armó con ella: si cambió la consulta por su cuenta, Next podría dar por buena la
 *    lectura de antes;
 *  - hay un envío en curso: Next manda las acciones de una en una, pero una navegación descarta la que
 *    va en camino y suelta la siguiente, que podía llegar antes a la base. `refresh` hace fila.
 * Con un toque en camino ninguna sirve (una lo cancela, la otra lo detiene): se relee al llegar.
 *
 * Ir a la misma dirección tampoco olvida las demás pantallas que Next guarda para «atrás», y `refresh`
 * sí: de eso se encarga AlVolver.tsx. Contesta si ya se pidió.
 */
export function releer(router: {
  refresh: () => void;
  replace: (href: string, opciones: { scroll: boolean }) => void;
}): boolean {
  if (enCamino()) {
    porReleer = true;
    pedirla = () => router.refresh();
    const esta = salida;
    setTimeout(() => {
      if (!porReleer || salida !== esta) return;
      porReleer = false;
      router.refresh();
    }, TOPE_EN_CAMINO_MS);
    return false;
  }
  const guardando = leerSenales(document, PARA_HACER_FILA).enviosEnCurso > 0;
  if (mismaDireccion() && !guardando) router.replace(window.location.href, { scroll: false });
  else router.refresh();
  return true;
}
