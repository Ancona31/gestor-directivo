"use client";

import { useState } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { PanelPedirMaterial, rutaDelVale, TarjetaMaterial } from "@/componentes/material";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import type { PedidoMaterial } from "@/lib/material/pedido";
import { leerPedido, marcarOpcion, pedirMaterial } from "./acciones";
import { fuentesDePedir } from "./fuentes";

/**
 * La tarjeta «Material» y su panel, ya conectados a las acciones: lo único que hace falta para poner
 * el material en una ficha. Quien la usa lee el pedido (`leerPedido` de `@/lib/datos/material/pedido`)
 * con lo demás de la ficha y lo pasa; tras pedir o marcar, aquí se vuelve a leer.
 */
export function MaterialDe({
  destino,
  pedido: inicial,
  paciente,
  operacion = "",
  diagnostico = "",
  cie9 = null,
  alCambiar,
  alNoRequerir,
}: {
  destino: DestinoMaterial;
  pedido: PedidoMaterial;
  paciente: string;
  operacion?: string;
  diagnostico?: string;
  cie9?: string | null;
  /** Se pidió, se cambió o se marcó. */
  alCambiar?: (p: PedidoMaterial) => void;
  alNoRequerir?: () => void;
}) {
  const [pedido, setPedido] = useState(inicial);
  const [recibido, setRecibido] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  const [imprimir, setImprimir] = useState(0);
  // La ficha se volvió a leer (otra persona pidió, el proveedor contestó): manda lo nuevo.
  if (inicial !== recibido) {
    setRecibido(inicial);
    setPedido(inicial);
  }

  async function releer() {
    const r = await leerPedido(destino);
    if (!r.ok) return;
    setPedido(r.valor);
    alCambiar?.(r.valor);
  }

  return (
    <>
      <TarjetaMaterial
        pedido={pedido}
        paciente={paciente}
        rutaVale={rutaDelVale(destino)}
        alPedir={() => setAbierto(true)}
        alNoRequerir={alNoRequerir}
        alMarcar={async (id, estado, version) => {
          const r = await marcarOpcion(id, estado, version);
          await releer();
          return r;
        }}
      />
      <PanelPedirMaterial
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        descripcion={[paciente, operacion].filter(Boolean).join(" · ")}
        cie9={cie9}
        contexto={`${diagnostico} ${operacion}`}
        dia={pedido.dia}
        pedido={pedido.solicitudId ? pedido : null}
        fuentes={fuentesDePedir(pedido.esJefe)}
        alGuardar={(carga, version, clave) => pedirMaterial(destino, carga, version, clave)}
        alGuardado={() => {
          setAbierto(false);
          setImprimir((n) => n + 1);
          void releer();
        }}
      />
      {imprimir ? (
        <HojaImprimirPDF
          key={imprimir}
          abrirAlMontar
          ruta={rutaDelVale(destino)}
          titulo="Vale de material"
          descripcion={`${paciente}. Uno por paciente, con sus opciones en orden.`}
          orientacion="vertical"
          sujeto="El vale"
          tituloVista="Vale de material"
          archivo="vale-material.pdf"
          errorGenerico="No se pudo generar el vale. Vuelve a intentarlo."
          disparador={null}
        />
      ) : null}
    </>
  );
}
