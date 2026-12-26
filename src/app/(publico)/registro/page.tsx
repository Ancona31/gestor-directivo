import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Aviso, Esqueleto, MarcaAutoria } from "@/componentes/ui";
import { SIN_LEER, TEXTO_REGISTRO_SIN_LEER } from "@/lib/acceso/sin-comprobar";
import { hospitalDeEsteEquipo } from "@/lib/servidor/hospital";
import { pantallaDeRegistro } from "@/lib/servidor/enlace-registro";
import { Registro } from "./Registro";

export const metadata: Metadata = {
  title: "Pide tu acceso",
  robots: { index: false, follow: false },
};

/**
 * Lo que ve quien abre el enlace o el QR de su servicio (maqueta acceso-registro.html, pantalla
 * 2): «Pide tu acceso» (nombre, categoría y su dato extra, y su PIN de 6), «Tu solicitud está con
 * Jefatura» y, al volver en este mismo teléfono, autorizada (entra con su PIN por el flujo
 * normal), no autorizada o el enlace apagado. Nunca muestra nombres de otras personas ni dice si
 * un nombre ya existe. El enlace lo recuerda este teléfono desde /r/<código>.
 */
export default function PaginaRegistro({ searchParams }: PageProps<"/registro">) {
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

const VACIA = { invitacion: null, solicitud: null, servicios: [] };

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { motivo } = await searchParams;
  const [leida, hospital] = await Promise.all([pantallaDeRegistro(), hospitalDeEsteEquipo()]);
  const pantalla = leida === SIN_LEER ? VACIA : leida;
  // Falló la lectura de este teléfono o la del enlace que se acaba de abrir (/r/<código>).
  const sinLeer = leida === SIN_LEER || motivo === SIN_LEER;
  const nada = !pantalla.invitacion && !pantalla.solicitud;
  const registro = (
    <Registro
      sinLeer={sinLeer && nada}
      invitacion={
        // La dirección del hospital nunca llega al navegador (queda en su cookie httpOnly).
        pantalla.invitacion
          ? {
              hospital: pantalla.invitacion.hospital,
              servicio: pantalla.invitacion.servicio,
              recibe: pantalla.invitacion.recibe,
              lleno: pantalla.invitacion.lleno,
            }
          : null
      }
      servicios={pantalla.servicios}
      solicitud={pantalla.solicitud}
      hospitalRecordado={hospital === SIN_LEER ? null : (hospital?.nombre ?? null)}
      hospitalSinLeer={hospital === SIN_LEER}
      generadoEn={new Date().toISOString()}
    />
  );
  if (!sinLeer || nada) return registro;
  return (
    <>
      <Aviso tono="atencion">{TEXTO_REGISTRO_SIN_LEER}</Aviso>
      {registro}
    </>
  );
}
