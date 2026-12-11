"use client";

import { useEffect, useRef, useState } from "react";
import { Boton, Hoja } from "@/componentes/ui";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import {
  ETIQUETA_OPCION,
  NOMBRE_OPCION,
  borradorDePedido,
  cargaPedido,
  detalleRenglon,
  faltasPedido,
  pedidoVacio,
  textoEstadoPedido,
  type CargaPedido,
  type EstadoOpcion,
  type PedidoBorrador,
  type PedidoGuardado,
} from "@/lib/dominio/quirofano/material";
import { PanelMaterial, type FuentesMaterial } from "./PanelMaterial";
import { PildoraMaterial, Resultado } from "./Piezas";

export type RespuestaMaterial = { ok: true } | { ok: false; mensaje: string; conflicto?: boolean };

export interface AccionesPedidoMaterial {
  cargar: () => Promise<
    { ok: true; pedido: PedidoGuardado | null } | { ok: false; mensaje: string }
  >;
  guardar: (c: CargaPedido, version: number | null, clave: string) => Promise<RespuestaMaterial>;
  /** Solo jefatura: confirmar a mano, sin existencia o regresar una opción. */
  marcarOpcion?: (
    opcionId: string,
    estado: EstadoOpcion,
    version: number,
  ) => Promise<RespuestaMaterial>;
}

export interface PropsHojaPedidoMaterial {
  abierto: boolean;
  alCerrar: () => void;
  /** El paciente («Pedido de material · Juan Pérez»). */
  paciente: string;
  cie9?: string | null;
  fuentes: FuentesMaterial;
  acciones: AccionesPedidoMaterial;
  /** Tras guardar o marcar (para refrescar el tablero y avisar). */
  alListo?: (texto: string) => void;
}

const TONO_OPCION: Record<EstadoOpcion, string> = {
  pendiente: "naranja",
  confirmada: "verde",
  sin_existencia: "rojo",
};

/**
 * El pedido de material de una cirugía o de un paciente de Piso, en una hoja (Q5A). Si ya hay
 * pedido, primero se ve (estado, opciones y, para la jefatura, de quién es cada parte y «Confirmar a
 * mano»); «Cambiar el pedido» abre el panel. Si no hay, abre el panel directo: tocar un sistema y
 * «Pedir material».
 */
export function HojaPedidoMaterial({
  abierto,
  alCerrar,
  paciente,
  cie9,
  fuentes,
  acciones,
  alListo,
}: PropsHojaPedidoMaterial) {
  const [estado, setEstado] = useState<
    | { fase: "cargando" }
    | { fase: "error"; mensaje: string }
    | { fase: "listo"; pedido: PedidoGuardado | null; editando: boolean }
  >({ fase: "cargando" });
  const [borrador, setBorrador] = useState<PedidoBorrador>(pedidoVacio);
  const [intentado, setIntentado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clave = useRef("");
  const accionesRef = useRef(acciones);
  useEffect(() => {
    accionesRef.current = acciones;
  }, [acciones]);

  const recargar = () => {
    let vigente = true;
    accionesRef.current
      .cargar()
      .then((r) => {
        if (!vigente) return;
        if (!r.ok) setEstado({ fase: "error", mensaje: r.mensaje });
        else {
          const ver = !!r.pedido && !r.pedido.legado;
          setEstado({ fase: "listo", pedido: r.pedido, editando: !ver });
          setBorrador(borradorDePedido(r.pedido));
        }
      })
      .catch(
        () => vigente && setEstado({ fase: "error", mensaje: "No se pudo. Vuelve a intentarlo." }),
      );
    return () => {
      vigente = false;
    };
  };
  useEffect(() => {
    if (!abierto) return;
    clave.current = "";
    return recargar();
  }, [abierto]);

  const pedido = estado.fase === "listo" ? estado.pedido : null;
  const editando = estado.fase === "listo" && estado.editando;

  async function guardar() {
    if (guardando) return;
    setIntentado(true);
    const f = faltasPedido(borrador);
    if (f.length) {
      setError(f[0]);
      return;
    }
    if (!clave.current) clave.current = crypto.randomUUID();
    setGuardando(true);
    setError(null);
    const r = await acciones
      .guardar(cargaPedido(borrador), pedido?.version ?? null, clave.current)
      .catch(() => ({ ok: false as const, mensaje: "No se pudo. Vuelve a intentarlo." }));
    setGuardando(false);
    if (!r.ok) {
      setError(r.mensaje);
      clave.current = "";
      return;
    }
    alListo?.(pedido ? "Pedido cambiado: queda «Solicitado»" : "Material solicitado");
    alCerrar();
  }

  async function marcar(opcionId: string, e: EstadoOpcion) {
    if (!acciones.marcarOpcion || !pedido || guardando) return;
    setGuardando(true);
    setError(null);
    const r = await acciones
      .marcarOpcion(opcionId, e, pedido.version)
      .catch(() => ({ ok: false as const, mensaje: "No se pudo. Vuelve a intentarlo." }));
    setGuardando(false);
    if (!r.ok) {
      setError(r.mensaje);
      return;
    }
    alListo?.(e === "confirmada" ? "Opción confirmada a mano" : "Opción sin existencia");
    recargar();
  }

  const titulo = editando
    ? pedido && !pedido.legado
      ? "Cambiar el pedido"
      : "Pedir material"
    : "Material";
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={paciente}
      tamano="grande"
      cerrarConGesto={!editando}
      accionIzquierda={
        editando && pedido && !pedido.legado ? (
          <button
            type="button"
            className="min-h-toque px-1 text-cuerpo text-acento"
            onClick={() => {
              setEstado({ fase: "listo", pedido, editando: false });
              setBorrador(borradorDePedido(pedido));
              setIntentado(false);
              setError(null);
            }}
          >
            Cancelar
          </button>
        ) : undefined
      }
      acciones={
        estado.fase !== "listo" ? undefined : editando ? (
          <Boton
            variante="primario"
            onClick={() => void guardar()}
            cargando={guardando}
            data-guardar-material=""
          >
            {pedido && !pedido.legado ? "Guardar cambios" : "Pedir material"}
          </Boton>
        ) : (
          <Boton
            variante="gris"
            onClick={() => {
              setEstado({ fase: "listo", pedido, editando: true });
              setIntentado(false);
            }}
            data-cambiar-pedido=""
          >
            Cambiar el pedido
          </Boton>
        )
      }
    >
      <div className="qx flex flex-col gap-3 pb-2" data-hoja-material="">
        {estado.fase === "cargando" ? (
          <p className="px-2 text-pie text-texto-secundario">Cargando…</p>
        ) : estado.fase === "error" ? (
          <Resultado tono="mal" titulo={estado.mensaje} />
        ) : editando ? (
          <>
            {pedido?.legado ? (
              <Resultado tono="gris" titulo={`Pedido anterior: ${pedido.nombre}`}>
                Se pidió con texto libre. Elige el sistema para que lo vea el proveedor.
              </Resultado>
            ) : pedido ? (
              <Resultado tono="aviso" titulo="Al guardar vuelve a «Solicitado»">
                El proveedor confirma otra vez.
              </Resultado>
            ) : null}
            <PanelMaterial
              valor={borrador}
              alCambiar={(b) => {
                setBorrador(b);
                setError(null);
              }}
              fuentes={fuentes}
              cie9={cie9}
              intentado={intentado}
            />
          </>
        ) : pedido ? (
          <VistaPedido
            pedido={pedido}
            jefatura={!!acciones.marcarOpcion}
            ocupado={guardando}
            alMarcar={marcar}
          />
        ) : null}
        {error ? (
          <p className="px-2 text-pie text-rojo-texto" role="alert" data-error-material="">
            {error}
          </p>
        ) : null}
      </div>
    </Hoja>
  );
}

/** El pedido guardado, en una lista corta: estado, opciones y, para la jefatura, sus proveedores. */
export function VistaPedido({
  pedido,
  jefatura,
  ocupado,
  alMarcar,
}: {
  pedido: PedidoGuardado;
  jefatura: boolean;
  ocupado?: boolean;
  alMarcar?: (opcionId: string, e: EstadoOpcion) => void;
}) {
  return (
    <div className="flex flex-col gap-3" data-vista-pedido="">
      <div className="flex flex-wrap items-center gap-2 px-2">
        <PildoraMaterial material={{ nombre: pedido.nombre, estado: pedido.estado }} />
        <span className="text-subencabezado font-semibold text-texto" data-estado-pedido="">
          {textoEstadoPedido(pedido)}
        </span>
      </div>
      {pedido.solicitadaPor ? (
        <p className="-mt-2 px-2 text-pie text-texto-secundario">
          Lo pidió {pedido.solicitadaPor}
          {pedido.solicitadaEn ? ` · ${fechaDiaMes(pedido.solicitadaEn.slice(0, 10))}` : ""}
        </p>
      ) : null}
      {pedido.opciones.map((o) => (
        <section key={o.id} className="flex flex-col gap-1.5" data-opcion-guardada={o.orden}>
          <div className="flex flex-wrap items-center gap-2 px-2">
            <h3 className="min-w-0 flex-1 text-pie font-semibold text-texto-secundario">
              {NOMBRE_OPCION[o.orden - 1]} · <span className="text-texto">{o.nombre}</span>
            </h3>
            <span className="qx-pl" data-tono={TONO_OPCION[o.estado]}>
              {ETIQUETA_OPCION[o.estado]}
            </span>
          </div>
          <div className="qx-grp">
            {o.renglones.map((r) => (
              <div key={r.tipo === "pieza" ? r.clave : r.juegoId} className="qx-set" data-fila="">
                <span className="qx-k">
                  {r.nombre}
                  {r.tipo === "pieza" ? <small className="tabular-nums">{r.clave}</small> : null}
                </span>
                <span className="qx-v">{detalleRenglon(r)}</span>
              </div>
            ))}
            {jefatura && o.proveedores ? (
              <div className="qx-set" data-proveedores="">
                <span className="qx-k">
                  Proveedor
                  <small>
                    {[
                      ...o.proveedores.map(
                        (p) => `${p.empresa}: ${ETIQUETA_OPCION[p.estado].toLowerCase()}`,
                      ),
                      ...(o.sinProveedor ? ["sin proveedor: confírmalo tú"] : []),
                    ].join(" · ") || "Sin proveedor: confírmalo tú"}
                  </small>
                </span>
                {alMarcar ? (
                  <span className="qx-v">
                    {o.estado !== "confirmada" ? (
                      <Boton
                        variante="tintado"
                        tamano="compacto"
                        disabled={ocupado}
                        onClick={() => alMarcar(o.id, "confirmada")}
                        data-confirmar-opcion={o.orden}
                      >
                        Confirmar a mano
                      </Boton>
                    ) : null}
                    {o.estado !== "sin_existencia" ? (
                      <Boton
                        variante="gris"
                        tamano="compacto"
                        disabled={ocupado}
                        onClick={() => alMarcar(o.id, "sin_existencia")}
                      >
                        Sin existencia
                      </Boton>
                    ) : null}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      ))}
      {pedido.observaciones ? (
        <div className="qx-grp">
          <div className="qx-set">
            <span className="qx-k">
              Observaciones
              <small className="[overflow-wrap:anywhere]">{pedido.observaciones}</small>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
