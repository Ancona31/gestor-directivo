"use client";

import { useState } from "react";
import { Boton, clases, Hoja, Icono, Lista } from "@/componentes/ui";
import { impresionQueRegresa } from "@/lib/dominio/censo";
import { usePiso } from "../../_piso/contexto";
import type { HojaQueSalio } from "../../_piso/formatos/useImpresiones";
import { useVista } from "./contexto-vista";

const BOTON =
  "boton-resorte relative inline-flex min-h-9 items-center rounded-full bg-relleno px-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']";

/**
 * Las que salieron juntas («Imprimir todas»), cuando el aviso ya se fue (Ángel, 26 dic): todas, una o las
 * elegidas. Solo cuentan las que siguen por recabar con esa misma impresión; sin dos, no sale: la que
 * quede se regresa en su renglón.
 */
export function ImpresasJuntas({ className }: { className?: string }) {
  const piso = usePiso();
  const v = useVista();
  const [eligiendo, setEligiendo] = useState(false);
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(new Set());
  const [quitada, setQuitada] = useState<string | null>(null);
  const siguen = piso.impresion.juntas.filter(
    (x) =>
      !piso.oculto(x.pendienteId) &&
      impresionQueRegresa(v.delCenso.get(x.pendienteId)?.x.solicitud)?.solicitudId ===
        x.solicitudId,
  );
  const cuales = piso.impresion.juntas[0]?.solicitudId ?? null;
  const marcadas = siguen.filter((x) => elegidas.has(x.solicitudId));
  const regresar = (l: readonly HojaQueSalio[], reabrir: boolean) => {
    setEligiendo(false);
    void piso.impresion.regresar(l, { reabrir });
  };
  const alternar = (id: string) =>
    setElegidas((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const aLaVista = siguen.length > 1 && quitada !== cuales;
  return (
    <>
      {aLaVista ? (
        <section
          aria-label="Impresas juntas"
          data-impresas-juntas={siguen.length}
          className={clases(
            "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-superficie px-4 py-2.5",
            className,
          )}
        >
          <p className="min-w-0 flex-1 text-subencabezado font-semibold whitespace-nowrap text-texto">
            {siguen.length} impresas juntas
          </p>
          {/* En el teléfono va junto al título: con los dos botones no cabe en un renglón. */}
          <button
            type="button"
            aria-label="Quitar: sí se imprimieron"
            onClick={() => setQuitada(cuales)}
            className="boton-resorte sm:order-last relative inline-flex size-9 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1 after:content-['']"
          >
            <Icono nombre="cruz" tamano={16} grosor={2.4} />
          </button>
          <span className="flex basis-full flex-wrap items-center gap-2 sm:basis-auto">
            <button
              type="button"
              className={BOTON}
              data-ninguna-se-imprimio=""
              onClick={() => regresar(siguen, true)}
            >
              Ninguna se imprimió
            </button>
            <button
              type="button"
              className={BOTON}
              data-elegir-cuales=""
              onClick={() => {
                setElegidas(new Set());
                setEligiendo(true);
              }}
            >
              Elegir cuáles
            </button>
          </span>
        </section>
      ) : null}
      <Hoja
        abierto={eligiendo && siguen.length > 0}
        alCerrar={() => setEligiendo(false)}
        titulo="¿Cuáles no se imprimieron?"
        descripcion="Se abre la impresión solo con esas."
        tamano="mediano"
        acciones={
          <>
            <Boton
              variante="plano"
              disabled={!marcadas.length}
              onClick={() => regresar(marcadas, false)}
              data-dejar-elegidas=""
            >
              {marcadas.length === 1 ? "Dejar pendiente" : "Dejar pendientes"}
            </Boton>
            <Boton
              icono="imprimir"
              ancho="movil"
              disabled={!marcadas.length}
              onClick={() => regresar(marcadas, true)}
              data-imprimir-elegidas=""
            >
              {marcadas.length ? `Imprimir otra vez (${marcadas.length})` : "Imprimir otra vez"}
            </Boton>
          </>
        }
      >
        <Lista>
          {siguen.map((x) => {
            const si = elegidas.has(x.solicitudId);
            return (
              <li key={x.solicitudId}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={si}
                  onClick={() => alternar(x.solicitudId)}
                  className="flex min-h-toque w-full items-center gap-3 px-4 py-2 text-left active:bg-relleno"
                >
                  <span
                    aria-hidden="true"
                    className={clases(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                      si
                        ? "border-acento bg-acento-solido text-sobre-acento"
                        : "border-borde-control",
                    )}
                  >
                    {si ? <Icono nombre="cheque" tamano={13} grosor={3} /> : null}
                  </span>
                  <span className="min-w-0 text-cuerpo wrap-anywhere text-texto">{x.nombre}</span>
                </button>
              </li>
            );
          })}
        </Lista>
      </Hoja>
    </>
  );
}
