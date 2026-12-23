"use client";

import { useState } from "react";
import { Boton, Modal } from "@/componentes/ui";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import type { EstadoPedido, PedidoMaterial } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerPedido, noRequiereMaterial } from "./acciones";
import { MaterialDeFicha } from "./MaterialDeFicha";
import { PanelConVale, type ParaQuien } from "./PanelConVale";

/**
 * Lo que se hace con el material desde un renglón de «Por programar»: pedirlo en un toque (el panel se
 * abre directo), decir que no requiere, o ver el que ya se pidió. Va siempre en el mismo lugar del
 * renglón, aunque cambie de estado: así el vale recién pedido no se cierra solo.
 */
export function MaterialEnCola({
  destino,
  estado,
  puede,
  alCambiar,
  ...quien
}: ParaQuien & {
  destino: DestinoMaterial;
  estado: EstadoPedido;
  /** Jefe o suplente: pide y contesta. Los demás, solo ven. */
  puede: boolean;
  alCambiar: () => void;
}) {
  const [pedido, setPedido] = useState<PedidoMaterial | null>(null);
  const [panel, setPanel] = useState(false);
  const [viendo, setViendo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = estado === "falta_pedir" || estado === "sin_contestar";

  async function pedir() {
    setOcupado(true);
    setError(null);
    const r = await leerPedido(destino).catch(siFallaLaAccion(SIN_CONEXION));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setPedido(r.valor);
    setPanel(true);
  }
  async function noRequiere() {
    if (!("estanciaId" in destino)) return;
    setOcupado(true);
    setError(null);
    const r = await noRequiereMaterial(destino.estanciaId).catch(siFallaLaAccion(SIN_CONEXION));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    alCambiar();
  }

  if (estado === "no_requiere" || (falta && !puede)) return null;
  return (
    <div className="mto-cola" data-material-cola={estado}>
      {falta && puede ? (
        <>
          <Boton
            variante="tintado"
            tamano="compacto"
            disabled={ocupado}
            onClick={() => void pedir()}
            data-ms-pedir-material=""
          >
            Pedir material
          </Boton>
          {estado === "sin_contestar" && "estanciaId" in destino ? (
            <Boton
              variante="gris"
              tamano="compacto"
              disabled={ocupado}
              onClick={() => void noRequiere()}
            >
              No requiere
            </Boton>
          ) : null}
        </>
      ) : (
        <button
          type="button"
          className="mto-plano"
          onClick={() => setViendo(true)}
          data-ms-ver-material=""
        >
          Ver material
        </button>
      )}
      {error ? (
        <span className="mto-error" role="alert">
          {error}
        </span>
      ) : null}
      {pedido ? (
        <PanelConVale
          {...quien}
          destino={destino}
          pedido={pedido}
          abierto={panel}
          alCerrar={() => setPanel(false)}
          alPedir={alCambiar}
        />
      ) : null}
      <Modal
        abierto={viendo}
        alCerrar={() => setViendo(false)}
        titulo="Material"
        descripcion={[quien.paciente, quien.operacion].filter(Boolean).join(" · ")}
      >
        {viendo ? (
          <MaterialDeFicha
            {...quien}
            destino={destino}
            soloLectura={!puede}
            alCambiar={alCambiar}
          />
        ) : null}
      </Modal>
    </div>
  );
}
