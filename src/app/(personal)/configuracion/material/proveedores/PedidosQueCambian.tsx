"use client";

import { useState, type ReactNode } from "react";
import { Boton, Modal } from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/material/comun";
import { fechaCorta, plural } from "@/lib/material/contratos";
import { textoDeEstado, type PedidoQueCambia } from "@/lib/material/pedido";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

/**
 * «Qué pedidos cambian», ANTES de aplicar un contrato (1286): la base ensaya el cambio y dice qué
 * pedidos abiertos pasan a otro proveedor. Sin pedidos que cambien, se aplica sin preguntar nada. Si
 * la base rechaza el ensayo, se sigue: repite su error donde siempre se ve. Sin conexión, se avisa que
 * no se pudo revisar y se pregunta.
 */
export function useAntesDeAplicar(): {
  antesDeAplicar: (
    ensayo: () => Promise<Resultado<PedidoQueCambia[]>>,
    aplicar: () => void,
  ) => void;
  revisando: boolean;
  dialogo: ReactNode;
} {
  const [revisando, setRevisando] = useState(false);
  const [espera, setEspera] = useState<{
    /** null = no se pudo revisar. */
    pedidos: PedidoQueCambia[] | null;
    aplicar: () => void;
  } | null>(null);
  const [abierto, setAbierto] = useState(false);

  async function antesDeAplicar(
    ensayo: () => Promise<Resultado<PedidoQueCambia[]>>,
    aplicar: () => void,
  ) {
    setRevisando(true);
    const r = await ensayo().catch(siFallaLaAccion(() => null));
    setRevisando(false);
    if (r && (!r.ok || !r.valor.length)) return aplicar();
    setEspera({ pedidos: r?.ok ? r.valor : null, aplicar });
    setAbierto(true);
  }

  return {
    antesDeAplicar: (e, a) => void antesDeAplicar(e, a),
    revisando,
    dialogo: (
      <Modal
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo={
          espera?.pedidos
            ? plural(espera.pedidos.length, "pedido cambia", "pedidos cambian")
            : "No se pudieron revisar los pedidos"
        }
        descripcion={
          espera?.pedidos
            ? "Con este contrato, esto pasa a otro proveedor."
            : "Falló la conexión y no se sabe si alguno cambia de proveedor."
        }
        acciones={
          <>
            <Boton
              ancho="completo"
              onClick={() => {
                setAbierto(false);
                espera?.aplicar();
              }}
            >
              {espera?.pedidos ? "Aplicar" : "Aplicar sin revisar"}
            </Boton>
            <Boton ancho="completo" variante="gris" onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        {espera?.pedidos ? <ListaDePedidos pedidos={espera.pedidos} /> : null}
      </Modal>
    ),
  };
}

export function ListaDePedidos({ pedidos }: { pedidos: readonly PedidoQueCambia[] }) {
  return (
    <ul role="list" className="flex list-none flex-col pl-0" data-pedidos-que-cambian="">
      {pedidos.map((p) => (
        <li
          key={p.solicitudId}
          className="flex flex-col gap-0.5 border-t border-separador py-2.5 first:border-t-0"
        >
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            <b className="text-subencabezado text-texto [overflow-wrap:anywhere]">{p.paciente}</b>
            <span className="text-pie text-texto-secundario tabular-nums">
              {p.dia ? fechaCorta(p.dia) : "Sin fecha"}
            </span>
          </p>
          {p.piezas.map((k) => (
            <p key={k.clave} className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
              {k.nombre}: {k.de ?? "nadie"} → {k.a ?? "nadie"}
            </p>
          ))}
          {p.despues !== p.estado ? (
            <p className="text-pie font-semibold text-naranja-texto">
              Vuelve a «{textoDeEstado(p.despues)}»
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
