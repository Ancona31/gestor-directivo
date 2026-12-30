"use server";

import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { sesionDeCaptura } from "@/lib/datos/censo";
import { exigirNombre } from "@/lib/datos/censo/exigir-captura";
import {
  anularIngresoReciente,
  buscarCirugiasLigablesDelIngreso,
  buscarPacientePorNss,
  confirmarIngresoCompleto,
  guardarProtocoloCompleto,
  SIN_SESION,
  type ClavesIngreso,
  type ClavesProtocolo,
  type IngresoHecho,
  type Respuesta,
  type RespuestaProtocolo,
} from "@/lib/datos/censo/ingreso-completo";
import type { PacientePorNss } from "@/lib/datos/censo";
import { buscarCie9 } from "@/lib/datos/quirofano/cie";
import type { CirugiaLigable } from "@/lib/datos/quirofano/paso-externa";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import { clienteServidor } from "@/lib/datos/servidor";
import type { CirugiaVista } from "@/lib/dominio/censo/egreso-con-cirugia";
import type { RegistroQuitado } from "@/lib/dominio/censo/registro-por-error";
import type {
  DatosEmbudoIngreso,
  DatosProtocolo,
  FaltaProtocolo,
} from "@/componentes/censo/ingreso/flujo-ingreso";

/**
 * Acciones del embudo de ingreso y de completar protocolo. Corren con la sesión de quien
 * captura (dispositivo del personal o jefe): la base valida servicio, ámbito, RLS y reglas. Son
 * envoltorios: aquí solo se obtiene la sesión; la validación del envío, el orden de las llamadas
 * y la idempotencia viven en src/lib/datos/censo/ingreso-completo.ts, para que también pueda
 * ingresar quien no tiene pantalla. Ninguna refresca ni redirige (salvo «Elige tu nombre»).
 */

export type {
  CodigoFalla,
  Respuesta,
  ClavesIngreso,
  IngresoHecho,
  ClavesProtocolo,
} from "@/lib/datos/censo/ingreso-completo";

async function captura() {
  const cliente = await clienteServidor();
  const c = await comprobar(sesionDeCaptura(cliente));
  if (!c || c === SIN_COMPROBAR) return c;
  exigirNombre(c);
  return { cliente, captura: c };
}

// ── Lecturas en vivo ───────────────────────────────────────────────────────────
// La búsqueda de diagnóstico va por /api/censo/diagnosticos (una ruta, no una acción: las acciones
// hacen fila por cliente y la búsqueda vieja retrasaba la nueva).

export async function buscarPorNss(
  nss: string,
  agregado?: string,
): Promise<Respuesta<PacientePorNss>> {
  const c = await captura();
  if (c === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  return buscarPacientePorNss(c.cliente, nss, agregado);
}

/**
 * Las cirugías de este paciente en Quirófano que se pueden ligar al ingreso (0951): por NSS y
 * agregado, dentro del servicio y la unidad de la sesión. Lista vacía si no hay o no se pudo leer.
 */
export async function buscarCirugiasLigables(
  nss: string,
  agregado: string,
): Promise<Respuesta<CirugiaLigable[]>> {
  const c = await captura();
  if (c === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  return buscarCirugiasLigablesDelIngreso(c.cliente, nss, agregado);
}

/** Operación (CIE-9) de la urgencia que se ingresa. null = no se pudo buscar ahora. */
export async function buscarOperacion(texto: string): Promise<OpcionCie[] | null> {
  const c = await captura();
  if (!c || c === SIN_COMPROBAR) return null;
  return buscarCie9(c.cliente, String(texto ?? "")).catch(() => null);
}

// ── Ingreso ────────────────────────────────────────────────────────────────────
export async function confirmarIngreso(entrada: {
  claves: ClavesIngreso;
  datos: DatosEmbudoIngreso;
  hechos?: string[];
}): Promise<Respuesta<IngresoHecho>> {
  const c = await captura();
  if (c === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  return confirmarIngresoCompleto(c.cliente, c.captura.servicioId, entrada);
}

// ── Completar protocolo ────────────────────────────────────────────────────────
export async function guardarProtocolo(entrada: {
  estanciaId: string;
  falta: FaltaProtocolo;
  datos: DatosProtocolo;
  claves: ClavesProtocolo;
  pendientes: { vpo: string | null; vpa: string | null };
  visto: unknown;
}): Promise<RespuestaProtocolo> {
  const c = await captura();
  if (c === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  return guardarProtocoloCompleto(c.cliente, entrada);
}

// ── Anular el ingreso (plazo de la base, 15 min; quien ingresó o el jefe) ─────
/** `vistas`: las cirugías que enseñó la tarjeta; si hay otra, no guarda y la contesta (1476). */
export async function anularIngresoAccion(
  estanciaId: string,
  vistas?: readonly CirugiaVista[],
): Promise<Respuesta<RegistroQuitado>> {
  const c = await captura();
  if (c === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!c) return { ok: false, codigo: "sesion", error: SIN_SESION };
  return anularIngresoReciente(c.cliente, estanciaId, vistas);
}
