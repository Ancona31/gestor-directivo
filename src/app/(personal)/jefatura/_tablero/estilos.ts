import type { EstadoEvento } from "@/lib/dominio/calendario-servicio/evento";

/**
 * Color de la pastilla «evento» por estado (tokens de la app; claro y oscuro). Los tipos sin token
 * propio (guardia, ausencia, junta, plazo) llevan un tinte de su color de sistema y el texto
 * normal, para que se lea igual en los dos temas (clases escritas completas: Tailwind las busca así).
 */
export const COLOR_PASTILLA: Record<EstadoEvento, string> = {
  realizada: "bg-verde-suave text-verde-texto",
  alta: "bg-verde-suave text-verde-texto",
  programada: "bg-acento-suave text-acento",
  publicada: "bg-acento-suave text-acento",
  suspendida: "border-rojo! border-dashed bg-rojo-suave text-rojo-texto",
  cancelada: "border-rojo! border-dashed bg-rojo-suave text-rojo-texto",
  urgencia: "bg-naranja-suave text-naranja-texto",
  sin_publicar: "bg-naranja-suave text-naranja-texto",
  detenida: "bg-naranja-suave text-naranja-texto",
  tentativa: "bg-relleno text-texto-secundario",
  prealta: "bg-relleno text-texto-secundario",
  guardia: "bg-[color-mix(in_srgb,var(--color-sistema-indigo)_17%,transparent)] text-texto",
  ausencia: "bg-[color-mix(in_srgb,var(--color-sistema-turquesa)_17%,transparent)] text-texto",
  reunion: "bg-[color-mix(in_srgb,var(--color-sistema-morado)_17%,transparent)] text-texto",
  festivo: "bg-gris-suave text-texto-secundario",
  plazo: "bg-[color-mix(in_srgb,var(--color-sistema-amarillo)_17%,transparent)] text-texto",
  alerta: "bg-rojo-suave font-semibold text-rojo-texto",
};

/** Muestra de color de la leyenda (el color de sistema de cada tipo). */
export const LEYENDA: { color: string; texto: string; grupo: "cx" | "ev" }[] = [
  { color: "var(--color-sistema-verde)", texto: "Realizada", grupo: "cx" },
  { color: "var(--color-sistema-azul)", texto: "Por operar o publicada", grupo: "cx" },
  { color: "var(--color-sistema-rojo)", texto: "Suspendida", grupo: "cx" },
  { color: "var(--color-sistema-naranja)", texto: "Urgencia o sin publicar", grupo: "cx" },
  { color: "var(--color-texto-cuaternario)", texto: "Tentativa", grupo: "cx" },
  { color: "var(--color-sistema-indigo)", texto: "Guardia", grupo: "ev" },
  { color: "var(--color-sistema-turquesa)", texto: "Ausencia o rotación", grupo: "ev" },
  { color: "var(--color-sistema-morado)", texto: "Junta", grupo: "ev" },
  { color: "var(--color-sistema-amarillo)", texto: "Plazo", grupo: "ev" },
  { color: "var(--color-sistema-gris)", texto: "Festivo", grupo: "ev" },
  { color: "var(--color-sistema-rojo)", texto: "Aviso", grupo: "ev" },
];
