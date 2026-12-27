/**
 * Entrega de guardia sin portadas (entrevista del 2 dic, punto 10; mesa de mejora, paquete 1):
 * una tarjeta por paciente y nada más. La sección va como etiqueta en la tarjeta y como separador
 * ligero al cambiar; las secciones vacías solo se nombran en la revisión final. Un solo avance
 * («5 de 13»). Graves primero (0330); el resto, en el orden que dictó Ángel el 29-nov.
 * Reglas puras, sin React: las prueba vitest.
 */
import type { EntregaDeGuardiaCrudo, SeccionEntrega, VigilarEntrega } from "@/lib/dominio/censo";
import { sinCerrar } from "@/lib/dominio/censo/salidas";

export type PacienteEntrega = EntregaDeGuardiaCrudo["secciones"][number]["pacientes"][number];

/** Orden fijo: graves (0330) y luego el de Ángel (ingresos, posoperados, altas, prealtas…). */
export const ORDEN_ENTREGA: readonly SeccionEntrega[] = [
  "graves",
  "ingresos",
  "posoperados",
  "por_operar",
  "programados",
  "altas",
  "prealtas",
  "detenidos",
  "fuera",
  "laboratorios",
];

export interface PantallaEntrega {
  id: string;
  seccion: SeccionEntrega;
  /** Posición dentro de su sección (0…) y cuántos hay en ella. */
  i: number;
  n: number;
  /** Posición en toda la entrega (0…). */
  k: number;
  paciente: PacienteEntrega;
}

const conocida = (c: string): c is SeccionEntrega =>
  (ORDEN_ENTREGA as readonly string[]).includes(c);

/**
 * Las secciones en su orden (el de la base si trae; si no, el fijo) para la revisión final. «Fuera
 * de la unidad» vacía no se nombra (como antes: solo se entrega si hubo algo); «Por operar», igual.
 */
export function seccionesEntrega(e: EntregaDeGuardiaCrudo): SeccionEntrega[] {
  const base = e.secciones.map((s) => s.clave).filter(conocida);
  const orden = base.length ? base : [...ORDEN_ENTREGA];
  return orden.filter(
    (c) =>
      (c !== "fuera" && c !== "por_operar") ||
      e.secciones.some((s) => s.clave === c && s.pacientes.length > 0),
  );
}

/**
 * La base manda juntos a quienes entraron a quirófano en la guardia. Los que tienen toda su cirugía
 * sin cerrar van aparte, como «Por operar»: no se dice que ya se operaron. Salen igual en la entrega.
 */
export function separarPorOperar(e: EntregaDeGuardiaCrudo): EntregaDeGuardiaCrudo {
  return {
    ...e,
    secciones: e.secciones.flatMap((s) => {
      const abiertas = s.clave === "posoperados" ? s.pacientes.filter(sinCerrar) : [];
      if (!abiertas.length) return [s];
      return [
        { ...s, pacientes: s.pacientes.filter((p) => !sinCerrar(p)) },
        { clave: "por_operar" as const, titulo: "Por operar", pacientes: abiertas },
      ];
    }),
  };
}

/** Una pantalla por paciente, sección tras sección; las vacías no agregan nada. */
export function pantallasEntrega(e: EntregaDeGuardiaCrudo): PantallaEntrega[] {
  const porClave = new Map(e.secciones.map((s) => [s.clave, s.pacientes]));
  const lista: PantallaEntrega[] = [];
  for (const seccion of seccionesEntrega(e)) {
    const ps = porClave.get(seccion) ?? [];
    ps.forEach((paciente, i) =>
      lista.push({
        id: `e_${seccion}_${paciente.estancia_id}`,
        seccion,
        i,
        n: ps.length,
        k: lista.length,
        paciente,
      }),
    );
  }
  return lista;
}

/**
 * Toques de una entrega completa desde Hoy, para quien la cierra: abrirla (1), «Siguiente» hasta
 * el último paciente (pacientes − 1), al concentrado si hay pendientes (1), a la revisión (1) y
 * «Entregar guardia» (1). Con 13 pacientes y pendientes: 16 (antes, con portadas, 24).
 */
export function toquesDeEntrega(pacientes: number, conPendientes: boolean): number {
  const avanzar = Math.max(0, pacientes - 1) + (conPendientes ? 1 : 0) + (pacientes ? 1 : 0);
  return 1 + avanzar + 1;
}

// ── Qué vigilar (0330) ─────────────────────────────────────────────────────────

/** Sugerencias de un toque; el texto libre cubre lo demás. Nunca obligatorio. */
export const SUGERENCIAS_VIGILAR = [
  "Sangrado",
  "Dolor",
  "Estado neurológico",
  "Signos vitales",
  "Pendiente de resultado",
] as const;

/** Hasta 280 letras de texto libre (lo mismo que acepta la base). */
export const MAX_TEXTO_VIGILAR = 280;

/** ¿Dice algo? (sin sugerencias ni texto no se muestra). */
export const vigilarConAlgo = (v: VigilarEntrega | null | undefined): v is VigilarEntrega =>
  !!v && (v.etiquetas.length > 0 || !!v.texto?.trim());

/** «Sangrado · Dolor · Hb de control a las 12»: lo que se lee en la tarjeta. */
export function textoVigilar(v: VigilarEntrega | null | undefined): string {
  if (!vigilarConAlgo(v)) return "";
  return [...v.etiquetas, v.texto?.trim()].filter(Boolean).join(" · ");
}

/** Pone o quita una sugerencia (sin repetir, en el orden en que se tocaron). */
export function alternarSugerencia(etiquetas: readonly string[], s: string): string[] {
  return etiquetas.includes(s) ? etiquetas.filter((x) => x !== s) : [...etiquetas, s];
}
