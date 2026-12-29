import {
  colsDeClave,
  columnasDeTerminacion,
  columnasDe,
  letraDeColumna,
  partesDeClave,
  rellenarCombinadas,
  terminacionDe,
  textoCelda,
  type Lectura,
  type LibroLeido,
  type RenglonExcel,
  type ResultadoLectura,
} from "./excel";

/** Un renglón del archivo para comprobar la lectura: cómo venía la clave y cómo quedó. */
export interface EjemploExcel {
  renglon: RenglonExcel;
  hoja: string;
  /** Las celdas de la clave como venían, con su encabezado («GPO»: «60»). */
  celdas: { encabezado: string; valor: string }[];
  /** La clave en trozos: los ceros que puso la app y lo que ya traía. null si no se pudo armar. */
  trozos: { texto: string; agregado: boolean }[] | null;
  /** Cuántos ceros se agregaron. */
  ceros: number;
  /** Lo que traía además de la clave del catálogo («.00.01»): se guarda y no se compara. */
  terminacion: string | null;
}

const EJEMPLOS = 3;
const LARGOS = [3, 3, 4];

/** «060.046.0315» en trozos, marcando los ceros que no venían. */
function trozosDe(partes: readonly string[]): NonNullable<EjemploExcel["trozos"]> {
  return partes
    .flatMap((p, i) => [
      { texto: i ? "." : "", agregado: false },
      { texto: "0".repeat(LARGOS[i] - p.length), agregado: true },
      { texto: p, agregado: false },
    ])
    .filter((t) => t.texto);
}

/**
 * Hasta tres renglones que sirvan para comprobar, en el orden del archivo: si hay, uno al que se le
 * agregaron ceros y uno con terminación, y los demás de grupos distintos. Los que no traen clave válida, solo si no hay otros.
 */
export function ejemplosDeLectura(
  libro: LibroLeido,
  l: Lectura,
  leido: ResultadoLectura,
): EjemploExcel[] {
  const clave = l.acomodo.clave;
  if (!clave) return [];
  const filas = rellenarCombinadas(libro.hojas[l.hoja]);
  const encabezados = columnasDe(libro, l);
  const aparte = columnasDeTerminacion(filas, l);
  const cols = [...colsDeClave(clave), ...aparte];
  const cerosDe = (r: RenglonExcel) => {
    const partes = r.clave ? partesDeClave(filas[r.fila - 1], clave) : null;
    return partes ? partes.reduce((n, p, i) => n + LARGOS[i] - p.length, 0) : 0;
  };
  const orden = [
    ...leido.renglones.filter((r) => r.clave),
    ...leido.renglones.filter((r) => !r.clave),
  ];
  const elegidos: RenglonExcel[] = [];
  const conCeros = orden.find((r) => cerosDe(r) > 0);
  if (conCeros) elegidos.push(conCeros);
  const conTerminacion = orden.find(
    (r) => r.clave && terminacionDe(filas[r.fila - 1], clave, aparte),
  );
  if (conTerminacion && conTerminacion !== conCeros) elegidos.push(conTerminacion);
  const poner = (sirve: (r: RenglonExcel) => boolean) => {
    for (const r of orden) {
      if (elegidos.length >= EJEMPLOS) return;
      if (!elegidos.includes(r) && sirve(r)) elegidos.push(r);
    }
  };
  poner((r) => r.clave !== null && !elegidos.some((e) => e.grupo === r.grupo));
  poner(() => true);
  return elegidos
    .sort((a, b) => a.fila - b.fila)
    .map((r) => {
      const partes = r.clave ? partesDeClave(filas[r.fila - 1], clave) : null;
      return {
        renglon: r,
        hoja: libro.hojas[l.hoja].nombre,
        celdas: cols.map((c) => ({
          encabezado: encabezados[c]?.texto || `Columna ${letraDeColumna(c)}`,
          valor: textoCelda(filas[r.fila - 1]?.[c]),
        })),
        trozos: partes ? trozosDe(partes) : null,
        ceros: cerosDe(r),
        terminacion: r.clave ? terminacionDe(filas[r.fila - 1], clave, aparte) : null,
      };
    });
}
