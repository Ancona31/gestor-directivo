import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { RUTA_PROVEEDOR } from "@/lib/acceso/proveedor";
import { exigirSesion } from "@/lib/datos/exigir-sesion";
import { leerMisEquipos } from "@/lib/datos/mis-equipos";
import { estadoDispositivo } from "@/lib/datos/sesion";
import { miFoto } from "@/lib/servidor/fotos-perfil";
import { MiAcceso } from "./MiAcceso";

export const metadata: Metadata = { title: "Mi acceso" };

const GRUPOS: Record<string, string> = {
  medico_base: "Médico de base",
  residente: "Residente",
  colegiada_medico: "Médico de la colegiada",
  colegiada_asistente: "Asistente de la colegiada",
  proveedor: "Proveedor",
};

/**
 * «Mi acceso» (docs/especificacion/acceso.md §6 bis; maqueta H1): la foto, el PIN, la huella o cara
 * de este equipo, los equipos propios, bloquear ahora y cerrar todos los accesos. Desde el equipo
 * propio desbloqueado; la base decide de quién es todo (0806).
 */
export default function PaginaMiAcceso() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-gutter py-8">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  // El proveedor de material (0819) también tiene su «Mi acceso».
  const { cliente, sesion } = await exigirSesion({ conNombre: true, tambien: ["proveedor"] });
  if (!sesion.nombre_fijo || sesion.compartida) redirect("/inicio");
  const [{ equipos, maximo }, estado, foto, contexto, servicio] = await Promise.all([
    leerMisEquipos(cliente),
    estadoDispositivo(cliente, { marcar: false }).catch(() => null),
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
  return (
    <MiAcceso
      nombre={estado?.personaNombre ?? contexto?.nombre ?? ""}
      personaId={estado?.personaId ?? null}
      detalle={
        [grupo, proveedor ? contexto?.empresa : servicio].filter(Boolean).join(" · ") || null
      }
      foto={foto ? { url: foto.url, obligatoria: foto.obligatoria } : null}
      tienePin6={Boolean(estado?.tienePin6)}
      huellaEnEsteEquipo={Boolean(estado?.tienePasskey)}
      equipos={equipos}
      maximoEquipos={maximo}
      sinPiso={proveedor || (contexto !== null && contexto.servicio_id == null)}
      {...(proveedor
        ? { volver: { href: RUTA_PROVEEDOR, etiqueta: "Inicio" }, conTema: false }
        : {})}
    />
  );
}
