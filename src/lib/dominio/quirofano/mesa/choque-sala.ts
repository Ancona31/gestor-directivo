/** Días, servicios y cierres de una sala que otra persona ya cambió (1465): qué se vio, qué se deshace y cómo se dice. Puro. */
import { congelar, type DatoCambiado } from "@/lib/dominio/guardado";
import { mayuscula } from "../dia";
import { conLoMio } from "../lista-a-medias";
import type { CeldaSala, CierreSala, SalaConfigurada } from "./configuracion";
import type { Turno } from "./tipos";

// ── Días y turnos (lista: solo choca al repetir lo que otra persona ya regresó, 1478) ──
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

/** Lo que se manda tras elegir «Cerrarlo» o «Abrirlo»: solo ese turno, sobre los que abren ahora. */
export const casillasConLoMio = (
  alAbrir: readonly Casilla[],
  mio: readonly Casilla[],
  ahora: readonly Casilla[],
): Casilla[] => conLoMio(alAbrir, mio, ahora, (c) => `${c.dia}:${c.turno}`);

/** Un turno que se abrió o se cerró y otra persona dejó al revés. */
export const textosDeTurno = (abrir: boolean, turno: string, sala: string) => ({
  titulo: "Ese turno ya cambió",
  ahora: abrir ? "Cerrado" : "Abierto",
  tuyo: abrir ? "Abrirlo" : "Cerrarlo",
  textoDejar: abrir ? "Dejarlo cerrado" : "Dejarlo abierto",
  textoPoner: abrir ? "Abrirlo" : "Cerrarlo",
  descripcion: `${mayuscula(turno)} · ${sala}`,
});

// ── Quitar la sala y ofrecer sus espacios ──
export const textosDeQuitarSala = (sala: string) => ({
  titulo: "Alguien restauró la sala",
  ahora: "En uso",
  tuyo: "Quitar la sala",
  textoDejar: "Dejar la sala",
  textoPoner: "Quitar la sala",
  descripcion: sala,
});
export function textosDeOfrecer(mio: boolean, sala: string) {
  const escribir = (si: boolean) => (si ? "Sí" : "No");
  return {
    titulo: "Eso ya cambió",
    ahora: escribir(!mio),
    tuyo: escribir(mio),
    textoDejar: `Dejar ${escribir(!mio)}`,
    textoPoner: `Poner ${escribir(mio)}`,
    descripcion: `Ofrecer sus espacios libres en la mesa · ${sala}`,
  };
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

/**
 * Lo visto tras un choque trae la lista de ahora bajo «servicios»: con la forma que pide la base, y lo mío aplicado a esa
 * lista si «Todos» no entra en juego (entonces es un solo dato).
 */
export function serviciosTrasChoque(
  alAbrir: ServiciosDeSala,
  mio: ServiciosDeSala,
  visto: ServiciosDeSala | { servicios: ServiciosDeSala },
): { visto: ServiciosDeSala; mio: ServiciosDeSala } {
  const ahora = Array.isArray(visto.servicios) ? (visto as ServiciosDeSala) : visto.servicios;
  const { todos, servicios } = ahora as ServiciosDeSala;
  const lista = !alAbrir.todos && !mio.todos && !todos;
  return {
    visto: { todos, servicios },
    mio: lista
      ? { todos: false, servicios: conLoMio(alAbrir.servicios, mio.servicios, servicios) }
      : mio,
  };
}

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
  // Al repetirlo: ella la cerró y otra persona ya quitó el cierre.
  titulo: c.ahora ? "Esa fecha ya estaba cerrada" : "Alguien ya quitó el cierre",
  ahora: textoMotivo(c.ahora),
  tuyo: mio || textoMotivo({ motivo: null }),
  textoDejar: c.ahora ? "Dejar el de ahora" : "Dejarla abierta",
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
