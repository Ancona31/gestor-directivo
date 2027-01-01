/**
 * Una pantalla del piso puesta al día con el registro de cambios: lo mismo que `crearPuestaAlDia`
 * (al-dia.ts) hacia afuera, pero sobre la vigía de la pestaña. Son dos partes que miran aparte:
 *  - La página: se relee si cambió algo de las clases de esa pantalla.
 *  - Lo que se lee por paciente (ficha, historial, fotos): se dice de quién cambió algo y qué guardados
 *    debe traer la lectura; la que ya los trae no se repite. No depende de las clases de la página.
 */
import type { Lote } from "./aplicador";
import type { PuestaAlDia } from "./al-dia";
import { esCursor, type Hasta } from "./cursor";
import type { LoQueCambio, Mirador, Mirando } from "./desde";
import type { FiltroQuirofano } from "./filtro-quirofano";
import {
  esDeUnPaciente,
  estanciaDe,
  interesaA,
  pacientesDe,
  soloDePacientes,
  type PantallaQueMira,
} from "./por-cambios";

export interface OpcionesPantalla {
  pantalla: PantallaQueMira;
  /** La huella del último pintado del servidor. */
  pintada: () => string | null;
  seguro: () => boolean;
  guardando: () => boolean;
  yo: string | null;
  /** Volver a leer la página. Al aterrizar: `refrescoTermino`. */
  releer: () => void;
  /**
   * Leer solo a estos pacientes, al menos `hasta` ahí. true: ya se ven; false: no se pudo o no alcanza y se
   * relee la página. null: ni se intenta.
   */
  releerSolo?: (estancias: ReadonlySet<string>, hasta: Hasta) => Promise<boolean> | null;
  /** De quiénes cambió algo, y hasta dónde debe llegar lo que se lea de ellos. */
  cambiaron: (lote: Lote, hasta: Hasta) => void;
  /** Quirófano: los avisos de un paciente pasan por aquí; `pasar`, si sí le importa. */
  filtro?: (pasar: (estancia: string | null, propio: boolean) => void) => FiltroQuirofano;
  /** `mirarCambios` de la vigía de la pestaña. */
  mirar: (m: Mirador) => Mirando;
}

export type PantallaAlDia = Pick<
  PuestaAlDia,
  "revisar" | "comparar" | "refrescoTermino" | "pintadaNueva" | "cancelar"
> & { filtro: FiltroQuirofano | null };

export function mirarPantalla(o: OpcionesPantalla): PantallaAlDia {
  // Otra cosa que no sea un cursor: la pantalla no se leyó entera (o no se supo con qué).
  const cursor = () => {
    const h = o.pintada();
    return esCursor(h) ? h : null;
  };
  const comun = { cursor: cursor(), seguro: o.seguro, guardando: o.guardando, yo: o.yo };
  const suya = interesaA(o.pantalla);

  const txDe = new Map<string, string | null>();
  const filtro =
    o.filtro?.((estancia, propio) => {
      if (estancia)
        pagina.anotar(
          { clase: "paciente", sujeto: estancia, dia: null },
          txDe.get(estancia) ?? null,
          propio,
        );
    }) ?? null;

  // Una lectura de unos cuantos no mueve el cursor de la página: no trae lo que otros cambiaron en medio.
  let turno = 0;
  const aplicar = (c: LoQueCambio, hasta: Hasta) => {
    const este = ++turno;
    const suyos = soloDePacientes(c);
    const leyendo = suyos && o.releerSolo?.(suyos, hasta);
    if (!leyendo) return o.releer();
    void leyendo
      .catch(() => false)
      .then((listo) => {
        // Tardó tanto que ya se pidió otra, o se salió de la pantalla.
        if (este !== turno) return;
        if (listo) pagina.atendido();
        else o.releer();
      });
  };

  const pagina: Mirando = o.mirar({
    ...comun,
    interesa: filtro ? (c) => suya(c) && estanciaDe(c) === null : suya,
    porVer: filtro
      ? (c, tx, propio) => {
          const estancia = estanciaDe(c);
          if (!estancia) return;
          txDe.set(estancia, tx);
          filtro.aviso(estancia, propio);
        }
      : undefined,
    aplicar,
  });
  const porPaciente: Mirando = o.mirar({
    ...comun,
    interesa: esDeUnPaciente,
    aplicar: (c, hasta) => {
      o.cambiaron(pacientesDe(c), hasta);
      // Cada lectura de la ficha reintenta la suya si falla.
      porPaciente.atendido();
    },
  });

  return {
    filtro,
    revisar: pagina.yaMismo,
    comparar: pagina.comparar,
    pintadaNueva: () => pagina.pintado(cursor()),
    refrescoTermino() {
      pagina.pintado(cursor());
      pagina.termino();
    },
    cancelar() {
      turno += 1;
      pagina.dejar();
      porPaciente.dejar();
      filtro?.cancelar();
    },
  };
}
