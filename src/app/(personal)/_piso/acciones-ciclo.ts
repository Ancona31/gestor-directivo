"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import {
  agregarPedido,
  agregarResultadoPendiente,
  asignarPendiente,
  decidirNoCandidato,
  decidirNoSePudo,
  deshacerDecision,
  deshacerDonadores,
  deshacerEnCondiciones,
  deshacerPedirRevaloracion,
  pedirRevaloracion,
  todaviaNoEnCondiciones,
  yaEnCondiciones,
  type RespuestaDecision,
  capturarValoracion,
  contestarInterconsulta,
  corregirRecomendaciones,
  decidirPendiente,
  deshacerValoracion,
  deshacerVuelta,
  ErrorCenso,
  fallaCenso,
  marcarSolicitudesImpresas,
  noSeImprimieron,
  leerCuentasDelPendiente,
  marcarSolicitudImpresa,
  registrarDonadores,
  solicitarSinImprimir,
  solicitarVariasSinImprimir,
  valoracionNoApta,
  type PedidoDelHilo,
  type PedidoDeVarias,
  type PrimerTiempo,
  type RespuestaHilo,
} from "@/lib/datos/censo";
import { capturaConNombre, type ClienteDeCaptura } from "@/lib/datos/censo/exigir-captura";
import { cerrarConFotos } from "@/lib/datos/censo/estudios-de-imagen";
import { sinRespuestaDeLaBase } from "@/lib/datos/censo/errores";
import {
  MAX_LLEGARON,
  motivoCorregido,
  NOTA_CON_FOTO,
  type CuentaDonadores,
  type LoVistoDelEmbudo,
  type MotivoCorregido,
  type ResultadoValoracion,
  type TipoValoracion,
} from "@/lib/dominio/censo";
import { leerResidentesParaAsignar, type ResidenteParaPedir } from "./residentes-para-asignar";
import type { Resultado } from "./acciones";

/**
 * Pendientes que cierran su ciclo con un formato (0401): el primer tiempo sin hoja, el cierre del
 * segundo («Ya está», «Ya se transfundió», la valoración) y asignar (jefe y médico de base). Con la
 * sesión de quien toca; la base decide quién puede (completan el jefe, el médico de base y el residente).
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
      if (e.codigo === "conflicto_version" || e.codigo === "ya_hecho") refresh();
      return fallaCenso(e);
    }
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}

/**
 * ¿Este guardado cambió algo? Si ya estaba igual (lo hizo la misma persona en otro equipo), no hay nada
 * suyo que deshacer: la pantalla no ofrece «Deshacer».
 */
export interface Cambio {
  cambio: boolean;
}

const limpio = (x: unknown, max: number) =>
  typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, max) || undefined : undefined;

/** «Ya la entregué sin imprimir»: el pendiente pasa a «recabar» sin hoja de Argus. */
export async function solicitarSinImprimirAccion(
  pendienteId: string,
  clave?: string,
): Promise<Resultado<Cambio & { solicitudId: string }>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  return conCaptura(async (c) => {
    const s = await solicitarSinImprimir(
      c,
      pendienteId,
      clave && UUID.test(clave) ? clave : undefined,
    );
    return { cambio: s.cambio, solicitudId: s.solicitudId };
  });
}

/**
 * La solicitud impresa SALIÓ (compartida, o abierto el diálogo de impresión): su pendiente pasa a
 * «recabar» con esa hoja y su folio (0540). Antes de esto la hoja solo quedó registrada.
 */
export async function marcarSolicitudImpresaAccion(
  formatoEmitidoId: string,
  clave?: string,
): Promise<Resultado<Cambio & Pick<PrimerTiempo, "solicitudId" | "modo">>> {
  if (!UUID.test(formatoEmitidoId)) return { ok: false, error: "Hoja desconocida." };
  return conCaptura(async (c) => {
    const s = await marcarSolicitudImpresa(
      c,
      formatoEmitidoId,
      clave && UUID.test(clave) ? clave : undefined,
    );
    return { cambio: s.cambio, solicitudId: s.solicitudId, modo: s.modo };
  });
}

/** Las hojas que salieron juntas: cada pendiente pasa a «recabar». Una que falle no detiene a las demás. */
export async function marcarImpresasAccion(hojas: PedidoDeVarias[]) {
  return conCaptura((c) => marcarSolicitudesImpresas(c, hojas), true, true);
}

/** «Ya las entregué sin imprimir», de varios pendientes. */
export async function entregadasSinImprimirAccion(pendientes: PedidoDeVarias[]) {
  return conCaptura((c) => solicitarVariasSinImprimir(c, pendientes), true, true);
}

/** «No se imprimió»: regresa esas impresiones (o entregas) y nada más (1527). */
export async function noSeImprimioAccion(solicitudes: PedidoDeVarias[]) {
  return conCaptura((c) => noSeImprimieron(c, solicitudes), true, true);
}

/**
 * Cierra un pendiente con «Ya está» (nota opcional), «Ya se transfundió» o, si es un pendiente
 * simple («Otro»), con su nota o su foto ya ligada (las dos opcionales desde 0565).
 */
export async function cerrarPendienteAccion(
  pendienteId: string,
  nota?: string,
): Promise<Resultado<Cambio>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  return conCaptura(async (c) => {
    const d = await decidirPendiente(c, pendienteId, "hecho", limpio(nota, 300));
    return { cambio: !d.repetido };
  });
}

/** «¿Cuántos paquetes llegaron?» de los donadores (1501): con 1 o más se completa; con 0 sigue abierto. */
export async function registrarDonadoresAccion(
  pendienteId: string,
  d: { llegaron: number; comentario?: string; visto?: string | null },
  clave?: string,
): Promise<Resultado<Cambio & { registroId: string; cerrado: boolean }>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  if (!Number.isInteger(d?.llegaron) || d.llegaron < 0 || d.llegaron > MAX_LLEGARON)
    return { ok: false, error: `Di cuántos paquetes llegaron (0 a ${MAX_LLEGARON}).` };
  return conCaptura(async (c) => {
    const r = await registrarDonadores(c, {
      pendienteId,
      llegaron: d.llegaron,
      comentario: limpio(d.comentario, 300),
      visto: typeof d.visto === "string" && UUID.test(d.visto) ? d.visto : null,
      clave: clave && UUID.test(clave) ? clave : undefined,
    });
    return { registroId: r.registroId, cerrado: r.cerrado, cambio: !r.repetido };
  });
}

/** Las cuentas de un pendiente de donadores, para la hoja abierta: la pantalla no se relee mientras tanto. */
export async function cuentasDeDonadoresAccion(
  estanciaId: string,
  pendienteId: string,
): Promise<Resultado<CuentaDonadores[]>> {
  if (!UUID.test(estanciaId) || !UUID.test(pendienteId))
    return { ok: false, error: "Pendiente desconocido." };
  return conCaptura((c) => leerCuentasDelPendiente(c, estanciaId, pendienteId), false);
}

/** «Deshacer» de los donadores que se dijeron en 0: el pendiente ya seguía abierto. */
export async function deshacerDonadoresAccion(registroId: string): Promise<Resultado<undefined>> {
  if (!UUID.test(registroId)) return { ok: false, error: "Registro desconocido." };
  return conCaptura(async (c) => {
    await deshacerDonadores(c, registroId);
    return undefined;
  });
}

/** Hecho con la foto que se acaba de guardar (1406): las dos cosas juntas, para que «Deshacer» regrese las dos. */
export async function cerrarConSuFotoAccion(
  pendienteId: string,
  archivoId: string,
  clave: string,
): Promise<Resultado<Cambio>> {
  if (![pendienteId, archivoId, clave].every((x) => UUID.test(x)))
    return { ok: false, error: "Pendiente desconocido." };
  return conCaptura(
    async (c) => {
      const d = { pendienteId, archivos: [archivoId], clave, nota: NOTA_CON_FOTO };
      const r = await cerrarConFotos(c, d, async () => {
        const x = await decidirPendiente(c, pendienteId, "hecho", NOTA_CON_FOTO);
        const { id, estado, cierre_nota: nota } = x.pendiente;
        return { pendienteId: id, estado, nota, cambio: !x.repetido };
      });
      return { cambio: r.cambio };
    },
    true,
    true,
  );
}

/**
 * Agrega el resultado a un laboratorio especial ya cerrado (g1, 0671) o una nota a cualquier
 * pendiente hecho (p9, 0979): el texto queda con quién y cuándo, sin reescribir el cierre. Mismo
 * permiso que completar (la base lo decide).
 */
export async function agregarResultadoAccion(
  pendienteId: string,
  texto: string,
  clave?: string,
): Promise<Resultado<{ repetido: boolean }>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  const t = limpio(texto, 300);
  if (!t) return { ok: false, error: "Escribe la nota." };
  return conCaptura((c) =>
    agregarResultadoPendiente(c, pendienteId, t, clave && UUID.test(clave) ? clave : undefined),
  );
}

/**
 * «No aplica» con motivo (0640): lo nacido por regla, cualquiera del servicio que completa; lo
 * escrito a mano, quien lo escribió (10 min) o el jefe. La base decide y guarda quién y por qué.
 */
export async function noAplicaPendienteAccion(
  pendienteId: string,
  motivo: string,
): Promise<Resultado> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  const nota = limpio(motivo, 120);
  if (!nota) return { ok: false, error: "Escribe por qué no aplica." };
  return conCaptura(async (c) => {
    await decidirPendiente(c, pendienteId, "no_aplica", nota);
    return undefined;
  });
}

/**
 * Las recomendaciones se guardan como se escribieron (con sus renglones), sin recortar en silencio:
 * más de 500 letras es un error que se dice (0450).
 */
const MAX_RECOMENDACIONES = 500;
function textoEscrito(x: unknown): string | undefined {
  if (typeof x !== "string") return undefined;
  const t = x
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((r) => r.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t || undefined;
}

/**
 * Segundo tiempo de la VPO o la VPA: la valoración ya está. «Apto» sin nota; «Apto con
 * recomendaciones» exige el texto escrito a mano (nunca un catálogo); «No apto» con motivo opcional.
 * Devuelve el id para el «Deshacer» del aviso.
 */
export async function capturarValoracionAccion(
  estanciaId: string,
  tipo: TipoValoracion,
  resultado: ResultadoValoracion,
  nota?: string,
  pendienteId?: string,
  clave?: string,
  /** La respuesta que se veía: si ya hay otra, la base no guarda (1502). */
  visto?: unknown,
): Promise<Resultado<{ valoracionId: string }>> {
  if (
    !UUID.test(estanciaId) ||
    (tipo !== "vpo" && tipo !== "vpa") ||
    (pendienteId !== undefined && !UUID.test(pendienteId))
  )
    return { ok: false, error: "No se entendió qué valoración." };
  if (resultado !== "apto" && resultado !== "no_apto" && resultado !== "apto_con_recomendaciones")
    return { ok: false, error: "Elige el resultado." };
  const texto = resultado === "apto" ? undefined : textoEscrito(nota);
  if (resultado === "apto_con_recomendaciones" && !texto)
    return { ok: false, error: "Escribe las recomendaciones como vienen en la nota." };
  if (texto && texto.length > MAX_RECOMENDACIONES)
    return { ok: false, error: `El texto cabe en ${MAX_RECOMENDACIONES} letras.` };
  return conCaptura(async (c) => {
    const v = await capturarValoracion(c, estanciaId, {
      tipo,
      resultado,
      nota: texto,
      clave: claveValida(clave) ?? crypto.randomUUID(),
      pendiente: pendienteId,
      visto,
    });
    return { valoracionId: v.id };
  });
}

/** «Deshacer» del aviso de la valoración: 10 min, quien la capturó o el jefe (la base decide). */
export async function deshacerValoracionAccion(valoracionId: string): Promise<Resultado> {
  if (!UUID.test(valoracionId)) return { ok: false, error: "Valoración desconocida." };
  return conCaptura(async (c) => {
    await deshacerValoracion(c, valoracionId);
    return undefined;
  });
}

/** «Editar recomendaciones» (ficha): la versión anterior queda anulada, con su historia. */
export async function corregirRecomendacionesAccion(
  valoracionId: string,
  texto: string,
  clave?: string,
): Promise<Resultado> {
  if (!UUID.test(valoracionId)) return { ok: false, error: "Valoración desconocida." };
  const t = textoEscrito(texto);
  if (!t) return { ok: false, error: "Escribe las recomendaciones como vienen en la nota." };
  if (t.length > MAX_RECOMENDACIONES)
    return { ok: false, error: `El texto cabe en ${MAX_RECOMENDACIONES} letras.` };
  return conCaptura(async (c) => {
    await corregirRecomendaciones(
      c,
      valoracionId,
      t,
      clave && UUID.test(clave) ? clave : undefined,
    );
    return undefined;
  });
}

/** Residentes activos del servicio para asignar (la guardia de ahora primero). */
export async function residentesParaAsignarAccion(): Promise<Resultado<ResidenteParaPedir[]>> {
  return conCaptura((c) => leerResidentesParaAsignar(c), false);
}

/** Asignar a un residente (o «a quien lo tome»): jefe o médico de base. */
export async function asignarPendienteAccion(
  pendienteId: string,
  para: string | null,
  clave?: string,
): Promise<Resultado<{ asignadaA: string | null } & Cambio>> {
  if (!UUID.test(pendienteId) || (para !== null && !UUID.test(para)))
    return { ok: false, error: "No se entendió a quién asignar." };
  return conCaptura((c) =>
    asignarPendiente(c, pendienteId, para, clave && UUID.test(clave) ? clave : undefined),
  );
}

// ── La valoración que no se suelta (0463) ─────────────────────────────────────
const QUE = [
  "laboratorios",
  "estudio",
  "interconsulta",
  "otra_unidad",
  "indicaciones",
  "esperar",
  "otro",
  "existente",
];

/** Lo pedido, limpio: lo que no se entiende se descarta y la base dice lo que falte. */
function pedidosLimpios(x: unknown): PedidoDelHilo[] {
  if (!Array.isArray(x)) return [];
  return x.slice(0, 12).flatMap((y): PedidoDelHilo[] => {
    if (!y || typeof y !== "object") return [];
    const p = y as Record<string, unknown>;
    if (typeof p.que !== "string" || !QUE.includes(p.que)) return [];
    // Lo que ya pidió la otra valoración (0468): solo su id.
    if (p.que === "existente")
      return typeof p.pendiente === "string" && UUID.test(p.pendiente)
        ? [{ que: "existente", pendiente: p.pendiente }]
        : [];
    return [
      {
        que: p.que,
        texto: limpio(p.texto, 200),
        estudio:
          p.estudio === "eco" || p.estudio === "rx" || p.estudio === "especial"
            ? p.estudio
            : undefined,
        formato: p.formato === "servicios" || p.formato === "referencia" ? p.formato : undefined,
      },
    ];
  });
}

const claveValida = (clave?: string) => (clave && UUID.test(clave) ? clave : undefined);

/** «No apto» con su embudo (¿por qué?, ¿qué sigue?, ¿qué pidió?). */
export async function valoracionNoAptaAccion(
  pendienteId: string,
  d: { motivo: string; siguiente: string; pasaA?: string; pedidos: unknown },
  clave?: string,
  visto?: LoVistoDelEmbudo | null,
): Promise<Resultado<RespuestaHilo>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Valoración desconocida." };
  const motivo = textoEscrito(d.motivo);
  if (!motivo) return { ok: false, error: "Escribe por qué no es apto." };
  if (motivo.length > MAX_RECOMENDACIONES)
    return { ok: false, error: `El motivo cabe en ${MAX_RECOMENDACIONES} letras.` };
  if (!["revalora", "pasa_a_otro_servicio", "no_candidato"].includes(d.siguiente))
    return { ok: false, error: "Elige qué sigue." };
  return conCaptura((c) =>
    valoracionNoApta(c, pendienteId, {
      motivo,
      siguiente: d.siguiente,
      pasaA: limpio(d.pasaA, 80),
      pedidos: pedidosLimpios(d.pedidos),
      clave: claveValida(clave),
      visto,
    }),
  );
}

/** «¿Qué contestó …?» de una interconsulta del hilo. */
export async function contestarInterconsultaAccion(
  pendienteId: string,
  d: { respuesta: string; texto?: string; pedidos: unknown },
  clave?: string,
): Promise<Resultado<RespuestaHilo>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Interconsulta desconocida." };
  if (!["sin_pendientes", "pidio_y_vuelve", "pidio_y_no_vuelve"].includes(d.respuesta))
    return { ok: false, error: "Elige qué contestó." };
  const texto = textoEscrito(d.texto);
  if (texto && texto.length > MAX_RECOMENDACIONES)
    return { ok: false, error: `El texto cabe en ${MAX_RECOMENDACIONES} letras.` };
  return conCaptura((c) =>
    contestarInterconsulta(c, pendienteId, {
      respuesta: d.respuesta,
      texto,
      pedidos: pedidosLimpios(d.pedidos),
      clave: claveValida(clave),
    }),
  );
}

/** «Agregar algo que pidieron» y, discreto, «Todavía no está en condiciones». */
export async function agregarPedidoAccion(
  nodoId: string,
  pedidos: unknown,
  visto?: LoVistoDelEmbudo | null,
): Promise<Resultado<{ hijos: RespuestaHilo["hijos"]; fase: string | null }>> {
  if (!UUID.test(nodoId)) return { ok: false, error: "Pendiente desconocido." };
  const limpios = pedidosLimpios(pedidos);
  if (!limpios.length) return { ok: false, error: "Marca lo que pidió." };
  return conCaptura((c) => agregarPedido(c, nodoId, limpios, visto));
}

/** «Deshacer» de una respuesta del hilo: 10 min, quien la capturó o el jefe (la base decide). */
export async function deshacerVueltaAccion(
  vueltaId: string,
): Promise<Resultado<{ cancelados: string[]; quedan: string[] }>> {
  if (!UUID.test(vueltaId)) return { ok: false, error: "Respuesta desconocida." };
  return conCaptura((c) => deshacerVuelta(c, vueltaId));
}

// ── Cierre del flujo de valoraciones (0467–0469) ──────────────────────────────

/** «¿Qué se decide con este paciente?» (no es candidato): la base exige que sea la jefatura. */
export async function decidirNoCandidatoAccion(
  pendienteId: string,
  d: { decision: string; nota?: string; pasaA?: string },
  clave?: string,
  decisionId?: string | null,
): Promise<Resultado<RespuestaDecision>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Valoración desconocida." };
  if (!["se_va_sin_operarse", "otra_opinion", "se_opera_con_riesgo"].includes(d.decision))
    return { ok: false, error: "Elige qué se decide." };
  const nota = textoEscrito(d.nota);
  if (d.decision === "se_opera_con_riesgo" && !nota)
    return { ok: false, error: "Escribe por qué se opera aceptando el riesgo." };
  if (nota && nota.length > MAX_RECOMENDACIONES)
    return { ok: false, error: `La nota cabe en ${MAX_RECOMENDACIONES} letras.` };
  if (decisionId && !UUID.test(decisionId)) return { ok: false, error: "Pregunta desconocida." };
  return conCaptura((c) =>
    decidirNoCandidato(c, pendienteId, {
      decisionId,
      decision: d.decision,
      nota,
      pasaA: limpio(d.pasaA, 80),
      clave: claveValida(clave),
    }),
  );
}

/** «No se pudo: … ¿Qué hacemos?». */
export async function decidirNoSePudoAccion(
  pendienteId: string,
  decision: string,
  clave?: string,
  decisionId?: string | null,
): Promise<Resultado<RespuestaDecision>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Valoración desconocida." };
  if (!["otra_forma", "revalorar_asi", "jefe"].includes(decision))
    return { ok: false, error: "Elige qué hacemos." };
  if (decisionId && !UUID.test(decisionId)) return { ok: false, error: "Pregunta desconocida." };
  return conCaptura((c) =>
    decidirNoSePudo(c, pendienteId, decision, claveValida(clave), decisionId),
  );
}

/** «Deshacer» de una decisión: 10 min, quien decidió o el jefe (la base decide). */
export async function deshacerDecisionAccion(decisionId: string): Promise<Resultado> {
  if (!UUID.test(decisionId)) return { ok: false, error: "Decisión desconocida." };
  return conCaptura(async (c) => {
    await deshacerDecision(c, decisionId);
    return undefined;
  });
}

/** «Pedir revaloración» a un toque: la valoración no caduca; esto la reabre. */
export async function pedirRevaloracionAccion(
  estanciaId: string,
  tipo: string,
  motivo?: string,
  clave?: string,
): Promise<Resultado<{ pendienteId: string }>> {
  if (!UUID.test(estanciaId)) return { ok: false, error: "Paciente desconocido." };
  if (tipo !== "vpo" && tipo !== "vpa") return { ok: false, error: "Elige qué valoración." };
  return conCaptura((c) =>
    pedirRevaloracion(c, estanciaId, tipo, limpio(motivo, 300), claveValida(clave)),
  );
}

export async function deshacerPedirRevaloracionAccion(pendienteId: string): Promise<Resultado> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Pendiente desconocido." };
  return conCaptura(async (c) => {
    await deshacerPedirRevaloracion(c, pendienteId);
    return undefined;
  });
}

/** «Ya está en condiciones de revalorar» (Actualizar hoy). */
export async function yaEnCondicionesAccion(
  estanciaId: string,
  nota?: string,
  clave?: string,
  motivo?: MotivoCorregido | null,
  visto?: LoVistoDelEmbudo | null,
): Promise<Resultado<{ actualizacionId: string; cerrados: number }>> {
  if (!UUID.test(estanciaId)) return { ok: false, error: "Paciente desconocido." };
  return conCaptura((c) =>
    yaEnCondiciones(
      c,
      estanciaId,
      limpio(nota, 1000),
      claveValida(clave),
      motivoCorregido(motivo),
      visto,
    ),
  );
}

export async function deshacerEnCondicionesAccion(actualizacionId: string): Promise<Resultado> {
  if (!UUID.test(actualizacionId)) return { ok: false, error: "Actualización desconocida." };
  return conCaptura(async (c) => {
    await deshacerEnCondiciones(c, actualizacionId);
    return undefined;
  });
}

/** «Todavía no está en condiciones»: ¿qué falta? (queda registrado; vuelve a «en espera»). */
export async function todaviaNoEnCondicionesAccion(
  pendienteId: string,
  pedidos: unknown,
): Promise<Resultado<{ hijos: RespuestaHilo["hijos"]; fase: string | null }>> {
  if (!UUID.test(pendienteId)) return { ok: false, error: "Valoración desconocida." };
  const limpios = pedidosLimpios(pedidos);
  if (!limpios.length) return { ok: false, error: "Marca qué falta." };
  return conCaptura((c) => todaviaNoEnCondiciones(c, pendienteId, limpios));
}
