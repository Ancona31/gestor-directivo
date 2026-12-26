/**
 * La hora del servidor en el aparato. «Hoy», «Ayer», «Antier» y cualquier otro atajo de día salen de
 * aquí, nunca del reloj del celular: atrasado y cerca de la medianoche, «Antier» guardaba un día
 * antes. La zona es la del hospital (`censo.zonaHoraria`, la que manda la base) y se pasa aparte; en
 * las pantallas las dos llegan juntas con `useReloj` (`src/componentes/RelojDelHospital.tsx`).
 *
 * El instante es el de la lectura (`generado_en`) más el tiempo corrido desde que llegó
 * (`performance.now`, que no cambia aunque le muevan la hora al aparato). Se guarda en memoria del
 * navegador, uno por aparato: no depende del hospital. En el servidor no se guarda nada y la hora es
 * la suya.
 *
 * El tiempo corrido se puede detener con el aparato dormido. Si deja de coincidir con el reloj del
 * aparato (durmió, o le movieron la hora: no se distinguen), la hora queda EN DUDA hasta que el
 * servidor la confirma (`src/lib/navegacion/hora-del-servidor.ts`); mientras, no se elige ni se
 * guarda un día (`useCuidarDia`).
 */

interface Base {
  /** Instante del servidor que se tomó como cierto. */
  servidor: number;
  /** El reloj del aparato y el tiempo corrido en ese momento. */
  aparato: number;
  corrido: number;
}

let base: Base | null = null;
/** El instante más nuevo que ha llegado: una pantalla guardada que se vuelve a pintar no atrasa. */
let ultimo = -Infinity;
/** Cuántas veces el servidor confirmó una hora que estaba en duda. */
let confirmadas = 0;

const SALTO_MS = 5_000;

const enNavegador = () => typeof window !== "undefined";

const desdeAqui = (servidor: number): Base => ({
  servidor,
  aparato: Date.now(),
  corrido: performance.now(),
});

const transcurrido = (b: Base) => ({
  aparato: Date.now() - b.aparato,
  corrido: performance.now() - b.corrido,
});

/** ¿El reloj del aparato y el tiempo corrido ya no van juntos? */
function salto(b: Base): boolean {
  const t = transcurrido(b);
  return Math.abs(t.aparato - t.corrido) > SALTO_MS;
}

/** La hora que se lleva. En duda, lo más probable: que durmió (vale el mayor). */
function estimada(b: Base): number {
  const t = transcurrido(b);
  return b.servidor + (salto(b) ? Math.max(0, t.aparato, t.corrido) : t.corrido);
}

/**
 * Llegó una pantalla con la hora del servidor (`generado_en`). Siempre llega un poco tarde: solo
 * puede adelantar la hora que se lleva. Con la hora en duda no sirve (pudo salir del servidor antes
 * de que el aparato se durmiera): la resuelve `empezarPregunta`.
 */
export function ponerHoraDelServidor(instante: string | null | undefined): void {
  if (!enNavegador()) return;
  const servidor = instante ? Date.parse(instante) : NaN;
  if (Number.isNaN(servidor) || servidor <= ultimo) return;
  if (base && salto(base)) return;
  ultimo = servidor;
  if (!base || servidor > estimada(base)) base = desdeAqui(servidor);
}

/**
 * Se le va a preguntar la hora al servidor. Devuelve cómo recibir la respuesta: `true` si la hora
 * quedó confirmada; `false` si no trae hora o el aparato saltó a media pregunta (hay que repetirla).
 */
export function empezarPregunta(): (instante: unknown) => boolean {
  const salio = desdeAqui(0);
  return (instante) => {
    const servidor = typeof instante === "string" ? Date.parse(instante) : NaN;
    if (Number.isNaN(servidor) || salto(salio)) return false;
    const dudosa = horaEnDuda();
    if (dudosa) confirmadas += 1;
    ultimo = Math.max(ultimo, servidor);
    base = desdeAqui(dudosa || !base ? servidor : Math.max(servidor, estimada(base)));
    return true;
  };
}

/** ¿Hay que confirmar la hora con el servidor antes de elegir o guardar un día? */
export function horaEnDuda(): boolean {
  return enNavegador() && (!base || salto(base));
}

/** Cambia cada vez que se confirma una hora que estaba en duda (para volver a pintar). */
export const vecesConfirmada = () => confirmadas;

/** Ahora, según el servidor. Sin ninguna lectura todavía, el reloj de aquí. */
export function ahoraDelServidor(): Date {
  return new Date(enNavegador() && base ? estimada(base) : Date.now());
}

/** Solo para las pruebas: como recién abierta la app. */
export function olvidarHoraDelServidor(): void {
  base = null;
  ultimo = -Infinity;
}
