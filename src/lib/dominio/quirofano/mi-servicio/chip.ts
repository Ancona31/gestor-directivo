/**
 * Textos del chip de una cirugía en Mi servicio (§5): Semana (hora, nombre corto y complemento
 * breve), Día (nombre, edad, código, complemento y horario) y el inicial (iniciales).
 */
import { hhmm, textoHoras } from "../mesa/cadena";
import type { CirugiaMs, EstadoChipMs } from "./tipos";

const BREVE = 28;

/** «Juan P.» de «Juan Pérez López» (o las iniciales si no hay nombre). */
export function nombreCorto(c: Pick<CirugiaMs, "paciente">): string {
  const n = c.paciente.nombre?.trim();
  if (!n) return c.paciente.iniciales;
  const [primero, segundo] = n.split(/\s+/);
  return segundo ? `${primero} ${segundo[0]}.` : primero;
}

const breve = (t: string) => (t.length > BREVE ? `${t.slice(0, BREVE - 1).trimEnd()}…` : t);

export function textoChip(c: CirugiaMs, tam: "semana" | "dia" | "ini"): string {
  if (tam === "ini") return c.paciente.iniciales;
  if (tam === "semana") {
    return [hhmm(c.inicioMin), nombreCorto(c), breve(c.complemento)].filter(Boolean).join(" · ");
  }
  const edad = c.paciente.edad !== null ? `${c.paciente.edad} a` : null;
  return [
    c.paciente.nombre ?? c.paciente.iniciales,
    edad,
    c.codigo,
    c.complemento,
    textoHoras(c.inicioMin, c.finMin),
  ]
    .filter(Boolean)
    .join(" · ");
}

const ETIQUETA: Record<EstadoChipMs, string> = {
  programada: "Programada",
  operada: "Operada",
  suspendida: "Suspendida",
  cancelada: "Cancelada",
};

/** Cómo se pinta el estado: suspendidas y canceladas van atenuadas junto a su turno. */
export function estadoChip(c: Pick<CirugiaMs, "estadoChip">): {
  etiqueta: string;
  atenuada: boolean;
  tachada: boolean;
} {
  return {
    etiqueta: ETIQUETA[c.estadoChip],
    atenuada: c.estadoChip === "suspendida" || c.estadoChip === "cancelada",
    tachada: c.estadoChip === "cancelada",
  };
}
