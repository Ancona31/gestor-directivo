"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import {
  anularPendiente,
  completarDatoDelIngreso,
  contestarAntecedente,
  deshacerAntecedente,
  type AntecedenteGuardado,
  corregirDiagnostico,
  crearPendiente,
  leerServiciosInterconsulta,
  deshacerAsignacion,
  deshacerBateria,
  deshacerFoto,
  deshacerPendiente,
  ErrorCenso,
  fallaCenso,
  leerCargaPorMedico,
  leerRegistroEstancia,
  marcarPendientesVistos,
  reasignarTratante,
  type CargaPorMedico,
  type DatoCompletado,
  marcarGrave,
  marcarPreparacion,
  resolverPendiente,
  type CambioRegistro,
  darDeAlta,
  cambiarFechaAlta,
  cancelarAlta,
  concluirManejoConjunto,
  reabrirManejoConjunto,
  diferirAlta,
  deshacerDiferirAlta,
  type AltaDiferida,
  type AltaGuardada,
  type DiaAlta,
} from "@/lib/datos/censo";
import { deshacerHechoConFotos } from "@/lib/datos/censo/estudios-de-imagen";
import {
  deshacerRegistro,
  leerCirugiasDelRegistro,
  retirarDelCenso,
} from "@/lib/datos/censo/registro-por-error";
import { sinRespuestaDeLaBase } from "@/lib/datos/censo/errores";
import { capturaConNombre, type ClienteDeCaptura } from "@/lib/datos/censo/exigir-captura";
import { leerDetallesDeResidentes } from "@/lib/datos/personal-lista";
import {
  armarPedido,
  SERVICIOS_DE_FABRICA,
  type PedidoPendiente,
  MAX_DIAS_ALTA,
  PREGUNTAS_ANTECEDENTE,
  complementoValido,
  leerRespuestaIngreso,
  type AntecedenteVisto,
  type PreguntaAntecedente,
  type LadoDiagnostico,
  type MotivoAnulacion,
  type TareaPreparacion,
  type YaHecho,
} from "@/lib/dominio/censo";
import type { CirugiaDeRegreso, CirugiaVista } from "@/lib/dominio/censo/egreso-con-cirugia";
import type { CirugiasDelRegistro, RegistroQuitado } from "@/lib/dominio/censo/registro-por-error";

/**
 * Operaciones de un toque de las pantallas del piso. Corren con la sesión de quien toca
 * (dispositivo del personal o jefe con su cuenta); la base (app.exigir_captura, RLS) es la
 * barrera. Cada una devuelve lo necesario para deshacerla y pide datos frescos al terminar.
 */

export type Resultado<T = undefined> =
  | { ok: true; valor: T }
  | {
      ok: false;
      error: string;
      sesionVencida?: boolean;
      /** Rechazado por cómo está ahora el paciente: lo que se ve ya cambió. */
      regla?: true;
      /** Otra persona ya lo cerró o ya lo avanzó (0591): aviso amable y datos frescos, no error. */
      yaHecho?: YaHecho;
      /** Alguien cambió antes el dato, o hay que confirmar lo que se quita: qué hay, quién y cuándo. */
      choque?: Choque;
    };

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

async function conCaptura<T>(
  hacer: (cliente: ClienteDeCaptura) => Promise<T>,
  refrescar = true,
  /** Sin respuesta de la base no se sabe si quedó: en vez de contestar que falló, la acción se cae. */
  caerSinRespuesta = false,
): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) {
    if (caerSinRespuesta) throw new Error("No se pudo comprobar la sesión");
    return NO_SE_PUDO_COMPROBAR;
  }
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await hacer(s.cliente);
    if (refrescar) refresh();
    return { ok: true, valor };
  } catch (e) {
    if (caerSinRespuesta && sinRespuestaDeLaBase(e)) throw e;
    if (e instanceof ErrorCenso) {
      // Con `choque`, la pantalla enseña qué hay y pide ella los datos frescos: no se le mueve lo que tiene abierto.
      if (!e.choque && (e.codigo === "conflicto_version" || e.codigo === "ya_hecho")) refresh();
      return fallaCenso(e);
    }
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}

/** «R2 · Guardia A» de cada residente del servicio, también de quien ya terminó su rotación. Solo lectura. */
export async function leerDetallesPersonalAccion(): Promise<Resultado<Record<string, string>>> {
  return conCaptura(leerDetallesDeResidentes, false);
}

/** Resolver con un toque. Devuelve el encadenado ("¿ya se tomaron?") si se abrió. */
export async function resolverPendienteAccion(
  pendienteId: string,
): Promise<Resultado<{ siguiente: string | null; cambio: boolean }>> {
  return conCaptura(async (c) => {
    const r = await resolverPendiente(c, pendienteId);
    return { siguiente: r.siguiente ? r.siguiente.id : null, cambio: !r.repetido };
  });
}

const esLista = (x: unknown): x is string[] =>
  Array.isArray(x) && x.every((y) => typeof y === "string");

/**
 * Contestar alergias, crónicas o anticoagulante desde la ficha o las listas: guarda la respuesta donde la guarda el
 * ingreso y cierra su pregunta (0310). Va con lo que se veía: agregar suma y quitar se confirma. Vacía es «Ninguna» solo
 * con `ninguna`; sin ella se quitó lo último y la pregunta se abre otra vez (1345).
 * El nombre es nuevo a propósito: la pantalla de la versión anterior (`contestarPreguntaAccion`) no manda lo que veía, y
 * al no encontrar su acción dice «Hay una versión nueva de la app» y se recarga.
 */
export async function guardarAntecedenteAccion(
  estanciaId: string,
  pregunta: PreguntaAntecedente,
  respuesta: string[],
  con: {
    visto: Visto<AntecedenteVisto>;
    ninguna: boolean;
    clave: string;
    confirmado?: string[];
  },
): Promise<Resultado<AntecedenteGuardado>> {
  if (
    !PREGUNTAS_ANTECEDENTE.includes(pregunta) ||
    !esLista(respuesta) ||
    !con?.visto ||
    typeof con.ninguna !== "boolean"
  )
    return { ok: false, error: "Elige una respuesta." };
  return conCaptura((c) => contestarAntecedente(c, estanciaId, pregunta, respuesta, con));
}

/** «Deshacer» de lo que se acaba de anotar; conserva lo que otra persona anotó en medio (1345). */
export async function deshacerPreguntaAccion(
  estanciaId: string,
  pregunta: PreguntaAntecedente,
  x: { deshace: string; clave: string },
): Promise<Resultado<{ quedo: string[] | null; abierta: boolean; leidoEn: string }>> {
  if (!PREGUNTAS_ANTECEDENTE.includes(pregunta) || !x?.deshace)
    return { ok: false, error: "Ese cambio no se puede deshacer." };
  return conCaptura((c) => deshacerAntecedente(c, estanciaId, pregunta, x));
}

/**
 * Un dato del ingreso que nació al cerrar su cirugía («Por completar»): lado, antecedentes, imagen
 * sin fotos o tratante. Lo que otra persona ya contestó no se pisa (`guardado: false`, con qué quedó).
 * No refresca: el embudo sigue con lo que devuelve y pide datos frescos una vez, al salir. Si el
 * diagnóstico cambió mientras tanto (conflicto), sí, para enseñar el de ahora.
 */
export async function completarIngresoAccion(
  estanciaId: string,
  respuesta: unknown,
): Promise<Resultado<DatoCompletado>> {
  const r = leerRespuestaIngreso(respuesta);
  if (!r) return { ok: false, error: "Elige una respuesta." };
  return conCaptura((c) => completarDatoDelIngreso(c, estanciaId, r), false);
}

export async function deshacerPendienteAccion(
  pendienteId: string,
  clave?: string,
): Promise<Resultado<{ pendienteId: string | null }>> {
  return conCaptura(async (c) => {
    return { pendienteId: await deshacerPendiente(c, pendienteId, clave) };
  });
}

/**
 * «Deshacer» de un hecho, con las fotos de ese mismo toque (1386, 1406). Si la base no contestó, la acción se cae a
 * propósito: queda el aviso «No sabemos si se guardó», con «Reintentar» y la misma clave.
 */
export async function deshacerHechoAccion(
  pendienteId: string,
  clave?: string,
): Promise<Resultado<{ fotoSeQueda: boolean; pendienteId: string | null }>> {
  return conCaptura((c) => deshacerHechoConFotos(c, pendienteId, clave), true, true);
}

/** «Deshacer» de asignar: `quedo`, a quien se le asignó (null: a quien lo tome) (1386). */
export async function deshacerAsignacionAccion(
  pendienteId: string,
  quedo: string | null,
  clave?: string,
): Promise<Resultado> {
  return conCaptura(async (c) => {
    await deshacerAsignacion(c, pendienteId, quedo, clave);
    return undefined;
  });
}

/** «Deshacer» de la foto que se acaba de guardar en un pendiente (1386). */
export async function deshacerFotoAccion(archivoId: string): Promise<Resultado> {
  return conCaptura(async (c) => {
    await deshacerFoto(c, archivoId);
    return undefined;
  });
}

/** «Deshacer» de la captura de laboratorios que se acaba de guardar (1386). */
export async function deshacerBateriaAccion(bateriaId: string): Promise<Resultado> {
  return conCaptura(async (c) => {
    await deshacerBateria(c, bateriaId);
    return undefined;
  });
}

/**
 * Anular un pendiente agregado por error (0141): motivo de un toque u "otro" con texto. Quien lo
 * agregó, en sus primeros 10 minutos; después, solo el jefe. Lo decide la base.
 */
export async function anularPendienteAccion(
  pendienteId: string,
  motivo: MotivoAnulacion,
  detalle?: string,
): Promise<Resultado> {
  const texto = detalle?.trim().replace(/\s+/g, " ");
  if (motivo === "otro" && !texto) return { ok: false, error: "Escribe el motivo." };
  return conCaptura(async (c) => {
    await anularPendiente(c, pendienteId, motivo, motivo === "otro" ? texto : undefined);
    return undefined;
  });
}

export async function marcarPreparacionAccion(
  cirugiaId: string,
  tarea: TareaPreparacion,
  hecho: boolean,
): Promise<Resultado> {
  return conCaptura(async (c) => {
    await marcarPreparacion(c, cirugiaId, tarea, hecho);
    return undefined;
  });
}

/**
 * Marcar grave exige motivo; quitarlo, no (queda en la bitácora a nombre de quien lo quita). Lleva la
 * versión del paciente que se vio: si otra persona lo cambió, no se pisa y se dice cómo está (1297).
 */
export async function marcarGraveAccion(
  estanciaId: string,
  grave: boolean,
  motivo?: string,
  version?: number,
): Promise<Resultado<{ version: number }>> {
  const limpio = motivo?.trim();
  if (grave && !limpio) return { ok: false, error: "Escribe el motivo." };
  return conCaptura(async (c) => {
    const e = await marcarGrave(
      c,
      estanciaId,
      grave,
      limpio,
      typeof version === "number" ? version : undefined,
    );
    return { version: e.version };
  });
}

/**
 * Corregir el diagnóstico desde la ficha: código CIE-10 y complemento (obligatorio). Mismos
 * permisos de captura que el resto de la ficha; la base lo deja en la auditoría y cierra los
 * pendientes de diagnóstico.
 */
export async function corregirDiagnosticoAccion(
  estanciaId: string,
  d: { cie10: string | null; complemento: string; lado: LadoDiagnostico | null; version?: number },
): Promise<Resultado<{ cambio: boolean }>> {
  const complemento = String(d?.complemento ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!complementoValido(complemento))
    return { ok: false, error: "Escribe el complemento diagnóstico." };
  return conCaptura(async (c) => {
    const r = await corregirDiagnostico(c, estanciaId, {
      cie10: d.cie10 ? String(d.cie10) : null,
      complemento,
      lado: d.lado ?? null,
      version: typeof d.version === "number" ? d.version : undefined,
    });
    return { cambio: r.cambio };
  });
}

/** Registro de cambios de la ficha ("Más"); solo lectura, no refresca. */
export async function leerRegistroAccion(estanciaId: string): Promise<Resultado<CambioRegistro[]>> {
  return conCaptura((c) => leerRegistroEstancia(c, estanciaId), false);
}

/**
 * Pendiente con lo que pregunta (u2): la interconsulta con su servicio y su ámbito, los donadores
 * con sus paquetes, o uno escrito con su categoría («Solicitar PCR de tuberculosis» →
 * Laboratorio). Del jefe si lo crea él. Servicio y unidad salen de la sesión, en la base.
 * Varios del mismo tipo para el mismo paciente valen (q1, 0605); `clave`, la del envío (se genera al
 * abrir el diálogo), hace que un doble toque o un reintento no dupliquen.
 */
const UUID_CLAVE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function crearPedidoAccion(
  estanciaId: string,
  pedido: PedidoPendiente,
  clave: string,
): Promise<Resultado<{ id: string; nombre: string }>> {
  const armado = armarPedido(pedido);
  if (!armado.ok) return { ok: false, error: armado.error };
  if (!UUID_CLAVE.test(clave)) return { ok: false, error: "No se entendió el pendiente." };
  const { nombre, tipo, descripcion, datos } = armado.valor;
  return conCaptura(async (c) => ({
    id: (await crearPendiente(c, estanciaId, tipo, { descripcion, datos, clave })).id,
    nombre,
  }));
}

/**
 * «¿A qué servicio?»: los del catálogo de interconsultas del servicio (los mismos de «Otro
 * servicio»); si no hay o falla la lectura, los de fábrica. Solo lectura.
 */
export async function leerServiciosAccion(): Promise<Resultado<string[]>> {
  return conCaptura(async (c) => {
    try {
      const lista = await leerServiciosInterconsulta(c);
      return lista.length ? lista : [...SERVICIOS_DE_FABRICA];
    } catch {
      return [...SERVICIOS_DE_FABRICA];
    }
  }, false);
}

/**
 * Al abrir la ficha: los pendientes nuevos que puso otra persona quedan vistos. La ficha conserva
 * en pantalla la marca de lo que era nuevo al abrirla. No vuelve a leer nada: las listas quitan la
 * marca en el momento (`vistos.ts`).
 */
export async function marcarVistosAccion(estanciaId: string): Promise<Resultado<number>> {
  return conCaptura((c) => marcarPendientesVistos(c, estanciaId), false);
}

/** Solo el jefe (la base lo exige): carga actual de cada médico de base para reasignar. */
export async function leerCargaAccion(): Promise<Resultado<CargaPorMedico>> {
  return conCaptura((c) => leerCargaPorMedico(c), false);
}

/**
 * Médico tratante (no mueve el rol): cambiar uno ya puesto es solo del jefe; vacío, lo elige
 * cualquiera que captura (1243; se ofrece en «Completar ingreso»). Lo decide la base.
 */
export async function reasignarAccion(estanciaId: string, medicoId: string): Promise<Resultado> {
  return conCaptura(async (c) => {
    await reasignarTratante(c, estanciaId, medicoId);
    return undefined;
  });
}

/**
 * Solo el jefe, con motivo: retira al paciente del censo por error, con la cirugía que se pidió en ese ingreso. `vistas`: las que
 * enseñó la tarjeta; si hay otra, no guarda y la contesta (1497).
 */
export async function retirarPorErrorAccion(
  estanciaId: string,
  motivo: string,
  vistas?: readonly CirugiaVista[],
): Promise<Resultado<RegistroQuitado>> {
  return conCaptura((c) => retirarDelCenso(c, estanciaId, motivo, vistas));
}

/** Las cirugías que se cancelan al retirarlo y las que conservan su lugar, para decirlo antes (1497). Solo lee. */
export async function leerCirugiasDelRegistroAccion(
  estanciaId: string,
): Promise<Resultado<CirugiasDelRegistro>> {
  return conCaptura((c) => leerCirugiasDelRegistro(c, estanciaId), false);
}

/** «Deshacer» de «Retirar por error» y de «Anular ingreso»: contesta su cama y qué pasó con su cirugía (1497). */
export async function deshacerRegistroAccion(
  estanciaId: string,
  registro: string | null,
): Promise<Resultado<{ cama: string | null; cirugias: CirugiaDeRegreso[] }>> {
  return conCaptura((c) => deshacerRegistro(c, estanciaId, registro));
}

// ── «Dar de alta» al paciente al corriente (0530) ──────────────────────────────
const UUID_ALTA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Forma del día pedido: 0–30 días o una fecha «AAAA-MM-DD» (la base valida el rango). */
function diaAltaValido(dia: unknown): DiaAlta | null {
  const d = dia as { dias?: unknown; fecha?: unknown } | null;
  if (
    d &&
    typeof d.dias === "number" &&
    Number.isInteger(d.dias) &&
    d.dias >= 0 &&
    d.dias <= MAX_DIAS_ALTA
  )
    return { dias: d.dias };
  if (d && typeof d.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.fecha))
    return { fecha: d.fecha };
  return null;
}

/** Inicia el alta (hoy o el día elegido). La base rechaza si todavía hay algo vivo. */
export async function darDeAltaAccion(
  estanciaId: string,
  dia: DiaAlta,
  clave?: string,
): Promise<Resultado<AltaGuardada>> {
  const d = diaAltaValido(dia);
  if (!UUID_ALTA.test(estanciaId) || !d) return { ok: false, error: "Elige para cuándo." };
  const k = clave && UUID_ALTA.test(clave) ? clave : undefined;
  return conCaptura((c) => darDeAlta(c, estanciaId, d, k));
}

/** Cambia el día del alta iniciada. */
export async function cambiarFechaAltaAccion(
  altaId: string,
  dia: DiaAlta,
): Promise<Resultado<AltaGuardada>> {
  const d = diaAltaValido(dia);
  if (!UUID_ALTA.test(altaId) || !d) return { ok: false, error: "Elige para cuándo." };
  return conCaptura((c) => cambiarFechaAlta(c, altaId, d));
}

/** Cancela el alta iniciada (vuelve a su estado de antes); también es «Deshacer». */
export async function cancelarAltaAccion(altaId: string): Promise<Resultado> {
  if (!UUID_ALTA.test(altaId)) return { ok: false, error: "No válido." };
  return conCaptura(async (c) => {
    await cancelarAlta(c, altaId);
    return undefined;
  });
}

/**
 * «Ya no hay manejo conjunto» (0556): se quita la marca y sigue en Ortopedia. Un toque, con
 * «Deshacer» (fn_reabrir_manejo_conjunto). Repetir no hace nada.
 */
export async function concluirManejoConjuntoAccion(
  estanciaId: string,
  clave?: string,
): Promise<Resultado<{ manejoId: string; servicio: string }>> {
  if (!UUID_ALTA.test(estanciaId)) return { ok: false, error: "No válido." };
  const k = clave && UUID_ALTA.test(clave) ? clave : undefined;
  return conCaptura(async (c) => {
    const r = await concluirManejoConjunto(c, estanciaId, k);
    return { manejoId: r.id, servicio: r.servicio };
  });
}

/** Deshacer «Ya no hay manejo conjunto» (10 minutos; quien lo hizo o el jefe). */
export async function reabrirManejoConjuntoAccion(manejoId: string): Promise<Resultado> {
  if (!UUID_ALTA.test(manejoId)) return { ok: false, error: "No válido." };
  return conCaptura(async (c) => {
    await reabrirManejoConjunto(c, manejoId);
    return undefined;
  });
}

/**
 * «Diferir alta» (0550): el paciente de alta pasa a en evolución; si está grave, con su motivo. La
 * base rechaza si no está de alta o si falta el motivo de un grave que no lo tenía.
 */
export async function diferirAltaAccion(
  estanciaId: string,
  d: { grave: boolean; motivo?: string; pendienteId?: string },
  clave?: string,
): Promise<Resultado<AltaDiferida>> {
  if (!UUID_ALTA.test(estanciaId) || typeof d?.grave !== "boolean")
    return { ok: false, error: "No válido." };
  const motivo =
    typeof d.motivo === "string" ? d.motivo.trim().replace(/\s+/g, " ").slice(0, 200) : "";
  const pendienteId =
    typeof d.pendienteId === "string" && UUID_ALTA.test(d.pendienteId) ? d.pendienteId : undefined;
  const k = clave && UUID_ALTA.test(clave) ? clave : undefined;
  return conCaptura((c) =>
    diferirAlta(c, estanciaId, { grave: d.grave, motivo: motivo || undefined, pendienteId }, k),
  );
}

/** «Deshacer» de «Diferir alta»: regresa al estado de alta de antes. `graveDeOtro`: el grave que alguien cambió después. */
export async function deshacerDiferirAltaAccion(
  diferidaId: string,
): Promise<Resultado<{ graveDeOtro: boolean | null }>> {
  if (!UUID_ALTA.test(diferidaId)) return { ok: false, error: "No válido." };
  return conCaptura(async (c) => {
    const { graveDeOtro } = await deshacerDiferirAlta(c, diferidaId);
    return { graveDeOtro };
  });
}
