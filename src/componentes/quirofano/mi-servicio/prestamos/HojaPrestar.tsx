"use client";

import { useRouter } from "next/navigation";
import { useContext, useState } from "react";
import { Icono } from "@/componentes/ui";
import {
  espacioParaPrestar,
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
  /** El «+» que se tocó (el préstamo toma el ÚLTIMO espacio base libre del turno). */
  espacio: number;
  /** Fuera del tablero (sin `useMiServicio`): la semana de donde salen reglas, fase y hoy. */
  lectura?: LecturaMiServicio | null;
  /** Al pie de una hoja: los botones y un renglón, sin recuadro. */
  compacta?: boolean;
  /** Al prestar bien (p. ej., cerrar «Elige la cirugía»). */
  alHecho?: () => void;
}

/**
 * «Prestar este espacio» / «Prestar el turno completo» (S4): la ranura de arriba de «Elige la
 * cirugía» (`RanuraPrestar` de S1). El espacio queda libre en la mesa de la colegiada para cualquier
 * servicio; se recupera mientras nadie lo tome. El turno completo, solo con el turno vacío. No durante
 * la junta abierta (lo dice). Dentro del tablero va por `ejecutar` de «Mi servicio» (con «Deshacer»);
 * suelta, llama a la acción y refresca.
 */
export function HojaPrestar({
  turno,
  espacio,
  lectura: lecturaProp,
  compacta = false,
  alHecho,
}: PropsHojaPrestar) {
  const ms = useContext(ContextoMs);
  const router = useRouter();
  const lectura = lecturaProp ?? ms?.lectura ?? null;
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fase = lectura?.faseJunta ?? "sin_ciclo";
  const reglas = lectura
    ? {
        espaciosPorTurno: lectura.reglas.espaciosPorTurno,
        tiempoSalaMin: lectura.reglas.tiempoSalaMin,
      }
    : undefined;
  const n = reglas?.espaciosPorTurno ?? 2;
  const hoy = lectura?.hoy;
  const motivoEspacio =
    espacio > n && espacioParaPrestar(turno, n) === null
      ? "Solo se prestan los espacios del turno"
      : puedePrestar(turno, fase, false, reglas, hoy);
  const motivoTurno = puedePrestar(turno, fase, true, reglas, hoy);
  const cual = espacioParaPrestar(turno, n);
  // «Prestar el turno completo» solo se ofrece con el turno vacío (sin cirugías ni préstamos).
  const turnoVacio =
    turno.abierto &&
    !turno.turnoCompleto &&
    !turno.espacios.some((e) => e.cirugia || e.prestamo || e.bloqueo);

  const prestar = async (completo: boolean) => {
    setOcupado(true);
    setError(null);
    const lugar = { salaId: turno.salaId, fecha: turno.fecha, turno: turno.turno };
    try {
      if (ms) {
        const r = await ms.ejecutar(
          { op: "prestar", ...lugar, completo },
          {
            exito: completo ? "Turno prestado: libre en la mesa" : "Prestado: libre en la mesa",
            // La base dice cuál préstamo creó; `completarPaso` llena su id en la pila.
            deshacer: pasoPrestar(lugar, completo, ""),
          },
        );
        if (!r.ok) setError(r.mensaje);
        else alHecho?.();
      } else {
        const r = await prestarMsAccion({ ...lugar, completo, clave: crypto.randomUUID() });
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

  const motivo = motivoEspacio ?? (turnoVacio ? motivoTurno : null);
  return (
    <section
      className="ms-prestar"
      data-compacta={compacta || undefined}
      data-ms-prestar={`${turno.salaId}|${turno.fecha}|${turno.turno}|${espacio}`}
      aria-label="Prestar a la mesa de la colegiada"
    >
      <div className="ms-prestar-botones">
        <button
          type="button"
          className="ms-prestar-b"
          disabled={!!motivoEspacio || ocupado}
          aria-busy={ocupado || undefined}
          onClick={() => void prestar(false)}
        >
          <Icono nombre="flecha-derecha" tamano={17} />
          Prestar este espacio
        </button>
        {turnoVacio ? (
          <button
            type="button"
            className="ms-prestar-b"
            disabled={!!motivoTurno || ocupado}
            aria-busy={ocupado || undefined}
            onClick={() => void prestar(true)}
          >
            <IconoTurnoCompleto activo={false} n={n} chico />
            Prestar el turno completo
          </button>
        ) : null}
      </div>
      <p>
        {compacta
          ? "Queda libre en la mesa; lo recuperas mientras nadie lo tome."
          : "Queda libre en la mesa de la colegiada; el primero que lo aparte se lo queda. Lo recuperas mientras nadie lo tome."}
        {!motivoEspacio && cual !== null && cual !== espacio
          ? ` Se presta el espacio ${cual}, el último libre.`
          : ""}
      </p>
      {motivo ? (
        <p data-motivo="" role="status">
          {motivo}
        </p>
      ) : null}
      {error ? (
        <p data-error="" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
