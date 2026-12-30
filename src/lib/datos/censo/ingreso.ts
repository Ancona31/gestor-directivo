/**
 * Lecturas del embudo de ingreso (0071_censo_ingreso_lectura.sql): una llamada al abrir, la
 * búsqueda de diagnóstico con lateralidad y, por NSS, el aviso de "ya internado" y los pacientes
 * del servicio con ese número (0440: el ingreso los carga solos).
 * Con el cliente de la sesión del usuario; la base exige sesión de captura del servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  normalizarConfig,
  vueltaDeOtroServicio,
  type VueltaDeOtroServicio,
  type ConfigCenso,
  type LadoDiagnostico,
  type MotivoSalidaUnidad,
} from "@/lib/dominio/censo";
import type { CirujanoDeFuera } from "@/lib/dominio/censo/ingreso";
import { consultaBuscable } from "@/lib/dominio/busqueda-cie";
import { errorCenso } from "./errores";

export interface MedicoIngreso {
  id: string;
  nombre: string;
  enRol: boolean;
  ausente: boolean;
}

export interface CirugiaParaIngreso {
  id: string;
  paciente: {
    nombre: string;
    nss: string | null;
    agregado: string | null;
    alergias: string[];
    sinAlergiasConocidas: boolean;
  };
  diagnostico: {
    cie10: string | null;
    descripcion: string | null;
    texto: string | null;
    admiteLado: boolean;
  };
  procedimiento: string | null;
  /** Código CIE-9-MC del procedimiento (1137); se muestra junto a él. */
  procedimientoCie9?: string | null;
  /** Leído del texto del procedimiento; null si no lo dice o es ambiguo. */
  lado: LadoDiagnostico | null;
  fin: string | null;
  sangradoMl: number | null;
  mayor: boolean;
  cirujano: { id: string; nombre: string } | null;
  /** De la última estancia del paciente en el servicio; null si no la hubo. Cada dato, null si nadie lo contestó. */
  antecedentes: {
    comorbilidades: string[] | null;
    anticoagulante: boolean | null;
    anticoagulanteDetalle: string | null;
  } | null;
}

export interface DiagnosticoIngreso {
  cie10: string;
  descripcion: string;
  admiteLado: boolean;
  /** Cirugía mayor por CIE-10 (Hb de control posquirúrgica). */
  mayor: boolean;
}

export interface DatosParaIngreso {
  yo: { id: string; nombre: string; tipo: string } | null;
  siguienteRol: { id: string; nombre: string } | null;
  medicos: MedicoIngreso[];
  /** El jefe activo del servicio: puede haber operado, pero no es tratante (no va en `medicos`). */
  jefes: { id: string; nombre: string }[];
  /** Suplentes de fuera para «¿Quién lo operó?»: los decide la base (1500). No son tratantes por estar aquí. */
  cirujanosDeFuera: CirujanoDeFuera[];
  camasLibres: string[];
  camasOcupadas: string[];
  /** Apartadas por una salida de la unidad (0191–0192): se ofrecen con "Liberar y usar". */
  camasApartadas: CamaApartadaIngreso[];
  /** El servicio tiene catálogo de camas (las libres salen de él). */
  camasCatalogo: boolean;
  /** quien_ingresa · rol_al_ingresar · rol_al_asignar_cama (banderas.censo.tratante_modo). */
  tratanteModo: string;
  cirugias: CirugiaParaIngreso[];
  frecuentes: DiagnosticoIngreso[];
  config: ConfigCenso;
}

export interface CamaApartadaIngreso {
  cama: string;
  estancia_id: string;
  nombre: string;
  salio_en: string;
  destino: string;
  motivo: MotivoSalidaUnidad;
  motivo_texto: string | null;
}

interface Crudo {
  yo: { id: string; nombre: string; tipo: string } | null;
  siguiente_rol: { id: string; nombre: string } | null;
  medicos: { id: string; nombre: string; en_rol: boolean; ausente: boolean }[];
  /** Falta si la base aún no tiene la 1500. */
  cirujanos_de_fuera?: CirujanoDeFuera[];
  camas_libres: string[];
  camas_ocupadas: string[];
  camas_apartadas?: CamaApartadaIngreso[];
  camas_catalogo?: boolean;
  tratante_modo?: string;
  cirugias: {
    id: string;
    paciente: {
      nombre: string;
      nss: string | null;
      agregado: string | null;
      alergias: string[];
      sin_alergias_conocidas: boolean;
    };
    diagnostico: {
      cie10: string | null;
      descripcion: string | null;
      texto: string | null;
      admite_lado: boolean;
    };
    procedimiento: string | null;
    procedimiento_cie9?: string | null;
    lado: LadoDiagnostico | null;
    fin: string | null;
    sangrado_ml: number | null;
    mayor: boolean;
    cirujano: { id: string; nombre: string } | null;
    antecedentes: {
      comorbilidades: string[] | null;
      anticoagulante: boolean | null;
      anticoagulante_detalle: string | null;
    } | null;
  }[];
  diagnosticos_frecuentes: {
    cie10: string;
    descripcion: string;
    admite_lado: boolean;
    mayor: boolean;
  }[];
  config: unknown;
}

export function armarDatosParaIngreso(
  c: Crudo,
  jefes: readonly { id: string; nombre_completo: string }[] | null = null,
): DatosParaIngreso {
  return {
    yo: c.yo,
    siguienteRol: c.siguiente_rol,
    medicos: c.medicos.map((m) => ({
      id: m.id,
      nombre: m.nombre,
      enRol: m.en_rol,
      ausente: m.ausente,
    })),
    jefes: (jefes ?? []).map((j) => ({ id: j.id, nombre: j.nombre_completo })),
    cirujanosDeFuera: c.cirujanos_de_fuera ?? [],
    camasLibres: c.camas_libres,
    camasOcupadas: c.camas_ocupadas,
    camasApartadas: c.camas_apartadas ?? [],
    camasCatalogo: c.camas_catalogo ?? false,
    tratanteModo: c.tratante_modo ?? "quien_ingresa",
    cirugias: c.cirugias.map((x) => ({
      id: x.id,
      paciente: {
        nombre: x.paciente.nombre,
        nss: x.paciente.nss,
        agregado: x.paciente.agregado,
        alergias: x.paciente.alergias ?? [],
        sinAlergiasConocidas: x.paciente.sin_alergias_conocidas,
      },
      diagnostico: {
        cie10: x.diagnostico.cie10,
        descripcion: x.diagnostico.descripcion,
        texto: x.diagnostico.texto,
        admiteLado: x.diagnostico.admite_lado,
      },
      procedimiento: x.procedimiento,
      procedimientoCie9: x.procedimiento_cie9 ?? null,
      lado: x.lado,
      fin: x.fin,
      sangradoMl: x.sangrado_ml,
      mayor: x.mayor,
      cirujano: x.cirujano,
      antecedentes: x.antecedentes
        ? {
            // null: en el internamiento anterior nadie lo contestó (1345). No es «ninguna»: se pregunta.
            comorbilidades: x.antecedentes.comorbilidades,
            anticoagulante: x.antecedentes.anticoagulante,
            anticoagulanteDetalle: x.antecedentes.anticoagulante_detalle,
          }
        : null,
    })),
    frecuentes: c.diagnosticos_frecuentes.map((d) => ({
      cie10: d.cie10,
      descripcion: d.descripcion,
      admiteLado: d.admite_lado,
      mayor: d.mayor,
    })),
    config: normalizarConfig(c.config),
  };
}

export async function leerDatosParaIngreso(cliente: ClienteSupabase): Promise<DatosParaIngreso> {
  const [{ data, error }, jefes] = await Promise.all([
    cliente.schema("app").rpc("datos_para_ingreso"),
    // RLS: solo el personal del servicio de la sesión. Si falla, se ingresa sin ofrecer al jefe.
    cliente
      .from("personal")
      .select("id, nombre_completo")
      .eq("tipo", "jefe")
      .eq("activo", true)
      .order("nombre_completo"),
  ]);
  if (error) throw errorCenso(error);
  return armarDatosParaIngreso(data as unknown as Crudo, jefes.data);
}

export async function buscarDiagnosticosIngreso(
  cliente: ClienteSupabase,
  texto: string,
): Promise<DiagnosticoIngreso[]> {
  const q = consultaBuscable(texto);
  if (!q) return [];
  const { data, error } = await cliente
    .schema("app")
    .rpc("buscar_diagnosticos_ingreso", { texto: q, limite: 8 });
  if (error) throw errorCenso(error);
  return (data ?? []).map((d) => ({
    cie10: d.cie10,
    descripcion: d.descripcion,
    admiteLado: d.admite_lado,
    mayor: d.mayor,
  }));
}

/**
 * «Frecuentes» del servicio de la sesión sin escribir nada (1005): los mismos que trae
 * `datosParaIngreso`, para «Corregir diagnóstico».
 */
export async function diagnosticosFrecuentes(
  cliente: ClienteSupabase,
): Promise<DiagnosticoIngreso[]> {
  const { data, error } = await cliente.schema("app").rpc("diagnosticos_frecuentes_ingreso");
  if (error) throw errorCenso(error);
  return (data ?? []).map((d) => ({
    cie10: d.cie10,
    descripcion: d.descripcion,
    admiteLado: d.admite_lado,
    mayor: d.mayor,
  }));
}

export interface PacientePorNss {
  /** Ya tiene un internamiento activo (en este servicio con sus datos; en otro, solo la bandera). */
  activo: {
    estanciaId?: string;
    nombre?: string;
    cama?: string | null;
    agregado?: string | null;
    otroServicio: boolean;
  } | null;
  /**
   * Los pacientes del servicio con ese número que no están internados (el titular y sus
   * beneficiarios comparten número: uno por agregado), con su identidad guardada. Con `egresoEn`,
   * es reingreso (el tratante sale del rol, como cualquier ingreso).
   */
  pacientes: PacienteConocido[];
}

export interface PacienteConocido {
  nombre: string;
  agregado: string | null;
  sexo: "M" | "F" | null;
  fechaNacimiento: string | null;
  /** Último egreso del servicio; null si nunca egresó de él (p. ej. su internamiento se anuló). */
  egresoEn: string | null;
  dias: number | null;
  /** Su último egreso fue «pasa a otro servicio» (0556): a dónde se fue (servicio y cama). */
  vuelta: VueltaDeOtroServicio | null;
}

export async function pacientePorNss(
  cliente: ClienteSupabase,
  nss: string,
  agregado?: string,
): Promise<PacientePorNss> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("paciente_por_nss", agregado ? { p_nss: nss, p_agregado: agregado } : { p_nss: nss });
  if (error) throw errorCenso(error);
  const r = data as unknown as {
    activo: {
      estancia_id?: string;
      nombre?: string;
      cama?: string | null;
      agregado?: string | null;
      otro_servicio?: boolean;
    } | null;
    pacientes?: {
      nombre: string;
      agregado: string | null;
      sexo: "M" | "F" | null;
      fecha_nacimiento: string | null;
      egreso_en: string | null;
      dias: number | null;
      egreso_tipo?: string | null;
      egreso_destino?: string | null;
      egreso_cama_destino?: string | null;
    }[];
  };
  return {
    activo: r.activo
      ? {
          estanciaId: r.activo.estancia_id,
          nombre: r.activo.nombre,
          cama: r.activo.cama ?? null,
          agregado: r.activo.agregado ?? null,
          otroServicio: !!r.activo.otro_servicio,
        }
      : null,
    pacientes: (r.pacientes ?? []).map((p) => ({
      nombre: p.nombre,
      agregado: p.agregado,
      sexo: p.sexo,
      fechaNacimiento: p.fecha_nacimiento,
      egresoEn: p.egreso_en,
      dias: p.dias,
      vuelta: vueltaDeOtroServicio({
        egresoTipo: p.egreso_tipo,
        egresoDestino: p.egreso_destino,
        egresoCamaDestino: p.egreso_cama_destino,
      }),
    })),
  };
}
