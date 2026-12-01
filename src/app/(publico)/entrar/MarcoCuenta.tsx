import type { ReactNode } from "react";
import { IconoRecuadro, MarcaAutoria, Tarjeta } from "@/componentes/ui";

/** Marco de las pantallas de la cuenta del jefe (entrar, segundo factor, instalación). */
export function MarcoCuenta({
  titulo,
  detalle,
  children,
  pie,
}: {
  titulo: string;
  detalle: string;
  children: ReactNode;
  pie?: ReactNode;
}) {
  return (
    <div data-ambiente="administrativo" className="lienzo-ambiente flex flex-1 flex-col">
      <main className="flex flex-1 items-center justify-center p-4 py-10">
        <div className="flex w-full max-w-sm flex-col gap-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <IconoRecuadro icono="escudo" color="azul" className="size-14! rounded-[14px]!" />
            <div className="flex flex-col gap-1">
              <h1 className="text-titulo-1 text-texto">{titulo}</h1>
              <p className="text-subencabezado text-texto-secundario">{detalle}</p>
            </div>
          </div>
          <Tarjeta>{children}</Tarjeta>
          {pie ? (
            <div className="px-4 text-center text-pie text-texto-secundario">{pie}</div>
          ) : null}
        </div>
      </main>
      <MarcaAutoria lugar="entrada" />
    </div>
  );
}
