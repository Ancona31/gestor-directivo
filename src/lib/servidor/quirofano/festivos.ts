"use server";

import { refresh } from "next/cache";
import { clienteServidor } from "@/lib/datos/servidor";
import { esFecha } from "@/lib/dominio/quirofano/dia";
import { festivoDeFabricaEn, NOMBRE_FESTIVO_MAX } from "@/lib/dominio/quirofano/festivos";

/**
 * Acciones de festivos de Quirófano (0870), para la pantalla de configuración (Q1P). Solo el jefe
 * y su suplente del servicio anfitrión: la base lo comprueba y toma la unidad de la sesión, nunca
 * del navegador. Un festivo no bloquea programar: solo se marca y se pregunta.
 *
 *  - quitarFestivo(fecha, version?)            apaga uno de fábrica.
 *  - agregarFestivo(fecha, nombre, version?)   un día nuevo, o el nombre de uno de fábrica.
 *  - anularCambioFestivo(id, version)          vuelve lo de fábrica (o apaga un agregado).
 * `version` es la del cambio vigente en esa fecha, si lo hay; si alguien más lo cambió, avisa.
 */

type Hecho = { ok: true; id?: string } | { ok: false; error: string };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

function mensaje(error: { code?: string; message?: string } | null): string {
  if (!error) return NO_SE_PUDO;
  if (error.code === "42501") return "Solo el jefe del servicio anfitrión o su suplente.";
  if (error.code === "40001") return "Alguien más lo cambió. Vuelve a cargar.";
  if (error.code === "P0002") return "Ese cambio ya no está. Vuelve a cargar.";
  if (error.code === "22023") return "Revisa la fecha y el nombre.";
  return NO_SE_PUDO;
}

function limpio(texto: unknown): string {
  return String(texto ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function version(v: number | null | undefined): number | undefined {
  return Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;
}

export async function quitarFestivo(fecha: string, versionActual?: number | null): Promise<Hecho> {
  if (!esFecha(fecha) || !festivoDeFabricaEn(fecha))
    return { ok: false, error: "Ese día no es festivo de fábrica." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_festivo", {
    p_fecha: fecha,
    p_nombre: "",
    p_cambio: "quitado",
    p_version: version(versionActual),
  });
  if (error || !data) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true, id: data };
}

export async function agregarFestivo(
  fecha: string,
  nombre: string,
  versionActual?: number | null,
): Promise<Hecho> {
  const n = limpio(nombre);
  if (!esFecha(fecha)) return { ok: false, error: "La fecha no es válida." };
  if (n.length < 1 || n.length > NOMBRE_FESTIVO_MAX)
    return { ok: false, error: `El nombre lleva de 1 a ${NOMBRE_FESTIVO_MAX} letras.` };
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_festivo", {
    p_fecha: fecha,
    p_nombre: n,
    p_cambio: "agregado",
    p_version: version(versionActual),
  });
  if (error || !data) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true, id: data };
}

export async function anularCambioFestivo(id: string, versionActual: number): Promise<Hecho> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !version(versionActual))
    return { ok: false, error: "Ese cambio ya no está. Vuelve a cargar." };
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_anular_festivo", { p_festivo: id, p_version: versionActual });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true };
}
