"use client";

import { useState } from "react";
import { ListaSinCierre } from "@/app/(personal)/quirofano/cierre/_cierre/SinCierre";
import { Hoja } from "@/componentes/ui";
import type { AvisosMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { ListaSinCodigo } from "../../SinCodigo";
import { BotonIcono } from "../../telefono";

/** La campana: lo que quedó sin cierre y sin código, en una sola hoja (jefe y suplente). */
export function CampanaMs({ avisos, zona }: { avisos: AvisosMs; zona: string }) {
  const [abierta, setAbierta] = useState(false);
  const { sinCierre, sinCodigo } = avisos;
  const n = sinCierre.length + sinCodigo.length;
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
          {sinCodigo.length ? (
            <section className="mst-pend" data-sin-codigo="" aria-label="Sin código">
              <h3>Sin código ({sinCodigo.length})</h3>
              <ListaSinCodigo lista={sinCodigo} />
            </section>
          ) : null}
        </div>
      </Hoja>
    </>
  );
}
