/**
 * De qué pendiente es una hoja que se imprime desde «Formatos» (Ángel, 26 dic: imprimir desde ahí avanza
 * el pendiente). Los formatos no son por estudio (una hoja sirve para laboratorio y para rayos X), así
 * que se compara lo marcado en la hoja con lo que implica cada pendiente en «Falta pedir». Puro.
 */
import {
  enEsperaDelHilo,
  formatoDelPrimerTiempo,
  textoPendiente,
  tiempoDe,
  type PendienteAbierto,
} from "@/lib/dominio/censo";
import {
  seEmite,
  type Contenido,
  type ContenidoEstudios,
  type ContenidoReferencia,
  type ContenidoServicios,
  type ContenidoTransfusion,
  type Formato,
} from "./formatos";

/** Un pendiente en «Falta pedir», con la hoja que lo cumple. */
export interface PendientePorPedir {
  id: string;
  formato: Formato;
  texto: string;
  pidio: string | null;
  desde: string;
}

/** Los que están en «Falta pedir» y tienen hoja que emitir: los que «Formatos» puede avanzar. */
export function porPedirConHoja(
  pendientes: readonly Pick<
    PendienteAbierto,
    | "id"
    | "tipo"
    | "descripcion"
    | "datos"
    | "creado_en"
    | "nacio_en"
    | "creado_por"
    | "asignacion"
    | "solicitud"
    | "hilo"
  >[],
): PendientePorPedir[] {
  return pendientes.flatMap((x) => {
    const formato = formatoDelPrimerTiempo(x);
    return formato && seEmite(formato) && tiempoDe(x) === "pedir" && !enEsperaDelHilo(x.hilo)
      ? [
          {
            id: x.id,
            formato,
            texto: textoPendiente(x),
            pidio: x.creado_por?.nombre ?? null,
            desde: x.nacio_en ?? x.creado_en,
          },
        ]
      : [];
  });
}

/** De cuál es la hoja: de uno, hay que preguntar, o de ninguno. */
export type Avance<T = PendientePorPedir> = { avanza: T } | { pregunta: T[] } | null;

const llano = (x: string | undefined) =>
  (x ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();

/** Todo lo que pide está marcado, solo una parte, o nada. */
type Cubre = "todo" | "parte" | null;

const cuanto = (pedidas: readonly boolean[]): Cubre =>
  !pedidas.length || !pedidas.includes(true) ? null : pedidas.includes(false) ? "parte" : "todo";

/** El mismo texto, o uno dentro del otro («Cardiología» y «Cardiología · electrocardiograma»). */
function mismoTexto(hoja: string | undefined, pide: string | undefined): Cubre {
  const [a, b] = [llano(hoja), llano(pide)];
  // Sin con qué comparar no se adivina: se pregunta.
  if (!a || !b) return "parte";
  return a === b ? "todo" : a.includes(b) || b.includes(a) ? "parte" : null;
}

/** ¿La hoja pide lo de ese pendiente? `pide`: lo que su pendiente implica (`contenidoInicial`). */
export function cubreAlPendiente(formato: Formato, hoja: Contenido, pide: Contenido): Cubre {
  switch (formato) {
    case "estudios": {
      const [h, p] = [hoja as ContenidoEstudios, pide as ContenidoEstudios];
      const otros = llano(h.laboratorio?.otros);
      return cuanto([
        ...(p.rayos?.regiones ?? []).map((r) => Boolean(h.rayos?.regiones.includes(r))),
        ...(p.laboratorio?.estudios ?? []).map((e) => Boolean(h.laboratorio?.estudios.includes(e))),
        ...(p.laboratorio?.otros ? [otros.includes(llano(p.laboratorio.otros))] : []),
      ]);
    }
    case "servicios":
      return mismoTexto((hoja as ContenidoServicios).para, (pide as ContenidoServicios).para);
    case "referencia":
      return mismoTexto(
        (hoja as ContenidoReferencia).especialidad,
        (pide as ContenidoReferencia).especialidad,
      );
    case "transfusion":
      // La de donación y la de transfundir son la misma hoja con otro fin.
      return Boolean((hoja as ContenidoTransfusion).donacion) ===
        Boolean((pide as ContenidoTransfusion).donacion)
        ? "todo"
        : null;
    case "consentimiento":
      return "todo";
    default:
      return null;
  }
}

/**
 * Qué se hace con los pendientes que podrían ser de la hoja: uno que está completo, avanza solo; si hay
 * duda (varios, o la hoja pide solo una parte), se pregunta; ninguno, se imprime y no avanza nada.
 */
export function queAvanza<T extends { id: string }>(
  formato: Formato,
  hoja: Contenido,
  candidatos: readonly T[],
  implica: Readonly<Record<string, Contenido>>,
): Avance<T> {
  const posibles = candidatos.flatMap((x) => {
    const c = implica[x.id] ? cubreAlPendiente(formato, hoja, implica[x.id]) : null;
    return c ? [{ x, c }] : [];
  });
  if (!posibles.length) return null;
  return posibles.length === 1 && posibles[0].c === "todo"
    ? { avanza: posibles[0].x }
    : { pregunta: posibles.map((p) => p.x) };
}
