"use client";

import { useEffect, useState } from "react";
import { FilaLista, Hoja, IndicadorActividad, Lista } from "@/componentes/ui";
import {
  esFormatoRetirado,
  FICHA_FORMATO,
  FORMATOS_DE_PISO,
  seEmite,
  folioImpreso,
  type Formato,
} from "@/lib/dominio/formatos";
import { hojasEmitidasAccion, type HojaEmitida } from "./acciones";
import type { PendientePorPedir } from "@/lib/dominio/formatos-pendiente";
import type { SolicitudAbierta } from "./HojaSolicitud";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

const NO_SE_LEYO = { ok: false as const, error: "No hubo conexión. Cierra y vuelve a abrir." };

export interface FormatosAbiertos {
  estanciaId: string;
  paciente: string;
}

const ICONO: Record<
  Formato,
  "matraz" | "documento" | "ambulancia" | "tijeras" | "sello" | "vendaje" | "corazon"
> = {
  estudios: "matraz",
  servicios: "documento",
  referencia: "ambulancia",
  hoja_quirurgica: "tijeras",
  consentimiento: "sello",
  material: "vendaje",
  transfusion: "corazon",
};

function cuando(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("es-MX", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * «Formatos» de la ficha: emitir cualquiera de los de Piso (si es de un pendiente por pedir, lo avanza) y reimprimir lo ya emitido
 * (mismo folio, leyenda «Reimpresión»). Hojas en papel que se entregan en mano.
 */
export function HojaFormatos({
  abierta,
  alCerrar,
  alElegir,
  porPedir,
}: {
  abierta: FormatosAbiertos | null;
  alCerrar: () => void;
  alElegir: (s: SolicitudAbierta) => void;
  /** Lo que el paciente tiene en «Falta pedir»: imprimir su hoja aquí también lo avanza (Ángel, 26 dic). */
  porPedir: readonly PendientePorPedir[];
}) {
  const cuantos = (f: Formato) => {
    const n = porPedir.filter((x) => x.formato === f).length;
    return n === 0
      ? "Sin pendiente por pedir"
      : n === 1
        ? "1 pendiente por pedir"
        : `${n} pendientes por pedir`;
  };
  const [emitidas, setEmitidas] = useState<HojaEmitida[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!abierta) return;
    let vigente = true;
    /* eslint-disable react-hooks/set-state-in-effect -- se vuelve a leer al abrir */
    setEmitidas(null);
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    void hojasEmitidasAccion(abierta.estanciaId)
      .catch(siFallaLaAccion(() => NO_SE_LEYO))
      .then((r) => {
        if (!vigente) return;
        // La hoja quirúrgica de Piso se retiró (Q3A): sus emitidas ya no se reimprimen aquí.
        if (r.ok) setEmitidas(r.valor.filter((h) => !esFormatoRetirado(h.formato)));
        else setError(r.error);
      });
    return () => {
      vigente = false;
    };
  }, [abierta]);

  return (
    <Hoja
      abierto={abierta !== null}
      alCerrar={alCerrar}
      titulo="Formatos"
      descripcion={abierta?.paciente}
      tamano="mediano"
    >
      {abierta ? (
        <div className="flex flex-col gap-6 pb-2" data-hoja-formatos="">
          <Lista
            titulo="Imprimir"
            pie="Hoja en papel: se imprime y se entrega en mano. Lo que Argus ya sabe sale solo."
          >
            {FORMATOS_DE_PISO.map((f) => (
              <FilaLista
                key={f}
                icono={ICONO[f]}
                colorIcono="azul"
                titulo={seEmite(f) ? FICHA_FORMATO[f].nombre : "Elegir material de osteosíntesis"}
                detalle={
                  seEmite(f)
                    ? `${FICHA_FORMATO[f].detalle} · ${cuantos(f)}`
                    : "Se guarda en el paciente; imprimir la solicitud es opcional"
                }
                chevron
                onClick={() =>
                  alElegir({
                    estanciaId: abierta.estanciaId,
                    formato: f,
                    paciente: abierta.paciente,
                  })
                }
              />
            ))}
          </Lista>
          <Lista titulo="Ya emitidas">
            {emitidas === null && !error ? (
              <li className="flex items-center gap-2 px-4 py-3 text-subencabezado text-texto-secundario">
                <IndicadorActividad /> Leyendo…
              </li>
            ) : error ? (
              <li className="px-4 py-3 text-subencabezado text-rojo-texto">{error}</li>
            ) : emitidas!.length === 0 ? (
              <li className="px-4 py-3 text-subencabezado text-texto-secundario">
                Aún no se ha impreso ninguna.
              </li>
            ) : (
              emitidas!.map((h) => (
                <FilaLista
                  key={h.id}
                  icono={ICONO[h.formato]}
                  colorIcono="gris"
                  titulo={`${FICHA_FORMATO[h.formato].nombre} · folio ${folioImpreso(h.folio)}`}
                  detalle={[
                    h.reemplazadaPor
                      ? `Ya no vale: salió otra con el folio ${folioImpreso(h.reemplazadaPor)}`
                      : null,
                    h.resumen,
                    `${cuando(h.emitidoEn)}${h.emitidoPor ? ` · ${h.emitidoPor}` : ""}`,
                    h.reimpresiones
                      ? `${h.reimpresiones} reimpresión${h.reimpresiones > 1 ? "es" : ""}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  valor={h.reemplazadaPor ? undefined : "Reimprimir"}
                  onClick={
                    h.reemplazadaPor
                      ? undefined
                      : () =>
                          alElegir({
                            estanciaId: abierta.estanciaId,
                            formato: h.formato,
                            paciente: abierta.paciente,
                            hojaId: h.id,
                            folio: h.folio,
                          })
                  }
                />
              ))
            )}
          </Lista>
        </div>
      ) : null}
    </Hoja>
  );
}
