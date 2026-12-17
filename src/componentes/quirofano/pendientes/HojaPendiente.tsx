"use client";

import { Alerta, Boton, Hoja, Icono } from "@/componentes/ui";
import type { PendienteColegiada } from "@/lib/dominio/quirofano/colegiada/pendientes";
import { CuerpoPendiente, subtituloPendiente } from "./PiezasPendiente";

/**
 * El detalle de una pendiente al tocarla (inicio y cajón del tablero): todo lo que se anotó y, al
 * pie, «Programar en el tablero» (o «Elegir hueco» en el tablero), «Editar» y «Quitar» con su
 * confirmación. Sin acciones para quien solo consulta (el moderador).
 */
export function HojaPendiente({
  pendiente: p,
  principal,
  alEditar,
  alQuitar,
  alCerrar,
}: {
  pendiente: PendienteColegiada | null;
  principal?: { etiqueta: string; alElegir: () => void } | null;
  alEditar?: (() => void) | null;
  alQuitar?: (() => void) | null;
  alCerrar: () => void;
}) {
  const conAcciones = !!(principal || alEditar || alQuitar);
  return (
    <Hoja
      abierto={!!p}
      alCerrar={alCerrar}
      titulo={p?.paciente ?? ""}
      tituloLargo
      descripcion={p ? <span className="qp-det-sub">{subtituloPendiente(p)}</span> : null}
      tamano="mediano"
      acciones={
        p && conAcciones ? (
          <div className="qp-acciones" data-acciones-pendiente="">
            {principal ? (
              <Boton
                ancho="completo"
                disabled={p.solicitada}
                onClick={principal.alElegir}
                data-programar-en-tablero=""
              >
                <Icono nombre="columnas" tamano={18} />
                {principal.etiqueta}
              </Boton>
            ) : null}
            {alEditar || alQuitar ? (
              <div className="qp-acciones-2">
                {alEditar ? (
                  <Boton
                    variante="gris"
                    disabled={p.solicitada}
                    onClick={alEditar}
                    data-editar-pendiente=""
                  >
                    <Icono nombre="lapiz" tamano={17} />
                    Editar
                  </Boton>
                ) : null}
                {alQuitar ? (
                  <Boton
                    variante="peligro-tintado"
                    disabled={p.solicitada}
                    onClick={alQuitar}
                    data-quitar-pendiente=""
                  >
                    <Icono nombre="basura" tamano={17} />
                    Quitar
                  </Boton>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null
      }
    >
      {p ? (
        <div className="qx">
          {p.solicitada ? (
            <p className="qp-av" data-tono="info">
              <Icono nombre="reloj" tamano={16} />
              Se pidió agregarla después del cierre: espera la respuesta del moderador.
            </p>
          ) : null}
          <CuerpoPendiente p={p} />
        </div>
      ) : null}
    </Hoja>
  );
}

/** «¿Quitar de tus pendientes?» */
export function AlertaQuitarPendiente({
  pendiente,
  alCancelar,
  alQuitar,
}: {
  pendiente: PendienteColegiada | null;
  alCancelar: () => void;
  alQuitar: (p: PendienteColegiada) => void;
}) {
  return (
    <Alerta
      abierto={!!pendiente}
      alCerrar={alCancelar}
      titulo="¿Quitar de tus pendientes?"
      mensaje={
        pendiente
          ? `${pendiente.paciente} ya no se programará. Si fue un error, toca «Deshacer».`
          : undefined
      }
      acciones={[
        { etiqueta: "Cancelar", estilo: "cancelar", alElegir: alCancelar },
        {
          etiqueta: "Quitar",
          estilo: "destructiva",
          alElegir: () => {
            if (pendiente) alQuitar(pendiente);
          },
        },
      ]}
    />
  );
}
