"use server";

import { refresh } from "next/cache";
import {
  agregarLaboratorio,
  anularArchivo,
  anularLaboratorioPersonalizado,
  corregirLaboratorio,
  ErrorCenso,
  leerAdjuntos,
  leerLaboratoriosPersonalizados,
  leerSugerenciasLaboratorio,
} from "@/lib/datos/censo";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import type {
  Adjunto,
  LabPersonalizado,
  ModalidadEstudio,
  SugerenciaLaboratorio,
} from "@/lib/dominio/censo";
import {
  confirmarSubidaAdjunto,
  prepararSubidaAdjunto,
  registrarAdjuntoCompartido,
  urlDeAdjunto,
  type EntradaAdjunto,
} from "@/lib/servidor/adjuntos";
import type { Resultado } from "./acciones";

/**
 * Laboratorios personalizados y adjuntos (estudios y documentos) desde la ficha, con la sesión
 * de quien captura. La base decide: servicio, cuota por estancia, topes, anulación solo del jefe.
 * El archivo nunca pasa por aquí: el navegador lo sube directo a Storage con la URL firmada.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

type Cliente = NonNullable<Awaited<ReturnType<typeof capturaVigente>>>["cliente"];

/** Mensaje claro de la base; "cuota" marca el límite de adjuntos del internamiento. */
function mensaje(e: unknown): { error: string; cuota?: boolean } {
  if (e instanceof ErrorCenso) return { error: e.message, cuota: e.codigo === "cuota_adjuntos" };
  const texto = e instanceof Error ? e.message : "";
  if (/límite de adjuntos/i.test(texto)) {
    return { error: texto.replace(/^No se pudo reservar el adjunto: /, ""), cuota: true };
  }
  if (/permission|permiso|42501/i.test(texto)) {
    return { error: "Tu sesión no tiene permiso para este paciente." };
  }
  return { error: "No se pudo completar. Revisa la conexión y vuelve a intentarlo." };
}

async function conSesion<T>(
  hacer: (c: Cliente) => Promise<T>,
  refrescar = false,
): Promise<Resultado<T> & { cuota?: boolean }> {
  const s = await capturaVigente();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await hacer(s.cliente);
    if (refrescar) refresh();
    return { ok: true, valor };
  } catch (e) {
    return { ok: false, ...mensaje(e) };
  }
}

// ── Laboratorios personalizados ────────────────────────────────────────────────
export async function leerLabsAccion(
  estanciaId: string,
): Promise<Resultado<{ labs: LabPersonalizado[]; sugerencias: SugerenciaLaboratorio[] }>> {
  return conSesion(async (c) => {
    const [labs, sugerencias] = await Promise.all([
      leerLaboratoriosPersonalizados(c, estanciaId),
      leerSugerenciasLaboratorio(c).catch(() => [] as SugerenciaLaboratorio[]),
    ]);
    return { labs, sugerencias };
  });
}

export interface DatosLab {
  nombre: string;
  valor: string;
  unidad: string | null;
  /** ISO. */
  tomadoEn: string;
}

export async function agregarLabAccion(
  estanciaId: string,
  datos: DatosLab,
  clave: string,
): Promise<Resultado> {
  return conSesion(async (c) => {
    await agregarLaboratorio(c, estanciaId, datos, clave);
    return undefined;
  }, true);
}

export async function corregirLabAccion(
  laboratorioId: string,
  datos: DatosLab,
  version: number,
): Promise<Resultado> {
  return conSesion(async (c) => {
    await corregirLaboratorio(c, laboratorioId, datos, version);
    return undefined;
  }, true);
}

export async function anularLabAccion(laboratorioId: string, motivo: string): Promise<Resultado> {
  if (!motivo.trim()) return { ok: false, error: "Escribe el motivo." };
  return conSesion(async (c) => {
    await anularLaboratorioPersonalizado(c, laboratorioId, motivo.trim());
    return undefined;
  }, true);
}

// ── Adjuntos ───────────────────────────────────────────────────────────────────
export async function leerAdjuntosAccion(estanciaId: string): Promise<Resultado<Adjunto[]>> {
  return conSesion((c) => leerAdjuntos(c, estanciaId));
}

export type DatosAdjunto =
  | {
      tipo: "estudio";
      mime: "image/jpeg";
      bytes: number;
      modalidad: ModalidadEstudio;
      descripcion?: string;
    }
  | { tipo: "documento"; mime: "application/pdf"; bytes: number; titulo: string; paginas: number };

/** Reserva (cuota y datos) y firma la subida. El navegador sube con PUT a `urlFirmada`. */
export async function prepararAdjuntoAccion(
  estanciaId: string,
  datos: DatosAdjunto,
): Promise<Resultado<{ archivoId: string; urlFirmada: string }> & { cuota?: boolean }> {
  return conSesion(async (c) => {
    const entrada: EntradaAdjunto =
      datos.tipo === "estudio"
        ? {
            tipo: "estudio",
            mime: datos.mime,
            bytes: datos.bytes,
            modalidad: datos.modalidad,
            descripcion: datos.descripcion?.trim() || undefined,
          }
        : {
            tipo: "documento",
            mime: datos.mime,
            bytes: datos.bytes,
            titulo: datos.titulo.trim(),
            paginas: datos.paginas,
          };
    const p = await prepararSubidaAdjunto(c, estanciaId, entrada);
    return { archivoId: p.archivoId, urlFirmada: p.urlFirmada };
  });
}

/** Tras el PUT: el servidor calcula el SHA-256 y la base confirma tamaño y tipo. */
export async function confirmarAdjuntoAccion(archivoId: string): Promise<Resultado> {
  return conSesion(async (c) => {
    await confirmarSubidaAdjunto(c, archivoId);
    return undefined;
  }, true);
}

/** URL firmada de 60 s para ver (o descargar: queda como "exportar"); la apertura se registra. */
export async function urlAdjuntoAccion(
  archivoId: string,
  descarga = false,
): Promise<Resultado<{ url: string; mime: string }>> {
  return conSesion(async (c) => {
    const r = await urlDeAdjunto(c, archivoId, { descarga });
    return { url: r.url, mime: r.mime };
  });
}

/** Antes de abrir el menú de compartir del teléfono: queda registrado aunque se cancele. */
export async function registrarCompartidoAccion(archivoId: string): Promise<Resultado> {
  return conSesion(async (c) => {
    await registrarAdjuntoCompartido(c, archivoId);
    return undefined;
  });
}

/** Solo el jefe (la base lo exige), con motivo. */
export async function anularAdjuntoAccion(archivoId: string, motivo: string): Promise<Resultado> {
  if (!motivo.trim()) return { ok: false, error: "Escribe el motivo." };
  return conSesion(async (c) => {
    await anularArchivo(c, archivoId, motivo.trim());
    return undefined;
  }, true);
}
