/**
 * Marcas de tiempo de Mi servicio (§10): «Subida», «Programada <cuándo> por <quién>», «Apartada
 * <cuándo>». Formato «mar 22 · 18:10» en la zona de la unidad (la que manda la base).
 */
import { paredEnZona } from "@/lib/dominio/fechas";

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** «mar 22 · 18:10» de un instante ISO en la zona dada; vacío si no es una fecha. */
export function textoMarca(iso: string | null | undefined, zona?: string | null): string {
  if (!iso) return "";
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) return "";
  const pared = paredEnZona(instante, zona);
  const [a, m, d] = pared.slice(0, 10).split("-").map(Number);
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${dia} ${d} · ${pared.slice(11, 16)}`;
}

/** «Subida mar 22 · 18:10» (o vacío). */
export const textoSubida = (iso: string | null | undefined, zona?: string | null): string => {
  const t = textoMarca(iso, zona);
  return t ? `Subida ${t}` : "";
};

/** «Programada mar 22 · 18:10 por Dra. X» (o vacío). */
export function textoColocada(
  iso: string | null | undefined,
  quien: string | null | undefined,
  zona?: string | null,
  verbo = "Programada",
): string {
  const t = textoMarca(iso, zona);
  if (!t) return "";
  return quien ? `${verbo} ${t} por ${quien}` : `${verbo} ${t}`;
}
