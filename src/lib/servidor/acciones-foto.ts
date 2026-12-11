"use server";

import { BYTES_MAXIMOS_ENVIO_FOTO, MENSAJES_FOTO } from "@/lib/acceso/recorte-circulo";
import { clienteServidor } from "@/lib/datos/servidor";
import { ErrorFotoPerfil } from "@/lib/servidor/foto-perfil-imagen";
import {
  ErrorFotos,
  fotosDelServicio,
  miFoto,
  quitarFotoDe,
  quitarMiFoto,
  type MiFoto,
} from "@/lib/servidor/fotos-perfil";
import { subirMiFoto } from "@/lib/servidor/privilegiado/fotos";

/**
 * Acciones de la foto de perfil (0809) para PasoFoto, «Mi acceso» y Jefatura › Accesos. Todas con la
 * sesión de quien llama; la persona, el servicio y la unidad los decide la base. Nunca reciben un id
 * de servicio, unidad ni ruta.
 */

export type ResultadoFoto = { ok: true; url: string | null } | { ok: false; error: string };

function textoDeError(e: unknown): string {
  if (e instanceof ErrorFotoPerfil || e instanceof ErrorFotos) return e.message;
  return "No se pudo guardar la foto. Vuelve a intentarlo.";
}

/** Guarda la foto propia (campo «foto» del FormData, ya recortada en el navegador). */
export async function guardarMiFoto(datos: FormData): Promise<ResultadoFoto> {
  const archivo = datos.get("foto");
  if (!(archivo instanceof Blob) || archivo.size === 0)
    return { ok: false, error: MENSAJES_FOTO.ilegible };
  if (archivo.size > BYTES_MAXIMOS_ENVIO_FOTO) return { ok: false, error: MENSAJES_FOTO.grande };
  try {
    const cliente = await clienteServidor();
    await subirMiFoto(cliente, new Uint8Array(await archivo.arrayBuffer()));
    const mia = await miFoto(cliente);
    return { ok: true, url: mia?.url ?? null };
  } catch (e) {
    return { ok: false, error: textoDeError(e) };
  }
}

/** La foto propia (URL firmada de vida corta) y si es obligatoria; null sin sesión propia. */
export async function leerMiFoto(): Promise<MiFoto | null> {
  return miFoto(await clienteServidor());
}

/** Quita la foto propia («Mi acceso»). */
export async function quitarLaMia(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await quitarMiFoto(await clienteServidor());
    return { ok: true };
  } catch (e) {
    return { ok: false, error: textoDeError(e) };
  }
}

/** Jefatura › Accesos › «⋯» › Quitar foto (jefe o suplente, persona de su servicio). */
export async function quitarFotoDePersona(
  personaId: string,
): Promise<{ ok: true; habia: boolean } | { ok: false; error: string }> {
  if (typeof personaId !== "string" || !/^[0-9a-f-]{36}$/i.test(personaId))
    return { ok: false, error: "Persona no válida." };
  try {
    return { ok: true, habia: await quitarFotoDe(await clienteServidor(), personaId) };
  } catch (e) {
    return { ok: false, error: e instanceof ErrorFotos ? e.message : "No se pudo quitar la foto." };
  }
}

/**
 * Fotos de varias personas del servicio de la sesión (ids → URL firmada), para pantallas que se
 * arman en el cliente. Las de servidor llaman directo a fotosDelServicio.
 */
export async function fotosDePersonas(personas: string[]): Promise<Record<string, string>> {
  if (!Array.isArray(personas)) return {};
  const validas = personas.filter((p) => typeof p === "string" && /^[0-9a-f-]{36}$/i.test(p));
  return fotosDelServicio(await clienteServidor(), validas);
}
