"use client";

import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { useMesa } from "./contexto";
import { estiloServicio } from "./Espacio";
import { Rejilla, libresDelDia } from "./VistaSemana";
import { diaCortoTitulo, fechaTitulo, pacienteCorto, plural } from "./util";

/** Un día en grande: los siete días arriba (con sus libres), la rejilla y lo que va fuera de turno. */
export function VistaDia({ dia }: { dia: string }) {
  const m = useMesa();
  const fuera = m.lectura.fueraDeTurno.filter((c) => c.fecha === dia);
  return (
    <>
      <div className="mesa-dias" role="group" aria-label="Día">
        {m.lectura.dias.map((f) => {
          const n = libresDelDia(m, f);
          return (
            <button
              key={f}
              type="button"
              aria-pressed={f === dia}
              // Arrastrando una cirugía: mantenerla encima abre ese día.
              data-ms-soltar={`espacio|dia|${f}|-|0`}
              onClick={() => m.irADia(f)}
              aria-label={`${fechaTitulo(f)}: ${n} ${plural(n, "espacio libre", "espacios libres")}`}
            >
              {diaCortoTitulo(f)} <b data-cero={n === 0 || undefined}>{n}</b>
            </button>
          );
        })}
      </div>
      <Rejilla dias={[dia]} grande />
      {fuera.length ? (
        <section className="mesa-fuera" aria-label="Fuera de turno">
          <h3>Fuera de turno</h3>
          {fuera.map((c) => {
            const s = m.servicios.get(c.servicioHospitalId);
            return (
              <button
                key={c.programacionId}
                type="button"
                className="mesa-fila"
                onClick={() => m.abrirFicha(c)}
              >
                <span className="mesa-chip-mini" style={estiloServicio(s)}>
                  {s?.abreviatura}
                </span>
                <span className="mesa-fila-t">
                  {pacienteCorto(c.paciente)}
                  <small>
                    {m.salas.get(c.salaId)?.nombre} · {textoHoras(c.inicioMin, c.finMin)}
                  </small>
                </span>
              </button>
            );
          })}
        </section>
      ) : null}
    </>
  );
}
