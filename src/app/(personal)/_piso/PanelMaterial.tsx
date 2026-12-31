"use client";

import { useEffect, useState } from "react";
import { Boton, Esqueleto, Modal } from "@/componentes/ui";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import { TEXTO_NO_CAMBIA, YA_SE_OPERO, type PedidoMaterial } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerPedido } from "../_material/acciones";
import { PanelConVale } from "../_material/PanelConVale";
import { soloLeer } from "@/lib/navegacion/fila";

/** De quién es el material que se va a elegir o a cambiar. */
export interface MaterialDePaciente {
  estanciaId: string;
  paciente: string;
  /** Diagnóstico en texto: de él salen los sistemas sugeridos. */
  diagnostico?: string;
  /** Lo que se escribió en sus pendientes de material abiertos. */
  escrito?: string | null;
}

/** Si tarda más que esto en leerse el pedido, se ve la hoja con su esqueleto. */
const ESPERA_MS = 250;

/**
 * El panel de material de un paciente, abierto directo desde su pendiente, desde «Formatos» o desde
 * lo ya hecho. Vive en `ProveedorPiso`, no en el renglón: al guardar, la base cierra el pendiente y la
 * lista se vuelve a leer, y lo que sigue (imprimir la solicitud, opcional) no puede irse con él. Al
 * cerrarse queda montado por lo mismo; al abrir otro, quien lo usa cambia su `key`.
 */
export function PanelMaterial({
  de,
  alGuardar,
  alImprimir,
}: {
  de: MaterialDePaciente;
  /** Ya quedó guardado (o cambiado) en el paciente; el pendiente lo cierra la base. */
  alGuardar: () => void;
  /** Se imprimió su solicitud o se quitó esa impresión: las listas lo dicen. */
  alImprimir: () => void;
}) {
  const [pedido, setPedido] = useState<PedidoMaterial | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(true);
  const [tarda, setTarda] = useState(false);
  const [vez, setVez] = useState(0);
  const { estanciaId } = de;

  useEffect(() => {
    let vivo = true;
    const espera = window.setTimeout(() => setTarda(true), ESPERA_MS);
    void soloLeer(leerPedido, { estanciaId })
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (!vivo) return;
        window.clearTimeout(espera);
        if (r.ok) setPedido(r.valor);
        else setError(r.error);
      });
    return () => {
      vivo = false;
      window.clearTimeout(espera);
    };
  }, [estanciaId, vez]);

  const cerrar = () => setAbierto(false);

  if (!pedido || !pedido.puedeCambiar)
    return (
      <Modal
        abierto={abierto && (tarda || error !== null || pedido !== null)}
        alCerrar={cerrar}
        titulo="Material de osteosíntesis"
        descripcion={de.paciente}
        tamano="grande"
        acciones={
          error ? (
            <Boton
              onClick={() => {
                setError(null);
                setVez((n) => n + 1);
              }}
            >
              Reintentar
            </Boton>
          ) : undefined
        }
      >
        <div className="pb-3" data-material-del-paciente="">
          {error ? (
            <p role="alert" className="text-subencabezado text-rojo-texto">
              {error}
            </p>
          ) : pedido ? (
            <p role="status" className="text-subencabezado text-texto-secundario">
              {pedido.operada ? YA_SE_OPERO : TEXTO_NO_CAMBIA[pedido.motivoNoCambia ?? "cerrado"]}
            </p>
          ) : (
            <Esqueleto forma="bloque" className="h-40 w-full" />
          )}
        </div>
      </Modal>
    );

  return (
    <PanelConVale
      destino={{ estanciaId }}
      pedido={conLoEscrito(pedido, de.escrito)}
      paciente={de.paciente}
      diagnostico={de.diagnostico}
      abierto={abierto}
      alCerrar={cerrar}
      alPedir={alGuardar}
      alImprimir={alImprimir}
    />
  );
}

/**
 * Lo escrito en un pendiente todavía abierto, donde el panel ya sabe decirlo («Se había pedido
 * escrito: …»). Solo se enseña: no entra como pieza.
 */
function conLoEscrito(p: PedidoMaterial, escrito: string | null | undefined): PedidoMaterial {
  return escrito && !p.enTexto && !p.opciones.length ? { ...p, enTexto: true, nombre: escrito } : p;
}
