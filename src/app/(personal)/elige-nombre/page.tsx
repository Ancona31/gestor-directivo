import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, Esqueleto, MarcaAutoria } from "@/componentes/ui";
import { exigirSesion } from "@/lib/datos/exigir-sesion";
import { detalleResidente } from "@/lib/dominio/guardias";
import { EligeNombre } from "./EligeNombre";

export const metadata: Metadata = { title: "¿Quién eres?" };

const TIPOS: Record<string, string> = {
  jefe: "Jefe de servicio",
  medico_base: "Médico de base",
  residente: "Residente",
};

export default function PaginaEligeNombre() {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-gutter py-8">
        <h1 className="text-titulo text-texto">Elige tu nombre</h1>
        <Suspense fallback={<Esqueleto forma="bloque" className="h-48 w-full" />}>
          <Lista />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function Lista() {
  const { cliente, sesion } = await exigirSesion({ conNombre: true });
  // El dispositivo de una persona (enlace personal, 0050) no elige nombre: ya es suyo.
  if (sesion.nombre_fijo) redirect("/inicio");
  const { data, error } = await cliente
    .from("personal_lista")
    .select("id, nombre_completo, tipo, grado, guardia")
    .order("nombre_completo");
  if (error) throw new Error(`No se pudo leer la lista de personal: ${error.message}`);

  const opciones = (data ?? []).flatMap((p) =>
    p.id && p.nombre_completo
      ? [
          {
            valor: p.id,
            etiqueta: p.nombre_completo,
            // "Residente · R2 · Guardia A" (residentes aparte, 30 nov).
            descripcion: [TIPOS[p.tipo ?? ""], detalleResidente(p.grado, p.guardia)]
              .filter(Boolean)
              .join(" · "),
          },
        ]
      : [],
  );
  if (opciones.length === 0) {
    return (
      <EstadoVacio
        titulo="Aún no hay nombres en la lista"
        descripcion="Pide a tu jefe de servicio que dé de alta al personal."
      />
    );
  }
  return <EligeNombre opciones={opciones} actual={sesion.personal_declarado_id} />;
}
