/**
 * Las dos imágenes del operado (Ángel, 25 dic 2026): «Lesión, antes» (rx_lesion) y «Control, después»
 * (rx_control), cada una con su foto o con «No aplica», que se puede cambiar (1314). En un operado no
 * hay más renglones de imagen que esos dos ni va la lesión en el protocolo prequirúrgico.
 * Sin pantalla, sin reloj: dice qué pendiente manda en cada renglón y cuáles ya no salen en otra lista.
 */
import type { PendienteAbierto } from "./fila";
import type { RenglonHistorial } from "./historial";
import type { Adjunto, FotosDePendiente } from "./laboratorios";

export type TipoImagenDelOperado = "rx_lesion" | "rx_control";

export const TITULO_IMAGEN: Readonly<Record<TipoImagenDelOperado, string>> = {
  rx_lesion: "Lesión, antes",
  rx_control: "Control, después",
};

type Abierto = Pick<PendienteAbierto, "id" | "tipo" | "creado_en" | "descripcion" | "datos">;

export interface ImagenDelOperado<A extends Abierto = PendienteAbierto> {
  tipo: TipoImagenDelOperado;
  /** El pendiente que manda, si sigue abierto. */
  abierto: A | null;
  /** …o ya contestado. Sin ninguno de los dos, nadie ha contestado esta imagen. */
  hecho: RenglonHistorial | null;
  noAplica: boolean;
  /** Sus fotos vivas. Con «No aplica» no se enseñan (siguen guardadas). */
  fotos: Adjunto[];
}

export interface ImagenesDelOperado<A extends Abierto = PendienteAbierto> {
  lesion: ImagenDelOperado<A>;
  control: ImagenDelOperado<A>;
  /** Los pendientes de estos renglones: no se repiten en ninguna otra lista de la ficha. */
  ids: ReadonlySet<string>;
}

/** ¿El control abierto es el resultado de la cirugía? (app.momento_de_estudio, 1129). */
const deLaCirugia = (x: Abierto) =>
  typeof x.datos?.cirugia_id === "string" || x.datos?.resultado === true;

/**
 * Null si no está operado: su lesión es del protocolo y un estudio de imagen que se le pida, un
 * pendiente como los demás. Quien subió operado de
 * consulta externa sin cirugía ligada no cuenta como operado en la base, pero su control sí es de
 * resultado: basta para tener los dos renglones.
 */
export function imagenesDelOperado<A extends Abierto>(o: {
  operado: boolean | undefined;
  pendientes: readonly A[];
  /** Los contestados del internamiento (protocolo y otros); los abiertos se ignoran. */
  historial: readonly RenglonHistorial[];
  fotos: readonly FotosDePendiente[];
}): ImagenesDelOperado<A> | null {
  type Candidato = { abierto: A | null; hecho: RenglonHistorial | null; en: string; rango: number };
  // El censo y el historial se leen por separado. Un pendiente cerrado no se reabre (cada cambio es otra fila): si uno
  // de los dos lo trae contestado, esa lectura es la más nueva.
  const cerrados = new Set(o.historial.filter((r) => r.estado !== "abierto").map((r) => r.id));
  const candidatos = (tipo: TipoImagenDelOperado): Candidato[] => [
    ...o.pendientes
      .filter((x) => x.tipo === tipo && !cerrados.has(x.id))
      .map((x) => ({
        abierto: x,
        hecho: null,
        en: x.creado_en,
        rango: deLaCirugia(x) ? 2 : x.descripcion ? 0 : 1,
      })),
    ...o.historial
      .filter((r) => r.tipo === tipo && r.estado !== "abierto")
      .map((r) => ({
        abierto: null,
        hecho: r,
        en: r.creado_en,
        rango: r.momento === "resultado" ? 2 : r.descripcion ? 0 : 1,
      })),
  ];
  const controles = candidatos("rx_control");
  const operado = o.operado === true || controles.some((c) => c.rango === 2);
  if (!operado) return null;

  /** El del resultado de la cirugía; si no hay, el que no pide nada en particular; el más nuevo. */
  const elegir = (tipo: TipoImagenDelOperado, lista: Candidato[]): ImagenDelOperado<A> => {
    const c =
      [...lista].sort(
        (a, b) =>
          (tipo === "rx_control" ? b.rango - a.rango : 0) || Date.parse(b.en) - Date.parse(a.en),
      )[0] ?? null;
    const id = c?.abierto?.id ?? c?.hecho?.id ?? null;
    const noAplica = Boolean(
      c?.hecho && (c.hecho.cierre_decision === "no_aplica" || c.hecho.estado === "cancelado"),
    );
    const fotos = noAplica
      ? []
      : (o.fotos.find((f) => f.pendiente_id === id)?.fotos ?? c?.hecho?.fotos ?? []).filter(
          (a) => !a.anulado_en,
        );
    return { tipo, abierto: c?.abierto ?? null, hecho: c?.hecho ?? null, noAplica, fotos };
  };
  const lesion = elegir("rx_lesion", candidatos("rx_lesion"));
  const control = elegir("rx_control", controles);
  const ids = new Set([lesion, control].flatMap((i) => i.abierto?.id ?? i.hecho?.id ?? []));
  return { lesion, control, ids };
}

type Contestada = { abierto: unknown; hecho: unknown; fotos: readonly unknown[] };

/**
 * ¿A la imagen le falta su foto o su «No aplica»? También si nadie la ha contestado y aún no tiene
 * pendiente. Lo contestado sin foto («Ya está») ya no falta.
 */
export const faltaImagen = (i: Contestada) => i.hecho === null && i.fotos.length === 0;

/** El encabezado plegado: «Faltan las fotos de la lesión y de control», la que falte o «Completo». */
export function resumenImagenes(i: { lesion: Contestada; control: Contestada }): string {
  const lesion = faltaImagen(i.lesion);
  const control = faltaImagen(i.control);
  if (lesion && control) return "Faltan las fotos de la lesión y de control";
  if (lesion) return "Falta la foto de la lesión";
  if (control) return "Falta la foto de control";
  return "Completo";
}
