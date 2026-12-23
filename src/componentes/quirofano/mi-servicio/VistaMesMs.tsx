"use client";

import { Boton } from "@/componentes/ui";
import { inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import type { DiaMesMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { fechaTitulo, plural } from "../mesa/util";
import { useMiServicio } from "./contexto";

const CABEZAS = ["L", "M", "X", "J", "V", "S", "D"];
/** Cuadritos que se dibujan por día (lo demás se dice con número). */
const MAX_CUADROS = 12;

/**
 * Mes: rejilla de días con un cuadrito por espacio (lleno: cirugía; vacío: libre), festivos y
 * publicados. Tocar un día abre su Día.
 */
export function VistaMesMs({
  mes,
  cargando,
  alReintentar,
}: {
  mes: DiaMesMs[] | undefined;
  cargando: boolean;
  alReintentar(): void;
}) {
  const m = useMiServicio();
  if (!mes?.length)
    return cargando ? (
      <p className="mesa-calma" role="status">
        Cargando el mes…
      </p>
    ) : (
      <div className="ms-vacio" role="alert">
        <p>No se pudo leer el mes.</p>
        <Boton tamano="compacto" onClick={alReintentar}>
          Volver a intentar
        </Boton>
      </div>
    );
  const primero = inicioDeMes(mes[0].fecha);
  const porFecha = new Map(mes.map((d) => [d.fecha, d]));
  const inicio = lunesDe(primero);
  const ultimo = mes[mes.length - 1].fecha;
  const fechas: string[] = [];
  for (let f = inicio; f <= ultimo || fechas.length % 7 !== 0; f = sumarDias(f, 1)) fechas.push(f);
  return (
    <div className="ms-mes" data-ms-rejilla="mes">
      {CABEZAS.map((c) => (
        <span key={c} className="ms-mes-h" aria-hidden="true">
          {c}
        </span>
      ))}
      {fechas.map((f) => {
        const d = porFecha.get(f);
        const dia = Number(f.slice(8));
        if (!d)
          return (
            <span key={f} className="ms-mdia" data-otro aria-hidden="true">
              <b>{dia}</b>
            </span>
          );
        const total = d.cirugias + (f >= m.hoy ? d.libres : 0);
        const llenos = Math.min(d.cirugias, MAX_CUADROS);
        const vacios = f < m.hoy ? 0 : Math.min(d.libres, MAX_CUADROS - llenos);
        const texto = `${fechaTitulo(f)}: ${d.cirugias} ${plural(d.cirugias, "cirugía", "cirugías")}${f >= m.hoy ? `, ${d.libres} ${plural(d.libres, "libre", "libres")}` : ""}${d.festivo ? `, ${d.festivo}` : ""}${d.publicado ? ", publicada" : ""}`;
        return (
          <button
            key={f}
            type="button"
            className="ms-mdia"
            data-hoy={f === m.hoy || undefined}
            data-pasado={f < m.hoy || undefined}
            data-festivo={d.festivo ? "" : undefined}
            data-ms-mes-dia={f}
            aria-label={`${texto}. Ver el día`}
            onClick={() => m.irAVista("dia", f)}
          >
            <span className="ms-mdia-f">
              <b>{dia}</b>
              {d.festivo ? (
                <span className="ms-tag" data-tono="naranja">
                  {d.festivo}
                </span>
              ) : null}
              {d.publicado ? (
                <span className="ms-tag" data-tono="verde">
                  Publicada
                </span>
              ) : null}
            </span>
            {total ? (
              <span className="ms-mdia-c" aria-hidden="true">
                {Array.from({ length: llenos }, (_, k) => (
                  <i key={`c${k}`} data-lleno />
                ))}
                {Array.from({ length: vacios }, (_, k) => (
                  <i key={`l${k}`} />
                ))}
              </span>
            ) : null}
            {total ? (
              <span className="ms-mdia-n" aria-hidden="true">
                {d.cirugias} {plural(d.cirugias, "cirugía", "cirugías")}
                {f >= m.hoy ? ` · ${d.libres} ${plural(d.libres, "libre", "libres")}` : ""}
              </span>
            ) : null}
          </button>
        );
      })}
      <p className="ms-mes-nota">
        Cada cuadrito es un espacio: lleno, cirugía; vacío, libre. Toca un día para verlo.
      </p>
    </div>
  );
}
