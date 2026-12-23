/**
 * Qué es cada tarea para el modo: su verbo, con qué se junta, dónde se hace y si es urgente
 * (docs/especificacion/pendientera-inteligente.md §2.1, «valores de fábrica por tipo»). Lo que se
 * imprime es de escritorio (casi nunca se puede desde el teléfono: §3.7 de la propuesta); lo de pie
 * de cama, de recorrido; lo demás, de cualquiera.
 */
import { cierreDe } from "../censo/ciclo";
import { abreMaterial } from "../censo/material";
import type { TipoPendiente } from "../censo/tipos";
import type { LugarTarea, PendienteDelPiso } from "./tipos";

/** Urgentes de fábrica (decisión 6 de la pendientera: transfundir, Hb posquirúrgica, ambulancia). */
export const TIPOS_URGENTES: readonly TipoPendiente[] = [
  "hb_posquirurgica",
  "transfundir",
  "solicitar_ambulancia",
];

/**
 * No son tareas del residente en el modo: «Programar» espera la fecha (0451) o lo que le falta; «A
 * cargo de otro servicio» es el paso «Actualización de hoy» del paciente (no se cierra a mano).
 */
export const FUERA_DEL_MODO: readonly TipoPendiente[] = [
  "programar_cirugia",
  "a_cargo_otro_servicio",
];

const RAYOS_X: readonly TipoPendiente[] = ["rx_lesion", "rx_torax", "rx_control"];

/** Clases de tarea con su título singular y plural (n ≥ 2). */
export const CLASES: Record<string, { uno: string; varios: (n: number) => string }> = {
  "imprimir:laboratorio": {
    uno: "Imprimir solicitud de laboratorio",
    varios: (n) => `Imprimir ${n} solicitudes de laboratorio`,
  },
  "imprimir:rayos_x": {
    uno: "Imprimir solicitud de rayos X",
    varios: (n) => `Imprimir ${n} solicitudes de rayos X`,
  },
  "imprimir:servicios": {
    uno: "Pedir valoración o interconsulta",
    varios: (n) => `Pedir ${n} valoraciones o interconsultas`,
  },
  "imprimir:referencia": {
    uno: "Imprimir envío a otra unidad",
    varios: (n) => `Imprimir ${n} envíos a otra unidad`,
  },
  "imprimir:transfusion": {
    uno: "Imprimir solicitud de transfusión",
    varios: (n) => `Imprimir ${n} solicitudes de transfusión`,
  },
  "imprimir:hoja_quirurgica": {
    uno: "Imprimir hoja quirúrgica",
    varios: (n) => `Imprimir ${n} hojas quirúrgicas`,
  },
  "imprimir:consentimiento": {
    uno: "Imprimir consentimiento informado",
    varios: (n) => `Imprimir ${n} consentimientos informados`,
  },
  "elegir:material": {
    uno: "Elegir material de osteosíntesis",
    varios: (n) => `Elegir material de osteosíntesis (${n})`,
  },
  "recabar:laboratorios": {
    uno: "Recabar laboratorios",
    varios: (n) => `Recabar laboratorios (${n})`,
  },
  "recabar:valoracion": {
    uno: "Revisar si ya está la valoración",
    varios: (n) => `Revisar valoraciones (${n})`,
  },
  "recabar:estudios": {
    uno: "Recabar estudio",
    varios: (n) => `Recabar estudios (${n})`,
  },
  "recabar:respuestas": {
    uno: "Revisar si ya contestaron",
    varios: (n) => `Revisar respuestas (${n})`,
  },
  "recabar:documentos": {
    uno: "Recabar firma o entrega",
    varios: (n) => `Recabar firmas y entregas (${n})`,
  },
  "captura:diagnostico": {
    uno: "Completar diagnóstico",
    varios: (n) => `Completar diagnósticos (${n})`,
  },
  "tramite:traslado": {
    uno: "Trámite de traslado",
    varios: (n) => `Trámites de traslado (${n})`,
  },
  "tramite:ambulancia": {
    uno: "Solicitar ambulancia",
    varios: (n) => `Solicitar ambulancias (${n})`,
  },
  // Segundo tiempo de «Donadores de sangre» (0551): la solicitud ya salió; falta que lleguen.
  "tramite:donadores": {
    uno: "Confirmar donadores",
    varios: (n) => `Confirmar donadores (${n})`,
  },
};

/** El título de una tanda de una clase con n tareas. */
export function tituloDeClase(clase: string, n: number, unaSola?: string): string {
  const c = CLASES[clase];
  if (!c) return unaSola ?? clase;
  return n <= 1 ? (unaSola ?? c.uno) : c.varios(n);
}

const VERBO =
  /^(Elegir|Imprimir|Pedir|Solicitar|Recabar|Revisar|Confirmar|Tomar|Transfundir|Anotar|Escribir|Preguntar|Esperar|Entregar|Egresar|Marcar|Actualizar|Completar|Programar|¿)/;

/** «Valoración preoperatoria (VPO)» → «Pedir valoración preoperatoria (VPO)». */
export function enVerbo(texto: string, verbo = "Pedir"): string {
  if (VERBO.test(texto)) return texto;
  return `${verbo} ${/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2}/.test(texto) ? texto[0].toLowerCase() + texto.slice(1) : texto}`;
}

export interface ClaseDeTarea {
  clase: string;
  titulo: string;
  lugar: LugarTarea;
  agrupa: "clase" | "paciente";
}

/** Clase, verbo, lugar y agrupación de un pendiente según su tipo y su tiempo. */
export function claseDePendiente(
  p: Pick<PendienteDelPiso, "tipo" | "tiempo" | "formato" | "texto">,
): ClaseDeTarea {
  const t = p.tipo;
  // El material se elige en su panel: no hace falta impresora.
  if (abreMaterial({ tipo: t }) && p.tiempo === "pedir")
    return {
      clase: "elegir:material",
      titulo: enVerbo(p.texto, "Elegir"),
      lugar: "ambos",
      agrupa: "clase",
    };
  if (p.tiempo === "pedir") {
    const f = p.formato ?? "estudios";
    const clase =
      f === "estudios"
        ? RAYOS_X.includes(t)
          ? "imprimir:rayos_x"
          : "imprimir:laboratorio"
        : `imprimir:${f}`;
    // La revaloración y lo del hilo ya traen su verbo («Solicitar revaloración a Medicina interna»).
    // «Transfundir» en su primer tiempo es imprimir la solicitud (transfundir es el segundo).
    // «Donadores» en su primer tiempo: su «Solicitud de donación» (la hoja de hemoderivados, 0566).
    const titulo =
      t === "transfundir"
        ? CLASES["imprimir:transfusion"].uno
        : t === "donadores"
          ? "Imprimir solicitud de donación"
          : enVerbo(p.texto);
    return { clase, titulo, lugar: "escritorio", agrupa: "clase" };
  }
  if (p.tiempo === "recabar") {
    const cierre = cierreDe(t);
    if (t === "transfundir")
      return { clase: "paciente", titulo: "Transfundir", lugar: "recorrido", agrupa: "paciente" };
    if (t === "donadores")
      return {
        clase: "tramite:donadores",
        titulo: CLASES["tramite:donadores"].uno,
        lugar: "ambos",
        agrupa: "clase",
      };
    const clase =
      cierre === "laboratorios"
        ? "recabar:laboratorios"
        : cierre === "valoracion"
          ? "recabar:valoracion"
          : t === "interconsulta" || t === "otra_unidad"
            ? "recabar:respuestas"
            : t === "hoja_quirurgica" || t === "consentimiento" || t === "material_osteosintesis"
              ? "recabar:documentos"
              : "recabar:estudios";
    return { clase, titulo: enVerbo(p.texto, "Recabar"), lugar: "ambos", agrupa: "clase" };
  }
  switch (t) {
    case "curacion":
    case "preguntar_alergias":
    case "preguntar_cronicas":
    case "preguntar_anticoagulante":
    case "en_condiciones":
      return { clase: "paciente", titulo: p.texto, lugar: "recorrido", agrupa: "paciente" };
    case "codigo_cie10":
    case "complemento_diagnostico":
      return {
        clase: "captura:diagnostico",
        titulo: p.texto,
        lugar: "escritorio",
        agrupa: "clase",
      };
    case "envio_tercer_nivel":
      return { clase: "tramite:traslado", titulo: p.texto, lugar: "escritorio", agrupa: "clase" };
    case "solicitar_ambulancia":
      return { clase: "tramite:ambulancia", titulo: p.texto, lugar: "escritorio", agrupa: "clase" };
    default:
      return { clase: "paciente", titulo: p.texto, lugar: "ambos", agrupa: "paciente" };
  }
}
