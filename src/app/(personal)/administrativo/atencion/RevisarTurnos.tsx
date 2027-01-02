"use client";

import { Aviso, Boton, FilaLista, Hoja, Insignia, Lista, useZona } from "@/componentes/ui";
import { horaDe } from "@/lib/acceso/cuando";
import { aQueViene, type TurnoAfuera } from "@/lib/dominio/atencion";

/**
 * Los que esperan hoy, con los de personas sin expediente aquí marcados: solo esos se quitan, de un toque, y en el mismo
 * renglón se deshace. No tener expediente no dice nada de la persona: puede venir por primera vez.
 */
export function RevisarTurnos({
  abierto,
  alCerrar,
  esperan,
  quitados,
  ocupado,
  error,
  alQuitar,
}: {
  abierto: boolean;
  alCerrar: () => void;
  esperan: TurnoAfuera[];
  /** Los que quitó en esta pantalla y siguen quitados. */
  quitados: TurnoAfuera[];
  ocupado: boolean;
  error: string | null;
  alQuitar: (turno: TurnoAfuera, quitar: boolean) => void;
}) {
  const zona = useZona();
  const fuera = new Set(quitados.map((t) => t.id));
  const todos = [...esperan, ...quitados].sort((a, b) => a.numero - b.numero);
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Turnos de hoy"
      descripcion="Quien no tiene expediente aquí puede venir por primera vez. Si quitas un turno, su lugar queda libre."
      justa
    >
      <div className="flex flex-col gap-3 pb-2">
        {error ? (
          <Aviso tono="error" titulo="No se guardó" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        <Lista>
          {todos.map((t) => {
            const quitado = fuera.has(t.id);
            return (
              <FilaLista
                key={t.id}
                inicio={
                  <b className="min-w-8 text-center text-titulo-3 font-semibold tabular-nums">
                    {t.numero}
                  </b>
                }
                titulo={quitado ? "Turno quitado" : t.nombre}
                detalle={
                  quitado ? (
                    t.nombre
                  ) : (
                    <>
                      {`${aQueViene(t.motivo, t.caso)} · llegó ${horaDe(t.tomado, zona)}`}
                      {t.sinExpediente ? (
                        <span className="mt-1 block">
                          <Insignia>Sin expediente aquí</Insignia>
                        </span>
                      ) : null}
                    </>
                  )
                }
                extremo={
                  quitado || t.sinExpediente ? (
                    <Boton
                      variante={quitado ? "tintado" : "gris"}
                      tamano="compacto"
                      aria-label={`${quitado ? "Deshacer" : "Quitar"}, turno ${t.numero}, ${t.nombre}`}
                      disabled={ocupado}
                      onClick={() => alQuitar(t, !quitado)}
                    >
                      {quitado ? "Deshacer" : "Quitar"}
                    </Boton>
                  ) : undefined
                }
              />
            );
          })}
        </Lista>
      </div>
    </Hoja>
  );
}
