/**
 * Lecturas de la cirugía de urgencia (0950), con el cliente de la sesión. El servicio y la unidad
 * los pone la base (nunca el cliente).
 *
 *  - leerUrgenciasDeLaGuardia()   `app.urgencias_de_la_guardia()`: las de la guardia en curso y las
 *                                  de guardias anteriores que siguen sin cerrar («Mi servicio»), cada
 *                                  una con el estado de su material (una sola consulta para todas).
 *  - leerFormularioUrgencia()     `app.urgencia_formulario()`: quién soy, la guardia, los cirujanos
 *                                  y el censo para elegir al paciente.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerEstadosPorId } from "@/lib/datos/material/pedido";
import type { CirujanoParaElegir } from "@/lib/dominio/quirofano/cirujanos";
import {
  urgenciaDeLaBase,
  type PacienteDelCenso,
  type Urgencia,
} from "@/lib/dominio/quirofano/urgencias";
import { esTipoSangre, type TipoSangre } from "@/lib/dominio/quirofano/sangre";

export interface UrgenciasDeLaGuardia {
  zona: string;
  guardia: string;
  guardiaTexto: string;
  urgencias: Urgencia[];
  sinCerrar: Urgencia[];
}

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export async function leerUrgenciasDeLaGuardia(
  cliente: ClienteSupabase,
): Promise<UrgenciasDeLaGuardia | null> {
  const { data, error } = await cliente.schema("app").rpc("urgencias_de_la_guardia");
  if (error || !data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const urgencias = (v: unknown) =>
    lista(v)
      .map(urgenciaDeLaBase)
      .filter((u): u is Urgencia => u !== null);
  const deLaGuardia = urgencias(d.urgencias);
  const sinCerrar = urgencias(d.sin_cerrar);
  const todas = [...deLaGuardia, ...sinCerrar];
  const material = todas.length
    ? await leerEstadosPorId(cliente, { cirugias: todas.map((u) => u.cirugiaId) })
    : new Map();
  const conMaterial = (u: Urgencia): Urgencia => ({
    ...u,
    materialPedido: material.get(u.cirugiaId),
  });
  return {
    zona: texto(d.zona) ?? "",
    guardia: texto(d.guardia) ?? "",
    guardiaTexto: texto(d.guardia_texto) ?? "",
    urgencias: deLaGuardia.map(conMaterial),
    sinCerrar: sinCerrar.map(conMaterial),
  };
}

export interface FormularioUrgenciaBase {
  zona: string;
  /** Instante de la base («ahora») y la guardia en curso. */
  ahora: string;
  guardia: string;
  guardiaTexto: string;
  yo: { id: string; nombre: string; tipo: string } | null;
  /** Jefe, médico de base o residente del servicio, con su nombre. */
  puede: boolean;
  cirujanos: (CirujanoParaElegir & { tipo: string })[];
  censo: (PacienteDelCenso & { diagnosticoDescripcion: string | null })[];
}

export async function leerFormularioUrgencia(
  cliente: ClienteSupabase,
): Promise<FormularioUrgenciaBase | null> {
  const { data, error } = await cliente.schema("app").rpc("urgencia_formulario");
  if (error || !data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const yo = d.yo && typeof d.yo === "object" ? (d.yo as Record<string, unknown>) : null;
  return {
    zona: texto(d.zona) ?? "",
    ahora: texto(d.ahora) ?? "",
    guardia: texto(d.guardia) ?? "",
    guardiaTexto: texto(d.guardia_texto) ?? "",
    yo: yo
      ? { id: texto(yo.id) ?? "", nombre: texto(yo.nombre) ?? "", tipo: texto(yo.tipo) ?? "" }
      : null,
    puede: d.puede === true,
    cirujanos: lista(d.cirujanos).map((x) => {
      const c = x as Record<string, unknown>;
      return {
        id: texto(c.id) ?? "",
        nombre: texto(c.nombre) ?? "",
        tipo: texto(c.tipo) ?? "",
        ...(Array.isArray(c.suple) ? { suple: c.suple as CirujanoParaElegir["suple"] } : {}),
      };
    }),
    censo: lista(d.censo).map((x) => {
      const c = x as Record<string, unknown>;
      const sexo = texto(c.sexo);
      const tipo = texto(c.tipo_sangre);
      return {
        estanciaId: texto(c.estancia_id) ?? "",
        paciente: texto(c.paciente) ?? "",
        cama: texto(c.cama),
        edad: typeof c.edad === "number" ? c.edad : null,
        sexo: sexo === "F" || sexo === "M" ? sexo : null,
        nss: texto(c.nss),
        agregado: texto(c.agregado),
        tipoSangre: tipo && esTipoSangre(tipo) ? (tipo as TipoSangre) : null,
        diagnosticoCie10: texto(c.diagnostico_cie10),
        diagnosticoTexto: texto(c.diagnostico_texto),
        diagnosticoDescripcion: texto(c.diagnostico_descripcion),
        tratanteId: texto(c.tratante_id),
        urgenciaAbierta: c.urgencia_abierta === true,
      };
    }),
  };
}
