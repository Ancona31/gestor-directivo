import type { CSSProperties } from "react";
import { CASILLAS_EN_CUATRO, casillasDeLaLista, type LaLista } from "@/lib/dominio/atencion";
import "./lista-de-turnos.css";

export const YA_NO_HAY = "Por el momento ya no tenemos citas con el jefe";

/** «María G.» no se parte en dos renglones. */
const junto = (quien: string) => quien.replace(/ /g, "\u00a0");

const PASTILLA: Partial<Record<string, string>> = {
  pasa: "Pase",
  dentro: "En atención",
  no_llego: "No llegó",
};

/** Los turnos de hoy y los lugares libres: en grande en la tele y en chico en la pantalla del jefe. Todo mide en `em`. */
export function ListaDeTurnos({ turnos }: { turnos: LaLista }) {
  const { ahora, lista, libres, siguiente, sinTurnos } = turnos;
  if (sinTurnos && !ahora && !lista.length)
    return (
      <div className="lista-turnos" data-sin-turnos>
        <h2>{sinTurnos.titulo}</h2>
        <p>{sinTurnos.texto}</p>
      </div>
    );
  const casillas = casillasDeLaLista(lista, libres, siguiente);
  const muchas = casillas.length > CASILLAS_EN_CUATRO;
  return (
    <div className="lista-turnos" data-muchas={muchas || undefined}>
      <Cabeza turnos={turnos} />
      <ol
        style={
          {
            "--columnas": muchas ? 5 : 4,
            "--renglones": Math.ceil(casillas.length / (muchas ? 5 : 4)),
          } as CSSProperties
        }
      >
        {casillas.map((c) => (
          // Al tomarse o al llamarlo se vuelve a pintar: el cambio se nota de lejos.
          <li
            key={`${c.numero}${c.estado === "libre" || c.estado === "pasa" ? c.estado : ""}`}
            data-estado={c.estado}
            className={c.estado === "libre" ? undefined : "tele-nuevo"}
          >
            <b>{c.numero}</b>
            {c.estado === "paso" ? (
              <svg viewBox="0 0 24 24" role="img" aria-label="Ya pasó">
                <path d="M5 13l5 5 9-11" />
              </svg>
            ) : PASTILLA[c.estado] ? (
              <i>{PASTILLA[c.estado]}</i>
            ) : null}
            <span style={{ "--letras": c.quien?.length } as CSSProperties}>
              {c.quien ?? "Libre"}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const lugares = (n: number) => (n === 1 ? "lugar libre" : "lugares libres");

function Cabeza({ turnos: { ahora, libres, sinTurnos } }: { turnos: LaLista }) {
  if (ahora)
    return (
      <header>
        <div className="lista-ahora" data-dentro={ahora.dentro || undefined} aria-live="polite">
          {ahora.dentro ? (
            <h2>{`Turno ${ahora.numero} · ${junto(ahora.quien)} está con el jefe`}</h2>
          ) : (
            <div key={ahora.numero} className="tele-nuevo">
              <b>{ahora.numero}</b>
              <div>
                <p>Pase, turno</p>
                <h2>{junto(ahora.quien)}</h2>
              </div>
            </div>
          )}
        </div>
        {libres ? (
          <div className="lista-quedan">
            <b>{libres}</b>
            <p>{lugares(libres)}</p>
          </div>
        ) : (
          <h2 className="lista-fin">{sinTurnos?.titulo ?? YA_NO_HAY}</h2>
        )}
      </header>
    );
  return (
    <header>
      {libres ? (
        <div className="lista-libres">
          <b>{libres}</b>
          <div>
            <h2>{lugares(libres)}</h2>
            <p>para cita con jefatura de servicio</p>
          </div>
        </div>
      ) : (
        <div className="lista-fin">
          <h2>{sinTurnos?.titulo ?? YA_NO_HAY}</h2>
          {sinTurnos ? <p>{sinTurnos.texto}</p> : null}
        </div>
      )}
    </header>
  );
}
