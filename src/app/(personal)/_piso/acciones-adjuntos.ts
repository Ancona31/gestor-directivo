"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import {
  agregarLaboratorio,
  anularLaboratorioPersonalizado,
  capturarBateria,
  leerHistoricoLaboratorios,
  corregirLaboratorio,
  ErrorCenso,
  leerLaboratoriosPersonalizados,
  leerSugerenciasLaboratorio,
  pasarALaboratorios,
} from "@/lib/datos/censo";
import {
  capturaConNombre,
  capturaVigente,
  type ClienteDeCaptura,
} from "@/lib/datos/censo/exigir-captura";
import {
  cerrarConFotos,
  cerrarEstudioDeImagen,
  deshacerRespuestaDeImagen,
  fotosDelPendiente,
  fotosGuardadas,
  prepararEstudioDeImagen,
  responderEstudioDeImagen,
  type RespuestaDeImagen,
} from "@/lib/datos/censo/estudios-de-imagen";
import type { HistoricoCrudo } from "@/lib/dominio/historico-labs";
import type {
  Adjunto,
  EntradaBateria,
  LabAbierto,
  LabEnTexto,
  LabPersonalizado,
  ModalidadEstudio,
  PendienteDeLaCaptura,
  SugerenciaLaboratorio,
} from "@/lib/dominio/censo";
import {
  confirmarSubidaAdjunto,
  prepararSubidaAdjunto,
  type EntradaAdjunto,
} from "@/lib/servidor/adjuntos";
import type { Resultado } from "./acciones";
import { diagnosticarAdjunto, type PasoAdjunto } from "./errores-adjuntos";

/**
 * Laboratorios personalizados y adjuntos (estudios y documentos) desde la ficha, con la sesión
 * de quien captura. La base decide: servicio, cuota por estancia, topes, anulación solo del jefe.
 * El archivo nunca pasa por aquí: el navegador lo sube directo a Storage con la URL firmada.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

type Cliente = ClienteDeCaptura;

/**
 * Mensaje claro de la base; "cuota" marca el límite de adjuntos del internamiento;
 * "viejo", que lo guardado ya cambió. Lo que no es
 * un error del censo se diagnostica por paso (errores-adjuntos.ts) y queda en el registro del
 * servidor, para saber en staging qué falló sin pedirle capturas a nadie.
 */
function mensaje(
  e: unknown,
  paso: PasoAdjunto,
): { error: string; cuota?: boolean; sesionVencida?: boolean; viejo?: boolean } {
  if (e instanceof ErrorCenso)
    return {
      error: e.message,
      cuota: e.codigo === "cuota_adjuntos",
      viejo: e.codigo === "conflicto_version",
    };
  const texto = e instanceof Error ? e.message : String(e);
  const d = diagnosticarAdjunto(texto, paso);
  if (!d.cuota) console.error(`[adjuntos] falló ${d.paso} (${d.codigo}): ${texto}`);
  return { error: d.error, cuota: d.cuota, sesionVencida: d.sesionVencida };
}

async function conSesion<T>(
  hacer: (c: Cliente) => Promise<T>,
  refrescar = false,
  paso: PasoAdjunto = "lectura",
): Promise<Resultado<T> & { cuota?: boolean; viejo?: boolean }> {
  // Leer no pide nombre; lo que escribe (refresca o sube) sí (0252).
  const escribe = refrescar || paso !== "lectura";
  const s = escribe ? await capturaConNombre() : await capturaVigente();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await hacer(s.cliente);
    if (refrescar) refresh();
    return { ok: true, valor };
  } catch (e) {
    const m = mensaje(e, paso);
    return m.sesionVencida
      ? { ok: false, error: m.error, sesionVencida: true }
      : { ok: false, error: m.error, cuota: m.cuota, viejo: m.viejo };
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

// ── Baterías (0145) ────────────────────────────────────────────────────────────
/** Histórico de laboratorios (0710): la hoja de gráfica y tabla. */
export async function leerHistoricoLabsAccion(
  estanciaId: string,
): Promise<Resultado<HistoricoCrudo | null>> {
  return conSesion((c) => leerHistoricoLaboratorios(c, estanciaId));
}

/**
 * Guarda la batería completa en una sola operación. `clave`: UUID del formulario abierto; el
 * reintento con la misma clave no duplica. Si falla, el mensaje lleva una referencia corta.
 */
export async function capturarBateriaAccion(
  estanciaId: string,
  entrada: EntradaBateria,
  clave: string,
  /** El pendiente que se recaba (0593): la base lo busca en el servicio de la sesión. */
  pendienteId?: string | null,
): Promise<
  Resultado<{
    bateriaId: string;
    repetido: boolean;
    pendiente: PendienteDeLaCaptura | null;
    labsAbiertos: LabAbierto[];
  }>
> {
  const ref = `(ref.: laboratorios · ${String(clave).slice(0, 8)})`;
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const x = await capturarBateria(s.cliente, estanciaId, entrada, clave, pendienteId);
    refresh();
    return {
      ok: true,
      valor: {
        bateriaId: x.bateriaId,
        repetido: x.repetido,
        pendiente: x.pendiente,
        labsAbiertos: x.labsAbiertos,
      },
    };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      if (e.codigo === "sin_permiso")
        return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
      return { ok: false, error: `${e.message} ${ref}` };
    }
    console.error(
      `[laboratorios] falló la batería ${ref}: ${e instanceof Error ? e.message : String(e)}`,
    );
    return {
      ok: false,
      error: `No se pudo guardar. Lo capturado sigue aquí; revisa la conexión y vuelve a intentarlo. ${ref}`,
    };
  }
}

/** «Pasar a laboratorios» (pedido 98): una persona revisó estudio, número, unidad y día. */
export async function pasarALaboratoriosAccion(
  texto: Pick<LabEnTexto, "pendiente_id" | "anotado_en">,
  entrada: EntradaBateria,
  clave: string,
) {
  return conSesion((c) => pasarALaboratorios(c, texto, entrada, clave), true);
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
export type DatosAdjunto =
  | {
      tipo: "estudio";
      mime: "image/jpeg";
      bytes: number;
      modalidad: ModalidadEstudio;
      descripcion?: string;
      /** Foto de un pendiente de imagen (tele de tórax, Rx de control): el pendiente (0135). */
      pendienteId?: string;
      /** Foto del estudio de la lesión o del resultado: su vista (1129). */
      vista?: "ap" | "lateral" | "corte";
    }
  | {
      tipo: "documento";
      mime: "application/pdf";
      bytes: number;
      titulo: string;
      paginas: number;
      /** Foto de VPO, VPA o ECG: el pendiente al que queda ligada (0120). */
      pendienteId?: string;
      /** Foto de la hoja de laboratorio: la batería a la que queda ligada (0145). */
      bateriaId?: string;
    };

/** Reserva (cuota y datos) y firma la subida. El navegador sube con PUT a `urlFirmada`. */
export async function prepararAdjuntoAccion(
  estanciaId: string,
  datos: DatosAdjunto,
): Promise<Resultado<{ archivoId: string; urlFirmada: string }> & { cuota?: boolean }> {
  return conSesion(
    async (c) => {
      const entrada: EntradaAdjunto =
        datos.tipo === "estudio"
          ? {
              tipo: "estudio",
              mime: datos.mime,
              bytes: datos.bytes,
              modalidad: datos.modalidad,
              descripcion: datos.descripcion?.trim() || undefined,
              pendienteId: datos.pendienteId,
              vista: datos.vista,
            }
          : {
              tipo: "documento",
              mime: datos.mime,
              bytes: datos.bytes,
              titulo: datos.titulo.trim(),
              paginas: datos.paginas,
              pendienteId: datos.pendienteId,
              bateriaId: datos.bateriaId,
            };
      const p = await prepararSubidaAdjunto(c, estanciaId, entrada);
      return { archivoId: p.archivoId, urlFirmada: p.urlFirmada };
    },
    false,
    "reserva",
  );
}

/**
 * Tras el PUT: el servidor calcula el SHA-256 y la base confirma tamaño y tipo. Refresca la ruta
 * (las listas de adjuntos del piso), salvo `refrescar: false`: el cierre de la cirugía sube las
 * fotos del resultado ya cerrada, y refrescar su ruta cambiaría el formulario por la vista de
 * «Cerrada» antes de mostrar su pantalla final.
 */
export async function confirmarAdjuntoAccion(
  archivoId: string,
  refrescar = true,
): Promise<Resultado<{ subidoEn: string | null }>> {
  return conSesion(
    async (c) => ({ subidoEn: (await confirmarSubidaAdjunto(c, archivoId)).subido_en }),
    refrescar !== false,
    "confirmacion",
  );
}

// ── Estudio de imagen con fotos (1129) ─────────────────────────────────────────
/**
 * Cierra el estudio de imagen (rx_lesion o rx_control) con sus fotos ya confirmadas: el embudo
 * de ingreso lo llama tras subirlas. La base comprueba que haya al menos una con vista. Con
 * `refrescar: false`, quien llama pide después los datos frescos («Completar ingreso», al salir). `guardado`: las fotos
 * de ese guardado y su clave, para que «Deshacer» regrese justo esas (1406).
 */
export async function cerrarEstudioConFotosAccion(
  pendienteId: string,
  refrescar = true,
  guardado?: { archivos: string[]; clave: string },
): Promise<
  // «cancelado»: mientras se subían, otra persona marcó «No aplica» en ese pendiente (1314).
  Resultado<{ pendienteId: string; estado: string; nota: string | null; repetido: boolean }>
> {
  return conSesion(
    async (c) => {
      const deSiempre = async () => {
        const { repetido, ...r } = await cerrarEstudioDeImagen(c, pendienteId, "fotos");
        return { ...r, cambio: !repetido };
      };
      const { cambio, ...r } = guardado
        ? await cerrarConFotos(c, { pendienteId, ...guardado }, deSiempre)
        : await deSiempre();
      return { ...r, repetido: !cambio };
    },
    refrescar !== false,
    "confirmacion",
  );
}

/** Las fotos de un pendiente, al abrir su tarjeta (1386). */
export async function fotosDelPendienteAccion(pendienteId: string): Promise<Resultado<Adjunto[]>> {
  return conSesion((c) => fotosDelPendiente(c, pendienteId));
}

/** El pendiente al que se ligan las fotos de una imagen del operado que aún no tenía ninguno. */
export async function prepararEstudioAccion(
  estanciaId: string,
  tipo: "rx_lesion" | "rx_control",
): Promise<Resultado<{ pendienteId: string }>> {
  return conSesion(
    async (c) => ({
      pendienteId: (await prepararEstudioDeImagen(c, { tipo, estanciaId })).pendienteId,
    }),
    false,
    "reserva",
  );
}

/** «Sí aplica» o «No aplica» de «Lesión, antes» o «Control, después» (1314). */
export async function responderEstudioAccion(
  d: Parameters<typeof responderEstudioDeImagen>[1],
): Promise<Resultado<RespuestaDeImagen>> {
  return conSesion((c) => responderEstudioDeImagen(c, d), true);
}

/** «Deshacer» de esa respuesta: vuelve justo a lo que había (1314). */
export async function deshacerRespuestaDeImagenAccion(
  pendienteId: string,
): Promise<Resultado<RespuestaDeImagen>> {
  return conSesion((c) => deshacerRespuestaDeImagen(c, pendienteId), true);
}

/** Cuántas fotos tiene ya el pendiente: «¿Quedó hecho?» no vuelve a pedir la guardada. */
export async function fotosGuardadasAccion(pendienteId: string): Promise<Resultado<number>> {
  return conSesion((c) => fotosGuardadas(c, pendienteId));
}
