"use client";

/**
 * Recabar una imagen (Ángel, 26 dic): la hoja de fotos de la tele de tórax, el electrocardiograma y el estudio de
 * gabinete. Un toque a la cámara o a la galería; la foto sigue el camino de siempre (`FotoDePendiente`) y al guardarla
 * queda hecho. La de la lesión y el control, con AP, lateral o cortes, es `HojaEstudioDeImagen`; las dos llevan abajo
 * las mismas salidas discretas.
 */
import { useEffect, useState } from "react";
import { Aviso, Boton, Hoja, Icono } from "@/componentes/ui";
import { clases } from "@/componentes/ui/clases";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { fotosGuardadasAccion } from "./acciones-adjuntos";
import type { PendienteDeHoja, QuitarDesdeHoja } from "./CicloPendiente";
import { NoSalioLaHoja, type AlNoSalio } from "./formatos/HojaRecienImpresa";
import type { OrigenFoto } from "./FotoDePendiente";
import { soloLeer } from "@/lib/navegacion/fila";

export interface SalidasDeLaHoja {
  p: PendienteDeHoja;
  /** «No aplica…» o «Anular…», si quien mira puede. */
  quitar?: QuitarDesdeHoja;
  alCerrarSinFoto: (p: PendienteDeHoja) => void;
  /** Con la foto que ya tenía guardada. */
  alCerrarConSuFoto: (p: PendienteDeHoja) => void;
  alReimprimir: (p: PendienteDeHoja) => void;
  alNoSalio: AlNoSalio;
}

/**
 * Cuántas fotos guardadas tiene ya (de otro aparato, o de un guardado al que se le cayó la red antes de cerrar). Null
 * mientras no se sabe; si no se pudo leer, 0: no detiene a nadie.
 */
export function useFotosQueYaTiene(pendienteId: string | null): number | null {
  const [leidas, setLeidas] = useState<{ de: string; n: number } | null>(null);
  useEffect(() => {
    if (!pendienteId) return;
    let vigente = true;
    void soloLeer(fotosGuardadasAccion, pendienteId)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vigente) setLeidas({ de: pendienteId, n: r?.ok ? r.valor : 0 });
      });
    return () => {
      vigente = false;
      setLeidas(null);
    };
  }, [pendienteId]);
  return leidas && leidas.de === pendienteId ? leidas.n : null;
}

/** «Ya tiene 1 foto guardada»: se cierra con ella, sin tomarla otra vez. */
export function YaTieneFoto({ cuantas }: { cuantas: number }) {
  return (
    <Aviso
      tono="info"
      titulo={cuantas === 1 ? "Ya tiene 1 foto guardada" : `Ya tiene ${cuantas} fotos guardadas`}
    >
      {cuantas === 1 ? "No hace falta tomarla otra vez." : "No hace falta tomarlas otra vez."}
    </Aviso>
  );
}

export function BotonConSuFoto({ cuantas, alElegir }: { cuantas: number; alElegir: () => void }) {
  return (
    <Boton ancho="completo" onClick={alElegir} data-con-su-foto="">
      {cuantas === 1 ? "Ya está, con su foto" : "Ya está, con sus fotos"}
    </Boton>
  );
}

/** «Ya está, sin foto», «Reimprimir» y «No aplica…»: a la mano, sin competir con la foto. */
export function SalidasDeLaFoto({
  p,
  fotos,
  quitar,
  alCerrarSinFoto,
  alReimprimir,
  alNoSalio,
  deshabilitado = false,
}: Omit<SalidasDeLaHoja, "alCerrarConSuFoto"> & {
  /** Las que ya tiene (`useFotosQueYaTiene`): con alguna no se ofrece «sin foto». */
  fotos: number | null;
  deshabilitado?: boolean;
}) {
  const comunes = { variante: "plano", disabled: deshabilitado } as const;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-1" data-salidas-foto="">
      {!p.exigeFoto && !fotos ? (
        <Boton
          {...comunes}
          disabled={deshabilitado || fotos === null}
          onClick={() => alCerrarSinFoto(p)}
          data-sin-foto=""
        >
          Ya está, sin foto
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
      <NoSalioLaHoja
        solicitud={p.solicitud}
        texto={p.texto}
        alElegir={(reabrir) => alNoSalio(p, reabrir)}
        deshabilitado={deshabilitado}
      />
    </div>
  );
}

export const PIDE_FOTO = "Se pidió con foto: no queda hecho sin ella.";

export function HojaFotoAlRecabar({
  abierta,
  nombre,
  alCerrar,
  alTomar,
  alCerrarConSuFoto,
  ...salidas
}: Omit<SalidasDeLaHoja, "p"> & {
  abierta: PendienteDeHoja | null;
  nombre: string;
  alCerrar: () => void;
  /** Abre la cámara o la galería (dentro del toque). */
  alTomar: (p: PendienteDeHoja, origen: OrigenFoto) => void;
}) {
  const fotos = useFotosQueYaTiene(abierta?.pendienteId ?? null);
  return (
    <Hoja
      abierto={abierta !== null}
      alCerrar={alCerrar}
      titulo={nombre}
      descripcion={abierta?.paciente}
      justa
      tamano="chico"
      acciones={
        abierta ? (
          <div className="flex w-full flex-col gap-1">
            {fotos ? (
              <BotonConSuFoto cuantas={fotos} alElegir={() => alCerrarConSuFoto(abierta)} />
            ) : null}
            <SalidasDeLaFoto p={abierta} fotos={fotos} {...salidas} />
          </div>
        ) : null
      }
    >
      {abierta ? (
        <div className="flex flex-col gap-2 pb-1" data-hoja-una-foto="">
          {fotos ? <YaTieneFoto cuantas={fotos} /> : null}
          <button
            type="button"
            data-tomar-foto=""
            onClick={() => alTomar(abierta, "camara")}
            className={clases(
              "flex flex-col items-center justify-center gap-1 rounded-[14px] border border-dashed border-borde bg-relleno-suave text-acento",
              fotos ? "min-h-20" : "min-h-40",
            )}
          >
            <Icono nombre="camara" tamano={26} />
            <span className="text-subencabezado font-semibold text-texto">
              {fotos ? "Tomar otra foto" : "Tomar foto"}
            </span>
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
            {abierta.exigeFoto && !fotos ? PIDE_FOTO : "Al guardar la foto queda hecho."}
          </p>
        </div>
      ) : null}
    </Hoja>
  );
}
