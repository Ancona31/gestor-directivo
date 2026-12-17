/**
 * «Resultados» de la tarjeta del pase (p16): los laboratorios en tabla por toma (la más reciente a
 * la izquierda) con su gráfica chica, armados del histórico de laboratorios que la app ya lee
 * (`app.historico_laboratorios`, 0710). Puro.
 */
import { estadoValor, type ClaveParametro, type Historico } from "@/lib/dominio/historico-labs";
import { paredEnZona } from "@/lib/dominio/fechas";

export interface CeldaToma {
  texto: string;
  fuera: boolean;
}

export interface FilaTomas {
  id: string;
  clave: ClaveParametro | null;
  nombre: string;
  unidad: string;
  /** Una por toma mostrada (null sin valor en esa toma). */
  celdas: (CeldaToma | null)[];
  /** Los últimos valores graficables, del más viejo al más reciente (para la gráfica chica). */
  serie: number[];
  /** El último valor de la serie está fuera de rango. */
  ultimoFuera: boolean;
}

export interface TablaTomas {
  /** Las tomas mostradas, la más reciente primero. */
  tomas: { id: string; en: string; conHora: boolean }[];
  filas: FilaTomas[];
  /** Cuántas tomas hay en el internamiento. */
  total: number;
}

/**
 * Las últimas `n` tomas. Primero los parámetros de la tarjeta (en el orden que eligió el jefe) y
 * luego los demás que tengan algún valor en esas tomas.
 */
export function tablaDeTomas(
  h: Historico,
  orden: readonly ClaveParametro[],
  n: number,
): TablaTomas {
  const tomas = [...h.tomas].reverse().slice(0, n);
  const ids = tomas.map((t) => t.id);
  const filas = h.filas
    .map((f) => {
      const celdas = ids.map((id): CeldaToma | null => {
        const c = (f.celdas[id] ?? []).find((x) => !x.anulado);
        if (!c) return null;
        return {
          texto: c.texto,
          fuera:
            f.clave !== null && c.valor !== null && estadoValor(f.clave, c.valor, h.config) !== 0,
        };
      });
      const serie = f.clave ? (h.series[f.clave] ?? []).slice(-8).map((m) => m.valor) : [];
      const ultimo = serie.at(-1);
      return {
        id: f.id,
        clave: f.clave,
        nombre: f.nombre,
        unidad: f.unidad,
        celdas,
        serie,
        ultimoFuera:
          f.clave !== null && ultimo !== undefined && estadoValor(f.clave, ultimo, h.config) !== 0,
      };
    })
    .filter((f) => f.celdas.some(Boolean));
  const lugar = (f: FilaTomas) => {
    const i = f.clave ? orden.indexOf(f.clave) : -1;
    return i < 0 ? orden.length : i;
  };
  filas.sort((a, b) => lugar(a) - lugar(b));
  return {
    tomas: tomas.map((t) => ({ id: t.id, en: t.tomadoEn, conHora: t.conHora })),
    filas,
    total: h.tomas.length,
  };
}

/** Encabezado de una toma: «Hoy» / «Ayer» / «9 dic» y, si tiene, la hora. */
export function encabezadoToma(
  t: { en: string; conHora: boolean },
  hoy: string,
  zona: string | null,
): { dia: string; hora: string | null } {
  const pared = paredEnZona(new Date(t.en), zona);
  const dia = pared.slice(0, 10);
  const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const meses = [
    "ene",
    "feb",
    "mar",
    "abr",
    "may",
    "jun",
    "jul",
    "ago",
    "sep",
    "oct",
    "nov",
    "dic",
  ];
  return {
    dia:
      dia === hoy
        ? "Hoy"
        : dia === ayer
          ? "Ayer"
          : `${Number(dia.slice(8, 10))} ${meses[Number(dia.slice(5, 7)) - 1]}`,
    hora: t.conHora ? pared.slice(11, 16) : null,
  };
}

/** Los puntos de la gráfica chica (ancho × alto), o null con menos de dos valores. */
export function puntosSerie(serie: readonly number[], ancho: number, alto: number): string | null {
  if (serie.length < 2) return null;
  let min = Math.min(...serie);
  let max = Math.max(...serie);
  if (max === min) {
    max += 1;
    min -= 1;
  }
  const margen = 2;
  return serie
    .map((v, i) => {
      const x = margen + (i * (ancho - 2 * margen)) / (serie.length - 1);
      const y = alto - margen - ((v - min) / (max - min)) * (alto - 2 * margen);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
