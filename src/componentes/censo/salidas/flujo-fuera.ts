/**
 * Embudos de "Fuera de la unidad" (decisión del 30 nov, última sección), con la misma mecánica que
 * los de salida (flujo-salidas.ts): una pregunta por pantalla, "Otra…" abre un campo, resumen y
 * confirmar. Puro (sin React ni red), con pruebas.
 *
 *   Sale de la unidad: ¿A qué unidad va? (lista del jefe + "Otra") → ¿A qué va? (Estudio,
 *   Interconsulta, Procedimiento, Otro escrito) → ¿A qué hora salió? (Ahora, de un toque, u otra
 *   hora) → resumen.
 *   Regresó (con otra hora): ¿A qué hora regresó? (Ahora u otra hora); guarda en ese toque.
 */
import {
  ETIQUETA_MOTIVO_SALIDA,
  MOTIVOS_SALIDA,
  horaCorta,
  instanteDeHoraPasada,
  type MotivoSalidaUnidad,
} from "@/lib/dominio/censo";
import type { NombreIcono, ColorSistema } from "@/componentes/ui";
import { OTRA, pasosDestino, valor, type PasoSalida, type Respuestas } from "./flujo-salidas";

export const AHORA = "__ahora";

const ICONO_MOTIVO: Record<MotivoSalidaUnidad, { icono: NombreIcono; color: ColorSistema }> = {
  estudio: { icono: "radiografia", color: "azul" },
  interconsulta: { icono: "estetoscopio", color: "indigo" },
  procedimiento: { icono: "vendaje", color: "turquesa" },
  otro: { icono: "lapiz", color: "gris" },
};

/** "¿A qué hora …?": "Ahora · 14:32" de un toque u otra hora escrita. */
function pasosHora(
  a: Respuestas,
  id: string,
  pregunta: string,
  resumen: string,
  ahora: Date,
  inmediata = false,
): PasoSalida[] {
  const pasos: PasoSalida[] = [
    {
      id,
      pregunta,
      resumen,
      opciones: [
        {
          valor: AHORA,
          titulo: "Ahora",
          descripcion: horaCorta(ahora, ahora),
          icono: "reloj",
          color: "azul",
          sugerida: true,
          inmediata,
        },
        { valor: OTRA, titulo: "Otra hora", icono: "lapiz", color: "gris" },
      ],
      formato: (v) => (v === AHORA ? "Ahora" : v),
    },
  ];
  if (a[id] === OTRA)
    pasos.push({
      id: `${id}_txt`,
      pregunta,
      ayuda: "Si es de antes de la medianoche, se toma la de ayer.",
      entrada: { tipo: "hora", etiqueta: "Hora" },
      resumen,
      depende: id,
    });
  return pasos;
}

/** Sale de la unidad. `unidades`: la lista que teclea el jefe en Configuración › Servicio. */
export function pasosFuera(a: Respuestas, unidades: readonly string[], ahora: Date): PasoSalida[] {
  // El destino es obligatorio (la marca dice "en <destino>"): sin "Sin anotar".
  const pasos: PasoSalida[] = pasosDestino(a, unidades, "", undefined, "¿A qué unidad va?").map(
    (p) => ({
      ...p,
      despues: undefined,
      textoDespues: undefined,
      resumen: "Va a",
      ayuda: p.entrada && !unidades.length ? "Escribe la unidad tal como la dicen." : undefined,
    }),
  );
  pasos.push({
    id: "fm",
    pregunta: "¿A qué va?",
    resumen: "A qué va",
    opciones: MOTIVOS_SALIDA.map((m) => ({
      valor: m === "otro" ? OTRA : m,
      titulo: m === "otro" ? "Otro" : ETIQUETA_MOTIVO_SALIDA[m],
      ...ICONO_MOTIVO[m],
    })),
  });
  if (a.fm === OTRA)
    pasos.push({
      id: "fm_txt",
      pregunta: "¿A qué va?",
      entrada: { tipo: "texto", etiqueta: "Motivo", placeholder: "p. ej. hemodiálisis" },
      resumen: "A qué va",
      depende: "fm",
    });
  pasos.push(...pasosHora(a, "fh", "¿A qué hora salió?", "Salió", ahora));
  return pasos;
}

export interface PlanFuera {
  destino: string;
  motivo: MotivoSalidaUnidad;
  motivoTexto?: string;
  /** null = ahora (lo pone la base al guardar). */
  salioEn: string | null;
}

/** Hora elegida: null con "Ahora"; la más reciente no futura con otra hora. */
export function horaElegida(a: Respuestas, id: string, ahora: Date): string | null {
  if (a[id] !== OTRA) return null;
  return instanteDeHoraPasada(a[`${id}_txt`] ?? "", ahora);
}

export function planFuera(a: Respuestas, ahora: Date): PlanFuera {
  const motivo: MotivoSalidaUnidad = a.fm === OTRA ? "otro" : ((a.fm ?? "") as MotivoSalidaUnidad);
  return {
    destino: valor(a, "ud")?.trim() ?? "",
    motivo,
    motivoTexto: motivo === "otro" ? a.fm_txt?.trim() || undefined : undefined,
    salioEn: horaElegida(a, "fh", ahora),
  };
}

export function textoConfirmarFuera(): string {
  return "Registrar salida";
}

/** Regresó a otra hora (desde la ficha, "Regresó antes"): la hora y guarda. */
export function pasosRegreso(a: Respuestas, ahora: Date, salio: string): PasoSalida[] {
  return pasosHora(a, "rh", "¿A qué hora regresó?", "Regresó", ahora, true).map((p, i) =>
    i === 0 ? { ...p, ayuda: `Salió ${horaCorta(salio, ahora)}.` } : p,
  );
}
