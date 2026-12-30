"use client";

import { useRouter } from "next/navigation";
import { useContext, useState } from "react";
import { Icono } from "@/componentes/ui";
import {
  faseDelDia,
  loPrestado,
  pasoPrestar,
  puedePrestar,
} from "@/lib/dominio/quirofano/mi-servicio/prestamos";
import type { LecturaMiServicio, TurnoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { prestarMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { ContextoMs } from "../contexto";
import { IconoTurnoCompleto } from "../../mesa/TiempoDeSala";
import "../../mesa/mesa.css";
import "./prestamos.css";

export interface PropsHojaPrestar {
  turno: TurnoMs;
  /** El «+» que se tocó: se presta ese espacio. */
  espacio: number;
  /** Los espacios que reúne ese «+» (en teléfono, lo libre seguido es uno solo): un botón por cada uno. */
  juntos?: readonly number[];
  /** Fuera del tablero (sin `useMiServicio`): la semana de donde salen reglas, fase y hoy. */
  lectura?: LecturaMiServicio | null;
  /** Al pie de una hoja: solo los botones, sin recuadro. */
  compacta?: boolean;
  /** Al prestar bien (p. ej., cerrar «Elige la cirugía»). */
  alHecho?: () => void;
}

/**
 * «Prestar este espacio» / «Prestar el turno completo» (S4): la ranura de arriba de «Elige la
 * cirugía». Se presta el espacio que se tocó, en cualquier orden. Queda libre en la mesa de la colegiada para cualquier
 * servicio; se recupera mientras nadie lo tome. El turno completo, solo con el turno vacío. No durante
 * la junta abierta (lo dice). Dentro del tablero va por `ejecutar` de «Mi servicio» (con «Deshacer»);
 * suelta, llama a la acción y refresca.
 */
export function HojaPrestar({
  turno,
  espacio,
  juntos,
  lectura: lecturaProp,
  compacta = false,
  alHecho,
}: PropsHojaPrestar) {
  const ms = useContext(ContextoMs);
  const router = useRouter();
  const lectura = lecturaProp ?? ms?.lectura ?? null;
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fase = faseDelDia(lectura, turno.fecha);
  const reglas = lectura
    ? {
        espaciosPorTurno: lectura.reglas.espaciosPorTurno,
        tiempoSalaMin: lectura.reglas.tiempoSalaMin,
      }
    : undefined;
  const n = reglas?.espaciosPorTurno ?? 2;
  const hoy = lectura?.hoy;
  const base = (juntos ?? []).filter((e) => e <= n);
  const espacios = (base.length > 1 ? base : [espacio]).map((e) => ({
    espacio: e,
    motivo: puedePrestar(turno, fase, e, reglas, hoy),
  }));
  const motivoTurno = puedePrestar(turno, fase, "completo", reglas, hoy);
  // «Prestar el turno completo» solo se ofrece con el turno vacío (sin cirugías ni préstamos).
  const turnoVacio =
    turno.abierto &&
    !turno.turnoCompleto &&
    !turno.espacios.some((e) => e.cirugia || e.prestamo || e.bloqueo);

  const prestar = async (que: number | "completo") => {
    setOcupado(true);
    setError(null);
    const lugar = { salaId: turno.salaId, fecha: turno.fecha, turno: turno.turno };
    try {
      if (ms) {
        const r = await ms.ejecutar(
          { op: "prestar", ...lugar, ...loPrestado(que) },
          {
            exito:
              que === "completo"
                ? "Turno prestado: libre en la mesa"
                : "Prestado: libre en la mesa",
            // La base dice cuál préstamo creó; `completarPaso` llena su id en la pila.
            deshacer: pasoPrestar(lugar, que, ""),
          },
        );
        if (!r.ok) setError(r.mensaje);
        else alHecho?.();
      } else {
        const r = await prestarMsAccion({
          ...lugar,
          ...loPrestado(que),
          clave: crypto.randomUUID(),
        });
        if (!r.ok) setError(r.mensaje);
        else {
          router.refresh();
          alHecho?.();
        }
      }
    } finally {
      setOcupado(false);
    }
  };

  const motivos = [...new Set(espacios.map((e) => e.motivo).filter((m) => m !== null))];
  if (!motivos.length && turnoVacio && motivoTurno) motivos.push(motivoTurno);
  return (
    <section
      className="ms-prestar"
      data-compacta={compacta || undefined}
      data-ms-prestar={`${turno.salaId}|${turno.fecha}|${turno.turno}|${espacio}`}
      aria-label="Prestar a la mesa de la colegiada"
    >
      <div className="ms-prestar-botones">
        {espacios.map((e) => (
          <button
            key={e.espacio}
            type="button"
            className="ms-prestar-b"
            disabled={!!e.motivo || ocupado}
            aria-busy={ocupado || undefined}
            onClick={() => void prestar(e.espacio)}
          >
            <Icono nombre="flecha-derecha" tamano={17} />
            {espacios.length > 1 ? `Prestar espacio ${e.espacio}` : "Prestar este espacio"}
          </button>
        ))}
        {turnoVacio ? (
          <button
            type="button"
            className="ms-prestar-b"
            disabled={!!motivoTurno || ocupado}
            aria-busy={ocupado || undefined}
            onClick={() => void prestar("completo")}
          >
            <IconoTurnoCompleto activo={false} n={n} chico />
            Prestar el turno completo
          </button>
        ) : null}
      </div>
      {motivos.map((m) => (
        <p key={m} data-motivo="" role="status">
          {m}
        </p>
      ))}
      {error ? (
        <p data-error="" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
