import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { clasesBoton, Esqueleto, IconoRecuadro, MarcaAutoria } from "@/componentes/ui";
import { diaCorto } from "@/lib/acceso/mis-equipos";
import { RUTA_ENTRADA } from "@/lib/acceso/rutas-acceso";

export const metadata: Metadata = {
  title: "Este enlace ya no sirve",
  robots: { index: false, follow: false },
};

/**
 * Transición (0808; especificación docs/especificacion/acceso.md §8; maqueta L, «Después del 8 ene»):
 * el enlace personal de antes, una vez apagados los enlaces de su servicio. El canje (/e/…) deja
 * recordada en este equipo la dirección de su hospital, así que «Ir a la entrada» lleva directo a
 * nombre + PIN. No revela nada de la persona: solo la fecha.
 */
export default function PaginaEnlaceApagado({ searchParams }: PageProps<"/enlace-apagado">) {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-gutter py-10">
        <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
          <Contenido searchParams={searchParams} />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hasta } = await searchParams;
  const fecha =
    typeof hasta === "string" && /^\d{4}-\d{2}-\d{2}$/.test(hasta) ? diaCorto(hasta) : null;
  return (
    <div className="flex flex-1 animate-paso-adelante flex-col gap-6">
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <IconoRecuadro icono="candado" color="gris" className="size-14! rounded-[14px]!" />
        <h1 className="text-titulo-1 text-balance text-texto">Este enlace ya no sirve</h1>
        <p className="text-subencabezado text-pretty text-texto-secundario">
          {fecha
            ? `Desde el ${fecha} se entra con tu nombre y PIN.`
            : "Ahora se entra con tu nombre y PIN."}
        </p>
      </div>
      <p className="mx-2 text-center text-pie text-pretty text-texto-secundario">
        ¿Aún no tienes PIN? Pídele un código al jefe o al suplente.
      </p>
      <div className="mt-auto flex flex-col gap-2.5">
        <Link
          href={RUTA_ENTRADA}
          className={clasesBoton({ tamano: "grande", ancho: "completo" })}
          prefetch={false}
        >
          Ir a la entrada
        </Link>
        <Link
          href={`${RUTA_ENTRADA}?paso=olvide`}
          className={clasesBoton({ variante: "plano", ancho: "completo" })}
          prefetch={false}
        >
          Ya tengo un código
        </Link>
      </div>
    </div>
  );
}
