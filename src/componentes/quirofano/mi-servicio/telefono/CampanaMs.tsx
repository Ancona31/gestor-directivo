"use client";

import { useState } from "react";
import { ListaSinCierre } from "@/app/(personal)/quirofano/cierre/_cierre/SinCierre";
import { Hoja } from "@/componentes/ui";
import type { AvisosMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { ListaFaltaUsado } from "../FaltaUsadoMs";
import { ListaSinCodigo } from "../../SinCodigo";
import { BotonIcono } from "../../telefono";

/** La campana: lo que quedó sin cierre y sin código, y lo que le falta el material usado, en una sola hoja. */
export function CampanaMs({
  avisos,
  zona,
  alGuardar,
}: {
  avisos: AvisosMs;
  zona: string;
  alGuardar: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const { sinCierre, sinCodigo, faltaUsado } = avisos;
  const n = sinCierre.length + sinCodigo.length + faltaUsado.length;
  return (
    <>
      <BotonIcono
        icono="campana"
        etiqueta="Pendientes de quirófano"
        cuenta={n}
        aria-haspopup="dialog"
        aria-expanded={abierta}
        onClick={() => setAbierta(true)}
        data-ms-pendientes={n}
      />
      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Pendientes de quirófano"
        detentes={["media", "completa"]}
      >
        <div className="mt-hoja mst-hoja" data-ms-hoja-pendientes="">
          {n ? null : <p className="mt-calma">Nada pendiente.</p>}
          {sinCierre.length ? (
            <section className="mst-pend" data-sin-cierre="" aria-label="Sin cierre">
              <h3>Sin cierre ({sinCierre.length})</h3>
              <ListaSinCierre lista={sinCierre} zona={zona} />
            </section>
          ) : null}
          {faltaUsado.length ? (
            <section className="mst-pend" aria-label="Falta material usado">
              <h3>Falta material usado ({faltaUsado.length})</h3>
              <ListaFaltaUsado lista={faltaUsado} alGuardar={alGuardar} />
            </section>
          ) : null}
          {sinCodigo.length ? (
            <section className="mst-pend" data-sin-codigo="" aria-label="Sin código">
              <h3>Sin código ({sinCodigo.length})</h3>
              <ListaSinCodigo lista={sinCodigo} zona={zona} />
            </section>
          ) : null}
        </div>
      </Hoja>
    </>
  );
}
