"use client";

import type { CSSProperties } from "react";
import { colorDe } from "@/lib/dominio/quirofano/colores";

/**
 * Qué significa cada color de los tableros (QC1; 1139). El evento lleva el color de su ESTADO:
 * en «Mi servicio» programada de piso azul y de consulta externa turquesa; en el colegiado
 * programada pizarra y propuesta morada, con el servicio en su chip. Operada verde. Suspendida y
 * cancelada (atenuadas en su lugar, hoy y días pasados) en rojo; la cancelada, tachada. «Libre»,
 * azul grisáceo (el verde es solo «operada»).
 */
export function LeyendaColores({
  modo,
  servicio,
}: {
  modo: "servicio" | "colegiado";
  servicio?: { abreviatura: string; nombre: string; color: number; opera?: boolean } | null;
}) {
  const eventos =
    modo === "servicio"
      ? ([
          ["piso", "Programada de piso"],
          ["externa", "Programada de consulta externa"],
          ["operada", "Operada"],
        ] as const)
      : ([
          ["programada", "Programada"],
          ["propuesta", "Propuesta"],
          ["operada", "Operada"],
        ] as const);
  return (
    <section className="qc-ley" aria-label="Qué significa cada color" data-leyenda-colores={modo}>
      <div className="qx-gt">Colores</div>
      <ul>
        {eventos.map(([tono, texto]) => (
          <li key={tono} data-leyenda={tono}>
            <span className="qc-ley-m" data-tono-evento={tono} aria-hidden="true" />
            {texto}
          </li>
        ))}
        <li data-leyenda="suspendida">
          <span className="qc-ley-m qc-ley-nr" data-tono-evento="suspendida" aria-hidden="true" />
          <span>
            Suspendida <small>(atenuada en su lugar)</small>
          </span>
        </li>
        <li data-leyenda="cancelada">
          <span className="qc-ley-m qc-ley-nr" data-tono-evento="cancelada" aria-hidden="true" />
          <span>
            <s>Cancelada</s> <small>(tachada, en su lugar)</small>
          </span>
        </li>
        <li data-leyenda="libre">
          <span className="qc-ley-m qc-ley-libre" aria-hidden="true" />
          Libre
        </li>
        {modo === "colegiado" && servicio ? (
          <li data-leyenda="servicio">
            <span className="qc-ab" style={estiloServicio(servicio)} aria-hidden="true">
              {servicio.abreviatura}
            </span>
            El servicio que opera
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/** El chip del servicio: su abreviatura sobre su color (claro y oscuro). */
function estiloServicio(s: { color: number; opera?: boolean }): CSSProperties {
  const c = colorDe({ color: s.color, opera: s.opera ?? true });
  return { ["--qc-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}
