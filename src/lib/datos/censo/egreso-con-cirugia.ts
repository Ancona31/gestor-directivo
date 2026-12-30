/**
 * La cirugía programada de quien se va a egresar (1590): leerla y traducir lo que contestan el egreso y «Deshacer». Lo que se quita
 * y lo que regresa lo decide la base, en el mismo guardado.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  ETIQUETA_MOTIVO_EGRESO,
  type CirugiaDelEgreso,
  type CirugiaDelPlan,
  type CirugiaDeRegreso,
  type CirugiaQuitada,
  type CirugiaVista,
  type MotivoPrevisto,
  type MotivoDelEgreso,
} from "@/lib/dominio/censo/egreso-con-cirugia";
import type { Json } from "@/tipos/bd";
import { errorCenso } from "./errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Crudo = Record<string, unknown>;

const crudos = (x: unknown, clave: string): Crudo[] => {
  const lista = (x as Crudo | null | undefined)?.[clave];
  return Array.isArray(lista) ? (lista as Crudo[]) : [];
};
const texto = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const lugar = (c: Crudo) => ({
  que: texto(c.que) ?? "Cirugía",
  sala: texto(c.sala),
  fecha: texto(c.fecha),
  hora: texto(c.hora),
});
const material = <T>(c: Crudo, y: (m: Crudo) => T): (T & { que: string }) | null => {
  const m = c.material as Crudo | null | undefined;
  return m ? { que: texto(m.que) ?? "Material", ...y(m) } : null;
};

const motivoValido = (x: unknown): MotivoDelEgreso | undefined =>
  typeof x === "string" && Object.hasOwn(ETIQUETA_MOTIVO_EGRESO, x)
    ? (x as MotivoDelEgreso)
    : undefined;

const previstoDe = (x: unknown): MotivoPrevisto | null => {
  const m = x as Crudo | null | undefined;
  const motivo = motivoValido(m?.motivo);
  const en = texto(m?.en);
  return m && motivo && en
    ? { motivo, en, detalle: texto(m.detalle), destino: texto(m.destino), igual: m.igual === true }
    : null;
};

/** Sin cirugías, el egreso es el de siempre. `previsto`: el motivo ya dicho, si esperaba la ambulancia. */
export interface LoDeSuCirugia {
  cirugias: CirugiaDelEgreso[];
  previsto: MotivoPrevisto | null;
}

/** Las cirugías abiertas del paciente y el motivo que ya se hubiera dicho. */
export async function leerCirugiasDelEgreso(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<LoDeSuCirugia> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("cirugias_para_egreso", { p_estancia: estanciaId });
  if (error) throw errorCenso(error);
  return { cirugias: abiertasDe(data), previsto: previstoDe((data as Crudo | null)?.previsto) };
}

/** Las cirugías abiertas, como las contestan `cirugias_para_egreso` y `cirugias_para_retirar`. */
export const abiertasDe = (x: unknown): CirugiaDelEgreso[] =>
  crudos(x, "cirugias").map((c) => ({
    id: String(c.cirugia_id),
    ...lugar(c),
    esHoy: c.es_hoy === true,
    porCerrar: c.por_cerrar === true,
    ...(c.urgencia === true ? { urgencia: true } : {}),
    material: material(c, (m) => ({ confirmado: m.confirmado === true })),
  }));

/** Las de consulta externa que solo se separan del ingreso (1476). */
export const separadasDe = (x: unknown) =>
  crudos(x, "separadas").map((c) => ({ que: lugar(c).que, fecha: texto(c.fecha) }));

/** null: era un egreso repetido y esta vez no quitó nada. */
export const quitadasDe = (x: unknown): CirugiaQuitada[] | null =>
  x
    ? crudos(x, "quitadas").map((c) => ({
        ...lugar(c),
        material: material(c, (m) => ({ cancelado: m.cancelado === true })),
      }))
    : null;

const RESULTADOS: readonly CirugiaDeRegreso["resultado"][] = [
  "en_su_lugar",
  "por_programar",
  "sin_cambio",
];
export const regresadasDe = (x: unknown): CirugiaDeRegreso[] =>
  crudos(x, "cirugias").map((c) => ({
    ...lugar(c),
    resultado: RESULTADOS.find((r) => r === c.resultado) ?? "sin_cambio",
    motivo: texto(c.motivo),
    texto: texto(c.texto) ?? "",
    material: material(c, (m) => ({ igual: m.resultado === "igual" })),
  }));

export const vistasValidas = (x: unknown): CirugiaVista[] =>
  (Array.isArray(x) ? (x as (CirugiaVista | null)[]) : []).flatMap((v) =>
    v && UUID.test(String(v.id))
      ? [
          {
            id: v.id,
            sala: texto(v.sala),
            fecha: texto(v.fecha),
            hora: texto(v.hora),
            // Sin él (una pantalla de antes), la base no lo compara.
            ...(v.material === undefined
              ? {}
              : {
                  material: v.material && {
                    que: texto(v.material.que) ?? "Material",
                    confirmado: v.material.confirmado === true,
                  },
                }),
          },
        ]
      : [],
  );
export const vistasParaLaBase = (vistas: readonly CirugiaVista[]) =>
  vistas.map(({ id, ...x }) => ({ cirugia_id: id, ...x }));

/** Lo que llega del navegador, con su forma; si no viene, no se veía ninguna. */
export function cirugiaDelPlanValida(x: CirugiaDelPlan | undefined): CirugiaDelPlan {
  return {
    motivo: motivoValido(x?.motivo),
    detalle: texto(x?.detalle)?.trim() || undefined,
    vistas: vistasValidas(x?.vistas),
    ...(x?.previsto === undefined ? {} : { previsto: texto(x.previsto) }),
  };
}

export const cirugiaParaLaBase = (c: CirugiaDelPlan): Json => ({
  motivo: c.motivo ?? null,
  detalle: c.detalle ?? null,
  vistas: vistasParaLaBase(c.vistas),
  ...(c.previsto === undefined ? {} : { previsto: c.previsto }),
});
