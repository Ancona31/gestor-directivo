/**
 * Qué hace la app cuando el servidor dice que la sesión ya no sirve, sin React ni red para poder
 * probarlo. Dos entradas:
 *  - `cerrada`: una lectura contestó que la sesión se bloqueó o terminó (401). Se tapa la pantalla en
 *    el acto y se pregunta el estado solo para saber a dónde ir;
 *  - `revisar`: puede que se haya bloqueado (al volver a la pestaña, o el en vivo se quedó sin
 *    respuesta útil). No se tapa nada hasta confirmarlo.
 *
 * «No se pudo comprobar» (503, sin red) nunca saca ni tapa por sí solo. Un solo salto por pantalla,
 * lleguen los avisos que lleguen; si resulta vigente (se desbloqueó en otra pestaña), se destapa y no
 * hay salto: así no hay ida y vuelta con /desbloquear.
 */
export interface OpcionesSalida<E extends { estado: string }> {
  /** El estado de la sesión, o null si no se pudo leer. */
  preguntar: () => Promise<E | null>;
  /** Quien mira entró con su cuenta: confirma en la misma pantalla (VigiladorCuenta), no sale. */
  conCuenta: () => boolean;
  /** ¿Esta pantalla ya es de acceso? Ahí no hay a dónde saltar. */
  enAcceso: () => boolean;
  /** Esta sesión ya se había visto abierta como dispositivo. */
  eraDispositivo: () => boolean;
  tapar: () => void;
  destapar: () => void;
  desbloquear: () => void;
  /** Terminada: la entrada que le toque. */
  entrar: () => void;
  /** La cuenta contestó: lo que le queda a su confirmación. */
  alSaberDeLaCuenta: (e: E) => void;
  /** Entre dos revisiones sin motivo nuevo, al menos esto. */
  calmaMs?: number;
  ahora?: () => number;
}

export function crearSalida<E extends { estado: string }>(o: OpcionesSalida<E>) {
  const { calmaMs = 5_000, ahora = Date.now } = o;
  let saliendo = false;
  /** Alguna lectura ya contestó que la sesión no sirve. */
  let dicho = false;
  let preguntando = false;
  let ultima = -Infinity;
  /** Cambia al entrar a otra pantalla: la respuesta a la anterior ya no cuenta. */
  let vuelta = 0;

  function salir(ir: () => void) {
    saliendo = true;
    o.tapar();
    ir();
  }

  async function resolver() {
    if (preguntando) return;
    preguntando = true;
    ultima = ahora();
    const mia = vuelta;
    const e = await o.preguntar().catch(() => null);
    if (mia !== vuelta) return;
    preguntando = false;
    saber(e);
  }

  function saber(e: E | null) {
    if (saliendo || o.enAcceso()) return;
    const cerrada = dicho;
    dicho = false;
    if (e?.estado === "cuenta") {
      o.destapar();
      return o.alSaberDeLaCuenta(e);
    }
    if (e?.estado === "bloqueada" || e?.estado === "requiere_pin") return salir(o.desbloquear);
    if (e?.estado === "cerrada" || e?.estado === "por_empezar") return salir(o.entrar);
    if (e?.estado === "sin_dispositivo") {
      if (cerrada || o.eraDispositivo()) return salir(o.entrar);
      return;
    }
    // Sin poder preguntar vale lo que ya contestó la lectura. A la cuenta no se la saca.
    if (e === null && cerrada && !o.conCuenta()) return salir(o.desbloquear);
    if (cerrada) o.destapar();
  }

  return {
    /** Lo que ya contestó otra pregunta (al cambiar de pantalla). */
    saber,
    cerrada() {
      if (saliendo || o.enAcceso()) return;
      dicho = true;
      if (!o.conCuenta()) o.tapar();
      void resolver();
    },
    revisar() {
      if (saliendo || o.enAcceso() || ahora() - ultima < calmaMs) return;
      void resolver();
    },
    /** Se pintó otra pantalla sin recargar (p. ej. el servidor ya llevó a desbloquear). */
    otraPantalla() {
      vuelta += 1;
      preguntando = false;
      if (o.enAcceso()) {
        saliendo = false;
        dicho = false;
        o.destapar();
      } else if (dicho) void resolver();
    },
  };
}
