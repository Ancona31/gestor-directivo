"use client";

import { lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import type { DiaMes } from "@/lib/dominio/quirofano/mesa/tipos";
import { useMesa } from "./contexto";
import { estiloServicio } from "./Espacio";
import { esFinDeSemana, fechaTitulo, plural, rangoSemana } from "./util";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/**
 * El mes: una fila por semana (con sus libres) y, por día, cuántos espacios quedan libres y una
 * barrita por servicio con lo que ya ocupa. Tocar un día abre el Día; tocar la semana, la Semana.
 */
export function VistaMes({ mes, mesInicio }: { mes: DiaMes[]; mesInicio: string }) {
  const m = useMesa();
  const porFecha = new Map(mes.map((d) => [d.fecha, d]));
  const mesClave = mesInicio.slice(0, 7);
  const semanas: string[] = [];
  for (let l = lunesDe(mesInicio); l.slice(0, 7) <= mesClave; l = sumarDias(l, 7)) semanas.push(l);
  const ciclo = m.lectura.ciclo;
  const maxOcupado = Math.max(
    1,
    ...mes.map((d) => Object.values(d.porServicio).reduce((a, b) => a + b, 0) + d.libres),
  );
  return (
    <div className="mesa-mes" aria-label="Espacios libres del mes">
      <div className="mesa-mes-h" aria-hidden="true" />
      {DIAS.map((d, i) => (
        <div key={d} className="mesa-mes-h" data-finde={i >= 5 || undefined}>
          {d}
        </div>
      ))}
      {semanas.map((lunes) => {
        const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
        const libresSem = dias.reduce((a, f) => a + (porFecha.get(f)?.libres ?? 0), 0);
        const junta = !!ciclo && ciclo.desde <= dias[6] && ciclo.hasta >= lunes;
        return (
          <div key={lunes} className="contents">
            <button
              type="button"
              className="mesa-msem"
              data-junta={junta || undefined}
              onClick={() => m.irASemana(lunes)}
              aria-label={`Semana ${rangoSemana(lunes, dias[6])}: ${libresSem} libres, ver la semana`}
              data-mesa-pista="Ver la semana"
            >
              <b>{rangoSemana(lunes, dias[6])}</b>
              <span>
                <b>{libresSem}</b> {plural(libresSem, "libre", "libres")}
              </span>
              {junta ? <em>Semana de la junta</em> : null}
            </button>
            {dias.map((f) => {
              const d = porFecha.get(f);
              if (!d) return <div key={f} className="mesa-mdia" data-otro aria-hidden="true" />;
              const pasado = f < m.hoy;
              const ocupados = Object.entries(d.porServicio).filter(([, v]) => v > 0);
              const total = ocupados.reduce((a, [, v]) => a + v, 0) + d.libres;
              const texto = `${fechaTitulo(f)}${esFinDeSemana(f) ? " · jornada acumulada" : ""}: ${d.libres} ${plural(d.libres, "espacio libre", "espacios libres")}${ocupados.length ? " · " + ocupados.map(([k, v]) => `${m.servicios.get(k)?.abreviatura ?? "?"} ${v}`).join(", ") : ""}`;
              return (
                <button
                  key={f}
                  type="button"

                  className="mesa-mdia"
                  data-pasado={pasado || undefined}
                  data-hoy={f === m.hoy || undefined}
                  data-finde={esFinDeSemana(f) || undefined}
                  data-junta={(junta && ciclo.desde <= f && f <= ciclo.hasta) || undefined}
                  onClick={() => m.irADia(f)}
                  aria-label={`${texto}: ver el día`}
                  data-mesa-pista={texto}
                >
                  <span className="mesa-mdia-f">
                    <b>{Number(f.slice(8))}</b>
                    {esFinDeSemana(f) ? <span>JA</span> : null}
                  </span>
                  <span className="mesa-mdia-nb">
                    <b data-cero={d.libres === 0 || undefined}>{d.libres}</b>
                    <span>{plural(d.libres, "libre", "libres")}</span>
                  </span>
                  <span
                    className="mesa-mdia-barra"
                    aria-hidden="true"
                    style={{ width: `${Math.max(12, (total / maxOcupado) * 100)}%` }}
                  >
                    {ocupados.map(([k, v]) => (
                      <i key={k} style={{ ...estiloServicio(m.servicios.get(k)), flexGrow: v }} />
                    ))}
                    {d.libres > 0 ? <i data-libre style={{ flexGrow: d.libres }} /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
