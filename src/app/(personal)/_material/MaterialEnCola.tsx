"use client";

import { useState } from "react";
import { Boton, Modal } from "@/componentes/ui";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import { TEXTO_NO_CAMBIA, type EstadoPedido, type PedidoMaterial } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerPedido } from "./acciones";
import { MaterialDeFicha } from "./MaterialDeFicha";
import { PanelConVale, type ParaQuien } from "./PanelConVale";
import { useNoRequiere } from "./useNoRequiere";
import { useReleerPantalla } from "./useReleerPantalla";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * En una urgencia abierta: la pide cualquiera del servicio mientras no haya pedido (también completa el
 * que solo quedó escrito); ya pedido, lo cambia solo la jefatura.
 */
const soloSeVe = (p: PedidoMaterial) => !p.esJefe && p.opciones.length > 0;

/**
 * Lo que se hace con el material desde un renglón de «Por programar»: pedirlo en un toque (el panel se
 * abre directo), decir que no requiere, o ver el que ya se pidió. Va siempre en el mismo lugar del
 * renglón, aunque cambie de estado: así «Material guardado» no se cierra solo.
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
  /** Jefe o suplente: pide y contesta. Los demás, solo ven. `urgencia`: ver `soloSeVe`. */
  puede: boolean | "urgencia";
  /** Quien lo usa relee su lista; sin esto, se relee la pantalla. */
  alCambiar?: () => void;
}) {
  const [pedido, setPedido] = useState<PedidoMaterial | null>(null);
  const [panel, setPanel] = useState(false);
  const [viendo, setViendo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const releerPantalla = useReleerPantalla();
  const alDia = alCambiar ?? releerPantalla;
  const no = useNoRequiere({
    estanciaId: "estanciaId" in destino ? destino.estanciaId : null,
    estado,
    paciente: quien.paciente,
    alTerminar: alDia,
  });
  const falta =
    estado === "falta_pedir" ||
    estado === "sin_contestar" ||
    (estado === "no_requiere" && puede === "urgencia");

  async function pedir() {
    setOcupado(true);
    setError(null);
    const r = await soloLeer(leerPedido, destino).catch(siFallaLaAccion(SIN_CONEXION));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    // Le acaban de dar fecha, o alguien más ya lo pidió.
    if (r.valor.motivoNoCambia) return setError(TEXTO_NO_CAMBIA[r.valor.motivoNoCambia]);
    setPedido(r.valor);
    setPanel(true);
  }

  if ((estado === "no_requiere" && !falta) || (falta && !puede)) return null;
  return (
    <div className="mto-cola" data-material-cola={estado}>
      {falta && puede ? (
        <>
          <Boton
            variante={estado === "no_requiere" ? "gris" : "tintado"}
            tamano="compacto"
            disabled={ocupado}
            onClick={() => void pedir()}
            data-ms-pedir-material=""
          >
            Elegir material
          </Boton>
          {estado === "sin_contestar" && "estanciaId" in destino ? (
            <Boton
              variante="gris"
              tamano="compacto"
              disabled={ocupado || no.ocupado}
              onClick={() => {
                setError(null);
                no.noRequerir();
              }}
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
      {no.tarjeta}
      {(error ?? no.error) ? (
        <span className="mto-error" role="alert">
          {error ?? no.error}
        </span>
      ) : null}
      {pedido ? (
        <PanelConVale
          {...quien}
          destino={destino}
          pedido={pedido}
          abierto={panel}
          alCerrar={() => setPanel(false)}
          alPedir={alDia}
          releePantalla={false}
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
            soloLectura={puede === "urgencia" ? soloSeVe : !puede}
            alCambiar={alCambiar}
          />
        ) : null}
      </Modal>
    </div>
  );
}
