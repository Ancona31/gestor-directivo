"use server";

import { SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { candidatosAmplios, validarCodigos } from "@/lib/datos/quirofano/procedimientos";
import { registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import {
  consultaConfigurada,
  FRENO_SUGERENCIAS,
  sugerirProcedimientos,
  type ResultadoSugerencias,
} from "./sugerencias-procedimiento";

/**
 * Capa 2 del buscador de procedimientos de Quirófano (paquete QB), la misma en la solicitud de
 * consulta externa, urgencias y el cierre: sugerirProcedimiento(texto) pide a Claude opciones
 * cuando el diccionario del cirujano y el catálogo no bastan (la capa 1 la sirven las acciones de
 * búsqueda de cada pantalla con buscarProcedimientosQuirofano). Solo el texto del buscador viaja
 * a la API; nada del paciente. Freno por persona; nada se guarda.
 *
 * Solo con sesión de personal (dispositivo del personal con su nombre, o el jefe con su cuenta):
 * la misma de los buscadores CIE de siempre. El servicio lo pone la base, nunca el cliente.
 */

export async function sugerirProcedimiento(texto: string): Promise<ResultadoSugerencias> {
  const consultar = consultaConfigurada();
  // Sin llave no se toca la sesión ni el freno: la capa está apagada.
  if (!consultar) return { estado: "no_disponible" };
  const s = await capturaVigente();
  if (s === SIN_COMPROBAR) return { estado: "no_disponible" };
  return sugerirProcedimientos(String(texto ?? ""), {
    consultar,
    async persona() {
      if (!s) return null;
      const c = s.captura;
      const quien =
        c.tipo === "jefe" ? `jefe:${c.personalId}` : `persona:${c.personalId ?? c.sesion.id}`;
      return `sugerir_cie9:${quien}`;
    },
    frenar: (clave) =>
      registrarIntento(clave, FRENO_SUGERENCIAS.maximo, FRENO_SUGERENCIAS.ventanaSegundos),
    candidatos: (t, pistas) => candidatosAmplios(s!.cliente, t, pistas),
    validar: (codigos) => validarCodigos(s!.cliente, codigos),
  });
}
