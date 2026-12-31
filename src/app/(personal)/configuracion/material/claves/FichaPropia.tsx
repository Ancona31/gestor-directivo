"use client";

import { Aviso, Boton, useVisto, useZona } from "@/componentes/ui";
import { useState } from "react";
import { InsigniaPropia } from "@/componentes/material/InsigniaPropia";
import type { CambioClave, ClaveGuardada, VistoClave } from "@/lib/datos/material/claves";
import { fechaEnZona } from "@/lib/dominio/fechas";
import { congelar, type Visto } from "@/lib/dominio/guardado";
import { fechaLarga } from "@/lib/material/contratos";
import { apartarChoque, conDeshacer, esViejo, type ConChoque } from "@/lib/material/guardado";
import type { FichaClave as Ficha } from "@/lib/material/lectura";
import { loQueSeManda } from "@/lib/material/repetir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { fichaDeClave, guardarClave } from "../acciones";
import { estadoGuardado, vistoDe } from "./FichaClave";
import { soloLeer } from "@/lib/navegacion/fila";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});
const YA_CAMBIO = "Otra persona ya la cambió. Así está ahora.";

/**
 * Ficha de una clave que agregó la jefatura (1485): quién y cuándo, y si se sigue ofreciendo al pedir. Lo ya pedido con ella se
 * conserva aunque deje de ofrecerse.
 */
export function FichaPropia({ ficha, alCambiar }: { ficha: Ficha; alCambiar: (f: Ficha) => void }) {
  const zona = useZona();
  const { guardar, ocupado, avisos, limpiar } = useCambios();
  const { clave: claveDe, guardado } = useVisto(ficha.clave, {});
  const [choco, setChoco] = useState(false);

  /** Otra persona la cambió antes: se enseña como está. */
  function releer() {
    guardado({});
    setChoco(true);
    void soloLeer(fichaDeClave, ficha.clave)
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (r.ok) alCambiar(r.valor);
      });
  }

  async function regresar(antes: CambioClave, version: number, visto: Visto<VistoClave>) {
    const r = await guardarClave(ficha.clave, antes, version, {
      visto,
      clave: crypto.randomUUID(),
    }).catch(siFallaLaAccion(SIN_CONEXION));
    if (r.ok) alCambiar(r.valor.ficha);
    else if (("choque" in r && r.choque) || esViejo(r)) {
      releer();
      return { ok: false as const, error: "Ya no se puede deshacer: alguien lo cambió después." };
    }
    return r;
  }

  function ofrecer(oculta: boolean) {
    setChoco(false);
    const visto = vistoDe(estadoGuardado(ficha));
    const cambio = { ...estadoGuardado(ficha), oculta };
    guardar<ConChoque<ClaveGuardada>>(
      () =>
        guardarClave(ficha.clave, cambio, ficha.version, {
          visto,
          clave: claveDe(loQueSeManda(cambio, visto, null)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) releer();
            return apartarChoque(r);
          }),
      (r) => {
        if (r.choque) {
          releer();
          return null;
        }
        const { ficha: nueva, reemplazo } = r.valor;
        guardado({});
        alCambiar(nueva);
        return conDeshacer(
          oculta ? "Ya no se ofrece al pedir." : "Se vuelve a ofrecer.",
          reemplazo,
          ({ antes, dejo, version }) => regresar(antes, version, congelar(dejo)),
        );
      },
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-6">
      <div className="esquina-continua flex flex-col gap-4 rounded-grupo bg-superficie p-5 shadow-tarjeta">
        <div className="flex flex-col gap-1.5">
          <InsigniaPropia />
          <h2 className="text-titulo-2 font-bold break-words text-texto">{ficha.nombreCorto}</h2>
          <p className="text-subencabezado text-texto-secundario tabular-nums">{ficha.clave}</p>
        </div>
        <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <dt className="text-subencabezado text-texto-secundario">La agregó</dt>
          <dd className="text-cuerpo text-texto">
            {ficha.propia
              ? `${ficha.propia.por}, ${fechaLarga(fechaEnZona(new Date(ficha.propia.en), zona))}`
              : "Sin dato"}
          </dd>
          {ficha.oculta ? (
            <>
              <dt className="text-subencabezado text-texto-secundario">Ahora</dt>
              <dd className="text-cuerpo text-texto">
                Ya no se ofrece al pedir. Lo que ya se pidió con ella se conserva.
              </dd>
            </>
          ) : null}
        </dl>
        <Boton
          variante="tintado"
          className="w-fit"
          cargando={ocupado}
          onClick={() => {
            limpiar();
            ofrecer(!ficha.oculta);
          }}
        >
          {ficha.oculta ? "Volver a ofrecerla" : "Ya no ofrecerla"}
        </Boton>
      </div>
      {choco ? (
        <Aviso tono="atencion" anunciar="cortes">
          {YA_CAMBIO}
        </Aviso>
      ) : null}
      {avisos}
    </div>
  );
}
