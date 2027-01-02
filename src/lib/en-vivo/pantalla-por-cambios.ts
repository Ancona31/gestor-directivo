/**
 * Una pantalla puesta al día con el registro de cambios: lo mismo que `crearPuestaAlDia`
 * (al-dia.ts) hacia afuera, pero sobre la vigía de la pestaña. Son dos partes que miran aparte:
 *  - La página: se relee si cambió algo de las clases de esa pantalla.
 *  - Lo que se lee por paciente (ficha, historial, fotos): se dice de quién cambió algo y qué guardados
 *    debe traer la lectura; la que ya los trae no se repite. No depende de las clases de la página.
 * Las de Quirófano leen solo la página (`mirarQuirofano`); mientras, el marco del piso no la relee.
 */
import type { Lote } from "./aplicador";
import type { PuestaAlDia } from "./al-dia";
import { esCursor, type Hasta } from "./cursor";
import type { LoQueCambio, Mirador, Mirando, Puente } from "./desde";
import type { FiltroQuirofano } from "./filtro-quirofano";
import {
  esDeUnPaciente,
  estanciaDe,
  interesaA,
  pacientesDe,
  soloDePacientes,
  type PantallaQueMira,
} from "./por-cambios";

export type ReleerUnos = (
  c: LoQueCambio,
  hasta: Hasta,
  desde: string | null,
) => Promise<boolean | Puente> | null;

export interface OpcionesPagina {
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
  /**
   * Lo mismo que `releerSolo`, para quien decide con los cambios completos (Mi servicio). En vez de true puede
   * decir qué más cambió desde `desde`.
   */
  releerUnos?: ReleerUnos;
  /** Quirófano: los avisos de un paciente pasan por aquí; `pasar`, si sí le importa. */
  filtro?: (pasar: (estancia: string | null, propio: boolean) => void) => FiltroQuirofano;
  /** `mirarCambios` de la vigía de la pestaña. */
  mirar: (m: Mirador) => Mirando;
}

export interface OpcionesPantalla extends OpcionesPagina {
  /** De quiénes cambió algo, y hasta dónde debe llegar lo que se lea de ellos. */
  cambiaron: (lote: Lote, hasta: Hasta) => void;
}

export type PantallaAlDia = Pick<
  PuestaAlDia,
  "revisar" | "comparar" | "refrescoTermino" | "pintadaNueva" | "cancelar"
> & { filtro: FiltroQuirofano | null };

/** Una pantalla de Quirófano que lee su página ella misma. */
export interface PantallaQuirofano extends PantallaAlDia {
  /** Hay que volver a leer aunque nada se haya guardado (lo que cambia con la hora). */
  releer: () => void;
}
const quirofanos = new Set<PantallaQuirofano>();
const alAterrizar = new Set<() => void>();
/** Avisa cada vez que termina una lectura de una pantalla de Quirófano. */
export function alAterrizarQuirofano(f: () => void): () => void {
  alAterrizar.add(f);
  return () => void alAterrizar.delete(f);
}

/** Lo que las dos comparten: el cursor de lo pintado. */
const comunDe = (o: OpcionesPagina) => {
  // Otra cosa que no sea un cursor: la pantalla no se leyó entera (o no se supo con qué).
  const cursor = () => {
    const h = o.pintada();
    return esCursor(h) ? h : null;
  };
  return { cursor, comun: { seguro: o.seguro, guardando: o.guardando, yo: o.yo } };
};

/** La página. `otroLee`: la lee otra parte de la pantalla; lo que cambie se da por atendido. */
function mirarPagina(o: OpcionesPagina, otroLee: () => boolean) {
  const { cursor, comun } = comunDe(o);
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
  const aplicar = (c: LoQueCambio, hasta: Hasta, desde: string | null) => {
    const este = ++turno;
    if (otroLee()) return pagina.atendido();
    const suyos = soloDePacientes(c);
    const leyendo: Promise<boolean | Puente> | null | undefined =
      o.releerUnos?.(c, hasta, desde) ?? (suyos && o.releerSolo?.(suyos, hasta));
    if (!leyendo) return o.releer();
    void leyendo
      .catch(() => false)
      .then((listo) => {
        // Tardó tanto que ya se pidió otra, o se salió de la pantalla.
        if (este !== turno) return;
        if (listo) pagina.atendido(listo === true ? undefined : listo);
        else o.releer();
      });
  };

  const pagina: Mirando = o.mirar({
    ...comun,
    cursor: cursor(),
    interesa: filtro ? (c) => suya(c) && estanciaDe(c) === null : suya,
    porVer: filtro
      ? (c, tx, propio) => {
          const estancia = estanciaDe(c);
          if (!estancia || !suya(c) || otroLee()) return;
          txDe.set(estancia, tx);
          filtro.aviso(estancia, propio);
        }
      : undefined,
    aplicar,
  });
  const alDia: PantallaAlDia = {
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
      filtro?.cancelar();
    },
  };
  return { pagina, alDia: alDia };
}

/** `aparte`: solo una parte de la página; lo demás lo lee otra. */
export function mirarQuirofano(o: OpcionesPagina, { aparte = false } = {}): PantallaQuirofano {
  const { releerUnos } = o;
  const aterrizo = () => alAterrizar.forEach((f) => f());
  const { pagina, alDia: suya } = mirarPagina(
    {
      ...o,
      releerUnos:
        releerUnos &&
        ((c, hasta, desde) =>
          releerUnos(c, hasta, desde)?.then((listo) => {
            if (listo) aterrizo();
            return listo;
          }) ?? null),
    },
    () => false,
  );
  const esta: PantallaQuirofano = {
    ...suya,
    refrescoTermino() {
      suya.refrescoTermino();
      aterrizo();
    },
    releer: () => pagina.anotar({ clase: "cirugia", sujeto: null, dia: null }, null, false),
    cancelar() {
      quirofanos.delete(esta);
      suya.cancelar();
    },
  };
  if (!aparte) quirofanos.add(esta);
  return esta;
}

export function mirarPantalla(o: OpcionesPantalla): PantallaAlDia {
  const { cursor, comun } = comunDe(o);
  const { alDia: suya } = mirarPagina(o, () => quirofanos.size > 0);
  const porPaciente: Mirando = o.mirar({
    ...comun,
    cursor: cursor(),
    interesa: esDeUnPaciente,
    aplicar: (c, hasta) => {
      o.cambiaron(pacientesDe(c), hasta);
      // Cada lectura de la ficha reintenta la suya si falla.
      porPaciente.atendido();
    },
  });

  return {
    ...suya,
    comparar: () => ([...quirofanos][0] ?? suya).comparar(),
    cancelar() {
      suya.cancelar();
      porPaciente.dejar();
    },
  };
}
