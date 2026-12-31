"use client";

import { useState } from "react";
import { rutaDelVale, TarjetaMaterial } from "@/componentes/material";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import type { Impresion, PedidoMaterial } from "@/lib/material/pedido";
import { fallaDeAccionCallada, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerPedido, marcarOpcion } from "./acciones";
import { useFuentesDeVale } from "./ImprimirVale";
import { PanelConVale, type ParaQuien } from "./PanelConVale";
import { useReleerPantalla } from "./useReleerPantalla";
import { soloLeer } from "@/lib/navegacion/fila";

/** Se ve y se imprime la solicitud, sin pedir ni cambiar; puede depender de lo que ya se pidió. */
export type SoloLectura = boolean | ((p: PedidoMaterial) => boolean);

/**
 * La tarjeta «Material» y su panel, ya conectados a las acciones: lo único que hace falta para poner
 * el material en una ficha. Quien la usa lee el pedido (`leerPedido` de `@/lib/datos/material/pedido`)
 * con lo demás de la ficha y lo pasa; tras pedir o marcar, aquí se vuelve a leer. Una ficha que se abre
 * en el navegador usa `MaterialDeFicha`, que además lo lee.
 */
export function MaterialDe({
  destino,
  pedido: inicial,
  soloLectura: regla = false,
  alCambiar,
  alNoRequerir,
  ...quien
}: ParaQuien & {
  destino: DestinoMaterial;
  pedido: PedidoMaterial;
  soloLectura?: SoloLectura;
  /** Se pidió, se cambió o se marcó: quien la usa relee su pantalla. Sin esto, la relee aquí. */
  alCambiar?: () => void;
  alNoRequerir?: () => void;
}) {
  const [pedido, setPedido] = useState(inicial);
  const [recibido, setRecibido] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  // La ficha se volvió a leer (otra persona pidió, el proveedor contestó): manda lo nuevo.
  if (inicial !== recibido) {
    setRecibido(inicial);
    setPedido(inicial);
  }

  const soloLectura = typeof regla === "function" ? regla(pedido) : regla;

  const vale = useFuentesDeVale(destino);
  const releerPantalla = useReleerPantalla();
  const alDia = alCambiar ?? releerPantalla;

  /** Solo este pedido. */
  async function releer() {
    const r = await soloLeer(leerPedido, destino).catch(fallaDeAccionCallada);
    if (r?.ok) setPedido(r.valor);
  }

  // Sin volver a leer: refrescaría la ficha con la hoja de imprimir todavía abierta.
  const impresion = (i: Impresion | null) => {
    if (i) setPedido((p) => ({ ...p, ...i }));
    else void releer();
  };

  return (
    <>
      <TarjetaMaterial
        pedido={pedido}
        paciente={quien.paciente}
        vale={{
          ruta: rutaDelVale(destino),
          fuentes: vale,
          alCambiar: impresion,
        }}
        alPedir={soloLectura ? undefined : () => setAbierto(true)}
        alNoRequerir={soloLectura ? undefined : alNoRequerir}
        alMarcar={async (id, estado, version, visto, clave) => {
          const r = await marcarOpcion(id, estado, version, visto, clave).catch(
            siFallaLaAccion(SIN_CONEXION),
          );
          void releer();
          if (r.ok) alDia();
          return r;
        }}
      />
      <PanelConVale
        {...quien}
        destino={destino}
        pedido={pedido}
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        alPedir={() => {
          void releer();
          alDia();
        }}
        alFallar={() => void releer()}
        releePantalla={false}
        alImprimir={impresion}
      />
    </>
  );
}
