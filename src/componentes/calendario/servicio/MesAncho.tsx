"use client";

import { clases } from "@/componentes/ui";
import {
  barrasDeLaSemana,
  CARRILES_MES,
  diaDelCalendario,
  diasDeLaSemana,
  renglonesDeCelda,
  semanasDelMes,
} from "@/lib/dominio/agenda-calendario";
import { DIAS_SEMANA_CORTOS, esFinDeSemana, fechaLarga } from "@/lib/dominio/quirofano/dia";
import { useCalendario } from "./contexto";
import {
  FondoDelDia,
  LetraGuardia,
  NumeroDelDia,
  PastillaBarra,
  usePastillasDelDia,
} from "./piezas";

const ALTO_RENGLON = 21;
/** De lunes a domingo. */
const DIAS = [1, 2, 3, 4, 5, 6, 0].map((i) => DIAS_SEMANA_CORTOS[i]);

export function MesAncho({ fecha }: { fecha: string }) {
  return (
    <div className="ca-tablero" data-vista="mes">
      <div className="ca-dias" aria-hidden="true">
        {DIAS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      {semanasDelMes(fecha).map((lunes) => (
        <SemanaDelMes key={lunes} lunes={lunes} mes={fecha.slice(0, 7)} />
      ))}
    </div>
  );
}

function SemanaDelMes({ lunes, mes }: { lunes: string; mes: string }) {
  const { calendario, capas, mirada, verDia } = useCalendario();
  const pastillasDelDia = usePastillasDelDia();
  const barras = barrasDeLaSemana(calendario, capas, lunes);
  return (
    <div className="ca-semana">
      {diasDeLaSemana(lunes).map((dia, columna) => {
        const d = diaDelCalendario(calendario, capas, mirada, dia);
        const pastillas = pastillasDelDia(d);
        const { renglones, ocultas, renglonMas } = renglonesDeCelda(
          barras,
          columna,
          pastillas.length,
        );
        return (
          <div
            key={dia}
            data-dia={dia}
            className={clases(
              "ca-celda",
              esFinDeSemana(dia) && "ca-fin",
              dia.slice(0, 7) !== mes && "otro",
              dia === mirada.hoy && "ca-hoy",
              d.sinVacaciones.length > 0 && "ca-rayado",
            )}
          >
            <FondoDelDia dia={dia} />
            <div className="ca-celda-cab">
              <NumeroDelDia dia={dia} />
              <LetraGuardia d={d} />
            </div>
            <div className="ca-renglones">
              {renglones.map((renglon, i) => (
                <div
                  key={pastillas[i].clave}
                  className="ca-renglon"
                  style={{ top: renglon * ALTO_RENGLON }}
                >
                  {pastillas[i].nodo}
                </div>
              ))}
              {renglonMas !== null ? (
                <div className="ca-renglon" style={{ top: renglonMas * ALTO_RENGLON }}>
                  <button
                    type="button"
                    className="ca-ev mas"
                    aria-label={`${ocultas} más, abrir ${fechaLarga(dia)}`}
                    onClick={() => verDia(dia)}
                  >
                    <span>+{ocultas}</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
      <div className="ca-barras">
        {barras
          .filter((b) => b.carril < CARRILES_MES)
          .map((b) => (
            <PastillaBarra
              key={b.barra.tipo === "ausencia" ? b.barra.ausencia.id : b.barra.fechas.id}
              b={b}
              top={b.carril * ALTO_RENGLON}
            />
          ))}
      </div>
    </div>
  );
}
