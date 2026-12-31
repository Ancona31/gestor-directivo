"use client";

/**
 * La VPO/VPA viva en espera (entrega 3): qué falta, quién tiene la pelota y desde cuándo. No se
 * palomea: se cierra sola cuando lo pedido se cumple y vuelve como «Solicitar revaloración».
 * Aquí solo: «Agregar algo que pidieron» y, discreto, «Todavía no está en condiciones».
 */
import { enOrden, useGuardarEnOrden } from "./cierres-en-orden";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Boton, Modal } from "@/componentes/ui";
import {
  detalleHilo,
  haceCuanto,
  siglasValoracion,
  textoVuelta,
  textoEsperaHilo,
  textoHilo,
  textoPelota,
  type NodoHilo,
} from "@/lib/dominio/censo";
import { agregarPedidoAccion } from "./acciones-ciclo";
import { guardarAccion } from "@/lib/navegacion/acciones";

export interface HiloAbierto {
  pendienteId: string;
  estanciaId: string;
  paciente?: string;
  hilo: NodoHilo;
}

export function HojaHilo({
  abierto,
  alCerrar,
  alAgregado,
}: {
  abierto: HiloAbierto | null;
  alCerrar: () => void;
  alAgregado: (h: HiloAbierto, mensaje: string) => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useGuardarEnOrden();
  const [de, setDe] = useState<string | null>(null);
  if ((abierto?.pendienteId ?? null) !== de) {
    setDe(abierto?.pendienteId ?? null);
    setError(null);
  }
  const h = abierto?.hilo ?? null;
  const enEspera = h?.fase === "espera";
  const yaEsperaPaciente = h?.espera.some((e) => e.tipo === "en_condiciones") ?? false;
  return (
    <Modal
      abierto={abierto !== null}
      alCerrar={alCerrar}
      titulo={h ? (textoHilo(h) ?? "Valoración") : ""}
      descripcion={
        abierto && h ? [abierto.paciente, textoPelota(h)].filter(Boolean).join(" · ") : undefined
      }
      tamano="chico"
      acciones={
        <>
          {abierto && enEspera ? (
            <Boton
              data-agregar-pedido=""
              icono="mas"
              onClick={() =>
                router.push(
                  `/censo/${abierto.estanciaId}/valoracion?pendiente=${abierto.pendienteId}&modo=agregar`,
                )
              }
            >
              Agregar algo que pidieron
            </Boton>
          ) : null}
          <Boton variante="gris" onClick={alCerrar}>
            Cerrar
          </Boton>
        </>
      }
    >
      {h ? (
        <div className="flex flex-col gap-3 pb-1" data-hoja-hilo={h.fase ?? ""}>
          {detalleHilo(h) ? (
            <p className="text-subencabezado text-texto-secundario">{detalleHilo(h)}</p>
          ) : null}
          {h.espera.length ? (
            <div className="flex flex-col gap-1">
              <p className="text-pie font-semibold text-texto-secundario">
                Falta para la {siglasValoracion(h.madreTipo)}
              </p>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-cuerpo text-texto">
                {h.espera.map((e) => (
                  <li key={e.pendienteId} data-espera={e.tipo}>
                    {textoEsperaHilo(e)}
                  </li>
                ))}
              </ul>
              <p className="text-pie text-texto-secundario">
                Cada uno es un pendiente propio. Cuando todos se cumplan, vuelve sola como
                «Solicitar revaloración», con la solicitud ya redactada.
              </p>
            </div>
          ) : null}
          {h.fase === "jefatura" ? (
            <p className="text-subencabezado text-texto-secundario">
              El valorador dijo que no es candidato a cirugía. Lo decide la jefatura.
            </p>
          ) : null}
          {h.fase === "no_se_pudo" ? (
            <p className="text-subencabezado text-texto-secundario">
              {h.decision?.aJefatura
                ? "Se le pasó a la jefatura: el jefe decide qué hacemos."
                : "Hay que decidir qué hacemos con lo que no se pudo."}
            </p>
          ) : null}
          {abierto && enEspera && !yaEsperaPaciente ? (
            <button
              type="button"
              data-todavia-no=""
              disabled={guardando}
              className="self-start text-subencabezado text-acento underline-offset-2 hover:underline disabled:opacity-45"
              onClick={() =>
                guardarAccion(
                  iniciar,
                  {
                    nombre: "Todavía no está en condiciones",
                    accion: enOrden(agregarPedidoAccion, { cierra: false }),
                    args: () => [abierto.pendienteId, [{ que: "esperar" }]],
                    repetible: false,
                  },
                  (r) => {
                    if (!r.ok) return setError(r.error);
                    alAgregado(abierto, "Todavía no está en condiciones · se espera que mejore");
                  },
                )
              }
            >
              Todavía no está en condiciones
            </button>
          ) : null}
          {h.vueltas.length ? (
            <div className="flex flex-col gap-1" data-vueltas="">
              <p className="text-pie font-semibold text-texto-secundario">Vueltas</p>
              <ul className="flex flex-col gap-1 text-subencabezado text-texto">
                {[...h.vueltas].reverse().map((v, i) => (
                  <li key={v.vueltaId ?? i}>
                    {textoVuelta(v)}
                    <span className="text-texto-secundario"> · {haceCuanto(v.en)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {error ? (
            <Aviso tono="error" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
