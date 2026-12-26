import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { clasesBoton, Esqueleto, IconoRecuadro, MarcaAutoria, Tarjeta } from "@/componentes/ui";
import { PestanaSinSesion } from "@/app/CuidaPestana";
import { FormularioEntrar } from "./FormularioEntrar";

export const metadata: Metadata = {
  title: "Jefatura",
  robots: { index: false, follow: false },
};

/**
 * Entrada del jefe de servicio: única cuenta con login (Parte XI §11.2). Residentes y médicos no
 * entran aquí: abren el enlace del servicio y eligen su nombre.
 */
export default function Entrar() {
  return (
    <div data-ambiente="administrativo" className="lienzo-ambiente flex flex-1 flex-col">
      <main className="flex flex-1 items-center justify-center p-4 py-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <IconoRecuadro icono="escudo" color="azul" className="size-14! rounded-[14px]!" />
            <div className="flex flex-col gap-1">
              <h1 className="text-titulo-1 text-texto">Jefatura</h1>
              <p className="text-subencabezado text-texto-secundario">
                Para jefe, suplente y moderador de la colegiada.
              </p>
            </div>
          </div>
          <Tarjeta>
            <Suspense fallback={<Esqueleto forma="bloque" className="h-56 w-full" />}>
              <FormularioEntrar />
            </Suspense>
          </Tarjeta>
          <p className="px-4 text-center text-pie text-texto-secundario">
            ¿Eres residente o médico? Abre el enlace que te compartió tu jefe de servicio.
          </p>
          <Link
            href="/entrar/recuperar"
            className={clasesBoton({ variante: "plano", ancho: "completo" })}
          >
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
      </main>
      <PestanaSinSesion />
      <MarcaAutoria lugar="entrada" />
    </div>
  );
}
