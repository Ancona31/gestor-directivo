"use client";

import { Boton, clasesBoton } from "@/componentes/ui";
import type { Atencion, EnlaceDeLaTele, EnlaceDelPaciente } from "@/lib/dominio/atencion";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { Anuncios } from "./Anuncios";
import { DireccionFija } from "./DireccionFija";
import type { AnuncioAbierto } from "./EditarAnuncio";
import { HojaDelPaciente } from "./HojaDelPaciente";

/** La tele de la sala: sus anuncios y su dirección; y la dirección que se le da al paciente. */
export function ParteTele({
  atencion,
  tele,
  paciente,
  cambios,
  anuncio,
  setAnuncio,
}: {
  atencion: Atencion;
  /** Null: no se pudo leer. */
  tele: EnlaceDeLaTele | null;
  paciente: EnlaceDelPaciente | null;
  cambios: ReturnType<typeof useCambios>;
  anuncio: AnuncioAbierto | null;
  setAnuncio: (a: AnuncioAbierto | null) => void;
}) {
  const { encendida } = atencion.pagina;
  return (
    <div className="flex flex-col gap-6">
      <Anuncios atencion={atencion} cambios={cambios} abierto={anuncio} setAbierto={setAnuncio} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <DireccionFija
          cual="tele"
          titulo="Dirección de la tele"
          pie="Enseña solo el número, el nombre y una inicial. Quien tenga la dirección puede verla; si la cambias, la anterior deja de enseñar."
          enlace={tele}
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
          renovar={{
            boton: "Cambiar dirección",
            pregunta: "¿Cambiar la dirección?",
            si: "Cambiar",
          }}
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
          instruccion="Para que escriba y consulte desde su casa. Es siempre la misma: mándala o imprime su QR."
          sinCrear="Para que el paciente escriba y consulte desde su casa. Es siempre la misma."
          botones={() => (
            <Boton tamano="compacto" icono="imprimir" onClick={() => window.print()}>
              Imprimir su QR
            </Boton>
          )}
          renovar={{
            boton: "Renovar enlace y QR",
            pregunta: "¿Renovar el enlace y el QR?",
            si: "Renovar",
          }}
          apagada={!encendida}
          alCambiar="Los de ahora dejan de abrir, también en las hojas impresas. Los comprobantes ya hechos siguen abriendo con su propio código hasta 30 días, si la página está encendida."
          lista="Lista la dirección para el paciente."
          nueva="Dirección nueva. Imprime otra vez su QR."
          cambios={cambios}
        />
      </div>
      {encendida && paciente?.url ? <HojaDelPaciente enlace={paciente} url={paciente.url} /> : null}
    </div>
  );
}
