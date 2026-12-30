/**
 * Cirugía de urgencia (quirofano-dia.md §2 y §5; origen/dia-de-quirofano.md §3, §6 y §8; maqueta
 * `quirofano-dia-y-hojas.html`, «Urgencia»). Lógica pura: los motivos, la guardia en la que cuenta
 * una urgencia (espejo de `app.guardia_de_la_unidad`, 0950), lo que falta en el formulario (lo
 * mismo que dice la base al guardar, `app.fn_solicitar_urgencia`), la carga que recibe esa función
 * y cuántas hojas lleva el paquete.
 *
 * Es un registro: no ocupa sala ni hora; la hoja oficial sale del sistema institucional.
 */

import type { EstadoEnLista } from "@/lib/material/pedido";
import { validarAgregado } from "../agregado";
import { paredEn } from "../fechas";
import { nssParaGuardar, validarNssQuirofano } from "./nss";
import { errorComplementoDe, type OpcionCie } from "./cie";
import { DIAS_SEMANA, MESES, sumarDias } from "./dia";
import type { TipoSangre } from "./sangre";

export type MotivoUrgencia =
  | "fractura_expuesta"
  | "sindrome_compartimental"
  | "infeccion"
  | "lesion_vascular"
  | "luxacion_irreductible"
  | "otro";

/** Los de la maqueta (constante MOTU), en su orden. */
export const MOTIVOS_URGENCIA: readonly { valor: MotivoUrgencia; etiqueta: string }[] = [
  { valor: "fractura_expuesta", etiqueta: "Fractura expuesta" },
  { valor: "sindrome_compartimental", etiqueta: "Síndrome compartimental" },
  { valor: "infeccion", etiqueta: "Infección" },
  { valor: "lesion_vascular", etiqueta: "Lesión vascular" },
  { valor: "luxacion_irreductible", etiqueta: "Luxación irreductible" },
  { valor: "otro", etiqueta: "Otro" },
];

export const NOMBRE_MAX_URGENCIA = 120;
export const MOTIVO_TEXTO_MAX = 120;
export const MATERIAL_MAX_URGENCIA = 200;
export const PAQUETES_MAX = 10;

/** La guardia cambia a las 07:00 de la unidad (la entrega de guardia). */
export const HORA_CAMBIO_GUARDIA = 7;

/**
 * Día de guardia («AAAA-MM-DD») de un instante en la zona de la unidad: de las 07:00 de un día a las
 * 07:00 del siguiente. Una urgencia de las 03:40 cuenta en la guardia que empezó el día anterior.
 */
export function guardiaDe(instante: Date, zona: string): string {
  const pared = paredEn(instante, zona);
  const fecha = pared.slice(0, 10);
  const hora = Number(pared.slice(11, 13));
  return hora < HORA_CAMBIO_GUARDIA ? sumarDias(fecha, -1) : fecha;
}

/** «Guardia del miércoles 9 de diciembre». */
export function textoGuardia(guardia: string): string {
  const [a, m, d] = guardia.split("-").map(Number);
  const dia = DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `Guardia del ${dia} ${d} de ${MESES[m - 1]}`;
}

/** «03:40» de un instante en la zona de la unidad. */
export function horaEnZona(instante: string | Date, zona: string): string {
  const d = typeof instante === "string" ? new Date(instante) : instante;
  return paredEn(d, zona).slice(11, 16);
}

/** Hojas del paquete: solicitud con QR y laboratorios; con sangre, también el banco de sangre. */
export function hojasDelPaquete(paquetesDeSangre: number | null | undefined): 2 | 3 {
  return paquetesDeSangre && paquetesDeSangre > 0 ? 3 : 2;
}

export function nombreMotivo(motivo: MotivoUrgencia, texto?: string | null): string {
  if (motivo === "otro") return texto?.trim() || "Otro";
  return MOTIVOS_URGENCIA.find((m) => m.valor === motivo)?.etiqueta ?? "Otro";
}

// ── Formulario ─────────────────────────────────────────────────────────────────────────────────

export interface PacienteDelCenso {
  estanciaId: string;
  paciente: string;
  cama: string | null;
  edad: number | null;
  sexo: "F" | "M" | null;
  nss: string | null;
  agregado: string | null;
  tipoSangre: TipoSangre | null;
  diagnosticoCie10: string | null;
  diagnosticoTexto: string | null;
  tratanteId: string | null;
  /** Ya tiene una urgencia sin cerrar (no se le puede registrar otra). */
  urgenciaAbierta: boolean;
}

export interface FormularioUrgencia {
  modo: "censo" | "nuevo";
  /** Del censo. */
  estanciaId: string | null;
  /** Nuevo. */
  nombre: string;
  edad: string;
  sexo: "F" | "M" | null;
  /** «Sin NSS por ahora»: provisional, se completa después. */
  sinNss: boolean;
  nss: string;
  agregado: string;
  diagnostico: { codigo: OpcionCie | null; texto: string };
  operacion: { codigo: OpcionCie | null; texto: string };
  motivo: MotivoUrgencia | null;
  motivoTexto: string;
  cirujanoId: string | null;
  paquetes: number;
  tipoSangre: TipoSangre | null;
  material: { requiere: boolean; texto: string };
  /** «Entró antes»: hora de pared de la unidad («AAAA-MM-DDTHH:MM»); vacío = ahora. */
  entrada: string;
}

export function formularioUrgenciaVacio(cirujanoId: string | null = null): FormularioUrgencia {
  return {
    modo: "censo",
    estanciaId: null,
    nombre: "",
    edad: "",
    sexo: null,
    sinNss: true,
    nss: "",
    agregado: "",
    diagnostico: { codigo: null, texto: "" },
    operacion: { codigo: null, texto: "" },
    motivo: null,
    motivoTexto: "",
    cirujanoId,
    paquetes: 0,
    tipoSangre: null,
    material: { requiere: false, texto: "" },
    entrada: "",
  };
}

/** Lo que falta, en llano y en el orden del formulario (vacío = se puede guardar). */
export function faltasUrgencia(f: FormularioUrgencia, anio: number): string[] {
  const faltas: string[] = [];
  if (f.modo === "censo") {
    if (!f.estanciaId) faltas.push("paciente");
  } else {
    if (f.nombre.replace(/\s+/g, " ").trim().length < 3) faltas.push("nombre del paciente");
    if (f.edad && (!/^\d{1,3}$/.test(f.edad) || Number(f.edad) > 120))
      faltas.push("edad (0 a 120)");
    if (!f.sinNss) {
      if (!validarNssQuirofano(f.nss).valido) faltas.push("NSS válido");
      if (f.agregado && !validarAgregado(f.agregado, anio).valido) faltas.push("agregado válido");
    }
  }
  if (!f.diagnostico.codigo) faltas.push("diagnóstico");
  else if (errorComplementoDe("cie10", f.diagnostico)) faltas.push("complemento del diagnóstico");
  if (!f.operacion.codigo) faltas.push("cirugía");
  else if (errorComplementoDe("cie9", f.operacion)) faltas.push("complemento de la cirugía");
  if (!f.motivo) faltas.push("motivo");
  else if (f.motivo === "otro" && f.motivoTexto.trim().length < 3) faltas.push("cuál motivo");
  if (!f.cirujanoId) faltas.push("cirujano");
  if (f.paquetes > 0 && !f.tipoSangre) faltas.push("tipo de sangre");
  if (f.material.requiere && !f.material.texto.trim()) faltas.push("qué material");
  return faltas;
}

export interface CargaUrgencia {
  p_paciente:
    | { estancia_id: string }
    | {
        nombre: string;
        edad: number | null;
        sexo: "F" | "M" | null;
        nss: string | null;
        agregado: string | null;
      };
  p_datos: {
    diagnostico_cie10: string | null;
    diagnostico_texto: string;
    procedimiento_cie9: string | null;
    procedimiento_texto: string;
    motivo: MotivoUrgencia | null;
    motivo_texto: string | null;
    cirujano_id: string | null;
    sangre_paquetes: number;
    sangre_tipo: TipoSangre | null;
    material: { requiere: boolean; texto: string | null };
    entrada_local: string | null;
  };
}

const limpio = (t: string) => t.replace(/\s+/g, " ").trim();

/** La carga de `app.fn_solicitar_urgencia` (la base vuelve a revisar todo). */
export function cargaUrgencia(f: FormularioUrgencia): CargaUrgencia {
  return {
    p_paciente:
      f.modo === "censo"
        ? { estancia_id: f.estanciaId ?? "" }
        : {
            nombre: limpio(f.nombre),
            edad: /^\d{1,3}$/.test(f.edad) ? Number(f.edad) : null,
            sexo: f.sexo,
            nss: f.sinNss ? null : (nssParaGuardar(f.nss) ?? f.nss.trim()),
            agregado: f.sinNss ? null : f.agregado.replace(/[\s-]/g, "").toUpperCase() || null,
          },
    p_datos: {
      diagnostico_cie10: f.diagnostico.codigo?.codigo ?? null,
      diagnostico_texto: limpio(f.diagnostico.texto),
      procedimiento_cie9: f.operacion.codigo?.codigo ?? null,
      procedimiento_texto: limpio(f.operacion.texto),
      motivo: f.motivo,
      motivo_texto: f.motivo === "otro" ? limpio(f.motivoTexto) : null,
      cirujano_id: f.cirujanoId,
      sangre_paquetes: f.paquetes,
      sangre_tipo: f.paquetes > 0 ? f.tipoSangre : null,
      material: {
        requiere: f.material.requiere,
        texto: f.material.requiere ? limpio(f.material.texto) : null,
      },
      entrada_local: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(f.entrada) ? f.entrada : null,
    },
  };
}

/**
 * Al elegir a un paciente del censo: su diagnóstico (si tiene código) y su tipo de sangre quedan
 * precargados; el cirujano, su médico tratante si aún no hay uno.
 */
export function conPacienteDelCenso(
  f: FormularioUrgencia,
  p: PacienteDelCenso,
  descripcionDiagnostico: string | null,
): FormularioUrgencia {
  return {
    ...f,
    estanciaId: p.estanciaId,
    diagnostico:
      !f.diagnostico.codigo && p.diagnosticoCie10
        ? {
            codigo: { codigo: p.diagnosticoCie10, descripcion: descripcionDiagnostico ?? "" },
            texto: p.diagnosticoTexto ?? descripcionDiagnostico ?? "",
          }
        : f.diagnostico,
    tipoSangre: f.tipoSangre ?? p.tipoSangre,
    cirujanoId: f.cirujanoId ?? p.tratanteId,
  };
}

/** El formulario al abrirlo desde la ficha: con su paciente ya elegido, salvo que ya tenga una urgencia sin cerrar. */
export function formularioConPaciente(
  cirujanoId: string | null,
  p: (PacienteDelCenso & { diagnosticoDescripcion?: string | null }) | null,
): FormularioUrgencia {
  const vacio = formularioUrgenciaVacio(cirujanoId);
  return p && !p.urgenciaAbierta
    ? conPacienteDelCenso(vacio, p, p.diagnosticoDescripcion ?? null)
    : vacio;
}

// ── Lo que se lee de la base ───────────────────────────────────────────────────────────────────

export type EstadoUrgencia = "programada" | "realizada" | "suspendida" | "cancelada" | "en_cola";

export interface Urgencia {
  id: string;
  cirugiaId: string;
  folio: string;
  estado: EstadoUrgencia;
  motivo: MotivoUrgencia;
  motivoTexto: string;
  entradaEn: string;
  guardia: string;
  guardiaTexto: string;
  cerradaEn: string | null;
  paciente: {
    nombre: string;
    nss: string | null;
    agregado: string | null;
    provisional: boolean;
    edad: number | null;
    sexo: "F" | "M" | null;
    cama: string | null;
    estanciaId: string | null;
  };
  diagnostico: { cie10: string | null; texto: string | null };
  procedimiento: { cie9: string | null; texto: string | null };
  cirujano: { id: string; nombre: string; matricula: string | null } | null;
  solicito: { nombre: string; tipo: string; matricula: string | null; grado: string | null };
  sangre: { paquetes: number; tipo: TipoSangre } | null;
  /** Lo que se dejó escrito o el nombre de la opción 1 del pedido. */
  material: { nombre: string; estado: string } | null;
  /** Su pedido (1284), leído de una vez para toda la lista. */
  materialPedido?: EstadoEnLista;
}

const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);
const numero = (v: unknown): number | null => (typeof v === "number" ? v : null);
const objeto = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Una urgencia tal como la manda la base (`app.urgencia_json`, 0950). */
export function urgenciaDeLaBase(crudo: unknown): Urgencia | null {
  const u = objeto(crudo);
  const id = texto(u.id);
  const cirugiaId = texto(u.cirugia_id);
  if (!id || !cirugiaId) return null;
  const p = objeto(u.paciente);
  const dx = objeto(u.diagnostico);
  const op = objeto(u.procedimiento);
  const cj = u.cirujano ? objeto(u.cirujano) : null;
  const sp = objeto(u.solicito);
  const sg = u.sangre ? objeto(u.sangre) : null;
  const mt = u.material ? objeto(u.material) : null;
  const sexo = texto(p.sexo);
  return {
    id,
    cirugiaId,
    folio: texto(u.folio) ?? "",
    estado: (texto(u.estado) ?? "programada") as EstadoUrgencia,
    motivo: (texto(u.motivo) ?? "otro") as MotivoUrgencia,
    motivoTexto: texto(u.motivo_texto) ?? "",
    entradaEn: texto(u.entrada_en) ?? "",
    guardia: texto(u.guardia) ?? "",
    guardiaTexto: texto(u.guardia_texto) ?? "",
    cerradaEn: texto(u.cerrada_en),
    paciente: {
      nombre: texto(p.nombre) ?? "",
      nss: texto(p.nss),
      agregado: texto(p.agregado),
      provisional: p.provisional === true,
      edad: numero(p.edad),
      sexo: sexo === "F" || sexo === "M" ? sexo : null,
      cama: texto(p.cama),
      estanciaId: texto(p.estancia_id),
    },
    diagnostico: { cie10: texto(dx.cie10), texto: texto(dx.texto) },
    procedimiento: { cie9: texto(op.cie9), texto: texto(op.texto) },
    cirujano: cj
      ? { id: texto(cj.id) ?? "", nombre: texto(cj.nombre) ?? "", matricula: texto(cj.matricula) }
      : null,
    solicito: {
      nombre: texto(sp.nombre) ?? "",
      tipo: texto(sp.tipo) ?? "",
      matricula: texto(sp.matricula),
      grado: texto(sp.grado),
    },
    sangre:
      sg && numero(sg.paquetes)
        ? {
            paquetes: numero(sg.paquetes)!,
            tipo: (texto(sg.tipo) ?? "sin_tipificar") as TipoSangre,
          }
        : null,
    material: mt
      ? { nombre: texto(mt.nombre) ?? "", estado: texto(mt.estado) ?? "solicitado" }
      : null,
  };
}

/** Estado en llano para la lista (el cierre lo registra Q3B). */
export function estadoUrgenciaEnLlano(e: EstadoUrgencia): string {
  switch (e) {
    case "realizada":
      return "Cerrada";
    case "suspendida":
      return "Suspendida";
    case "cancelada":
      return "Cancelada";
    default:
      return "Sin cerrar";
  }
}
