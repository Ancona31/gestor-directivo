"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import { contextoAcceso } from "@/lib/datos/acceso";
import { buscarCie10 } from "@/lib/datos/quirofano/cie";
import {
  buscarProcedimientosQuirofano,
  candidatosAmplios,
  validarCodigos,
} from "@/lib/datos/quirofano/procedimientos";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import { registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import {
  consultaConfigurada,
  FRENO_SUGERENCIAS,
  sugerirProcedimientos,
  type ResultadoSugerencias,
} from "./sugerencias-procedimiento";

/**
 * Buscadores del formulario corto de la colegiada («Anotar cirugía»): diagnóstico, operación y sus
 * sugerencias, con la sesión de quien anota (la base decide qué ve). Quedaron de las acciones del
 * tablero colegiado por horas, que se retiró con la mesa de la colegiada.
 */

/* ── Buscadores del formulario corto ───────────────────────────────────── */

/** Diagnóstico: la misma búsqueda de Piso (CIE-10 completa). */
export async function buscarCie10ColegiadaAccion(texto: string): Promise<OpcionCie[] | null> {
  const cliente = await clienteServidor();
  return buscarCie10(cliente, String(texto ?? "")).catch(() => null);
}

/**
 * Operación: el buscador de procedimientos de Quirófano de siempre (diccionario del cirujano y la
 * CIE-9 completa, solo cirugías). La base lo abre a quien ve la colegiada (0989).
 */
export async function buscarCie9ColegiadaAccion(texto: string): Promise<OpcionCie[] | null> {
  const cliente = await clienteServidor();
  return buscarProcedimientosQuirofano(cliente, String(texto ?? "")).catch(() => null);
}

/**
 * Las sugerencias del buscador de procedimientos (capa 2, la misma de las demás pantallas) para la
 * gente de la colegiada y el moderador sin servicio: con su sesión de acceso y el mismo freno por
 * persona. Solo el texto del buscador viaja; nada del paciente.
 */
export async function sugerirProcedimientoColegiadaAccion(
  texto: string,
): Promise<ResultadoSugerencias> {
  const consultar = consultaConfigurada();
  if (!consultar) return { estado: "no_disponible" };
  const cliente = await clienteServidor();
  const contexto = await contextoAcceso(cliente).catch(() => null);
  return sugerirProcedimientos(String(texto ?? ""), {
    consultar,
    async persona() {
      return contexto ? `sugerir_cie9:colegiada:${contexto.personalId}` : null;
    },
    frenar: (clave) =>
      registrarIntento(clave, FRENO_SUGERENCIAS.maximo, FRENO_SUGERENCIAS.ventanaSegundos),
    candidatos: (t, pistas) => candidatosAmplios(cliente, t, pistas),
    validar: (codigos) => validarCodigos(cliente, codigos),
  });
}
