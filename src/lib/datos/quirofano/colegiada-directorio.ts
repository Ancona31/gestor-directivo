/**
 * Lecturas de Q4C (0991–0992) con el cliente de la sesión: el directorio de personas de la
 * colegiada (solo el moderador) y las actas (quien ve la colegiada). La unidad la pone la base;
 * nada viene del cliente. Nulo cuando la sesión no tiene permiso (la pantalla lo dice en llano).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { actaDeLaBase, type Acta } from "@/lib/dominio/quirofano/acta-colegiada";
import { directorioDeLaBase, type Directorio } from "@/lib/dominio/quirofano/colegiada-personas";

export async function leerDirectorio(cliente: ClienteSupabase): Promise<Directorio | null> {
  const { data, error } = await cliente.schema("app").rpc("directorio_colegiada");
  if (error) {
    if (error.code === "42501") return null;
    throw new Error("No se pudo leer el directorio de la colegiada.");
  }
  return directorioDeLaBase(data);
}

export interface ResumenActa {
  id: string;
  cicloId: string;
  numero: string;
  desde: string;
  hasta: string;
  juntaEn: string;
  cerradaEn: string | null;
  generadaEn: string;
  generadaPor: string | null;
  foto: { subidaEn: string; por: string | null } | null;
  anexos: { id: string; numero: string; generadaEn: string; cambios: number }[];
  cambiosSinAnexo: number;
}

export interface Actas {
  moderador: boolean;
  actas: ResumenActa[];
}

export function actasDeLaBase(datos: unknown): Actas {
  const d = (datos ?? {}) as Record<string, unknown>;
  const lista = Array.isArray(d.actas) ? d.actas : [];
  return {
    moderador: d.moderador === true,
    actas: lista.map((x) => {
      const a = x as Record<string, unknown>;
      const f = a.foto as Record<string, unknown> | null;
      return {
        id: String(a.id),
        cicloId: String(a.ciclo_id),
        numero: String(a.numero ?? ""),
        desde: String(a.desde ?? ""),
        hasta: String(a.hasta ?? ""),
        juntaEn: String(a.junta_en ?? ""),
        cerradaEn: a.cerrada_en ? String(a.cerrada_en) : null,
        generadaEn: String(a.generada_en ?? ""),
        generadaPor: a.generada_por ? String(a.generada_por) : null,
        foto: f ? { subidaEn: String(f.subida_en ?? ""), por: f.por ? String(f.por) : null } : null,
        anexos: (Array.isArray(a.anexos) ? a.anexos : []).map((n) => {
          const y = n as Record<string, unknown>;
          return {
            id: String(y.id),
            numero: String(y.numero ?? ""),
            generadaEn: String(y.generada_en ?? ""),
            cambios: Number(y.cambios ?? 0),
          };
        }),
        cambiosSinAnexo: Number(a.cambios_sin_anexo ?? 0),
      };
    }),
  };
}

export async function leerActas(cliente: ClienteSupabase): Promise<Actas | null> {
  const { data, error } = await cliente.schema("app").rpc("actas_colegiada");
  if (error) {
    if (error.code === "42501") return null;
    throw new Error("No se pudieron leer las actas.");
  }
  return actasDeLaBase(data);
}

/** Un acta o anexo tal como se generó; `exportar` al imprimir (queda en la bitácora). */
export async function leerActa(
  cliente: ClienteSupabase,
  id: string,
  accion: "ver" | "exportar",
): Promise<Acta | { error: "sin_permiso" | "no_existe" }> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("acta_colegiada", { p_acta: id, p_accion: accion });
  if (error) {
    if (error.code === "42501") return { error: "sin_permiso" };
    if (error.code === "P0002") return { error: "no_existe" };
    throw new Error("No se pudo leer el acta.");
  }
  return actaDeLaBase(data);
}
