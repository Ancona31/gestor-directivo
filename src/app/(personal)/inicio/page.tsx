import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { clasesBoton, Esqueleto } from "@/componentes/ui";
import { ambitoConNombre } from "@/lib/acceso/canje";
import { exigirSesion } from "../sesion";

export const metadata: Metadata = { title: "Inicio · Gestor Directivo" };

/** Marcador de F0: confirma que la sesión de dispositivo y el nombre elegido funcionan. */
export default function PaginaInicio() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-gutter py-8">
      <Suspense fallback={<Esqueleto forma="linea" lineas={2} />}>
        <Saludo />
      </Suspense>
    </main>
  );
}

async function Saludo() {
  const { cliente, sesion } = await exigirSesion();
  if (!sesion.personal_declarado_id) {
    if (ambitoConNombre(sesion.ambito)) redirect("/elige-nombre");
    return <h1 className="text-titulo-grande text-texto">Hola</h1>;
  }

  const { data } = await cliente
    .from("personal_lista")
    .select("nombre_completo")
    .eq("id", sesion.personal_declarado_id)
    .maybeSingle();
  // Si la persona se dio de baja, la lista ya no la muestra: que elija de nuevo.
  if (!data?.nombre_completo) redirect("/elige-nombre");

  return (
    <>
      <h1 className="text-titulo-grande text-texto">Hola, {data.nombre_completo}</h1>
      <Link href="/elige-nombre" className={clasesBoton({ variante: "sutil", ancho: "movil" })}>
        No soy yo
      </Link>
    </>
  );
}
