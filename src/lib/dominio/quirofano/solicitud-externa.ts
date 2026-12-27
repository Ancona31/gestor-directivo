/**
 * Solicitud de consulta externa (quirofano-servicio.md §4; origen/programacion-del-servicio.md
 * §4–§8; maqueta `quirofano-servicio.html`, «Solicitud de consulta externa»). Lógica pura del
 * formulario: qué falta en llano (lo mismo que dice la base al enviar, `app.fn_solicitar_externa`),
 * la carga que recibe esa función y el adaptador de la cola (`app.cola_externa`) a los renglones
 * del tablero (`PacienteCola`).
 *
 * El médico de base lo envía con su sesión (nombre y PIN); los residentes no. Solo se envía
 * completo y vigente. «Prolongada» la calcula la app (incapacidad.ts); el médico no la marca.
 */

import { validarAgregado } from "../agregado";
import { ladoDeTexto } from "../censo/diagnostico";
import { nssParaGuardar, validarNssQuirofano } from "./nss";
import { errorComplementoDe, type OpcionCie } from "./cie";
import { diasEntre, fechaDiaMes } from "./dia";
import type { Incapacidad, TipoIncapacidad } from "./incapacidad";
import type { Sangre, TipoSangre } from "./sangre";
import type { EstadoMaterial } from "./tipos";
import type { PacienteCola } from "./tablero/tipos";
import {
  NOMBRE_PUNTO,
  PUNTOS_PROTOCOLO,
  venceEl,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "./vigencias";

export type Ruta = "ambulatoria" | "con_ingreso";

/** El lado del diagnóstico: se pregunta si el código lo admite (Ángel, 23-dic); nunca se deduce. */
export type LadoSolicitud = "derecho" | "izquierdo" | "bilateral";

export const LADOS: readonly { valor: LadoSolicitud; etiqueta: string }[] = [
  { valor: "derecho", etiqueta: "Derecho" },
  { valor: "izquierdo", etiqueta: "Izquierdo" },
  { valor: "bilateral", etiqueta: "Bilateral" },
];

export const NOMBRE_RUTA: Record<Ruta, string> = {
  ambulatoria: "Ambulatoria",
  con_ingreso: "Con ingreso",
};

/** Mensaje fijo de los archivos del protocolo (Ángel, 9-dic). */
export const MENSAJE_ARCHIVOS =
  "Se recomienda ampliamente subir el documento o una captura para corroborar el protocolo si hiciera falta.";

/** Topes de la base (0890): 3 archivos por punto, 30 MB por solicitud, 10 MB por archivo. */
export const ARCHIVOS_POR_PUNTO = 3;
export const BYTES_POR_SOLICITUD = 30 * 1024 * 1024;
export const BYTES_POR_ARCHIVO = 10 * 1024 * 1024;

export const MATERIAL_MAX = 200;
export const NOMBRE_MAX = 120;

export interface PuntoFormulario {
  /** La palomita: «ya lo tiene». */
  ok: boolean;
  /** «AAAA-MM-DD» o vacío. */
  fecha: string;
}

export interface FormularioExterna {
  nss: string;
  agregado: string;
  nombre: string;
  edad: string;
  diagnostico: { codigo: OpcionCie | null; texto: string };
  lado: LadoSolicitud | null;
  operacion: { codigo: OpcionCie | null; texto: string };
  sangre: { requiere: boolean; paquetes: number | null; tipo: TipoSangre | null };
  material: { requiere: boolean | null; texto: string };
  incapacidad: { tiene: boolean | null; tipo: TipoIncapacidad | null; inicio: string };
  prioritaria: boolean | null;
  ruta: Ruta | null;
  protocolo: Record<PuntoProtocolo, PuntoFormulario>;
}

export function formularioVacio(): FormularioExterna {
  return {
    nss: "",
    agregado: "",
    nombre: "",
    edad: "",
    diagnostico: { codigo: null, texto: "" },
    lado: null,
    operacion: { codigo: null, texto: "" },
    sangre: { requiere: false, paquetes: null, tipo: null },
    material: { requiere: null, texto: "" },
    incapacidad: { tiene: null, tipo: null, inicio: "" },
    prioritaria: null,
    ruta: null,
    protocolo: {
      laboratorios: { ok: false, fecha: "" },
      vpo: { ok: false, fecha: "" },
      vpa: { ok: false, fecha: "" },
    },
  };
}

/** ¿Hay que preguntar el lado? Lo dice el catálogo de diagnósticos. */
export const pideLado = (f: Pick<FormularioExterna, "diagnostico">) =>
  f.diagnostico.codigo?.admiteLado === true;

/** El complemento dice otro lado que el elegido: se avisa, no se corrige solo. */
export function ladoDistinto(
  f: Pick<FormularioExterna, "diagnostico" | "lado">,
): LadoSolicitud | null {
  const escrito = ladoDeTexto(f.diagnostico.texto);
  return pideLado(f) && f.lado && escrito && escrito !== f.lado ? (escrito as LadoSolicitud) : null;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha y año para los avisos de vencimiento: «6 de diciembre de 2026». */
export function fechaEnLlano(fecha: string): string {
  return `${fechaDiaMes(fecha)} de ${fecha.slice(0, 4)}`;
}

/**
 * Un estudio del protocolo según su fecha: con fecha queda palomeado y sin ella, no (Ángel, 26-dic).
 * Toda captura pasa por aquí: así nunca hay paloma sin fecha ni fecha sin paloma. Si la fecha vale lo
 * dice `faltaDelPunto`.
 */
export function puntoConFecha(fecha: string): PuntoFormulario {
  return { ok: Boolean(fecha), fecha };
}

/** Problema de un punto del protocolo (o null si está completo y vigente hoy). */
export function faltaDelPunto(
  punto: PuntoProtocolo,
  p: PuntoFormulario,
  hoy: string,
  vigencias: VigenciasMeses,
): string | null {
  const n = NOMBRE_PUNTO[punto];
  const fecha = FECHA.test(p.fecha) ? p.fecha : "";
  if (!fecha) return `${n}: falta la fecha`;
  if (!p.ok) return `${n}: falta la palomita`;
  if (fecha > hoy) return `${n}: la fecha no puede ser después de hoy`;
  if (fecha < "2000-01-01") return `${n}: la fecha no es válida`;
  const vence = venceEl(fecha, vigencias[punto]);
  if (vence <= hoy) return `${n}: venció el ${fechaEnLlano(vence)}; hace falta una nueva`;
  return null;
}

/** Los tres pasos del formulario en el teléfono (maqueta de celular, 23-dic). */
export const PASOS_SOLICITUD = ["Paciente", "Cirugía", "Protocolo"] as const;
export type PasoSolicitud = 0 | 1 | 2;

/** Algo que falta: en qué paso está, su nombre corto (el del botón) y el aviso completo. */
export interface FaltaSolicitud {
  paso: PasoSolicitud;
  corto: string;
  aviso: string;
}

const CORTO_PROTOCOLO: Record<PuntoProtocolo, string> = {
  laboratorios: "laboratorios",
  vpo: "preoperatoria",
  vpa: "preanestésica",
};

/**
 * Lo que falta para enviar, en llano y en el orden del formulario. Vacío = se puede enviar. Las
 * reglas son las de la base; esto solo avisa antes de tocar «Enviar».
 */
export function faltasSolicitud(
  f: FormularioExterna,
  hoy: string,
  vigencias: VigenciasMeses,
): string[] {
  return faltasPorPaso(f, hoy, vigencias).map((x) => x.aviso);
}

/** Las mismas faltas, cada una con su paso y su nombre corto. */
export function faltasPorPaso(
  f: FormularioExterna,
  hoy: string,
  vigencias: VigenciasMeses,
): FaltaSolicitud[] {
  const l: FaltaSolicitud[] = [];
  const falta = (paso: PasoSolicitud, corto: string, aviso: string) =>
    l.push({ paso, corto, aviso });
  const nss = validarNssQuirofano(f.nss);
  if (!f.nss.trim()) falta(0, "NSS", "El NSS, de 10 dígitos");
  else if (!nss.valido)
    falta(
      0,
      "NSS válido",
      nss.motivo === "verificador"
        ? "El NSS: el dígito verificador no coincide; revisa el número"
        : "El NSS: 10 dígitos (11 con el verificador)",
    );
  const agregado = validarAgregado(f.agregado, Number(hoy.slice(0, 4)));
  if (!agregado.valido) falta(0, "agregado", "El agregado: 8 caracteres, como 1M1985OR");
  if (f.nombre.trim().length < 3) falta(0, "nombre", "El nombre del paciente");
  const edad = Number(f.edad);
  if (!/^\d{1,3}$/.test(f.edad.trim()) || edad > 120) falta(0, "edad", "La edad");
  if (!f.diagnostico.codigo)
    falta(1, "diagnóstico", "El diagnóstico: búscalo y elígelo del catálogo");
  const dx = errorComplementoDe("cie10", f.diagnostico);
  if (dx) falta(1, "complemento del diagnóstico", dx);
  if (pideLado(f) && !f.lado) falta(1, "lado", "El lado: derecho, izquierdo o bilateral");
  if (!f.operacion.codigo)
    falta(1, "operación", "La operación planeada: búscala y elígela del catálogo");
  const op = errorComplementoDe("cie9", f.operacion);
  if (op) falta(1, "complemento de la operación", op);
  if (f.sangre.requiere && !f.sangre.paquetes)
    falta(1, "paquetes de sangre", "Los paquetes de sangre");
  if (f.sangre.requiere && !f.sangre.tipo)
    falta(1, "tipo de sangre", "El tipo de sangre (si no se sabe, «Sin tipificar»)");
  if (f.material.requiere === null)
    falta(1, "material", "Si requiere material de osteosíntesis: sí o no");
  else if (f.material.requiere && !f.material.texto.trim())
    falta(1, "qué material", "Qué material de osteosíntesis");
  if (f.incapacidad.tiene === null) falta(1, "incapacidad", "Si tiene incapacidad: sí o no");
  if (f.incapacidad.tiene && !f.incapacidad.tipo)
    falta(1, "tipo de incapacidad", "El tipo de incapacidad");
  if (f.incapacidad.tiene && !FECHA.test(f.incapacidad.inicio))
    falta(1, "inicio de la incapacidad", "La fecha de inicio de la incapacidad");
  else if (f.incapacidad.tiene && f.incapacidad.inicio > hoy)
    falta(
      1,
      "inicio de la incapacidad",
      "La fecha de inicio de la incapacidad no puede ser después de hoy",
    );
  if (f.prioritaria === null) falta(1, "prioridad", "La prioridad");
  if (!f.ruta) falta(1, "ruta", "Si es ambulatoria o con ingreso");
  for (const k of PUNTOS_PROTOCOLO) {
    const aviso = faltaDelPunto(k, f.protocolo[k], hoy, vigencias);
    if (aviso)
      falta(2, f.protocolo[k].fecha ? `${CORTO_PROTOCOLO[k]} vigente` : CORTO_PROTOCOLO[k], aviso);
  }
  return l;
}

/** Días de la incapacidad en el formulario (para «Lleva 132 días»), o null. */
export function diasIncapacidadFormulario(f: FormularioExterna, hoy: string): number | null {
  if (!f.incapacidad.tiene || !FECHA.test(f.incapacidad.inicio)) return null;
  const d = diasEntre(f.incapacidad.inicio, hoy);
  return d < 0 ? null : d;
}

const TIPO_INCAPACIDAD_BD: Record<TipoIncapacidad, "riesgo_trabajo" | "enfermedad_general"> = {
  RT: "riesgo_trabajo",
  EG: "enfermedad_general",
};

/** Lo que recibe `app.fn_solicitar_externa` (la base vuelve a validar todo). */
export interface CargaSolicitud {
  p_paciente: { nss: string; agregado: string; nombre: string; edad: number };
  p_cirugia: {
    diagnostico_cie10: string | null;
    diagnostico_texto: string;
    lado: LadoSolicitud | null;
    procedimiento_cie9: string | null;
    procedimiento_texto: string;
    procedimiento_id: string | null;
    prioritaria: boolean | null;
    ruta: Ruta | null;
    sangre_paquetes: number | null;
    sangre_tipo: TipoSangre | null;
  };
  p_protocolo: Record<PuntoProtocolo, { ok: boolean; fecha: string | null }>;
  p_incapacidad:
    | { tiene: false }
    | { tiene: true; tipo: "riesgo_trabajo" | "enfermedad_general" | null; inicio: string | null }
    | { tiene: null };
  p_material: { requiere: boolean | null; texto: string | null };
}

export function cargaSolicitud(f: FormularioExterna): CargaSolicitud {
  return {
    p_paciente: {
      nss: nssParaGuardar(f.nss) ?? f.nss.trim(),
      agregado: f.agregado.replace(/[\s-]/g, "").toUpperCase(),
      nombre: f.nombre.replace(/\s+/g, " ").trim(),
      edad: Number(f.edad),
    },
    p_cirugia: {
      diagnostico_cie10: f.diagnostico.codigo?.codigo ?? null,
      diagnostico_texto: f.diagnostico.texto.replace(/\s+/g, " ").trim(),
      lado: pideLado(f) ? f.lado : null,
      procedimiento_cie9: f.operacion.codigo?.codigo ?? null,
      procedimiento_texto: f.operacion.texto.replace(/\s+/g, " ").trim(),
      procedimiento_id: f.operacion.codigo?.procedimientoId ?? null,
      prioritaria: f.prioritaria,
      ruta: f.ruta,
      sangre_paquetes: f.sangre.requiere ? f.sangre.paquetes : null,
      sangre_tipo: f.sangre.requiere ? f.sangre.tipo : null,
    },
    p_protocolo: Object.fromEntries(
      PUNTOS_PROTOCOLO.map((k) => [
        k,
        {
          ok: f.protocolo[k].ok,
          fecha: FECHA.test(f.protocolo[k].fecha) ? f.protocolo[k].fecha : null,
        },
      ]),
    ) as CargaSolicitud["p_protocolo"],
    p_incapacidad:
      f.incapacidad.tiene === null
        ? { tiene: null }
        : f.incapacidad.tiene
          ? {
              tiene: true,
              tipo: f.incapacidad.tipo ? TIPO_INCAPACIDAD_BD[f.incapacidad.tipo] : null,
              inicio: FECHA.test(f.incapacidad.inicio) ? f.incapacidad.inicio : null,
            }
          : { tiene: false },
    p_material: {
      requiere: f.material.requiere,
      texto: f.material.requiere ? f.material.texto.replace(/\s+/g, " ").trim() : null,
    },
  };
}

// ── Cola de consulta externa (`app.cola_externa`) ─────────────────────────────────────────────

/** Una fila de `app.cola_externa()` (firma en 0890; nombres de columna de la base). */
export interface FilaColaExterna {
  id: string;
  solicitud_id: string;
  version: number;
  paciente_id: string;
  paciente: string;
  edad: number;
  nss: string;
  agregado: string | null;
  diagnostico: string | null;
  diagnostico_cie10: string | null;
  procedimiento: string | null;
  procedimiento_cie9: string | null;
  procedimiento_id: string | null;
  mandada_por_id: string;
  mandada_por: string | null;
  enviada_el: string;
  enviada_en: string;
  prioritaria: boolean;
  ruta: string;
  incapacidad_tipo: string | null;
  incapacidad_inicio: string | null;
  dias_incapacidad: number | null;
  prolongada: boolean;
  laboratorios_fecha: string;
  vpo_fecha: string;
  vpa_fecha: string;
  vence_punto: string;
  vence_el: string;
  vence_en_dias: number;
  vigencia: string;
  archivos: number;
  requiere_material: boolean;
  material_nombre: string | null;
  material_estado: EstadoMaterial | null;
  sangre_paquetes: number | null;
  sangre_tipo: string | null;
  espera_dias_habiles: number;
  espera_semaforo: string;
  orden_sugerido: number;
  /** Acomodo a mano de la jefatura (`cola_orden`, 0904); null = vale el orden sugerido. */
  posicion?: number | null;
}

function tipoIncapacidad(v: string | null): TipoIncapacidad | null {
  return v === "RT" || v === "EG" ? v : null;
}

function sangreDe(paquetes: number | null, tipo: string | null): Sangre | null {
  if (!paquetes || !tipo) return null;
  return { paquetes, tipo: tipo as TipoSangre };
}

/**
 * Una fila de la cola externa como renglón del tablero (`PacienteCola`, Q2T). Q2A la usa en «Mi
 * servicio» sin repetir cuentas: el componente vuelve a calcular espera e incapacidad con `hoy` y
 * los festivos, y dan lo mismo que la base (prueba cruzada `externa-cruzada.test.ts`).
 */
export function pacienteDeColaExterna(f: FilaColaExterna): PacienteCola {
  const tipo = tipoIncapacidad(f.incapacidad_tipo);
  const incapacidad: Incapacidad | null =
    tipo && f.incapacidad_inicio ? { tipo, inicio: f.incapacidad_inicio } : null;
  const material =
    f.material_nombre && f.material_estado
      ? { nombre: f.material_nombre, estado: f.material_estado }
      : null;
  return {
    id: f.id,
    origen: "externa",
    paciente: f.paciente,
    edad: f.edad,
    nss: f.nss,
    agregado: f.agregado ?? "",
    diagnostico: f.diagnostico ?? "",
    diagnosticoCie10: f.diagnostico_cie10 ?? "",
    procedimiento: f.procedimiento ?? "",
    procedimientoCie9: f.procedimiento_cie9 ?? "",
    cirujano: f.mandada_por ?? "",
    incapacidad,
    prioritaria: f.prioritaria,
    ruta: f.ruta === "con_ingreso" ? "con_ingreso" : "ambulatoria",
    enviadaEl: f.enviada_el,
    mandadaPor: f.mandada_por ?? "",
    protocolo: { laboratorios: f.laboratorios_fecha, vpo: f.vpo_fecha, vpa: f.vpa_fecha },
    archivos: f.archivos,
    material,
    // «Requiere y aún no se pide» (tipos.ts): con el material ya solicitado no va a «Detenidos».
    requiereMaterial: f.requiere_material && !material,
    sangre: sangreDe(f.sangre_paquetes, f.sangre_tipo),
  };
}

// ── Mis solicitudes (`app.mis_solicitudes`) ────────────────────────────────────────────────────

export type EstadoSolicitud = "en_cola" | "programada" | "suspendida" | "realizada" | "cancelada";

export const ETIQUETA_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  en_cola: "En cola",
  programada: "Programada",
  suspendida: "Suspendida",
  realizada: "Operada",
  cancelada: "Cancelada",
};

/** «En la cola desde el 3 de diciembre · espera 5 de 20 días hábiles». */
export function textoEnCola(enviadaEl: string, espera: number, umbral: number): string {
  return `En la cola desde el ${fechaDiaMes(enviadaEl)} · espera ${espera} de ${umbral} día${
    umbral === 1 ? "" : "s"
  } hábiles`;
}

// ── Retirar una solicitud (QX, 0891; decisión del jefe, 11 dic) ────────────────────────────────

/** Lo que se ve de una solicitud: su estado, o «Retirada» si se sacó de la cola. */
export type EstadoVisibleSolicitud = EstadoSolicitud | "retirada";

export const ETIQUETA_RETIRADA = "Retirada";

/** El retiro lógico: cuándo, por qué y si lo hizo quien mira (si no, la jefatura). */
export interface RetiroSolicitud {
  en: string;
  motivo: string;
  porMi: boolean;
}

export function estadoVisible(s: {
  estado: EstadoSolicitud;
  retiro: RetiroSolicitud | null;
}): EstadoVisibleSolicitud {
  return s.retiro ? "retirada" : s.estado;
}

/**
 * ¿Se puede retirar? Solo mientras está en la cola SIN fecha (ni programada ni propuesta). El médico
 * retira la suya así; la jefatura, cualquiera así (con fecha, primero la desprograma). La base lo
 * vuelve a decidir (app.fn_retirar_externa).
 */
export function sePuedeRetirar(s: {
  estado: EstadoSolicitud;
  programada: unknown;
  retiro?: RetiroSolicitud | null;
}): boolean {
  return s.estado === "en_cola" && !s.programada && !s.retiro;
}

/** Motivos de un toque (como el motivo de la maqueta: «Otro» abre el campo). */
export const MOTIVOS_RETIRO = [
  "El paciente ya no quiere operarse",
  "Se resolvió sin cirugía",
  "Se operará en otra unidad",
  "Se capturó por error",
] as const;

export const MOTIVO_RETIRO_MAX = 300;

/** El motivo que se manda: el elegido, o lo escrito en «Otro». null si falta. */
export function motivoDeRetiro(elegido: string | null, otro: string): string | null {
  const texto = (elegido === "Otro" ? otro : (elegido ?? "")).trim().replace(/\s+/g, " ");
  if (!texto) return null;
  return texto.slice(0, MOTIVO_RETIRO_MAX);
}

/** «Retirada el 3 de diciembre · Se resolvió sin cirugía» (y quién, si no fue quien mira). */
export function textoRetiro(r: RetiroSolicitud, fecha: string): string {
  return `Retirada el ${fechaDiaMes(fecha)}${r.porMi ? "" : " por la jefatura"} · ${r.motivo}`;
}
