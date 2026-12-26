/** Días, servicios y cierres de una sala que otra persona ya cambió (1465): qué se vio, qué se deshace y cómo se dice. Puro. */
import { congelar, type DatoCambiado } from "@/lib/dominio/guardado";
import type { CeldaSala, CierreSala, SalaConfigurada } from "./configuracion";
import type { Turno } from "./tipos";

// ── Días y turnos (lista: no choca) ──
export interface Casilla {
  dia: number;
  turno: Turno;
  servicio?: string | null;
}
export interface DiasVistos {
  abiertos: Casilla[];
}

export const casillasAbiertas = (celdas: readonly CeldaSala[]): Casilla[] =>
  celdas.filter((c) => c.abierto).map((c) => ({ dia: c.dia, turno: c.turno }));

/** «Deshacer» un cierre: lo que esta persona dejó, más los turnos que cerró, con el servicio que tenían en la base. */
export function reabrir(dejo: readonly Casilla[], cerradas: readonly Casilla[]): Casilla[] {
  const es = (a: Casilla) => (b: Casilla) => a.dia === b.dia && a.turno === b.turno;
  return [...dejo.filter((x) => !cerradas.some(es(x))), ...cerradas];
}

// ── Servicios que pueden usarla ──
export interface ServiciosDeSala {
  todos: boolean;
  servicios: string[];
}
export const serviciosDeSala = (
  s: Pick<SalaConfigurada, "admite" | "permitidos">,
): ServiciosDeSala => ({
  todos: s.admite === "todos",
  servicios: s.admite === "todos" ? [] : [...s.permitidos],
});

/** «Todos», o «CG, URO». */
export function textoServicios(v: unknown, siglasDe: (id: string) => string | undefined): string {
  const x = (v ?? {}) as Partial<ServiciosDeSala>;
  if (x.todos) return "Todos";
  return (x.servicios ?? []).map((id) => siglasDe(id) ?? "Otro").join(", ") || "Ninguno";
}

export function textosDeServicios(
  c: DatoCambiado,
  mio: ServiciosDeSala,
  visto: ServiciosDeSala,
  siglasDe: (id: string) => string | undefined,
  sala: string,
) {
  return {
    titulo: "Los servicios de la sala ya cambiaron",
    ahora: textoServicios(c.ahora, siglasDe),
    tuyo: textoServicios(mio, siglasDe),
    alAbrir: `Al abrir decía ${textoServicios(visto, siglasDe)}`,
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
    descripcion: `Servicios que pueden usarla · ${sala}`,
  };
}

// ── Cerrar por fecha ──
export interface CierreVisto {
  cierre: { motivo: string | null } | null;
}
export const vistoDelCierre = (c: Pick<CierreSala, "motivo"> | null | undefined) =>
  congelar<CierreVisto>({ cierre: c ? { motivo: c.motivo } : null });

/** «Fumigación», «Sin motivo», o que ya no está cerrada. */
export function textoMotivo(cierre: unknown): string {
  if (!cierre) return "Ya no está cerrada";
  const { motivo } = cierre as { motivo?: unknown };
  return typeof motivo === "string" && motivo ? motivo : "Cerrada, sin motivo";
}

export const textosDeCierre = (c: DatoCambiado, mio: string, descripcion: string) => ({
  titulo: "Esa fecha ya estaba cerrada",
  ahora: textoMotivo(c.ahora),
  tuyo: mio,
  textoDejar: "Dejar el de ahora",
  textoPoner: "Poner el mío",
  descripcion,
});

export const textosDeQuitarCierre = (c: DatoCambiado, alAbrir: string, descripcion: string) => ({
  titulo: "El cierre ya cambió",
  ahora: textoMotivo(c.ahora),
  tuyo: "Quitar el cierre",
  alAbrir: `Al abrir decía ${alAbrir}`,
  textoDejar: "Dejarla cerrada",
  textoPoner: "Quitar el cierre",
  descripcion,
});
