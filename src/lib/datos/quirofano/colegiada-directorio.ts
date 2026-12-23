/**
 * Lecturas de E4C (0991–0993) con el cliente de la sesión: el directorio de personas de la
 * colegiada (solo el moderador), las actas (quien ve la colegiada) y el enlace público (moderador).
 * La unidad la pone la base; nada viene del cliente. Nulo cuando la sesión no tiene permiso (la
 * pantalla lo dice en llano).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { actaDeLaBase, type Acta } from "@/lib/dominio/quirofano/acta-colegiada";
import { directorioDeLaBase, type Directorio } from "@/lib/dominio/quirofano/colegiada-personas";

export async function leerDirectorio(cliente: ClienteSupabase): Promise<Directorio | null> {
  const { data, error } = await cliente.schema("app").rpc("directorio_colegiada");
  if (error) {
    if (codigoDeSqlstate(error.code) === "sin_permiso") return null;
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
    if (codigoDeSqlstate(error.code) === "sin_permiso") return null;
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
    const codigo = codigoDeSqlstate(error.code);
    if (codigo === "sin_permiso") return { error: "sin_permiso" };
    if (codigo === "no_encontrado") return { error: "no_existe" };
    throw new Error("No se pudo leer el acta.");
  }
  return actaDeLaBase(data);
}

/** Lo que pide el panel de personas: el directorio y los datos de la hoja de códigos (Acceso). */
export async function leerPanelPersonas(
  cliente: ClienteSupabase,
  origen: string,
): Promise<{
  directorio: Directorio;
  hoja: { hospital: string; servicio: string; codigoHospital: string | null; origen: string };
} | null> {
  const [directorio, hospital] = await Promise.all([
    leerDirectorio(cliente),
    cliente.schema("app").rpc("hospital_de_la_colegiada"),
  ]);
  if (!directorio) return null;
  const h = hospital.data?.[0];
  return {
    directorio,
    hoja: {
      hospital: h?.hospital ?? "",
      servicio: h?.anfitrion ?? "Colegiada",
      codigoHospital: h?.codigo ?? null,
      origen,
    },
  };
}
