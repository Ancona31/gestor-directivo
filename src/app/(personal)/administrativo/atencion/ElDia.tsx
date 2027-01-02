"use client";

import { useSyncExternalStore } from "react";
import {
  Boton,
  clases,
  clasesBoton,
  EnlaceTransicion,
  FilaLista,
  Lista,
  useZona,
} from "@/componentes/ui";
import { horaDe } from "@/lib/acceso/cuando";
import { horaCorta, type Atencion, type TurnoAfuera } from "@/lib/dominio/atencion";
import {
  avisoSinExpediente,
  casillasDelDia,
  comoVaElDia,
  cuentaDelDia,
  nombreDeCasilla,
  siguienteDia,
  type EstadoDeCasilla,
  type Listo,
} from "@/lib/dominio/atencion-dia";
import { ahoraDelServidor } from "@/lib/dominio/reloj";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";

const COLOR: Record<EstadoDeCasilla, string> = {
  paso: "bg-relleno text-texto-secundario",
  no_llego: "bg-rojo-suave text-rojo-texto",
  contigo: "bg-acento-solido text-sobre-acento",
  espera: "bg-acento-suave text-acento",
  extra: "bg-naranja-suave text-naranja-texto",
  libre: "border-[1.5px] border-dashed border-borde-control text-texto-secundario",
};
/** Hasta aquí caben en un renglón en la computadora; con más, de veinte en veinte. */
const EN_UN_RENGLON = 24;

/** Cómo va el día: los lugares que quedan y en qué va cada turno. Al tocar un número se abre ese paciente. */
export function ElDia({
  atencion,
  elegido,
  alTocar,
  alVerHorario,
  alAgregar,
  alRevisar,
}: {
  atencion: Atencion;
  elegido: string | null;
  alTocar: (turno: string) => void;
  alVerHorario: () => void;
  alAgregar: () => void;
  alRevisar: () => void;
}) {
  const hora = useHora();
  const { lugares, titulo, detalle } = comoVaElDia(atencion);
  const casillas = casillasDelDia(atencion);
  const manana = siguienteDia(atencion);
  const sinExpediente = avisoSinExpediente(atencion);
  const son = hora && `${hora.startsWith("01") ? "Es la" : "Son las"}\u00a0${horaCorta(hora)}.`;
  const columnas = casillas.length > EN_UN_RENGLON ? 20 : Math.max(10, casillas.length);
  return (
    <section
      aria-label="Los turnos de hoy"
      className="esquina-continua rounded-grupo bg-superficie px-4 py-4 sm:px-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        {lugares === null ? null : (
          <b className="text-[3.25rem] leading-none font-bold tracking-tighter tabular-nums">
            {lugares}
          </b>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-titulo-3 font-bold">{titulo}</h2>
          <p className="text-subencabezado text-texto-secundario">
            {[detalle, atencion.config && son].filter(Boolean).join(" ")}
          </p>
        </div>
        <div className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          <Boton variante="gris" tamano="compacto" onClick={alVerHorario}>
            Horario
          </Boton>
          <Boton variante="tintado" tamano="compacto" icono="mas" onClick={alAgregar}>
            Agregar turno
          </Boton>
        </div>
      </div>
      {casillas.length ? (
        <>
          <ol
            style={{ "--columnas": columnas } as React.CSSProperties}
            className="mt-4 grid grid-cols-10 gap-[5px] text-pie font-semibold tabular-nums md:grid-cols-[repeat(var(--columnas),minmax(0,1fr))]"
          >
            {casillas.map(({ numero, estado, turno: t }) => {
              const clase = clases(
                "esquina-continua grid h-10 w-full place-items-center rounded-[9px] sm:h-9",
                COLOR[estado],
              );
              return (
                <li key={numero}>
                  {t ? (
                    <button
                      type="button"
                      aria-label={`Turno ${numero}, ${t.nombre}, ${nombreDeCasilla(estado)}`}
                      aria-pressed={t.id === elegido}
                      data-estado={estado}
                      onClick={() => alTocar(t.id)}
                      className={clases(
                        clase,
                        "cursor-pointer active:opacity-60 aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-acento",
                      )}
                    >
                      {numero}
                    </button>
                  ) : (
                    <span data-estado={estado} className={clase}>
                      {numero}
                      <span className="sr-only">, libre</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-pie text-texto-secundario">
            {cuentaDelDia(atencion).map(({ estado, texto }) => (
              <li key={estado} className="flex items-center gap-1.5">
                <span aria-hidden className={clases("size-3.5 rounded-[4px]", COLOR[estado])} />
                {texto}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {sinExpediente ? (
        <div className="mt-3 flex items-center gap-3 border-t border-separador pt-3">
          <p className="min-w-0 flex-1 text-cuerpo font-semibold">{sinExpediente}</p>
          <Boton variante="tintado" tamano="compacto" onClick={alRevisar}>
            Revisar
          </Boton>
        </div>
      ) : null}
      {manana ? (
        <p className="mt-3 border-t border-separador pt-3 text-subencabezado text-texto-secundario">
          {manana}
        </p>
      ) : null}
    </section>
  );
}

const A_LA_VISTA = 10;

/** Los de la lista de espera de Quirófano a los que no les falta nada: lo que se puede adelantar cuando no hay nadie. */
export function ListosSinFecha({
  listos,
  todos,
  alVerTodos,
}: {
  listos: Listo[];
  todos: boolean;
  alVerTodos: () => void;
}) {
  if (!listos.length) return null;
  const quedan = listos.length - A_LA_VISTA;
  return (
    <Lista
      titulo="Listos y sin fecha"
      accion={
        <small className="text-pie text-texto-secundario max-sm:hidden">
          primero quien lleva más días
        </small>
      }
    >
      {(todos ? listos : listos.slice(0, A_LA_VISTA)).map((x) => (
        <FilaLista
          key={x.id}
          inicio={
            <span className="min-w-11 text-center text-titulo-3 leading-none font-bold tabular-nums">
              {x.dias}
              <small className="block text-nota font-normal text-texto-secundario">
                {x.dias === 1 ? "día" : "días"}
              </small>
            </span>
          }
          titulo={x.nombre}
          detalle={`${x.de}. No le falta nada.`}
          extremo={
            <EnlaceTransicion
              href={`${RUTA_QUIROFANO}?programar=${x.id}&regreso=${x.id}`}
              transicion="avanzar"
              aria-label={`Programar a ${x.nombre}`}
              className={clasesBoton({ variante: "tintado", tamano: "compacto" })}
            >
              Programar
            </EnlaceTransicion>
          }
        />
      ))}
      {quedan > 0 && !todos ? (
        <FilaLista titulo={`Ver los ${listos.length}`} accion onClick={alVerTodos} />
      ) : null}
    </Lista>
  );
}

/** Quiénes pasaron hoy y quiénes no llegaron: primero cuántos, y al tocar, quiénes. */
export function YaPasaron({
  turnos,
  abierto,
  alAbrir,
  elegido,
  alTocar,
}: {
  turnos: TurnoAfuera[];
  abierto: boolean;
  alAbrir: () => void;
  elegido: string | null;
  alTocar: (turno: string) => void;
}) {
  if (!turnos.length) return null;
  const cuantos = cuentaDelDia({ turnos: [], pasaron: turnos, quedan: 0 });
  return (
    <Lista titulo="Ya pasaron hoy">
      <FilaLista
        titulo={cuantos.map((x) => x.texto).join(", ")}
        detalle={abierto ? "Ocultar" : "Ver quiénes"}
        chevron={!abierto}
        onClick={alAbrir}
      />
      {abierto
        ? turnos.map((t) => (
            <FilaLista
              key={t.id}
              inicio={
                <b className="min-w-8 text-center text-titulo-3 font-semibold tabular-nums">
                  {t.numero}
                </b>
              }
              titulo={t.nombre}
              detalle={t.cierre === "paso" ? "Ya pasó" : "No llegó"}
              seleccionada={t.id === elegido}
              onClick={() => alTocar(t.id)}
            />
          ))
        : null}
    </Lista>
  );
}

const cadaRato = (avisar: () => void) => {
  const reloj = window.setInterval(avisar, 15_000);
  return () => window.clearInterval(reloj);
};
/** «09:20», la del hospital; null en el servidor y al hidratar. */
function useHora(): string | null {
  const zona = useZona();
  return useSyncExternalStore(
    cadaRato,
    () => horaDe(ahoraDelServidor().toISOString(), zona),
    () => null,
  );
}
