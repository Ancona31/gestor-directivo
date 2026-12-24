"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import {
  agregarLaboratorio,
  anularLaboratorioPersonalizado,
  capturarBateria,
  leerBaterias,
  leerHistoricoLaboratorios,
  corregirLaboratorio,
  ErrorCenso,
  leerAdjuntos,
  leerEvolucionDeFotos,
  leerFotosDePendientes,
  leerHistorialPendientes,
  leerLaboratoriosPersonalizados,
  leerSugerenciasLaboratorio,
  leerUltimoPase,
} from "@/lib/datos/censo";
import {
  capturaConNombre,
  capturaVigente,
  type ClienteDeCaptura,
} from "@/lib/datos/censo/exigir-captura";
import { cerrarEstudioDeImagen } from "@/lib/datos/censo/estudios-de-imagen";
import type { HistoricoCrudo } from "@/lib/dominio/historico-labs";
import type {
  Adjunto,
  BateriaLeida,
  EntradaBateria,
  FotosDePendiente,
  HistorialPendientes,
  LabAbierto,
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
import type { EvolucionDeFotos } from "@/lib/dominio/evolucion-fotos";
import type { DatosEvidencia } from "@/lib/dominio/pase/evidencia";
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
 * Mensaje claro de la base; "cuota" marca el límite de adjuntos del internamiento. Lo que no es
 * un error del censo se diagnostica por paso (errores-adjuntos.ts) y queda en el registro del
 * servidor, para saber en staging qué falló sin pedirle capturas a nadie.
 */
function mensaje(
  e: unknown,
  paso: PasoAdjunto,
): { error: string; cuota?: boolean; sesionVencida?: boolean } {
  if (e instanceof ErrorCenso) return { error: e.message, cuota: e.codigo === "cuota_adjuntos" };
  const texto = e instanceof Error ? e.message : String(e);
  const d = diagnosticarAdjunto(texto, paso);
  if (!d.cuota) console.error(`[adjuntos] falló ${d.paso} (${d.codigo}): ${texto}`);
  return { error: d.error, cuota: d.cuota, sesionVencida: d.sesionVencida };
}

async function conSesion<T>(
  hacer: (c: Cliente) => Promise<T>,
  refrescar = false,
  paso: PasoAdjunto = "lectura",
): Promise<Resultado<T> & { cuota?: boolean }> {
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
      : { ok: false, error: m.error, cuota: m.cuota };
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
/** Baterías del internamiento y lo usado en el servicio (para "Agregar otro"). */
export async function leerBateriasAccion(
  estanciaId: string,
): Promise<Resultado<{ baterias: BateriaLeida[]; sugerencias: SugerenciaLaboratorio[] }>> {
  return conSesion(async (c) => {
    const [baterias, sugerencias] = await Promise.all([
      leerBaterias(c, estanciaId),
      leerSugerenciasLaboratorio(c).catch(() => [] as SugerenciaLaboratorio[]),
    ]);
    return { baterias, sugerencias };
  });
}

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

/** Lugar fijo: pendientes con foto (VPO, VPA, ECG, tele, Rx de control) y sus fotos. */
export async function leerFotosDePendientesAccion(
  estanciaId: string,
): Promise<Resultado<FotosDePendiente[]>> {
  return conSesion((c) => leerFotosDePendientes(c, estanciaId));
}

/** Evolución de las fotos de las series del paciente (0660): días, huecos y fotos. */
export async function leerEvolucionDeFotosAccion(
  estanciaId: string,
): Promise<Resultado<EvolucionDeFotos>> {
  return conSesion((c) => leerEvolucionDeFotos(c, estanciaId));
}

/**
 * «Evidencia reciente» de la tarjeta del pase (n2): los adjuntos del internamiento, sus series con
 * foto y desde cuándo cuenta «Desde el último pase». Solo metadatos (ninguna imagen se abre aquí:
 * cada miniatura pide su URL firmada y queda registrada, como en la ficha). Si no llegan las series
 * o el último pase, la tira se arma con lo que haya.
 */
export async function leerEvidenciaDelPaseAccion(
  estanciaId: string,
): Promise<Resultado<DatosEvidencia>> {
  return conSesion(async (c) => {
    const [adjuntos, evolucion, ultimoPase] = await Promise.all([
      leerAdjuntos(c, estanciaId),
      leerEvolucionDeFotos(c, estanciaId).catch(() => null),
      leerUltimoPase(c, estanciaId).catch(() => null),
    ]);
    return { adjuntos, evolucion, ultimoPase };
  });
}

/** Historial de pendientes de la ficha: protocolo siempre visible y "Otros" ya cerrados. */
export async function leerHistorialPendientesAccion(
  estanciaId: string,
): Promise<Resultado<HistorialPendientes>> {
  return conSesion((c) => leerHistorialPendientes(c, estanciaId));
}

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
): Promise<Resultado> {
  return conSesion(
    async (c) => {
      await confirmarSubidaAdjunto(c, archivoId);
      return undefined;
    },
    refrescar !== false,
    "confirmacion",
  );
}

// ── Estudio de imagen con fotos (1129) ─────────────────────────────────────────
/**
 * Cierra el estudio de imagen (rx_lesion o rx_control) con sus fotos ya confirmadas: el embudo
 * de ingreso lo llama tras subirlas. La base comprueba que haya al menos una con vista. Con
 * `refrescar: false`, quien llama pide después los datos frescos («Completar ingreso», al salir).
 */
export async function cerrarEstudioConFotosAccion(
  pendienteId: string,
  refrescar = true,
): Promise<Resultado<{ estado: string; nota: string | null }>> {
  return conSesion(
    async (c) => {
      const r = await cerrarEstudioDeImagen(c, pendienteId, "fotos");
      return { estado: r.estado, nota: r.nota };
    },
    refrescar !== false,
    "confirmacion",
  );
}
