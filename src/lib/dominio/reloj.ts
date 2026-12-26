/**
 * La hora del servidor en el aparato. «Hoy», «Ayer», «Antier» y cualquier otro atajo de día salen de
 * aquí, nunca del reloj del celular: atrasado y cerca de la medianoche, «Antier» guardaba un día
 * antes. La zona es la del hospital (`censo.zonaHoraria`, la que manda la base) y se pasa aparte; en
 * las pantallas las dos llegan juntas con `useReloj` (`src/componentes/censo/RelojDelHospital.tsx`).
 *
 * El instante es el de la lectura (`generado_en`) más lo que ha pasado desde que llegó. Se guarda en
 * memoria del navegador, uno por aparato: no depende del hospital. En el servidor no se guarda nada
 * y la hora es la suya.
 */

interface Base {
  /** Instante del servidor que se tomó como cierto. */
  servidor: number;
  /** El reloj del aparato y el tiempo corrido (no lo mueve nadie) en ese momento. */
  aparato: number;
  corrido: number;
}

let base: Base | null = null;
/** El instante más nuevo que ha llegado: una pantalla guardada que se vuelve a pintar no atrasa. */
let ultimo = -Infinity;

const SALTO_MS = 60_000;

const enNavegador = () => typeof window !== "undefined";

/**
 * Lo que ha pasado desde `b`. El tiempo corrido se detiene con el teléfono dormido y el reloj del
 * aparato lo puede mover la persona: vale el mayor.
 */
const pasado = (b: Base) => Math.max(0, Date.now() - b.aparato, performance.now() - b.corrido);

/** ¿El reloj del aparato y el tiempo corrido ya no van juntos? (durmió, o le movieron la hora) */
const salto = (b: Base) =>
  Math.abs(Date.now() - b.aparato - (performance.now() - b.corrido)) > SALTO_MS;

/** Llegó una lectura con la hora del servidor (`generado_en`). */
export function ponerHoraDelServidor(instante: string | null | undefined): void {
  if (!enNavegador()) return;
  const servidor = instante ? Date.parse(instante) : NaN;
  if (Number.isNaN(servidor) || servidor <= ultimo) return;
  ultimo = servidor;
  // Una lectura siempre llega un poco tarde: solo puede adelantar la hora que se lleva. Si el
  // aparato saltó, lo que se llevaba ya no es seguro y manda la lectura.
  if (!base || servidor > base.servidor + pasado(base) || salto(base))
    base = { servidor, aparato: Date.now(), corrido: performance.now() };
}

/** Ahora, según el servidor. Sin ninguna lectura todavía, el reloj de aquí. */
export function ahoraDelServidor(): Date {
  return new Date(enNavegador() && base ? base.servidor + pasado(base) : Date.now());
}

/** Solo para las pruebas: como recién abierta la app. */
export function olvidarHoraDelServidor(): void {
  base = null;
  ultimo = -Infinity;
}
