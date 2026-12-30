import type { Elegido } from "./elegido";

/**
 * El segundo toque de un doble toque propio no cae en lo que ese primer toque trajo: otro paciente, u otro botón
 * del mismo («Hecho» donde estaba «Voy yo» o «Empezar»). Lo que aparece así espera un momento antes de recibir
 * toques o teclas. Vale la hora en que se tocó, no la hora en que el aparato alcanzó a procesarlo. Lo que cambia
 * otra persona tiene sus propios tiempos.
 */

/** Los dobles toques medidos llegan a 0.7 s; la tarjeta que entra tarda 0.56 s en asentarse. */
export const RECIEN_PROPIO_MS = 800;

/** Un evento más viejo que esto trae otro reloj: vale la hora de ahora, para que nadie se quede sin su botón. */
const TARDA_EN_LLEGAR_MS = 3_000;

export const instanteDelToque = (toque: number | undefined, ahora: number): number =>
  toque !== undefined && toque <= ahora && ahora - toque <= TARDA_EN_LLEGAR_MS ? toque : ahora;

/** ¿Lo que recibe el siguiente toque cambió, en su mismo lugar, por lo que hizo quien mira? */
export const loTrajoSuToque = (
  antes: Pick<Elegido, "clave" | "boton" | "suelto">,
  ahora: Pick<Elegido, "clave" | "boton" | "suelto" | "como">,
): boolean =>
  !!ahora.clave &&
  !ahora.suelto &&
  (antes.clave !== ahora.clave || antes.suelto
    ? ahora.como === "propio"
    : antes.boton !== ahora.boton);

export interface Reloj {
  ahora: () => number;
  /** La hora del toque o la tecla que se está atendiendo. */
  toque: () => number | undefined;
  /** Avisa cuando ya se pintó. Contesta cómo cancelarlo. */
  alPintar: (f: () => void) => () => void;
}

/** Desde cuándo está a la vista lo que recibe el toque. */
export function espera(ms: number, reloj: Reloj) {
  let desde = Number.NEGATIVE_INFINITY;
  let cancelar = () => {};
  return {
    /** Apareció algo: cuenta desde que se pinta. */
    empezar: () => {
      cancelar();
      desde = reloj.ahora();
      cancelar = reloj.alPintar(() => (desde = reloj.ahora()));
    },
    /** La persona lo escogió: ya no espera. */
    quitar: () => {
      cancelar();
      desde = Number.NEGATIVE_INFINITY;
    },
    /** ¿El toque de ahora se dio antes de tiempo? */
    corre: () => instanteDelToque(reloj.toque(), reloj.ahora()) - desde < ms,
  };
}
