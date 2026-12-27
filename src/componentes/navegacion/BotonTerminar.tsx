"use client";

import { useTransition } from "react";
import { Boton, Icono, IndicadorActividad } from "@/componentes/ui";
import { RUTA_DESBLOQUEAR } from "@/lib/acceso/rutas-acceso";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
import { dejarPestana } from "@/lib/navegacion/pestana";
import { bloquearAhora } from "@/lib/servidor/acceso-personal";

/**
 * «Terminar» en la computadora del piso. `enBarra`: bajo el nombre, al pie de la barra lateral; con ella a
 * la vista, el que flota no se pinta (globals.css, `data-terminar-flotante`): tapaba lo de arriba a la derecha.
 */
export function BotonTerminar({ enBarra = false }: { enBarra?: boolean }) {
  const [terminando, iniciar] = useTransition();
  const terminar = () =>
    // Sin respuesta, se avisa y se queda aquí: irse haría creer que ya terminó.
    salirConCuidado(() =>
      guardarAccion(
        iniciar,
        {
          nombre: "Terminar",
          accion: bloquearAhora,
          args: () => [],
          repetible: true,
          sinValor: true,
        },
        // Quien sigue no hereda nada de la pantalla ni del nombre elegido.
        () => dejarPestana(RUTA_DESBLOQUEAR),
      ),
    );
  if (!enBarra)
    return (
      <Boton
        variante="vidrio"
        tamano="compacto"
        icono="cruz"
        className="pointer-events-auto"
        cargando={terminando}
        textoCargando="Terminando…"
        onClick={terminar}
      >
        Terminar
      </Boton>
    );
  return (
    <button
      type="button"
      data-terminar-en-barra=""
      disabled={terminando}
      aria-busy={terminando || undefined}
      onClick={terminar}
      className="boton-resorte texto-sobre-vidrio relative mt-1 flex min-h-8 items-center justify-center gap-1.5 rounded-[9px] bg-relleno px-2 text-[0.8125rem] font-semibold text-texto after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] active:bg-relleno-fuerte plegada:min-h-toque plegada:flex-col plegada:gap-0.5 plegada:px-0 plegada:text-[0.6875rem] plegada:after:hidden [@media(hover:hover)]:hover:bg-relleno-fuerte"
    >
      {terminando ? <IndicadorActividad /> : <Icono nombre="cruz" tamano={13} grosor={2.4} />}
      Terminar
    </button>
  );
}
