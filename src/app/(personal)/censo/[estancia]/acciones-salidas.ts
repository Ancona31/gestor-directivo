"use server";

import { revalidatePath } from "next/cache";
import {
  cambiarCama,
  cambiarEstado,
  deshacerCambioServicio,
  detenerProgramar,
  quitarDetencion,
  programarSinProtocolo,
  deshacerSinProtocolo,
  programarConLabsAlterados,
  deshacerLabsAlterados,
  pasarAOtroServicio,
  regresarAOrtopedia,
  responderRequiereCirugia,
  contestarMaterial,
  leerMaterialContestado,
  iniciarProtocolo,
  deshacerInicioProtocolo,
  crearPendiente,
  crearPendienteLibre,
  deshacerEgreso,
  egresar,
  ErrorCenso,
  marcarAltaDemorada,
  marcarGrave,
  marcarSalidaOperado,
  registrarActualizacionDiaria,
  anularActualizacion,
  entregarGuardia,
  type EntregaCerrada,
  acusarEntrega,
  type AcuseRegistrado,
  guardarVigilar,
  registrarEnvioTercerNivel,
  sesionDeCaptura,
  seVaSinOperarse,
  deshacerSinOperarse,
  deshacerLiberarCama,
  fijarEsperaCama,
  deshacerSalidaUnidad,
  liberarCamaFuera,
  regresarAUnidad,
  salirDeUnidad,
  type ResultadoSalidaUnidad,
} from "@/lib/datos/censo";
import { exigirNombre } from "@/lib/datos/censo/exigir-captura";
import { clienteServidor } from "@/lib/datos/servidor";
import {
  LUGARES_ESPERA,
  MOTIVOS_SIN_PROTOCOLO,
  RENGLONES_PROTOCOLO,
  type RenglonTipo,
} from "@/lib/dominio/censo";
import type {
  EsperaCama,
  LugarEspera,
  MotivoSalidaUnidad,
  DecisionPendiente,
  EstadoEstancia,
  MedioEgreso,
  SalidaOperado,
  TipoEgreso,
  ValorActualizacion,
  VigilarEntrega,
} from "@/lib/dominio/censo";
import {
  esMotivoSinCirugia,
  type MotivoSinCirugia,
  type OperacionSalida,
  type PlanEgreso,
} from "@/componentes/censo/salidas/flujo-salidas";

/**
 * Acciones de los embudos de salida (salida del operado, egreso, alta demorada, traslado a otra unidad,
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

/**
 * Candado de alta (0421): con motivo, primero cierra el protocolo («se va sin operarse») y luego
 * hace lo pedido; si lo pedido falla, reabre el protocolo (mejor esfuerzo) para no dejarlo a medias.
 */
async function conSinCirugia<T>(
  c: Awaited<ReturnType<typeof clienteServidor>>,
  estanciaId: string,
  motivo: MotivoSinCirugia | null | undefined,
  hacer: () => Promise<T>,
): Promise<T> {
  if (!esMotivoSinCirugia(motivo)) return hacer();
  const cierre = await seVaSinOperarse(c, estanciaId, motivo);
  try {
    return await hacer();
  } catch (e) {
    if (cierre.cerrados > 0) await deshacerSinOperarse(c, estanciaId).catch(() => undefined);
    throw e;
  }
}

async function conCaptura<T>(
  estanciaId: string,
  hacer: (c: Awaited<ReturnType<typeof clienteServidor>>) => Promise<T>,
): Promise<RespuestaSalida<T>> {
  if (!UUID.test(estanciaId)) return { ok: false, codigo: "dato", error: "Paciente no válido." };
  const cliente = await clienteServidor();
  const c = await sesionDeCaptura(cliente).catch(() => null);
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  exigirNombre(c);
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
      if (!s) throw new ErrorCenso("dato_invalido", "Falta el servicio.");
      return pasarAOtroServicio(c, estanciaId, {
        servicio: s,
        motivo: m,
        conserva: op.conserva !== false,
        cama: texto(op.cama, 20)?.toUpperCase(),
      });
    }
    case "tercer_nivel": {
      const f = new Date(op.fecha);
      if (Number.isNaN(f.getTime()))
        throw new ErrorCenso("dato_invalido", "La fecha no es válida.");
      return registrarEnvioTercerNivel(c, estanciaId, {
        fecha: f.toISOString(),
        folio: texto(op.folio, 60),
        destino: texto(op.destino, 120),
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

const TIPOS: readonly TipoEgreso[] = [
  "alta",
  "defuncion",
  "traslado",
  "alta_voluntaria",
  "cambio_servicio",
];
/** Sin medio de egreso: la defunción y el cambio de servicio (sigue en el hospital). */
const SIN_MEDIO: readonly TipoEgreso[] = ["defuncion", "cambio_servicio"];
const MEDIOS: readonly MedioEgreso[] = ["propios_medios", "ambulancia"];
const DECISIONES: readonly DecisionPendiente[] = ["hecho", "no_aplica", "consulta_externa"];

/** Egreso. Con ambulancia que aún no está, la base no egresa: queda en alta demorada. */
export async function egresarAccion(
  estanciaId: string,
  plan: PlanEgreso,
): Promise<
  RespuestaSalida<{
    egresado: boolean;
    estado: EstadoEstancia;
    egresoEn: string | null;
    registradoDespues: boolean;
  }>
> {
  if (!TIPOS.includes(plan.tipo))
    return { ok: false, codigo: "dato", error: "Falta el tipo de egreso." };
  if (!SIN_MEDIO.includes(plan.tipo) && (!plan.medio || !MEDIOS.includes(plan.medio)))
    return { ok: false, codigo: "dato", error: "Falta cómo se va." };
  const servicioDestino = plan.tipo === "cambio_servicio" ? texto(plan.destino, 100) : undefined;
  if (plan.tipo === "cambio_servicio" && !servicioDestino)
    return { ok: false, codigo: "dato", error: "Falta a qué servicio pasa." };
  const camaDestino =
    plan.tipo === "cambio_servicio" ? texto(plan.cama ?? undefined, 20) : undefined;
  // Hora real (si se registra después): la regla es de la base (ni futura ni antes del ingreso).
  const egresoEn = plan.egresoEn === undefined ? undefined : Date.parse(plan.egresoEn);
  if (egresoEn !== undefined && Number.isNaN(egresoEn))
    return { ok: false, codigo: "dato", error: "Escribe la hora del egreso." };
  const sinCirugia = esMotivoSinCirugia(plan.sinCirugia) ? plan.sinCirugia : null;
  return conCaptura(estanciaId, async (c) => {
    // Se va sin operarse con el protocolo abierto (0421): primero se cierra con su motivo.
    const r = await conSinCirugia(c, estanciaId, sinCirugia, () =>
      egresar(c, estanciaId, {
        tipo: plan.tipo,
        medio: SIN_MEDIO.includes(plan.tipo) ? undefined : plan.medio,
        ambulancia:
          !SIN_MEDIO.includes(plan.tipo) && plan.medio === "ambulancia"
            ? plan.ambulancia
            : undefined,
        pendientes: plan.pendientes,
        decisiones: plan.decisiones?.filter(
          (d) => UUID.test(d.pendienteId) && DECISIONES.includes(d.decision),
        ),
        destino: plan.tipo === "traslado" ? texto(plan.destino, 120) : servicioDestino,
        cama: camaDestino?.toUpperCase() ?? null,
        egresoEn: egresoEn === undefined ? undefined : new Date(egresoEn).toISOString(),
      }),
    );
    return {
      egresado: r.egresado,
      estado: r.estado,
      egresoEn: r.egresoEn,
      registradoDespues: r.registradoDespues,
    };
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
  sinCirugia: MotivoSinCirugia | null = null,
): Promise<RespuestaSalida> {
  const t = texto(causa);
  if (!t) return { ok: false, codigo: "dato", error: "Falta la causa." };
  return conCaptura(estanciaId, async (c) => {
    await conSinCirugia(c, estanciaId, sinCirugia, () => marcarAltaDemorada(c, estanciaId, t));
    return undefined;
  });
}

/**
 * Deshacer un cambio de estado de un toque (alta demorada, traslado): vuelve al anterior. La base
 * solo deja regresar a «listo para alta» o «prealta» en los 10 minutos siguientes (0422).
 */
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

/**
 * «¿Por qué se va sin operarse?» → alta voluntaria o traslado (0421): cierra el protocolo con ese
 * motivo; la pantalla sigue al embudo de egreso con ese tipo.
 */
export async function seVaSinOperarseAccion(
  estanciaId: string,
  motivo: MotivoSinCirugia,
): Promise<RespuestaSalida<{ cerrados: number }>> {
  if (!esMotivoSinCirugia(motivo))
    return { ok: false, codigo: "dato", error: "Elige por qué se va sin operarse." };
  return conCaptura(estanciaId, async (c) => {
    const r = await seVaSinOperarse(c, estanciaId, motivo);
    return { cerrados: r.cerrados };
  });
}

/** «Deshacer» de lo anterior: reabre el protocolo y vuelve a «recién ingresado». */
export async function deshacerSinOperarseAccion(estanciaId: string): Promise<RespuestaSalida> {
  return conCaptura(estanciaId, async (c) => {
    await deshacerSinOperarse(c, estanciaId);
    return undefined;
  });
}

const VALORES: readonly ValorActualizacion[] = [
  "sigue_igual",
  "mejoro",
  "empeoro",
  "puede_irse",
  // "regresa_ortopedia" ya no va aquí: pide la cama (regresaAccion).
];

export async function actualizarHoyAccion(
  estanciaId: string,
  valor: ValorActualizacion,
  nota: string,
  clave: string,
  sinCirugia: MotivoSinCirugia | null = null,
): Promise<RespuestaSalida<{ estado: EstadoEstancia; actualizacionId: string }>> {
  if (!VALORES.includes(valor)) return { ok: false, codigo: "dato", error: "Elige cómo sigue." };
  return conCaptura(estanciaId, async (c) => {
    const r = await conSinCirugia(c, estanciaId, valor === "puede_irse" ? sinCirugia : null, () =>
      registrarActualizacionDiaria(c, estanciaId, valor, {
        nota: texto(nota, 500),
        clave: UUID.test(clave) ? clave : undefined,
        origen: "embudo",
      }),
    );
    return { estado: r.estado, actualizacionId: r.actualizacion.id };
  });
}

/**
 * «Sigue igual» de un toque desde la lista «Sin actualizar hoy» (0340). Queda quién y cuándo, y
 * el origen «un_toque» para medir el uso. Si ya estaba actualizado hoy, no se duplica
 * (`repetida`).
 */
export async function sigueIgualAccion(
  estanciaId: string,
  clave: string,
): Promise<RespuestaSalida<{ actualizacionId: string; repetida: boolean }>> {
  return conCaptura(estanciaId, async (c) => {
    const r = await registrarActualizacionDiaria(c, estanciaId, "sigue_igual", {
      clave: UUID.test(clave) ? clave : undefined,
      origen: "un_toque",
    });
    return { actualizacionId: r.actualizacion.id, repetida: r.repetida };
  });
}

/** «Deshacer» de la actualización diaria: queda anulada (0340), no se borra. */
export async function anularActualizacionAccion(
  estanciaId: string,
  actualizacionId: string,
): Promise<RespuestaSalida> {
  if (!UUID.test(actualizacionId))
    return { ok: false, codigo: "dato", error: "Actualización no válida." };
  return conCaptura(estanciaId, async (c) => {
    await anularActualizacion(c, actualizacionId);
    return undefined;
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

/** Traslado a otra unidad; si no estaba en evolución, queda "en evolución" con ese motivo. */
export async function tercerNivelAccion(
  estanciaId: string,
  ops: OperacionSalida[],
  pasarAEvolucion: boolean,
): Promise<RespuestaSalida> {
  if (!ops.some((o) => o.tipo === "tercer_nivel"))
    return { ok: false, codigo: "dato", error: "Falta la fecha del traslado." };
  return conCaptura(estanciaId, async (c) => {
    for (const op of ops) await aplicarOperacion(c, estanciaId, op);
    if (pasarAEvolucion)
      await cambiarEstado(c, estanciaId, "en_evolucion", {
        motivo: "Espera de traslado a otra unidad",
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

/** Pasa a otro servicio / manejo conjunto (con su cama). Devuelve el cambio para deshacerlo. */
export async function otroServicioAccion(
  estanciaId: string,
  op: OperacionSalida,
): Promise<RespuestaSalida<{ cambioId: string; camaLiberada: string | null }>> {
  if (op.tipo !== "otro_servicio")
    return { ok: false, codigo: "dato", error: "Falta el servicio." };
  return conCaptura(estanciaId, async (c) => {
    const r = await aplicarOperacion(c, estanciaId, op);
    const cambio = r as { cambioId: string; camaLiberada: string | null };
    return { cambioId: cambio.cambioId, camaLiberada: cambio.camaLiberada };
  });
}

/** Regresa a Ortopedia con su cama (o la misma, o en espera). */
export async function regresaAccion(
  estanciaId: string,
  destino: { misma: true } | { misma: false; cama: string | null },
  clave: string,
): Promise<RespuestaSalida<{ cambioId: string; cama: string | null }>> {
  const cama = destino.misma ? null : destino.cama === null ? null : texto(destino.cama, 20);
  if (!destino.misma && destino.cama !== null && !cama)
    return { ok: false, codigo: "dato", error: "Escribe la cama." };
  return conCaptura(estanciaId, async (c) => {
    const r = await regresarAOrtopedia(c, estanciaId, {
      misma: destino.misma,
      cama: cama?.toUpperCase() ?? null,
      clave: UUID.test(clave) ? clave : undefined,
    });
    return { cambioId: r.cambioId, cama: r.cama };
  });
}

/** Deshace "Pasa a otro servicio" o "Regresa a Ortopedia" en su plazo. */
export async function deshacerCambioServicioAccion(
  estanciaId: string,
  cambioId: string,
): Promise<RespuestaSalida> {
  if (!UUID.test(cambioId)) return { ok: false, codigo: "dato", error: "Cambio no válido." };
  return conCaptura(estanciaId, async (c) => {
    await deshacerCambioServicio(c, cambioId);
    return undefined;
  });
}

/**
 * "¿Va a requerir cirugía?" (pregunta pendiente del ingreso por otro servicio). Con «Sí» queda para
 * cirugía: «¿Requiere material de osteosíntesis?» (0968), salvo que la estancia ya lo tenga
 * contestado (entonces `requiereMaterial` no viene y no se vuelve a guardar).
 */
export async function responderCirugiaAccion(
  estanciaId: string,
  requiere: boolean,
  requiereMaterial?: boolean,
): Promise<RespuestaSalida<{ estado: EstadoEstancia }>> {
  return conCaptura(estanciaId, async (c) => {
    const material = requiere === true && typeof requiereMaterial === "boolean";
    if (requiere === true && !material) await exigirMaterialContestado(c, estanciaId);
    const r = await responderRequiereCirugia(c, estanciaId, requiere === true);
    if (material) await contestarMaterial(c, estanciaId, requiereMaterial);
    return { estado: r.estado };
  });
}

/** Sin respuesta de material en la petición, la estancia ya debe tenerla (0968). */
async function exigirMaterialContestado(
  c: Awaited<ReturnType<typeof clienteServidor>>,
  estanciaId: string,
) {
  if ((await leerMaterialContestado(c, estanciaId)) === null)
    throw new ErrorCenso("dato_invalido", "Contesta si requiere material de osteosíntesis.");
}

/**
 * «Iniciar protocolo quirúrgico» (0510): nacen los renglones marcados en su primer tiempo y el
 * paciente entra (o vuelve) al protocolo. Lo ya pedido no se duplica. Idempotente por clave.
 */
export async function iniciarProtocoloAccion(
  estanciaId: string,
  /** `requiereMaterial` null: ya estaba contestado en la estancia y no se volvió a preguntar. */
  d: { tipos: string[]; requiereMaterial: boolean | null; material?: string; clave?: string },
): Promise<
  RespuestaSalida<{
    inicioId: string;
    pedidos: string[];
    omitidos: string[];
    estado: EstadoEstancia;
  }>
> {
  const tipos = [...new Set(d.tipos)].filter((t): t is RenglonTipo =>
    RENGLONES_PROTOCOLO.includes(t as RenglonTipo),
  );
  if (tipos.length !== new Set(d.tipos).size)
    return { ok: false, codigo: "dato", error: "Hay un renglón que no es del protocolo." };
  if (typeof d.requiereMaterial !== "boolean" && d.requiereMaterial !== null)
    return { ok: false, codigo: "dato", error: "Contesta si requiere material de osteosíntesis." };
  const material =
    d.requiereMaterial || tipos.includes("material_osteosintesis")
      ? texto(d.material, 300)
      : undefined;
  if (d.requiereMaterial === false && tipos.includes("material_osteosintesis"))
    return { ok: false, codigo: "dato", error: "Dijiste que no requiere material." };
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  const requiereMaterial = d.requiereMaterial;
  return conCaptura(estanciaId, async (c) => {
    if (requiereMaterial === null) await exigirMaterialContestado(c, estanciaId);
    const r = await iniciarProtocolo(c, estanciaId, { tipos, material, clave });
    // Sí/No de material (0968): «No» queda distinto de «sin contestar»; con «Sí» el pendiente ya
    // nació con el protocolo (o ya estaba) y no se duplica. Ya contestado: no se toca.
    if (requiereMaterial !== null)
      await contestarMaterial(c, estanciaId, requiereMaterial, material);
    return r;
  });
}

/** «Deshacer» de lo anterior (10 min, quien lo inició o el jefe). */
export async function deshacerInicioProtocoloAccion(
  estanciaId: string,
  inicioId: string,
): Promise<RespuestaSalida<{ cancelados: number; quedan: number }>> {
  if (!UUID.test(inicioId)) return { ok: false, codigo: "dato", error: "No válido." };
  return conCaptura(estanciaId, (c) => deshacerInicioProtocolo(c, inicioId));
}

const MOTIVOS_DETENCION = ["material", "piel_infeccion", "otro"] as const;

/**
 * Programar sin pregunta (0451): «Algo lo detiene», opcional, para quien programa. Material lo
 * deja en Listos con su leyenda; piel o infección y «Otro» (con lo que se va
 * a hacer) lo sacan hasta que se resuelva su pendiente. Idempotente por clave (doble toque).
 */
export async function detenerProgramarAccion(
  estanciaId: string,
  pendienteId: string,
  d: { motivo: string; texto?: string; clave?: string },
): Promise<RespuestaSalida<{ detencionId: string; sigueEnListos: boolean }>> {
  if (!UUID.test(pendienteId)) return { ok: false, codigo: "dato", error: "Pendiente no válido." };
  const motivo = MOTIVOS_DETENCION.find((m) => m === d.motivo);
  if (!motivo) return { ok: false, codigo: "dato", error: "Elige qué lo detiene." };
  const escrito = texto(d.texto, 200);
  if ((motivo === "piel_infeccion" || motivo === "otro") && !escrito)
    return { ok: false, codigo: "dato", error: "Escribe qué se va a hacer." };
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  return conCaptura(estanciaId, async (c) => {
    const r = await detenerProgramar(c, pendienteId, {
      motivo,
      texto: motivo === "piel_infeccion" || motivo === "otro" ? escrito : undefined,
      clave,
    });
    return { detencionId: r.detencionId, sigueEnListos: r.sigueEnListos };
  });
}

/**
 * Camino 2 (0641): programar sin protocolo completo. Jefe y médicos de base (la base lo comprueba
 * desde la sesión); motivo obligatorio («Otro» con texto). Idempotente por clave.
 */
export async function programarSinProtocoloAccion(
  estanciaId: string,
  d: { motivo: string; nota?: string; clave?: string },
): Promise<RespuestaSalida<{ excepcionId: string; estado: EstadoEstancia }>> {
  const motivo = MOTIVOS_SIN_PROTOCOLO.find((m) => m === d.motivo);
  if (!motivo) return { ok: false, codigo: "dato", error: "Elige el motivo." };
  const nota = texto(d.nota, 300);
  if (motivo === "otro" && !nota) return { ok: false, codigo: "dato", error: "Escribe el motivo." };
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  return conCaptura(estanciaId, (c) =>
    programarSinProtocolo(c, estanciaId, { motivo, nota: nota || undefined, clave }),
  );
}

/** Deshace «Sin protocolo completo» (quien la puso o el jefe): vuelve el camino normal. */
export async function deshacerSinProtocoloAccion(
  estanciaId: string,
  excepcionId: string,
): Promise<RespuestaSalida<{ estado: EstadoEstancia }>> {
  if (!UUID.test(excepcionId)) return { ok: false, codigo: "dato", error: "No válido." };
  return conCaptura(estanciaId, (c) => deshacerSinProtocolo(c, excepcionId));
}

/**
 * «Programar de todos modos» (0960): Hb para transfundir o glucosa no operable. Los mismos de 0641
 * (jefe y médicos de base; la base lo comprueba desde la sesión), el mismo motivo obligatorio.
 */
export async function programarConLabsAlteradosAccion(
  estanciaId: string,
  d: { motivo: string; nota?: string; clave?: string },
): Promise<RespuestaSalida<{ excepcionId: string; estado: EstadoEstancia }>> {
  const motivo = MOTIVOS_SIN_PROTOCOLO.find((m) => m === d.motivo);
  if (!motivo) return { ok: false, codigo: "dato", error: "Elige el motivo." };
  const nota = texto(d.nota, 300);
  if (motivo === "otro" && !nota) return { ok: false, codigo: "dato", error: "Escribe el motivo." };
  const clave = d.clave && UUID.test(d.clave) ? d.clave : undefined;
  return conCaptura(estanciaId, (c) =>
    programarConLabsAlterados(c, estanciaId, { motivo, nota: nota || undefined, clave }),
  );
}

/** Deshace «Programar de todos modos» (quien la puso o el jefe). */
export async function deshacerLabsAlteradosAccion(
  estanciaId: string,
  excepcionId: string,
): Promise<RespuestaSalida<{ estado: EstadoEstancia }>> {
  if (!UUID.test(excepcionId)) return { ok: false, codigo: "dato", error: "No válido." };
  return conCaptura(estanciaId, (c) => deshacerLabsAlterados(c, excepcionId));
}

/** Deshace la detención en su plazo (10 min, quien la puso o el jefe). */
export async function quitarDetencionAccion(
  estanciaId: string,
  detencionId: string,
): Promise<RespuestaSalida> {
  if (!UUID.test(detencionId)) return { ok: false, codigo: "dato", error: "No válido." };
  return conCaptura(estanciaId, async (c) => {
    await quitarDetencion(c, detencionId);
    return undefined;
  });
}

/**
 * Cierra la entrega de guardia (0185): de guardia a guardia, con el conteo por sección. Qué
 * guardia entrega y cuál recibe lo decide la base (la rotación); solo la cierra un residente.
 * Idempotente por clave (doble toque).
 */
export async function entregarGuardiaAccion(
  clave: string,
  pacientes: number,
  secciones: Record<string, number>,
  /** Guardias que mostraba la pantalla (la base comprueba que el relevo siga siendo ese). */
  relevo: { entrega: string; recibe: string } | null = null,
): Promise<RespuestaSalida<EntregaCerrada>> {
  if (!UUID.test(clave)) return { ok: false, codigo: "dato", error: "Vuelve a intentarlo." };
  if (relevo && !(UUID.test(relevo.entrega) && UUID.test(relevo.recibe)))
    return { ok: false, codigo: "dato", error: "Vuelve a intentarlo." };
  const conteo = Object.fromEntries(
    Object.entries(secciones)
      .filter(([k, v]) => /^[a-z_]{1,30}$/.test(k) && Number.isInteger(v) && v >= 0)
      .slice(0, 12),
  );
  // conCaptura valida un UUID cualquiera: aquí, la clave de la entrega (ya validada arriba).
  return conCaptura(clave, (c) =>
    entregarGuardia(c, {
      clave,
      pacientes: Math.max(0, Math.trunc(pacientes) || 0),
      secciones: conteo,
      relevo: relevo ? { entrega: relevo.entrega, recibe: relevo.recibe } : null,
    }),
  );
}

/** «Recibido» de la guardia que entra (0330): un toque; la base dice quién puede y hasta cuándo. */
export async function acusarEntregaAccion(
  entregaId: string,
): Promise<RespuestaSalida<AcuseRegistrado>> {
  if (!UUID.test(entregaId)) return { ok: false, codigo: "dato", error: "Vuelve a intentarlo." };
  return conCaptura(entregaId, (c) => acusarEntrega(c, entregaId));
}

/** Sugerencias de «Qué vigilar» que se aceptan (las de la tarjeta; la base acota el resto). */
const MAX_ETIQUETAS_VIGILAR = 8;

/** «Qué vigilar» de un paciente en la entrega (0330). Opcional; se guarda al tocar. */
export async function guardarVigilarAccion(
  estanciaId: string,
  etiquetas: readonly string[],
  textoLibre: string | null,
): Promise<RespuestaSalida<VigilarEntrega>> {
  const limpias = [
    ...new Set(
      (Array.isArray(etiquetas) ? etiquetas : [])
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim().slice(0, 40))
        .filter(Boolean),
    ),
  ].slice(0, MAX_ETIQUETAS_VIGILAR);
  return conCaptura(estanciaId, (c) =>
    guardarVigilar(c, { estanciaId, etiquetas: limpias, texto: texto(textoLibre, 280) ?? null }),
  );
}

// ── Fuera de la unidad (0166) ──────────────────────────────────────────────────
const MOTIVOS_SALIDA_UNIDAD: readonly MotivoSalidaUnidad[] = [
  "estudio",
  "interconsulta",
  "procedimiento",
  "otro",
];
const instanteValido = (v: string | null | undefined) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : undefined;

/**
 * Sale de la unidad: destino, motivo, hora (null = ahora, la pone la base) y si se guarda su cama
 * (null = no tiene cama propia: no se pregunta).
 */
export async function saleDeUnidadAccion(
  estanciaId: string,
  d: {
    destino: string;
    motivo: MotivoSalidaUnidad;
    motivoTexto?: string;
    salioEn: string | null;
    guardaCama: boolean | null;
  },
  clave: string,
): Promise<RespuestaSalida<ResultadoSalidaUnidad>> {
  const destino = texto(d.destino, 120);
  if (!destino) return { ok: false, codigo: "dato", error: "Indica a qué unidad va." };
  if (!MOTIVOS_SALIDA_UNIDAD.includes(d.motivo))
    return { ok: false, codigo: "dato", error: "Elige a qué va." };
  const motivoTexto = d.motivo === "otro" ? texto(d.motivoTexto, 120) : undefined;
  if (d.motivo === "otro" && !motivoTexto)
    return { ok: false, codigo: "dato", error: "Escribe a qué va." };
  if (d.salioEn !== null && !instanteValido(d.salioEn))
    return { ok: false, codigo: "dato", error: "Revisa la hora de salida." };
  return conCaptura(estanciaId, (c) =>
    salirDeUnidad(c, estanciaId, {
      destino,
      motivo: d.motivo,
      motivoTexto,
      salioEn: instanteValido(d.salioEn),
      clave: UUID.test(clave) ? clave : undefined,
      guardaCama: typeof d.guardaCama === "boolean" ? d.guardaCama : undefined,
    }),
  );
}

/**
 * Regresó (null = ahora). Si su cama se liberó: `destino` con la cama o "en espera". Idempotente
 * por clave (doble toque).
 */
export async function regresoAUnidadAccion(
  estanciaId: string,
  regresoEn: string | null,
  clave: string,
  destino: { cama: string } | { enEspera: true } | null = null,
): Promise<RespuestaSalida<ResultadoSalidaUnidad>> {
  if (regresoEn !== null && !instanteValido(regresoEn))
    return { ok: false, codigo: "dato", error: "Revisa la hora de regreso." };
  const cama = destino && "cama" in destino ? texto(destino.cama, 20)?.toUpperCase() : undefined;
  if (destino && "cama" in destino && !cama)
    return { ok: false, codigo: "dato", error: "Elige la cama." };
  return conCaptura(estanciaId, (c) =>
    regresarAUnidad(c, estanciaId, {
      regresoEn: instanteValido(regresoEn),
      clave: UUID.test(clave) ? clave : undefined,
      cama,
      enEspera: !!destino && "enEspera" in destino,
    }),
  );
}

/**
 * Libera la cama apartada de quien sigue fuera (su ficha o "Liberar y usar" al elegir cama). Va
 * con la sesión de quien captura: la base comprueba servicio, que esté fuera y con cama.
 */
export async function liberarCamaFueraAccion(
  estanciaId: string,
  clave: string,
): Promise<RespuestaSalida<ResultadoSalidaUnidad>> {
  return conCaptura(estanciaId, (c) =>
    liberarCamaFuera(c, estanciaId, UUID.test(clave) ? clave : undefined),
  );
}

/** Deshace la liberación en su plazo (10 min) si la cama sigue libre. */
export async function deshacerLiberarCamaAccion(
  estanciaId: string,
  salidaId: string,
): Promise<RespuestaSalida<{ cama: string | null }>> {
  if (!UUID.test(salidaId)) return { ok: false, codigo: "dato", error: "Salida no válida." };
  return conCaptura(estanciaId, async (c) => {
    const r = await deshacerLiberarCama(c, salidaId);
    return { cama: r.cama ?? null };
  });
}

/** Deshace la salida o el regreso en su plazo (10 min, quien lo hizo o el jefe). */
export async function deshacerFueraAccion(
  estanciaId: string,
  salidaId: string,
  que: "salida" | "regreso",
): Promise<RespuestaSalida> {
  if (!UUID.test(salidaId)) return { ok: false, codigo: "dato", error: "Salida no válida." };
  if (que !== "salida" && que !== "regreso")
    return { ok: false, codigo: "dato", error: "Nada que deshacer." };
  return conCaptura(estanciaId, async (c) => {
    await deshacerSalidaUnidad(c, salidaId, que);
    return undefined;
  });
}

// ── Espera de cama (0193) ──────────────────────────────────────────────────────
/**
 * Dónde espera cama (lugar y detalle; 0410) y, si se da, desde cuándo: la llegada, o la hora del
 * cambio si cambió de lugar (p. ej. pasó de urgencias a recuperación).
 */
export async function esperaCamaAccion(
  estanciaId: string,
  lugar: LugarEspera,
  detalle: string,
  desde: string | null,
): Promise<RespuestaSalida<EsperaCama>> {
  if (!LUGARES_ESPERA.includes(lugar))
    return { ok: false, codigo: "dato", error: "Elige dónde espera." };
  const d = texto(detalle, 40);
  if (lugar === "otro" && !d) return { ok: false, codigo: "dato", error: "Escribe dónde espera." };
  if (desde !== null && !instanteValido(desde))
    return { ok: false, codigo: "dato", error: "Revisa la hora." };
  return conCaptura(estanciaId, async (c) => {
    const r = await fijarEsperaCama(c, estanciaId, {
      lugar,
      detalle: d,
      desde: instanteValido(desde),
    });
    return {
      id: r.id,
      lugar: r.lugar,
      detalle: r.detalle ?? null,
      desde: r.desde,
      aproximada: r.aproximada ?? false,
    };
  });
}
