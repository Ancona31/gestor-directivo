import { redirect } from "next/navigation";
import { RUTA_PROVEEDOR } from "@/lib/acceso/proveedor";
import { exigirSesion } from "@/lib/datos/exigir-sesion";
import { leerMisEquipos } from "@/lib/datos/mis-equipos";
import { estadoDispositivo } from "@/lib/datos/sesion";
import { miFoto } from "@/lib/servidor/fotos-perfil";
import type { PropsMiAcceso } from "./MiAcceso";

const GRUPOS: Record<string, string> = {
  medico_base: "Médico de base",
  residente: "Residente",
  colegiada_medico: "Médico de la colegiada",
  colegiada_asistente: "Asistente de la colegiada",
  proveedor: "Proveedor",
};

/**
 * Lo que necesita «Mi acceso» de quien llama, con su sesión: lo usan /mi-acceso y Configuración ›
 * Mi cuenta. Sin teléfono o computadora propia (o la computadora compartida del piso), a /inicio.
 */
export async function leerMiAcceso(): Promise<PropsMiAcceso> {
  // El proveedor de material (0819) también tiene su «Mi acceso».
  const { cliente, sesion } = await exigirSesion({ conNombre: true, tambien: ["proveedor"] });
  if (!sesion.nombre_fijo || sesion.compartida) redirect("/inicio");
  const [{ equipos, maximo }, estado, foto, contexto, servicio] = await Promise.all([
    leerMisEquipos(cliente),
    // Si no se pudo leer, la pantalla de error ofrece reintentar: no se pinta «sin PIN».
    estadoDispositivo(cliente, { marcar: false }),
    miFoto(cliente).catch(() => null),
    cliente
      .schema("app")
      .rpc("contexto_acceso")
      .then(({ data }) => data?.[0] ?? null),
    cliente
      .from("servicios")
      .select("nombre")
      .eq("id", sesion.servicio_id)
      .maybeSingle()
      .then(({ data }) => data?.nombre ?? null),
  ]);
  const grupo = contexto?.grupo ? GRUPOS[contexto.grupo] : null;
  // El proveedor (0819) no tiene Piso: su empresa en vez del servicio, vuelve a /proveedor y sin
  // «Tema» (no abre /tema).
  const proveedor = contexto?.grupo === "proveedor";
  return {
    nombre: estado?.personaNombre ?? contexto?.nombre ?? "",
    personaId: estado?.personaId ?? null,
    detalle: [grupo, proveedor ? contexto?.empresa : servicio].filter(Boolean).join(" · ") || null,
    foto: foto ? { url: foto.url, obligatoria: foto.obligatoria } : null,
    tienePin6: Boolean(estado?.tienePin6),
    huellaEnEsteEquipo: Boolean(estado?.tienePasskey),
    equipos,
    maximoEquipos: maximo,
    sinPiso: proveedor || (contexto !== null && contexto.servicio_id == null),
    ...(proveedor ? { volver: { href: RUTA_PROVEEDOR, etiqueta: "Inicio" }, conTema: false } : {}),
  };
}
