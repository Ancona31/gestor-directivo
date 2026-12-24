/**
 * Cuándo se pone al día una pantalla en vivo: el ÚNICO lugar que lo decide (q2). Lo usan todas las
 * pantallas en vivo a través de `useEnVivo` (censo, ficha, pase, modo pendientes, Pendientes de hoy,
 * Pendientes más antiguos, Resumen de piso y el tablero).
 *
 * Dos fuentes:
 *  1. Los avisos del canal: se anotan, se juntan en ráfaga y se aplican cuando es buen momento
 *     (`crearAplicador`: visible y momento seguro).
 *  2. La huella del servicio (`app.en_vivo_version()`): la pantalla se pintó con una huella (la
 *     leyó el servidor ANTES que los datos). Lo que cambie antes de que el canal quede suscrito no
 *     llega como aviso; por eso, cuando conviene, se compara la huella de ahora con la pintada y, si
 *     cambió, se pone al día UNA vez por el camino normal. Si no cambió, no se pide nada.
 *
 * Cuándo se compara (un solo camino, `revisar`):
 *  - al quedar suscrito el canal (la primera vez y al reconectar; también al montar una pantalla
 *    con el canal de la pestaña ya abierto);
 *  - al volver a la pestaña (un teléfono puede dormir el websocket sin avisar);
 *  - sin canal, en el sondeo de respaldo (a los `graciaMs` de montar o al caerse el canal, y luego
 *    cada `sondeoMs`).
 *
 * Sin carreras nuevas:
 *  - Mientras se compara, lo anotado por el canal espera (no se aplica a medias): al terminar, la
 *    comparación y los avisos salen en UNA lectura. Nada se pierde (lo anotado sigue anotado).
 *  - Si hay un refresco nuestro en camino, la comparación espera a que aterrice y compara con la
 *    huella NUEVA (si no, vería la vieja y pediría otra lectura de más).
 *  - Pestaña oculta: no se lee nada; se compara al volver.
 *
 * El aviso de lo que guardó la misma persona («propio») no relee por sí solo: quien guardó ya leyó al
 * terminar su acción. Tampoco se ignora: pudo guardarlo en otro equipo, o entrar en medio el cambio
 * de alguien más. Por eso espera a que termine el envío, compara la huella y relee solo si cambió
 * respecto a lo que ya se leyó. Si no cambió, avisa (`sinCambios`) para lo que se lee aparte. Si
 * cambió, la lectura de la acción puede venir en camino: se le da un momento (`esperaPropiaMs`), y
 * ante cualquier duda (sin huella, sin respuesta) se relee.
 *
 * Lo puro: sin DOM ni React (quien lo usa le da cómo saber si es visible, si es seguro, la huella
 * pintada, cómo leer la de ahora y cómo aplicar).
 */
import { crearAplicador, unirLotes, type Aplicador, type Lote } from "./aplicador";
import { crearRafaga } from "./rafaga";

export interface OpcionesAlDia {
  visible: () => boolean;
  /** Momento seguro (escribir, hoja abierta, envío): ver `crearAplicador`. */
  seguro: () => boolean;
  /** La huella con que se pintó lo que se ve (la del último pintado del servidor), o null. */
  pintada: () => string | null;
  /**
   * La huella de ahora; null si el servidor no la tiene y undefined si no hubo respuesta (sin red). Un
   * aviso propio relee con null, pero sin red espera: releer la página ahí la perdería.
   */
  leerHuella: () => Promise<string | null | undefined>;
  /** Pedir datos frescos (`router.refresh`) para el lote. Llama a `refrescoTermino` al aterrizar. */
  aplicar: (lote: Lote) => void;
  /** Un aviso propio que ya estaba leído: la pantalla no se relee, pero sí lo que va aparte. */
  sinCambios?: (lote: Lote) => void;
  /** ¿Hay un envío en curso? Un aviso propio espera a que termine (también si `seguro` no lo mira). */
  guardando?: () => boolean;
  /** ¿Pudo guardarse desde esta pestaña? Si no (fue en otro equipo), lo propio no espera. */
  pudoSerAqui?: () => boolean;
  /** Cuánto se espera la lectura de la propia acción si la huella ya cambió. */
  esperaPropiaMs?: number;
  sondeoMs?: number;
  graciaMs?: number;
  /** Si el refresco no avisa que aterrizó (no debería pasar), se da por terminado tras esto. */
  refrescoMaxMs?: number;
  calma?: number;
  tope?: number;
  reintentoMs?: number;
}

/** Lo que dijo la huella: igual, cambió (la lectura fresca ya va en camino o espera su momento). */
export type Comparacion = "igual" | "cambio" | "no-se-pudo";

export interface PuestaAlDia {
  /**
   * Aviso del canal: el internamiento que cambió, o null («algo cambió»). `propio`: lo hizo la misma
   * persona que mira y su huella lo cubre.
   */
  aviso: (estancia: string | null, propio?: boolean) => void;
  /** El canal quedó suscrito (true) o no hay canal (false). */
  estado: (vivo: boolean) => void;
  /** Comparar la huella de ahora con la pintada (al volver a la pestaña, por ejemplo). */
  revisar: () => void;
  /**
   * Comparar y decir qué salió (o esperar la comparación que ya va en camino). Sin canal, oculta o
   * sin alguna de las dos huellas, «no-se-pudo»: quien pregunta no puede dar por fresco lo que se ve.
   */
  comparar: () => Promise<Comparacion>;
  /** Pudo volverse seguro o visible: lo que ya esperaba se intenta en el acto. */
  yaMismo: () => void;
  /** El refresco pedido aterrizó (con su huella nueva ya pintada). */
  refrescoTermino: () => void;
  /** Llegó un pintado con otra huella (el nuestro o el de una acción). */
  pintadaNueva: () => void;
  cancelar: () => void;
}

export function crearPuestaAlDia(o: OpcionesAlDia): PuestaAlDia {
  const sondeoMs = o.sondeoMs ?? 6_000;
  const graciaMs = o.graciaMs ?? 5_000;
  const refrescoMaxMs = o.refrescoMaxMs ?? 10_000;
  const esperaPropiaMs = o.esperaPropiaMs ?? 1_500;

  let cancelado = false;
  /** Comparando: la lectura de la huella va en camino. */
  let leyendo = false;
  /** La que va en camino es la de un aviso propio. */
  let leyendoPropio = false;
  /** Se pidió comparar mientras se comparaba: otra vez al terminar. */
  let otraVez = false;
  /** Se pidió comparar con un refresco nuestro en camino: al aterrizar. */
  let alAterrizar = false;
  let refrescando = false;
  let reloRefresco: ReturnType<typeof setTimeout> | null = null;
  /** La última huella leída, por si el servidor no pudo dar la pintada. */
  let vista: string | null = null;
  let vivo: boolean | null = null;
  let reloSondeo: ReturnType<typeof setTimeout> | null = null;
  /** Quienes esperan el resultado de la comparación en camino. */
  let esperan: ((c: Comparacion) => void)[] = [];
  const contestar = (c: Comparacion) => {
    const lista = esperan;
    esperan = [];
    for (const f of lista) f(c);
  };
  /** Lo propio que se está comparando; con `reloj`, espera la lectura de la acción que lo guardó. */
  let propio: {
    lote: Lote;
    limite: number;
    actual: string | null;
    reloj: ReturnType<typeof setTimeout> | null;
  } | null = null;

  const aplicador = crearAplicador({
    visible: o.visible,
    // Mientras se compara, lo anotado espera: sale junto con lo que diga la huella.
    seguro: () => !leyendo && o.seguro(),
    reintentoMs: o.reintentoMs,
    aplicar: (lote) => {
      refrescando = true;
      if (reloRefresco) clearTimeout(reloRefresco);
      reloRefresco = setTimeout(refrescoTermino, refrescoMaxMs);
      // Una lectura de todo trae también lo propio que esperaba su turno.
      o.aplicar(unirLotes(unirLotes(lote, soltarPropio()), propios.tomar()));
    },
  });
  const rafaga = crearRafaga(() => aplicador.intentar(), o.calma, o.tope);

  const propios = crearAplicador({
    visible: o.visible,
    seguro: () => !leyendo && !refrescando && !propio && !o.guardando?.() && o.seguro(),
    reintentoMs: o.reintentoMs,
    aplicar: (lote) => {
      propio = { lote, limite: Date.now() + esperaPropiaMs, actual: null, reloj: null };
      compararPropio();
    },
  });
  const rafagaPropia = crearRafaga(() => propios.intentar(), o.calma, o.tope);

  let reloSinRed: ReturnType<typeof setTimeout> | null = null;

  function soltarPropio(): Lote | null {
    const lote = propio?.lote ?? null;
    if (propio?.reloj) clearTimeout(propio.reloj);
    propio = null;
    return lote;
  }

  /** Lo que esperaba a que terminara una comparación o un refresco. */
  const seguirPropios = () => {
    if (propios.esperando()) propios.intentar();
  };

  function propioYaLeido(): void {
    const lote = soltarPropio();
    if (lote) o.sinCambios?.(lote);
    seguirPropios();
  }

  const anotarEn = (a: Aplicador, lote: Lote) => {
    if (lote === "todos") a.anotar(null);
    else lote.forEach((e) => a.anotar(e));
  };

  function releerPropio(): void {
    const lote = soltarPropio();
    if (!lote) return;
    anotarEn(aplicador, lote);
    aplicador.intentar();
  }

  /** Sin red: sigue pendiente (nunca se da por leído) y se vuelve a comparar al ritmo del sondeo. */
  function dejarPropioParaLuego(): void {
    const lote = soltarPropio();
    if (!lote) return;
    anotarEn(propios, lote);
    if (reloSinRed) clearTimeout(reloSinRed);
    reloSinRed = setTimeout(() => propios.intentar(), sondeoMs);
  }

  function compararPropio(): void {
    leyendo = true;
    leyendoPropio = true;
    void o
      .leerHuella()
      .catch(() => undefined)
      .then((actual) => {
        leyendo = false;
        leyendoPropio = false;
        if (cancelado) return;
        if (propio && actual === undefined) dejarPropioParaLuego();
        else if (propio) {
          propio.actual = actual ?? null;
          const falta = propio.limite - Date.now();
          if (actual !== null && actual === o.pintada()) propioYaLeido();
          else if (actual && falta > 0 && (o.pudoSerAqui?.() ?? true))
            propio.reloj = setTimeout(releerPropio, falta);
          else releerPropio();
        }
        // Lo de otros que esperó a la comparación.
        if (aplicador.esperando()) aplicador.intentar();
        if (otraVez) {
          otraVez = false;
          revisar();
        }
        // Quien preguntó mientras tanto espera la suya; si ya no se pudo hacer, se le dice.
        if (!leyendo) contestar(refrescando ? "cambio" : "no-se-pudo");
      });
  }

  const revisar = (): void => {
    if (cancelado) return;
    // Oculta: nada; al volver se compara. Con un refresco en camino: al aterrizar.
    if (!o.visible()) return;
    if (refrescando) {
      alAterrizar = true;
      return;
    }
    if (leyendo) {
      otraVez = true;
      return;
    }
    leyendo = true;
    void o
      .leerHuella()
      .catch(() => null)
      .then((leida) => {
        leyendo = false;
        if (cancelado) return;
        const actual = leida ?? null;
        const base = o.pintada() ?? vista;
        const cambio = actual !== null && actual !== base;
        if (actual !== null) vista = actual;
        if (cambio) {
          // Lo que cambió en medio: una lectura de todo (también las partes de la ficha que se
          // leen aparte), junto con lo que el canal haya anotado mientras tanto.
          aplicador.anotar(null);
          aplicador.intentar();
        } else if (aplicador.esperando()) {
          // Lo que el canal anotó y esperó a la comparación.
          aplicador.intentar();
        }
        if (otraVez) {
          otraVez = false;
          revisar();
        }
        // Si se volvió a preguntar, vale lo que diga la más reciente.
        if (!leyendo) {
          const sinPintada = o.pintada() === null;
          contestar(
            refrescando || (cambio && !sinPintada)
              ? "cambio"
              : actual === null || sinPintada
                ? "no-se-pudo"
                : "igual",
          );
        }
        seguirPropios();
      });
  };

  function refrescoTermino(): void {
    if (reloRefresco) clearTimeout(reloRefresco);
    reloRefresco = null;
    if (!refrescando) return;
    refrescando = false;
    if (alAterrizar) {
      alAterrizar = false;
      revisar();
    }
    seguirPropios();
  }

  const pararSondeo = () => {
    if (reloSondeo) clearTimeout(reloSondeo);
    reloSondeo = null;
  };
  const sondear = (ms: number) => {
    pararSondeo();
    reloSondeo = setTimeout(() => {
      reloSondeo = null;
      if (cancelado || vivo) return;
      revisar();
      sondear(sondeoMs);
    }, ms);
  };
  // Hasta saber del canal, el sondeo empieza tras la gracia (no se lee de más al entrar).
  sondear(graciaMs);

  return {
    aviso(estancia, propio = false) {
      if (propio) {
        propios.anotar(estancia);
        rafagaPropia.avisar();
        return;
      }
      aplicador.anotar(estancia);
      rafaga.avisar();
    },
    estado(v) {
      if (cancelado || v === vivo) return;
      const antes = vivo;
      vivo = v;
      if (v) {
        pararSondeo();
        // Suscrito: lo que cambió desde el pintado (o mientras no había canal) no llegó como aviso.
        revisar();
        return;
      }
      // Se cayó el canal: se compara ya y luego cada `sondeoMs`. Si nunca había conectado (aún
      // conecta, o no hay canal), el sondeo sigue esperando la gracia que empezó al montar.
      if (antes === null) return;
      revisar();
      sondear(sondeoMs);
    },
    revisar,
    comparar() {
      if (cancelado || !vivo || !o.visible()) return Promise.resolve("no-se-pudo");
      // La de un aviso propio en camino contesta otra cosa: se compara después de ella.
      if (!leyendo || leyendoPropio) revisar();
      // Con una lectura fresca en camino no hay nada que comparar todavía.
      if (!leyendo) return Promise.resolve("cambio");
      return new Promise((listo) => esperan.push(listo));
    },
    yaMismo() {
      if (aplicador.esperando()) aplicador.intentar();
      seguirPropios();
    },
    refrescoTermino,
    pintadaNueva() {
      if (!propio?.reloj || leyendo) return;
      if (propio.actual === o.pintada()) return propioYaLeido();
      // La pintada puede ser más nueva que lo comparado: se compara otra vez.
      clearTimeout(propio.reloj);
      propio.reloj = null;
      compararPropio();
    },
    cancelar() {
      cancelado = true;
      contestar("no-se-pudo");
      pararSondeo();
      if (reloRefresco) clearTimeout(reloRefresco);
      rafaga.cancelar();
      rafagaPropia.cancelar();
      if (reloSinRed) clearTimeout(reloSinRed);
      soltarPropio();
      propios.cancelar();
      aplicador.cancelar();
    },
  };
}
