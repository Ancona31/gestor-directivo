"use client";

import { useState, type ReactNode } from "react";
import { ElegirFotoOPdf } from "@/componentes/fotos/ElegirFotoOPdf";
import { Hoja, Icono } from "@/componentes/ui";
import { fechaDiaMes, sumarDias } from "@/lib/dominio/quirofano/dia";
import { puntoConFecha } from "@/lib/dominio/quirofano/solicitud-externa";
import { NOMBRE_PUNTO, type PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";

/**
 * Un estudio del protocolo en el teléfono (maqueta de celular, 23-dic): su fecha de un toque (Hoy,
 * Ayer u otra) y un solo botón para adjuntar. Poner la fecha es palomearlo; tocarla otra vez la quita.
 */
export function PuntoTelefono({
  punto,
  valor,
  hoy,
  desde = "2000-01-01",
  estado,
  problema,
  invalido,
  cabenArchivos,
  elegidos,
  alCambiar,
  alAgregarArchivos,
}: {
  punto: PuntoProtocolo;
  valor: { ok: boolean; fecha: string };
  hoy: string;
  /** La fecha más vieja que se admite. */
  desde?: string;
  /** «Vigencia: 3 meses…», «Del 3 de diciembre · vigente hasta…» o por qué no vale. */
  estado: ReactNode;
  problema: boolean;
  invalido: boolean;
  cabenArchivos: boolean;
  elegidos: ReactNode;
  alCambiar: (v: { ok: boolean; fecha: string }) => void;
  alAgregarArchivos: (fs: File[]) => void;
}) {
  const [adjuntar, setAdjuntar] = useState(false);
  const nombre = `${NOMBRE_PUNTO[punto]}${punto === "laboratorios" ? "" : " (apto)"}`;
  const poner = (fecha: string) => alCambiar(puntoConFecha(valor.fecha === fecha ? "" : fecha));
  const ayer = sumarDias(hoy, -1);
  const otra = Boolean(valor.fecha) && valor.fecha !== hoy && valor.fecha !== ayer;
  return (
    <li
      className="flex flex-col gap-2 border-b border-separador px-4 py-3 last:border-b-0"
      data-punto={punto}
      data-falta={invalido || problema ? "" : undefined}
    >
      <span className="flex flex-col">
        <span className="text-cuerpo font-semibold text-texto">{nombre}</span>
        <span className="text-pie text-texto-secundario">{estado}</span>
      </span>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={nombre}>
        <button
          type="button"
          className="qf-chip"
          aria-pressed={valor.fecha === hoy}
          onClick={() => poner(hoy)}
        >
          Hoy
        </button>
        <button
          type="button"
          className="qf-chip"
          aria-pressed={valor.fecha === ayer}
          onClick={() => poner(ayer)}
        >
          Ayer
        </button>
        <label className="qf-chip" data-elegida={otra ? "" : undefined}>
          <span aria-hidden="true">{otra ? fechaDiaMes(valor.fecha) : "Otra fecha"}</span>
          <input
            type="date"
            value={valor.fecha}
            max={hoy}
            min={desde}
            aria-label={`Fecha de ${NOMBRE_PUNTO[punto].toLowerCase()}`}
            aria-invalid={(invalido && !valor.fecha) || problema || undefined}
            // Con ratón, tocar el texto de un campo de fecha no abre el calendario: se pide.
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.();
              } catch {
                /* El navegador ya lo abrió o no lo permite: se escribe. */
              }
            }}
            onChange={(e) => alCambiar(puntoConFecha(e.target.value))}
            data-fecha={punto}
          />
        </label>
        {cabenArchivos ? (
          <button
            type="button"
            className="qf-chip qf-adjuntar"
            aria-label={`Adjuntar ${NOMBRE_PUNTO[punto].toLowerCase()}`}
            onClick={() => setAdjuntar(true)}
            data-adjuntar={punto}
          >
            <Icono nombre="clip" tamano={18} />
          </button>
        ) : null}
      </div>
      {elegidos ? <div className="flex flex-wrap items-center gap-2">{elegidos}</div> : null}
      <Hoja
        abierto={adjuntar}
        alCerrar={() => setAdjuntar(false)}
        titulo="Adjuntar"
        descripcion={NOMBRE_PUNTO[punto]}
        tamano="chico"
        detentes={["media"]}
      >
        <ElegirFotoOPdf
          etiqueta={`Subir ${NOMBRE_PUNTO[punto].toLowerCase()}`}
          className="qf-elegir"
          data-subir={punto}
          alElegir={(fs) => {
            setAdjuntar(false);
            alAgregarArchivos(fs);
          }}
        />
      </Hoja>
    </li>
  );
}
