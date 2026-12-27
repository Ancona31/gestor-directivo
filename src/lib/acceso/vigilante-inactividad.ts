/**
 * Bloqueo por inactividad del lado del navegador (0080), sin React ni red para poder probarlo:
 * cuándo avisar al servidor que hay alguien usando la app (el latido) y cuándo ir a desbloquear.
 * La barrera real es la base, que cuenta sus minutos desde el último uso que le avisaron.
 *
 * Solo el uso real de la persona cuenta: un toque, una tecla, escribir o desplazarse con el dedo,
 * la rueda o el panel táctil. NO se escucha `scroll`: también lo dispara el programa (volver al
 * lugar, ir a una fila) y la inercia al soltar el dedo; `touchmove` y `wheel` solo existen mientras
 * alguien mueve algo (la inercia de un panel táctil se agota sola en un par de segundos).
 */
export const EVENTOS_DE_USO = [
  "pointerdown",
  "keydown",
  "input",
  "wheel",
  "touchmove",
] as const satisfies readonly (keyof WindowEventMap)[];

/** ¿Lo hizo una persona? No lo que el programa simula ni una tecla que se quedó oprimida. */
export function esUsoReal(evento: { isTrusted: boolean; repeat?: boolean }): boolean {
  return evento.isTrusted && !evento.repeat;
}

/** Entre dos latidos, al menos esto. */
export const LATIDO_MS = 30_000;
/** Si un latido falla (mala red), el siguiente intento, al menos esto después. */
export const REINTENTO_MS = 5_000;
/** Un latido fallido se repite solo mientras el uso que avisa sea así de reciente. */
export const RETRASO_MAXIMO_MS = 60_000;

/** Lo que contestó el servidor sobre la sesión, o null si no se pudo leer. */
export type Respuesta = string | null;

export interface OpcionesVigilante {
  /** Tiempo sin uso para bloquear; null: solo avisa el uso (esta pantalla o equipo no se bloquea). */
  limiteMs: number | null;
  /** Avisa al servidor que hay uso. */
  latir: () => Promise<Respuesta>;
  /** Pregunta el estado sin contar como uso. */
  leer: () => Promise<Respuesta>;
  alBloquear: () => void;
  /** Vencida y sin respuesta dos veces: se tapa; si al volver la red sigue vigente, se destapa. */
  alNoSaber: () => void;
  ahora?: () => number;
}

export function crearVigilante({
  limiteMs,
  latir,
  leer,
  alBloquear,
  alNoSaber,
  ahora = Date.now,
}: OpcionesVigilante) {
  let ultimoUso = ahora();
  let proximoLatido = 0;
  let pendiente = false;
  let preguntando = false;
  let tocoVencido = false;
  let sinRespuesta = 0;
  let bloqueado = false;
  let detenido = false;

  const vencido = () => limiteMs !== null && ahora() - ultimoUso > limiteMs;
  /** Se repite en cada revisión mientras la pantalla siga abierta (por si la salida se frustró). */
  const bloquear = () => {
    bloqueado = true;
    alBloquear();
  };

  async function avisar() {
    proximoLatido = ahora() + LATIDO_MS;
    pendiente = false;
    const r = await latir().catch(() => null);
    if (detenido) return;
    // Si contesta que ya está bloqueada no se saca a quien está tocando la pantalla: lo que haga se
    // lo dirá sin tirar lo que tenga a medias (una foto, un formulario). La base ya no lo deja leer.
    if (r !== null) return;
    pendiente = true;
    proximoLatido = ahora() + REINTENTO_MS;
  }

  /**
   * Aquí ya se cumplió el tiempo: se confirma con el servidor. Si sigue vigente es que la persona
   * está usando otra pestaña (o el último latido llegó con retraso): no se saca a nadie y se vuelve
   * a preguntar en la siguiente revisión, así que se bloquea en cuanto la base lo haga. Sin
   * respuesta dos veces seguidas, se tapa igual: ante la duda, cerrado.
   */
  async function confirmar() {
    if (preguntando) return;
    preguntando = true;
    const r = await leer().catch(() => null);
    preguntando = false;
    if (detenido) return;
    if (r === null) {
      sinRespuesta += 1;
      if (sinRespuesta >= 2) alNoSaber();
      return;
    }
    sinRespuesta = 0;
    if (r !== "vigente") return bloquear();
    if (tocoVencido) {
      tocoVencido = false;
      ultimoUso = ahora();
      await avisar();
    }
  }

  return {
    /** Un uso real de la persona. */
    usar() {
      if (detenido || bloqueado) return;
      if (vencido()) {
        // Al volver del reposo el toque llega antes que el reloj: no rejuvenece lo ya vencido.
        tocoVencido = true;
        void confirmar();
        return;
      }
      ultimoUso = ahora();
      if (ahora() >= proximoLatido) void avisar();
    },
    /** Cada pocos segundos, y al volver a la pantalla. */
    revisar() {
      if (detenido) return;
      if (bloqueado) return bloquear();
      if (vencido()) return void confirmar();
      if (!pendiente || ahora() < proximoLatido) return;
      if (ahora() - ultimoUso <= RETRASO_MAXIMO_MS) void avisar();
      else pendiente = false;
    },
    detener() {
      detenido = true;
    },
  };
}
