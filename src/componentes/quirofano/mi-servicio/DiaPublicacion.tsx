"use client";

import { useContext, useState, type ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { fechaLarga } from "@/lib/dominio/quirofano/dia";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import {
  porReimprimir,
  textoCambio,
  type PublicacionDia,
} from "@/lib/dominio/quirofano/publicacion";
import { ContextoMs } from "./contexto";
import "./datos-ficha.css";

const ruta = (q: Record<string, string>) =>
  `/api/quirofano/pdf?${new URLSearchParams(q).toString()}`;

const clave = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "";

/**
 * Los botones de imprimir no se tocan mientras algo se está guardando: el papel saldría con la cirugía
 * en el lugar de antes.
 */
export function ImprimirSinPendientes({ children }: { children: ReactNode }) {
  const guardando = !!useContext(ContextoMs)?.guardando;
  return (
    <fieldset
      className="contents"
      disabled={guardando}
      data-ms-imprimir-espera={guardando ? "" : undefined}
    >
      {children}
    </fieldset>
  );
}

/** «Hoja del día» (carta horizontal) con su vista previa e «Imprimir». */
export function HojaDelDiaMs({ fecha, disparador }: { fecha: string; disparador: ReactNode }) {
  const [c] = useState(clave);
  return (
    <ImprimirSinPendientes>
      <HojaImprimirPDF
        ruta={ruta({ tipo: "hoja_dia", fecha, ...(c ? { clave: c } : {}) })}
        titulo="Hoja del día"
        descripcion={`Carta horizontal · ${fechaLarga(fecha)}. Por sala y turno: hora, paciente, NSS, cama u origen, diagnóstico, cirugía, cirujano, material, sangre y avisos.`}
        orientacion="horizontal"
        sujeto="La hoja del día"
        tituloVista="Vista previa de la hoja del día"
        archivo={`hoja-del-dia-${fecha}.pdf`}
        errorGenerico="No se pudo generar la hoja del día. Vuelve a intentarlo."
        disparador={disparador}
        datosBoton={{ "data-imprimir-hoja-dia": "" }}
      />
    </ImprimirSinPendientes>
  );
}

/** «Hojas quirúrgicas» del día (o la de una programación: «Imprimir hoja» de la ficha). */
export function HojasQuirurgicasMs({
  fecha,
  programacion,
  disparador,
}: {
  fecha: string;
  programacion?: string;
  disparador: ReactNode;
}) {
  const [c] = useState(clave);
  return (
    <ImprimirSinPendientes>
      <HojaImprimirPDF
        ruta={ruta({
          tipo: "hoja_quirurgica",
          fecha,
          ...(programacion ? { programaciones: programacion } : {}),
          ...(c && !programacion ? { clave: c } : {}),
        })}
        titulo={programacion ? "Hoja quirúrgica" : "Hojas quirúrgicas"}
        descripcion={
          programacion
            ? "Carta vertical, con su QR para registrar cómo terminó y el código de barras de su folio."
            : `Una por cirugía · carta vertical · ${fechaLarga(fecha)}. Cada una con su QR y el código de barras de su folio.`
        }
        orientacion="vertical"
        sujeto={programacion ? "La hoja" : "Las hojas"}
        tituloVista="Vista previa de las hojas quirúrgicas"
        archivo={`hojas-quirurgicas-${fecha}.pdf`}
        errorGenerico="No se pudieron generar las hojas quirúrgicas. Vuelve a intentarlo."
        disparador={disparador}
        datosBoton={{ "data-imprimir-hojas-quirurgicas": "" }}
      />
    </ImprimirSinPendientes>
  );
}

/** El estado del día: «Tentativa» o «Publicada · <cuándo>». */
export function EstadoDelDia({
  publicada,
  zona,
  pasado,
  version = 1,
}: {
  /** Versión publicada (desde la 2 se dice). */
  version?: number;
  publicada: string | null;
  zona: string;
  pasado: boolean;
}) {
  if (publicada)
    return (
      <span className="ms-tag" data-tono="verde" data-ms-estado-dia="publicada">
        <Icono nombre="cheque" tamano={11} grosor={2.6} />
        Publicada · {textoMarca(publicada, zona)}
        {version > 1 ? ` · versión ${version}` : ""}
      </span>
    );
  return (
    <span className="ms-tag" data-ms-estado-dia="tentativa">
      {pasado ? "Sin publicar" : "Tentativa"}
    </span>
  );
}

/**
 * Lo que cambió después de publicar el día (Q3A): qué, desde dónde y «Reimprimir su hoja»; y las que ya
 * no van. Nada si no hay cambios.
 */
export function CambiosDelDiaMs({
  fecha,
  publicacion,
  puede,
}: {
  fecha: string;
  publicacion: PublicacionDia | null;
  puede: boolean;
}) {
  if (!publicacion) return null;
  const cambios = porReimprimir(publicacion.cambios);
  const quitadas = publicacion.cambios.filter((c) => c.tipo === "quitada");
  if (!cambios.length && !quitadas.length) return null;
  return (
    <div className="msd-cambios" data-ms-cambios={fecha}>
      {cambios.map((c) => (
        <div key={c.programacionId} className="msd-aviso" data-cambio-publicado={c.programacionId}>
          <Icono nombre="lapiz" tamano={16} />
          <span>
            <b>
              {c.tipo === "nueva" ? "Se agregó después de publicar" : "Cambió después de publicar"}:{" "}
              {c.paciente}
            </b>
            {c.tipo === "nueva" ? null : ` · ${textoCambio(c)}`}
          </span>
          {puede ? (
            <HojasQuirurgicasMs
              fecha={fecha}
              programacion={c.programacionId}
              disparador={
                <button type="button" className="msd-boton" data-reimprimir={c.programacionId}>
                  <Icono nombre="imprimir" tamano={15} />
                  {c.tipo === "nueva" ? "Imprimir su hoja" : "Reimprimir su hoja"}
                </button>
              }
            />
          ) : null}
        </div>
      ))}
      {quitadas.length ? (
        <div className="msd-aviso" data-tono="gris" data-ms-quitadas="">
          <Icono nombre="info" tamano={16} />
          <span>
            <b>Ya no van:</b>{" "}
            {quitadas
              .map((c) => (c.motivo ? `${c.paciente} (${c.motivo})` : c.paciente))
              .join(" · ")}
            . Su hoja impresa ya no aplica.
          </span>
        </div>
      ) : null}
    </div>
  );
}
