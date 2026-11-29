import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { clasesBoton, Esqueleto } from "@/componentes/ui";
import { RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { exigirSesion } from "@/lib/datos/exigir-sesion";

export const metadata: Metadata = { title: "Inicio · Gestor Directivo" };

/**
 * Destino tras canjear el enlace (personal, 0050, o compartido tras elegir nombre). Para el
 * personal, la pantalla de entrada es "Hoy en el piso" (/hoy): aquí solo se confirma que la
 * sesión tiene nombre y se manda allá. Quirófano aún no tiene pantallas: ve el saludo de F0.
 */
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
  const { cliente, sesion } = await exigirSesion({ conNombre: true });
  if (!sesion.personal_declarado_id) redirect("/elige-nombre");

  const { data } = await cliente
    .from("personal_lista")
    .select("nombre_completo")
    .eq("id", sesion.personal_declarado_id)
    .maybeSingle();
  // Si la persona se dio de baja, la lista ya no la muestra. Un dispositivo compartido elige de
  // nuevo; el de una persona (enlace personal, 0050) ya no tiene a quién volver.
  if (!data?.nombre_completo) redirect(sesion.nombre_fijo ? RUTA_SIN_ACCESO : "/elige-nombre");
  if (sesion.ambito === "personal") redirect("/hoy");

  return (
    <>
      <h1 className="text-titulo-grande text-texto">Hola, {data.nombre_completo}</h1>
      {sesion.nombre_fijo ? null : (
        // Solo en dispositivos compartidos: el de una persona entra siempre con su nombre.
        <Link href="/elige-nombre" className={clasesBoton({ variante: "sutil", ancho: "movil" })}>
          No soy yo
        </Link>
      )}
    </>
  );
}
