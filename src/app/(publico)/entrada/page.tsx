import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto, MarcaAutoria } from "@/componentes/ui";
import { SIN_LEER } from "@/lib/acceso/sin-comprobar";
import { hospitalDeEsteEquipo } from "@/lib/servidor/hospital";
import { Entrada, type VistaInicial } from "./Entrada";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false, follow: false },
};

/**
 * Entrada del hospital en un equipo nuevo (docs/especificacion/acceso.md §2; maqueta A, B, C y E):
 * huella o cara, o nombre + PIN de 6; «Tengo un código» (primer ingreso) y «Olvidé mi PIN». El
 * hospital lo recuerda este equipo desde su dirección fija (/h/<código>); sin él, se pide abrirla.
 * El QR de la hoja trae a la persona y su código en el fragmento (#p=…&c=…): lo lee Entrada.
 */
export default function PaginaEntrada({ searchParams }: PageProps<"/entrada">) {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-gutter py-10">
        <Suspense fallback={<Esqueleto forma="bloque" className="h-80 w-full" />}>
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
  await connection();
  const parametros = await searchParams;
  const leido = await hospitalDeEsteEquipo();
  const hospital = leido === SIN_LEER ? null : leido;
  const paso = parametros.paso;
  const inicial: VistaInicial =
    paso === "olvide" ? "olvide" : paso === "codigo" ? "codigo" : "nombre";
  return (
    <Entrada
      hospital={hospital?.nombre ?? null}
      hospitalSinLeer={leido === SIN_LEER || parametros.motivo === SIN_LEER}
      inicial={inicial}
    />
  );
}
