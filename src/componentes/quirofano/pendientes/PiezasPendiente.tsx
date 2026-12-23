"use client";

import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import type { CSSProperties } from "react";
import { Icono } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import {
  textoDias,
  tonoDias,
  type PendienteColegiada,
  type ServicioDelHospital,
} from "@/lib/dominio/quirofano/colegiada/pendientes";
import { textoSangre, tipoVisible } from "@/lib/dominio/quirofano/sangre";
import { duracionCorta, duracionLarga } from "@/lib/dominio/quirofano/tiempo";
import { IconoCaja } from "../Piezas";

/** El color del servicio del hospital, en claro y oscuro (`--qp-color`). */
export function estiloServicio(s: Pick<ServicioDelHospital, "color"> | null): CSSProperties {
  if (!s) return {};
  const c = colorDe({ color: s.color, opera: true });
  return { ["--qp-color" as string]: `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}

/**
 * Las marcas de una pendiente: duración, días esperando fecha (naranja de 15 a 30, rojo de más),
 * material y sangre. Todas con texto (el icono acompaña); el detalle completo, al tocar el renglón.
 */
export function MarcasPendiente({
  p,
  conDias = true,
}: {
  p: PendienteColegiada;
  conDias?: boolean;
}) {
  return (
    <span className="qp-marcas">
      <span
        className="qp-pl"
        aria-label={`${ETIQUETA_TIEMPO_SALA}: ${duracionLarga(p.duracionMin)}`}
      >
        <Icono nombre="reloj" />
        {duracionCorta(p.duracionMin)}
      </span>
      {conDias ? (
        <span
          className="qp-pl"
          data-tono={tonoDias(p.dias) ?? undefined}
          aria-label={`Anotada hace ${textoDias(p.dias)}, sin fecha`}
          data-dias={p.dias}
        >
          {textoDias(p.dias)}
        </span>
      ) : null}
      {p.solicitada ? (
        <span className="qp-pl" data-tono="morado" aria-label="Pedida al moderador">
          Solicitada
        </span>
      ) : null}
      {p.material ? (
        <span
          className="qp-pl"
          data-tono="azul"
          aria-label={`Pide material: ${p.materialTexto ?? ""}`}
        >
          <IconoCaja />
          Material
        </span>
      ) : null}
      {p.sangre ? (
        <span className="qp-pl" data-tono="rojo" aria-label={textoSangre(p.sangre)}>
          <Icono nombre="gota" />
          {p.sangre.paquetes} · {tipoVisible(p.sangre.tipo)}
        </span>
      ) : null}
    </span>
  );
}

/** El cuerpo del detalle de una pendiente (lo que se ve al tocarla). */
export function CuerpoPendiente({ p }: { p: PendienteColegiada }) {
  return (
    <div data-detalle-pendiente="">
      <div className="qp-bl">
        <MarcasPendiente p={p} />
      </div>
      <div className="qp-bl">
        <h3>Diagnóstico</h3>
        <span className="qp-cod">
          CIE-10 {p.diagnosticoCie10}
          {p.diagnosticoCatalogo ? ` · ${p.diagnosticoCatalogo}` : ""}
        </span>
        {p.diagnosticoComplemento ? <p>{p.diagnosticoComplemento}</p> : null}
      </div>
      <div className="qp-bl">
        <h3>Operación</h3>
        <span className="qp-cod">
          CIE-9 {p.procedimientoCie9}
          {p.procedimientoCatalogo ? ` · ${p.procedimientoCatalogo}` : ""}
        </span>
        {p.procedimientoComplemento ? <p>{p.procedimientoComplemento}</p> : null}
      </div>
      <div className="qp-bl">
        <dl className="qp-kv">
          <dt>Cama o externo</dt>
          <dd>{p.procedencia ?? "Sin anotar"}</dd>
          <dt>Cirujano</dt>
          <dd>{p.cirujano}</dd>
          <dt>{ETIQUETA_TIEMPO_SALA}</dt>
          <dd>{duracionLarga(p.duracionMin)}</dd>
          <dt>Material</dt>
          <dd>{p.material ? p.materialTexto : "No pide"}</dd>
          <dt>Sangre</dt>
          <dd>{p.sangre ? textoSangre(p.sangre).replace(/^Sangre: /, "") : "No pide"}</dd>
          <dt>Fecha</dt>
          <dd>
            Sin fecha. Anotada {p.dias === 0 ? "hoy" : `hace ${textoDias(p.dias)}`}
            {p.anotadaPor ? ` por ${p.anotadaPor}` : ""}.
          </dd>
        </dl>
      </div>
    </div>
  );
}

/** «NSS 9800001121 · 1F1980OR · 46 años». */
export const subtituloPendiente = (p: PendienteColegiada) =>
  `NSS ${p.nss} · ${p.agregado} · ${p.edad} años`;
