"use server";

import { revalidatePath } from "next/cache";
import {
  cambiarCama,
  cambiarEstado,
  crearPendiente,
  crearPendienteLibre,
  deshacerEgreso,
  egresar,
  ErrorCenso,
  marcarACargoDeOtroServicio,
  marcarAltaDemorada,
  marcarGrave,
  marcarSalidaOperado,
  registrarActualizacionDiaria,
  registrarEnvioTercerNivel,
  sesionDeCaptura,
} from "@/lib/datos/censo";
import { clienteServidor } from "@/lib/datos/servidor";
import { urlDeAdjunto } from "@/lib/servidor/adjuntos";
import type {
  DecisionPendiente,
  EstadoEstancia,
  MedioEgreso,
  SalidaOperado,
  TipoEgreso,
  ValorActualizacion,
} from "@/lib/dominio/censo";
import type { OperacionSalida, PlanEgreso } from "@/componentes/censo/salidas/flujo-salidas";

/**
 * Acciones de los embudos de salida (salida del operado, egreso, alta demorada, tercer nivel,
 * otro servicio, actualizar hoy, grave y cama). Corren con la sesión de quien captura; la base
 * (app.exigir_captura, RLS y reglas) es la barrera. Aquí solo se valida la forma y se ordenan las
 * llamadas. Cada una pide datos frescos al terminar (Hoy en el piso y el censo).
 */

export type CodigoFalla = "sesion" | "dato" | "regla" | "red" | "otro";
export type RespuestaSalida<T = undefined> =
  { ok: true; valor: T } | { ok: false; codigo: CodigoFalla; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIN_SESION = "Tu sesión terminó. Vuelve a abrir tu enlace para seguir; no se guardó nada.";
/**
 * Datos frescos para Hoy en el piso y el censo al volver, SIN volver a pintar la página del embudo
 * (con `refresh()` el paciente egresado desaparecería bajo la pantalla "Hecho" y su Deshacer).
 */
function refrescarPiso() {
  revalidatePath("/censo");
  revalidatePath("/hoy");
}

const texto = (v: unknown, max = 300) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

async function conCaptura<T>(
  estanciaId: string,
  hacer: (c: Awaited<ReturnType<typeof clienteServidor>>) => Promise<T>,
): Promise<RespuestaSalida<T>> {
  if (!UUID.test(estanciaId)) return { ok: false, codigo: "dato", error: "Paciente no válido." };
  const cliente = await clienteServidor();
  const c = await sesionDeCaptura(cliente).catch(() => null);
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  try {
    const valor = await hacer(cliente);
    refrescarPiso();
    return { ok: true, valor };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      if (e.codigo === "sin_permiso") return { ok: false, codigo: "sesion", error: SIN_SESION };
      if (e.codigo === "dato_invalido" || e.codigo === "cama_ocupada")
        return { ok: false, codigo: "dato", error: e.message };
      if (
        e.codigo === "regla" ||
        e.codigo === "no_encontrado" ||
        e.codigo === "conflicto_version"
      ) {
        refrescarPiso();
        return { ok: false, codigo: "regla", error: e.message };
      }
      return { ok: false, codigo: "otro", error: e.message };
    }
    return {
      ok: false,
      codigo: "red",
      error: "No hubo respuesta del servidor. Lo elegido sigue aquí; intenta de nuevo.",
    };
  }
}

type Cliente = Awaited<ReturnType<typeof clienteServidor>>;

async function aplicarOperacion(
  c: Cliente,
  estanciaId: string,
  op: OperacionSalida,
  cirugiaId?: string,
) {
  switch (op.tipo) {
    case "salida":
      return marcarSalidaOperado(c, estanciaId, op.salida, {
        motivo: texto(op.motivo),
        cirugiaId: cirugiaId && UUID.test(cirugiaId) ? cirugiaId : undefined,
      });
    case "pendiente":
      if (op.pendiente !== "hb_posquirurgica") throw new Error("pendiente no previsto");
      return crearPendiente(c, estanciaId, op.pendiente);
    case "pendiente_libre": {
      const t = texto(op.texto, 200);
      if (t) await crearPendienteLibre(c, estanciaId, t);
      return;
    }
    case "grave": {
      const m = texto(op.motivo);
      if (!m) throw new ErrorCenso("dato_invalido", "Escribe por qué está grave.");
      return marcarGrave(c, estanciaId, true, m);
    }
    case "otro_servicio": {
      const m = texto(op.motivo);
      if (!m) throw new ErrorCenso("dato_invalido", "Falta el motivo: es obligatorio.");
      const s = texto(op.servicio, 100);
      await marcarACargoDeOtroServicio(
        c,
        estanciaId,
        op.fuera ? `${m} · fuera de la unidad` : m,
        s,
      );
      const cama = texto(op.cama, 20);
      if (cama) await cambiarCama(c, estanciaId, cama.toUpperCase());
      return;
    }
    case "tercer_nivel": {
      const f = new Date(op.fecha);
      if (Number.isNaN(f.getTime()))
        throw new ErrorCenso("dato_invalido", "La fecha no es válida.");
      return registrarEnvioTercerNivel(c, estanciaId, {
        fecha: f.toISOString(),
        folio: texto(op.folio, 60),
      });
    }
  }
}

const SALIDAS: readonly SalidaOperado[] = ["alta", "prealta", "en_evolucion"];

/** Salida del operado: primero la salida (con su motivo) y luego lo que trae consigo. */
export async function guardarSalidaAccion(
  estanciaId: string,
  cirugiaId: string | null,
  ops: OperacionSalida[],
): Promise<RespuestaSalida<{ estado: EstadoEstancia; prealtaHasta: string | null }>> {
  const primera = ops[0];
  if (!primera || primera.tipo !== "salida" || !SALIDAS.includes(primera.salida))
    return { ok: false, codigo: "dato", error: "Falta la salida." };
  if (primera.salida === "en_evolucion" && !texto(primera.motivo))
    return { ok: false, codigo: "dato", error: "En evolución exige el motivo." };
  return conCaptura(estanciaId, async (c) => {
    const r = await marcarSalidaOperado(c, estanciaId, primera.salida, {
      motivo: texto(primera.motivo),
      cirugiaId: cirugiaId && UUID.test(cirugiaId) ? cirugiaId : undefined,
    });
    for (const op of ops.slice(1))
      await aplicarOperacion(c, estanciaId, op, cirugiaId ?? undefined);
    return { estado: r.estado, prealtaHasta: r.prealtaHasta };
  });
}

const TIPOS: readonly TipoEgreso[] = ["alta", "defuncion", "traslado", "alta_voluntaria"];
const MEDIOS: readonly MedioEgreso[] = ["propios_medios", "ambulancia"];
const DECISIONES: readonly DecisionPendiente[] = ["hecho", "no_aplica", "consulta_externa"];

/** Egreso. Con ambulancia que aún no está, la base no egresa: queda en alta demorada. */
export async function egresarAccion(
  estanciaId: string,
  plan: PlanEgreso,
): Promise<RespuestaSalida<{ egresado: boolean; estado: EstadoEstancia }>> {
  if (!TIPOS.includes(plan.tipo))
    return { ok: false, codigo: "dato", error: "Falta el tipo de egreso." };
  if (plan.tipo !== "defuncion" && (!plan.medio || !MEDIOS.includes(plan.medio)))
    return { ok: false, codigo: "dato", error: "Falta cómo se va." };
  return conCaptura(estanciaId, async (c) => {
    const r = await egresar(c, estanciaId, {
      tipo: plan.tipo,
      medio: plan.tipo === "defuncion" ? undefined : plan.medio,
      ambulancia: plan.medio === "ambulancia" ? plan.ambulancia : undefined,
      pendientes: plan.pendientes,
      decisiones: plan.decisiones?.filter(
        (d) => UUID.test(d.pendienteId) && DECISIONES.includes(d.decision),
      ),
    });
    return { egresado: r.egresado, estado: r.estado };
  });
}

/** Deshacer el egreso: cualquiera hasta el corte de las 07:00; después solo el jefe. */
export async function deshacerEgresoAccion(estanciaId: string): Promise<RespuestaSalida> {
  return conCaptura(estanciaId, async (c) => {
    await deshacerEgreso(c, estanciaId, "Deshecho desde el aviso del egreso");
    return undefined;
  });
}

export async function altaDemoradaAccion(
  estanciaId: string,
  causa: string,
): Promise<RespuestaSalida> {
  const t = texto(causa);
  if (!t) return { ok: false, codigo: "dato", error: "Falta la causa." };
  return conCaptura(estanciaId, async (c) => {
    await marcarAltaDemorada(c, estanciaId, t);
    return undefined;
  });
}

/** Deshacer un cambio de estado de un toque (alta demorada, "ya puede irse"): vuelve al anterior. */
export async function volverAEstadoAccion(
  estanciaId: string,
  estado: EstadoEstancia,
  motivo: string | null,
): Promise<RespuestaSalida> {
  return conCaptura(estanciaId, async (c) => {
    await cambiarEstado(c, estanciaId, estado, { motivo: texto(motivo) });
    return undefined;
  });
}

const VALORES: readonly ValorActualizacion[] = [
  "sigue_igual",
  "mejoro",
  "empeoro",
  "puede_irse",
  "regresa_ortopedia",
];

export async function actualizarHoyAccion(
  estanciaId: string,
  valor: ValorActualizacion,
  nota: string,
  clave: string,
): Promise<RespuestaSalida<{ estado: EstadoEstancia }>> {
  if (!VALORES.includes(valor)) return { ok: false, codigo: "dato", error: "Elige cómo sigue." };
  return conCaptura(estanciaId, async (c) => {
    const r = await registrarActualizacionDiaria(c, estanciaId, valor, {
      nota: texto(nota, 500),
      clave: UUID.test(clave) ? clave : undefined,
    });
    return { estado: r.estado };
  });
}

export async function marcarGraveSalidaAccion(
  estanciaId: string,
  grave: boolean,
  motivo?: string,
): Promise<RespuestaSalida> {
  const m = texto(motivo);
  if (grave && !m) return { ok: false, codigo: "dato", error: "Escribe por qué está grave." };
  return conCaptura(estanciaId, async (c) => {
    await marcarGrave(c, estanciaId, grave, m);
    return undefined;
  });
}

export async function cambiarCamaAccion(
  estanciaId: string,
  cama: string | null,
  intercambiar = false,
): Promise<RespuestaSalida<{ cama: string | null; intercambiadaCon: string | null }>> {
  const t = cama === null ? null : texto(cama, 20)?.toUpperCase();
  if (cama !== null && !t) return { ok: false, codigo: "dato", error: "Escribe la cama." };
  return conCaptura(estanciaId, async (c) => {
    const r = await cambiarCama(c, estanciaId, t ?? null, { intercambiar });
    return { cama: r.cama, intercambiadaCon: r.intercambiadaCon };
  });
}

/** Envío a tercer nivel; si no estaba en evolución, queda "en evolución" con ese motivo. */
export async function tercerNivelAccion(
  estanciaId: string,
  ops: OperacionSalida[],
  pasarAEvolucion: boolean,
): Promise<RespuestaSalida> {
  if (!ops.some((o) => o.tipo === "tercer_nivel"))
    return { ok: false, codigo: "dato", error: "Falta la fecha del envío." };
  return conCaptura(estanciaId, async (c) => {
    for (const op of ops) await aplicarOperacion(c, estanciaId, op);
    if (pasarAEvolucion)
      await cambiarEstado(c, estanciaId, "en_evolucion", {
        motivo: "Espera de envío a tercer nivel",
      });
    return undefined;
  });
}

export async function cancelarTercerNivelAccion(estanciaId: string): Promise<RespuestaSalida> {
  return conCaptura(estanciaId, async (c) => {
    await registrarEnvioTercerNivel(c, estanciaId, null);
    return undefined;
  });
}

export async function otroServicioAccion(
  estanciaId: string,
  op: OperacionSalida,
): Promise<RespuestaSalida> {
  if (op.tipo !== "otro_servicio")
    return { ok: false, codigo: "dato", error: "Falta el servicio." };
  return conCaptura(estanciaId, async (c) => {
    await aplicarOperacion(c, estanciaId, op);
    return undefined;
  });
}

/**
 * Abrir un estudio o documento desde la entrega de guardia: URL firmada de 60 s con la sesión
 * de quien mira (la RLS decide; la apertura queda en auditoria.lecturas). No refresca nada.
 */
export async function abrirAdjuntoAccion(
  archivoId: string,
): Promise<RespuestaSalida<{ url: string; mime: string }>> {
  if (!UUID.test(archivoId)) return { ok: false, codigo: "dato", error: "Archivo no válido." };
  const cliente = await clienteServidor();
  const c = await sesionDeCaptura(cliente).catch(() => null);
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  try {
    const r = await urlDeAdjunto(cliente, archivoId);
    return { ok: true, valor: { url: r.url, mime: r.mime } };
  } catch (e) {
    return {
      ok: false,
      codigo: e instanceof ErrorCenso ? "regla" : "red",
      error: e instanceof Error && e.message ? e.message : "No se pudo abrir.",
    };
  }
}
