"use client";

import { Icono } from "@/componentes/ui";
import { textoPrestamo } from "@/lib/dominio/quirofano/mi-servicio/prestamos";
import type { PrestamoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { cirugiaAjena, horasAjenas } from "./comun";
import "./prestamos.css";

/**
 * La celda de un espacio (o turno) prestado en el tablero de «Mi servicio» (S4, para S1 y S3):
 *   libre   «Prestado / Libre en la mesa» con contorno verde punteado y flecha;
 *   tomado  «Prestado a CG», la cirugía ajena en lectura (iniciales y complemento) y su horario, o
 *           «Turno completo · en lectura», con candado.
 * Tocarla abre la ficha del préstamo (`FichaPrestado`). Ocupa la celda del espacio (o la alta del
 * turno completo): el tablero le da la medida.
 */
export function CeldaPrestado({
  prestamo: p,
  tam = "semana",
  zona,
  alTocar,
}: {
  prestamo: PrestamoMs;
  tam?: "semana" | "dia";
  zona?: string | null;
  alTocar?: () => void;
}) {
  const estado = p.tomado ? "tomado" : "libre";
  const t1 = p.tomado ? textoPrestamo(p) : "Prestado";
  // En la Semana la celda es angosta: solo de quién es; la cirugía, en Día y en la ficha.
  const t2 = p.tomado
    ? tam === "semana" && p.tomado.cirugia.paciente.iniciales
      ? p.tomado.cirugia.paciente.iniciales
      : cirugiaAjena(p.tomado)
    : "Libre en la mesa";
  const t3 = p.tomado
    ? p.turnoCompleto
      ? "Turno completo · en lectura"
      : `${horasAjenas(p.tomado, zona)} · en lectura`
    : tam === "dia"
      ? "El primero que lo aparte se lo queda"
      : null;
  const etiqueta = p.tomado
    ? `${t1}: ${cirugiaAjena(p.tomado)}. Ya no se puede recuperar`
    : `${p.turnoCompleto ? "Turno prestado" : "Espacio prestado"}: libre en la mesa de la colegiada`;
  const contenido = (
    <>
      <span className="ms-pr-ic" aria-hidden="true">
        <Icono nombre={p.tomado ? "candado" : "flecha-derecha"} tamano={15} />
      </span>
      <span className="ms-pr-t1">{t1}</span>
      <span className="ms-pr-t2">{t2}</span>
      {t3 ? <span className="ms-pr-t3">{t3}</span> : null}
    </>
  );
  const comunes = {
    className: "ms-pr",
    "data-estado": estado,
    "data-ms-prestado": p.id,
    "data-tam": tam,
    "data-completo": p.turnoCompleto || undefined,
  };
  if (!alTocar)
    return (
      <span {...comunes} role="img" aria-label={etiqueta}>
        {contenido}
      </span>
    );
  return (
    <button type="button" {...comunes} aria-label={etiqueta} onClick={alTocar}>
      {contenido}
    </button>
  );
}
