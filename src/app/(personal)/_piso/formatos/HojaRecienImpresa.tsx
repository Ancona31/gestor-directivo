"use client";

import { Boton, clases, Modal } from "@/componentes/ui";
import {
  detalleSolicitud,
  impresionQueRegresa,
  type SolicitudPendiente,
} from "@/lib/dominio/censo";
import type { PendienteDeHoja } from "../CicloPendiente";

/** Lo que se hace con una impresión que no salió. `reabrir`: vuelve a abrir la impresión en ese toque. */
export type AlNoSalio = (p: PendienteDeHoja, reabrir: boolean) => void;

/** «No se imprimió» y «Dejar pendiente», del mismo peso. En el vale, `dejar` dice «Dejar sin imprimir». */
export function BotonesNoSalio({
  texto,
  alElegir,
  dejar = "Dejar pendiente",
  chicos = false,
  deshabilitado = false,
}: {
  /** El pendiente, para quien no ve la pantalla. */
  texto: string;
  alElegir: (reabrir: boolean) => void;
  dejar?: string;
  /** En el renglón: discretos, con su zona de toque completa. */
  chicos?: boolean;
  deshabilitado?: boolean;
}) {
  return (
    <span className="relative z-1 flex flex-wrap gap-2" data-no-salio="">
      {(
        [
          ["No se imprimió", true],
          [dejar, false],
        ] as const
      ).map(([etiqueta, reabrir]) => (
        <button
          key={etiqueta}
          type="button"
          disabled={deshabilitado}
          data-no-se-imprimio={reabrir ? "" : undefined}
          data-dejar-pendiente={reabrir ? undefined : ""}
          aria-label={`${etiqueta}: ${texto}`}
          onClick={() => alElegir(reabrir)}
          className={clases(
            "boton-resorte relative inline-flex items-center justify-center rounded-full bg-relleno font-semibold text-acento after:absolute after:content-[''] disabled:opacity-50",
            chicos
              ? "min-h-8 px-3 text-pie after:-inset-x-1 after:-inset-y-1.5"
              : "min-h-9 px-3.5 text-subencabezado after:-inset-1",
          )}
        >
          {etiqueta}
        </button>
      ))}
    </span>
  );
}

/**
 * «¿No salió la hoja?», al pie de donde se recaba: a quien la imprimió y al jefe, sin límite de tiempo
 * mientras nada haya cambiado (Ángel, 26 dic). Nada si no se puede regresar.
 */
export function NoSalioLaHoja({
  solicitud,
  texto,
  alElegir,
  deshabilitado,
}: {
  solicitud: SolicitudPendiente | null | undefined;
  texto: string;
  alElegir: (reabrir: boolean) => void;
  deshabilitado?: boolean;
}) {
  if (!impresionQueRegresa(solicitud)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-pregunta-no-salio="">
      <span className="text-pie text-texto-secundario">¿No salió la hoja?</span>
      <BotonesNoSalio texto={texto} alElegir={alElegir} chicos deshabilitado={deshabilitado} />
    </div>
  );
}

/**
 * Se tocó «recabar» algo que se acaba de imprimir (10 min): antes de darlo por recabado, ¿salió la hoja?
 * Sale desde la ficha, el pase, Resumen de piso y «Uno por uno»; en Pendientes, eso mismo va en su tarjeta.
 */
export function HojaRecienImpresa({
  abierta,
  alCerrar,
  alRecabar,
  alNoSalio,
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  alRecabar: (p: PendienteDeHoja) => void;
  alNoSalio: AlNoSalio;
}) {
  return (
    <Modal
      abierto={abierta !== null}
      alCerrar={alCerrar}
      titulo={abierta?.texto ?? ""}
      descripcion={
        abierta?.solicitud
          ? [
              abierta.paciente,
              `${detalleSolicitud(abierta.solicitud, abierta.tipo)}, hace un momento`,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      tamano="chico"
      acciones={
        abierta ? (
          <>
            <Boton onClick={() => alRecabar(abierta)} data-ya-lo-recabe="">
              Ya lo recabé
            </Boton>
            <Boton
              variante="gris"
              icono="imprimir"
              onClick={() => alNoSalio(abierta, true)}
              data-no-se-imprimio=""
            >
              No se imprimió
            </Boton>
            <Boton
              variante="gris"
              onClick={() => alNoSalio(abierta, false)}
              data-dejar-pendiente=""
            >
              Dejar pendiente
            </Boton>
          </>
        ) : undefined
      }
    >
      <p className="pb-1 text-subencabezado text-texto-secundario" data-hoja-recien-impresa="">
        Si la hoja no salió, «No se imprimió» abre la impresión otra vez con la misma hoja y su
        folio.
      </p>
    </Modal>
  );
}
