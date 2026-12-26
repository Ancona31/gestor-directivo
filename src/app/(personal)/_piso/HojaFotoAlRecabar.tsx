"use client";

/**
 * Recabar una imagen (Ángel, 26 dic): la hoja de fotos de la tele de tórax, el electrocardiograma y el estudio de
 * gabinete. Un toque a la cámara o a la galería; la foto sigue el camino de siempre (`FotoDePendiente`) y al guardarla
 * queda hecho. La de la lesión y el control, con AP, lateral o cortes, es `HojaEstudioDeImagen`; las dos llevan abajo
 * las mismas salidas discretas.
 */
import { useEffect, useState } from "react";
import { Boton, Hoja, Icono } from "@/componentes/ui";
import { fallaDeAccion } from "@/lib/navegacion/acciones";
import { fotosGuardadasAccion } from "./acciones-adjuntos";
import type { PendienteDeHoja, QuitarDesdeHoja } from "./CicloPendiente";
import type { OrigenFoto } from "./FotoDePendiente";

export interface SalidasDeLaHoja {
  p: PendienteDeHoja;
  /** «No aplica…» o «Anular…», si quien mira puede. */
  quitar?: QuitarDesdeHoja;
  alCerrarSinFoto: (p: PendienteDeHoja) => void;
  alReimprimir: (p: PendienteDeHoja) => void;
}

/** «Ya está, sin foto», «Reimprimir» y «No aplica…»: a la mano, sin competir con la foto. */
export function SalidasDeLaFoto({
  p,
  quitar,
  alCerrarSinFoto,
  alReimprimir,
  deshabilitado = false,
}: SalidasDeLaHoja & { deshabilitado?: boolean }) {
  // Lo pedido «Con foto» no se cierra sin ella; si ya la tenía (de otro aparato), sí.
  const [yaTiene, setYaTiene] = useState(false);
  const { pendienteId, exigeFoto } = p;
  useEffect(() => {
    if (!exigeFoto) return;
    let vigente = true;
    void fotosGuardadasAccion(pendienteId)
      .catch(fallaDeAccion)
      .then((r) => {
        if (vigente) setYaTiene(Boolean(r?.ok && r.valor > 0));
      });
    return () => {
      vigente = false;
    };
  }, [pendienteId, exigeFoto]);
  const comunes = { variante: "plano", disabled: deshabilitado } as const;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-1" data-salidas-foto="">
      {!exigeFoto || yaTiene ? (
        <Boton {...comunes} onClick={() => alCerrarSinFoto(p)} data-sin-foto="">
          {yaTiene ? "Ya está, con su foto" : "Ya está, sin foto"}
        </Boton>
      ) : null}
      {quitar ? (
        <Boton {...comunes} onClick={() => quitar.alElegir(p)} data-quitar-desde-hoja="">
          {quitar.etiqueta}
        </Boton>
      ) : null}
      {p.solicitud?.modo === "impresa" && p.solicitud.formatoEmitidoId ? (
        <Boton {...comunes} onClick={() => alReimprimir(p)}>
          Reimprimir solicitud
        </Boton>
      ) : null}
    </div>
  );
}

export const PIDE_FOTO = "Se pidió con foto: no queda hecho sin ella.";

export function HojaFotoAlRecabar({
  abierta,
  nombre,
  alCerrar,
  alTomar,
  ...salidas
}: Omit<SalidasDeLaHoja, "p"> & {
  abierta: PendienteDeHoja | null;
  nombre: string;
  alCerrar: () => void;
  /** Abre la cámara o la galería (dentro del toque). */
  alTomar: (p: PendienteDeHoja, origen: OrigenFoto) => void;
}) {
  return (
    <Hoja
      abierto={abierta !== null}
      alCerrar={alCerrar}
      titulo={nombre}
      descripcion={abierta?.paciente}
      justa
      tamano="chico"
      acciones={
        abierta ? <SalidasDeLaFoto key={abierta.pendienteId} p={abierta} {...salidas} /> : null
      }
    >
      {abierta ? (
        <div className="flex flex-col gap-2 pb-1" data-hoja-una-foto="">
          <button
            type="button"
            data-tomar-foto=""
            onClick={() => alTomar(abierta, "camara")}
            className="flex min-h-40 flex-col items-center justify-center gap-1 rounded-[14px] border border-dashed border-borde bg-relleno-suave text-acento"
          >
            <Icono nombre="camara" tamano={26} />
            <span className="text-subencabezado font-semibold text-texto">Tomar foto</span>
          </button>
          <button
            type="button"
            data-elegir-galeria=""
            onClick={() => alTomar(abierta, "galeria")}
            className="inline-flex min-h-11 items-center gap-1.5 self-start text-subencabezado text-acento"
          >
            <Icono nombre="cuadricula" tamano={16} /> Subir de la galería
          </button>
          <p className="text-pie text-texto-secundario">
            {abierta.exigeFoto ? PIDE_FOTO : "Al guardar la foto queda hecho."}
          </p>
        </div>
      ) : null}
    </Hoja>
  );
}
