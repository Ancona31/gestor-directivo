"use client";

import type { CSSProperties } from "react";
import { Icono } from "@/componentes/ui";
import { BurbujaAlergias } from "../alergias/BurbujaAlergias";
import { PalabrasEnteras } from "../PalabrasEnteras";
import { altoDeMinutos } from "./logica";
import type { TarjetaCal } from "./tipos";
import "./telefono.css";

/**
 * Una cirugía en el teléfono: hora, siglas (en la colegiada), nombre y edad, diagnóstico y cirugía
 * completos. En el calendario su alto sale de su duración; en la lista del Mes (`suelta`), de su texto.
 */
export function Tarjeta({ t, suelta = false }: { t: TarjetaCal; suelta?: boolean }) {
  const estilo = {
    "--qt-c": t.color,
    ...(suelta || !t.minutos ? {} : { flexGrow: t.minutos, minHeight: altoDeMinutos(t.minutos) }),
  } as CSSProperties;
  const dentro = (
    <>
      <span className="qt-tar-h">
        {t.siglas ? <b className="qt-tar-s">{t.siglas}</b> : null}
        <span className="tabular-nums">
          {t.hora}
          {t.siglas ? null : <BurbujaAlergias alergias={t.alergias} lugar="hora" />}
        </span>
        {t.etiquetas?.map((x) => (
          <span key={x.texto} className="qt-pil" data-tono={x.tono}>
            {x.texto}
          </span>
        ))}
        {t.marcas?.map((m) => (
          <span
            key={m.texto}
            className="qt-tar-m"
            data-tono={m.tono ?? "gris"}
            data-pista={m.texto}
            {...m.datos}
          >
            {m.nodo ?? (m.icono ? <Icono nombre={m.icono} tamano={14} /> : null)}
            {m.valor}
          </span>
        ))}
        {t.candado ? (
          <span className="qt-tar-m" data-tono="gris">
            <Icono nombre="candado" tamano={13} />
          </span>
        ) : null}
      </span>
      <b className="qt-tar-n">
        {t.titulo}
        {t.siglas ? <BurbujaAlergias alergias={t.alergias} lugar="derecha" /> : null}
      </b>
      {t.diagnostico ? (
        <span className="qt-tar-d">
          <PalabrasEnteras texto={t.diagnostico} />
        </span>
      ) : null}
      <span className="qt-tar-p">
        {typeof t.cirugia === "string" ? <PalabrasEnteras texto={t.cirugia} /> : t.cirugia}
      </span>
    </>
  );
  const comunes = {
    className: ["qt-tar", t.clase].filter(Boolean).join(" "),
    style: estilo,
    "data-aspecto": t.aspecto,
    "data-moviendo": t.moviendo || undefined,
    "data-ms-arrastrable": t.arrastre,
    "data-ms-soltar": t.soltar,
    ...t.datos,
  };
  return t.alTocar ? (
    <button type="button" {...comunes} aria-label={t.etiqueta} onClick={t.alTocar}>
      {dentro}
    </button>
  ) : (
    <div {...comunes} role="group" aria-label={t.etiqueta}>
      {dentro}
    </div>
  );
}
