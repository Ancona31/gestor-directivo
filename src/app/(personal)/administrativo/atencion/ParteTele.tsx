"use client";

import { Boton, clasesBoton } from "@/componentes/ui";
import { Anuncio } from "@/componentes/atencion/Anuncio";
import {
  anuncioDelDia,
  type Atencion,
  type EnlaceDeLaTele,
  type EnlaceDelPaciente,
} from "@/lib/dominio/atencion";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { direccionDeLaTele, direccionDelPaciente } from "./acciones";
import { DireccionFija } from "./DireccionFija";
import { HojaDelPaciente } from "./HojaDelPaciente";

/** La tele de la sala, lo que sale solo y su dirección; y la dirección que se le da al paciente. */
export function ParteTele({
  atencion,
  tele,
  paciente,
  cambios,
}: {
  atencion: Atencion;
  /** Null: no se pudo leer. */
  tele: EnlaceDeLaTele | null;
  paciente: EnlaceDelPaciente | null;
  cambios: ReturnType<typeof useCambios>;
}) {
  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(270px,1fr)_minmax(0,1.6fr)]">
      <figure className="esquina-continua overflow-hidden rounded-grupo bg-superficie">
        <div className="@container relative aspect-16/10">
          <div className="absolute inset-0 text-[1.75cqw]">
            <Anuncio anuncio={anuncioDelDia(atencion)} />
          </div>
        </div>
        <figcaption className="flex justify-between gap-3 px-4 py-3 text-subencabezado">
          <span>Sale en la tele</span>
          <span className="text-texto-secundario">Automático</span>
        </figcaption>
      </figure>
      <div className="flex min-w-0 flex-col gap-6">
        <DireccionFija
          cual="tele"
          titulo="Dirección de la tele"
          pie="Enseña solo el número, el nombre y una inicial. Quien tenga la dirección puede verla; si la cambias, la anterior deja de enseñar."
          enlace={tele}
          mover={direccionDeLaTele}
          instruccion="Conecta una computadora a la tele, abre ahí esta dirección y ponla en pantalla completa con F11. Se actualiza sola."
          sinCrear="Es siempre la misma, así que solo se pone una vez en la computadora conectada a la tele."
          botones={(url) => (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className={clasesBoton({ tamano: "compacto" })}
            >
              Abrir en la tele
            </a>
          )}
          alCambiar="La de ahora deja de enseñar los turnos. Hay que abrir la nueva en la tele."
          lista="Lista la dirección de la tele."
          nueva="Dirección nueva. Ábrela en la tele."
          cambios={cambios}
        />
        <DireccionFija
          cual="paciente"
          titulo="Dirección para el paciente"
          pie="Con ella no se saca turno. Para eso es el QR que sale en la tele, que cambia cada día."
          enlace={paciente}
          mover={direccionDelPaciente}
          instruccion="Para que escriba y consulte desde su casa. Es siempre la misma: mándala o imprime su QR."
          sinCrear="Para que el paciente escriba y consulte desde su casa. Es siempre la misma."
          botones={() => (
            <Boton tamano="compacto" icono="imprimir" onClick={() => window.print()}>
              Imprimir su QR
            </Boton>
          )}
          alCambiar="La de ahora deja de abrir, también en las hojas que ya imprimiste. Hay que dar la nueva."
          lista="Lista la dirección para el paciente."
          nueva="Dirección nueva. Imprime otra vez su QR."
          cambios={cambios}
        />
      </div>
      {paciente?.url ? <HojaDelPaciente enlace={paciente} url={paciente.url} /> : null}
    </div>
  );
}
