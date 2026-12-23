"use client";

import { EnlaceTransicion, Icono } from "@/componentes/ui";
import { rutaCompletarIngreso } from "@/componentes/censo/MarcaPorCompletar";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { camaAjena, faltanDelIngreso, listaDeFaltas, textoFaltan } from "@/lib/dominio/censo";
import { textoCama } from "./piezas";

/** «2 ingresos por completar», igual en Resumen de piso y en Pendientes. */
export const tituloPorCompletar = (n: number) =>
  n === 1 ? "1 ingreso por completar" : `${n} ingresos por completar`;

/**
 * Los ingresos que nacieron al cerrar una cirugía y les faltan datos, cada uno con «Completar» a un
 * toque. El lado y el tratante no son pendientes de la base: esta lista es donde se ven junto a ellos.
 */
export function IngresosPorCompletar({
  pacientes,
  alAbrirFicha,
}: {
  pacientes: readonly PacienteDelCenso[];
  /** Con él, tocar al paciente abre su tarjeta aquí mismo; sin él, lleva a la del censo. */
  alAbrirFicha?: (estanciaId: string) => void;
}) {
  return (
    <ul
      role="list"
      data-lista-por-completar=""
      className="flex w-full list-none flex-col gap-2 pl-0"
    >
      {pacientes.map((p) => {
        const faltan = faltanDelIngreso(p);
        const datos = (
          <>
            <b className="block truncate text-subencabezado font-semibold text-texto lg:text-pie">
              {p.paciente.nombre}
            </b>
            <span className="block truncate text-pie text-texto-secundario">
              {textoCama(p.cama, camaAjena(p), p.espera_cama, !!p.fuera)}
            </span>
            <span className="block text-pie text-texto-secundario">
              <span className="font-semibold text-naranja-texto">
                {textoFaltan(faltan.length).replace(/^f/, "F")}
              </span>
              {`: ${listaDeFaltas(faltan).toLowerCase()}`}
            </span>
          </>
        );
        return (
          <li
            key={p.estancia_id}
            data-por-completar={p.estancia_id}
            className="flex min-w-0 items-center gap-2"
          >
            {alAbrirFicha ? (
              <button
                type="button"
                onClick={() => alAbrirFicha(p.estancia_id)}
                className="min-w-0 flex-1 text-left"
              >
                {datos}
              </button>
            ) : (
              <EnlaceTransicion
                href={`/censo?paciente=${p.estancia_id}`}
                transicion="avanzar"
                className="min-w-0 flex-1"
              >
                {datos}
              </EnlaceTransicion>
            )}
            <EnlaceTransicion
              href={rutaCompletarIngreso(p.estancia_id)}
              transicion="presentar"
              aria-label={`Completar ingreso: ${p.paciente.nombre}`}
              className="boton-resorte relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-[''] lg:h-7 lg:text-pie"
            >
              <Icono nombre="lista" tamano={15} grosor={2.2} />
              Completar
            </EnlaceTransicion>
          </li>
        );
      })}
    </ul>
  );
}
