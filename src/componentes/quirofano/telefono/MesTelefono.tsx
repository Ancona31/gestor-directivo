"use client";

import type { CSSProperties, ReactNode } from "react";
import { TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { Tarjeta } from "./Tarjeta";
import type { DiaMesCal, TarjetaCal } from "./tipos";
import "./telefono.css";

const NOMBRES = { matutino: "Matutino", vespertino: "Vespertino", nocturno: "Nocturno" } as const;

/**
 * El Mes en el teléfono: cada día con la ocupación de sus tres turnos; al tocar uno, sus cirugías
 * abajo. Al arrastrar una de la lista, quedarse sobre un día lo abre.
 */
export function MesTelefono({
  mes,
  dias,
  elegido,
  alElegir,
  cargando = false,
  titulo,
  accion,
  tarjetas,
  vacio = "Sin cirugías",
}: {
  /** Primer día del mes. */
  mes: string;
  /** Desde el lunes de la primera semana (los de otro mes, con `fuera`). */
  dias: DiaMesCal[];
  elegido: string;
  alElegir: (fecha: string) => void;
  cargando?: boolean;
  /** El día elegido («Miércoles 23»). */
  titulo: string;
  /** «Abrir día». */
  accion?: ReactNode;
  tarjetas: TarjetaCal[] | null;
  vacio?: string;
}) {
  // Quien no tiene la ocupación por turno (la colegiada) dice cuánto queda, con su `nota`.
  const conOcupacion = !dias.some((d) => d.nota);
  return (
    <div className="qt qt-mes" data-ms-desplaza="" data-qt-mes={mes}>
      <div className="qt-mes-g" aria-busy={cargando || undefined}>
        {["L", "M", "X", "J", "V", "S", "D"].map((x) => (
          <span key={x} aria-hidden="true">
            {x}
          </span>
        ))}
        {dias.map((d) =>
          d.fuera ? (
            <i key={d.fecha} aria-hidden="true" />
          ) : (
            <button
              key={d.fecha}
              type="button"
              className="qt-mes-d"
              data-fecha={d.fecha}
              data-hoy={d.hoy ? "" : undefined}
              data-fest={d.festivo ? "" : undefined}
              aria-pressed={d.fecha === elegido}
              aria-label={d.etiqueta}
              data-ms-sobrevolar={`dia|${d.fecha}`}
              data-ms-sobrevolar-texto={`Ir al ${d.numero}`}
              onClick={() => alElegir(d.fecha)}
            >
              <b>{d.numero}</b>
              {conOcupacion ? (
                <span className="qt-mes-b" aria-hidden="true">
                  {TURNOS.map((t) =>
                    d.ocupacion[t] === undefined ? (
                      <i key={t} data-cerrado="" />
                    ) : (
                      <i
                        key={t}
                        data-turno={t}
                        style={{ "--qt-p": `${d.ocupacion[t]}%` } as CSSProperties}
                      />
                    ),
                  )}
                </span>
              ) : (
                <em data-tono={d.nota?.tono} aria-hidden="true">
                  {d.nota?.texto}
                </em>
              )}
            </button>
          ),
        )}
      </div>
      {conOcupacion ? (
        <div className="qt-mes-l">
          {TURNOS.map((t) => (
            <span key={t}>
              <i data-turno={t} aria-hidden="true" />
              {NOMBRES[t]}
            </span>
          ))}
        </div>
      ) : null}
      <div className="qt-mes-t">
        <h2>{titulo}</h2>
        {accion}
      </div>
      <div className="qt-mes-c">
        {tarjetas === null ? (
          <p aria-busy="true">Cargando…</p>
        ) : tarjetas.length ? (
          tarjetas.map((t) => <Tarjeta key={t.clave} t={t} suelta />)
        ) : (
          <p>{vacio}</p>
        )}
      </div>
    </div>
  );
}
