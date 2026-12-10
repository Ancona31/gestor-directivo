"use client";

import QRCode from "qrcode";
import { useMemo, useState } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import { diaCorto, etiquetaColegiada, NOMBRE_GRUPO_COLEGIADA } from "@/lib/acceso/colegiada";
import { normalizarCodigo } from "@/lib/acceso/codigos";
import type { PersonaDeLaHoja } from "@/lib/servidor/colegiada";

/** Trazo de los módulos oscuros del QR como un solo path (como src/lib/pdf/CodigoQR.tsx). */
function trazo(valor: string): { lado: number; d: string } {
  const { modules } = QRCode.create(valor, { errorCorrectionLevel: "M" });
  const lado = modules.size;
  let d = "";
  for (let y = 0; y < lado; y++) {
    let x = 0;
    while (x < lado) {
      if (!modules.get(y, x)) {
        x++;
        continue;
      }
      const inicio = x;
      while (x < lado && modules.get(y, x)) x++;
      d += `M${inicio + 2} ${y + 2}h${x - inicio}v1h${inicio - x}z`;
    }
  }
  return { lado: lado + 4, d };
}

function QR({ valor, nombre }: { valor: string; nombre: string }) {
  const { lado, d } = useMemo(() => trazo(valor), [valor]);
  return (
    <svg
      viewBox={`0 0 ${lado} ${lado}`}
      role="img"
      aria-label={`QR del código de ${nombre}`}
      shapeRendering="crispEdges"
      className="block size-[96px] sm:size-[118px]"
    >
      <rect width={lado} height={lado} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/**
 * Hoja de códigos de la colegiada (maqueta K, tamaño carta): una tira por persona con su nombre,
 * su grupo, el código de un solo uso, el QR (lleva a la dirección del hospital con el código: abre
 * directo en «Hola, …»), la dirección, «Válido hasta…» y los 3 pasos. Los códigos llegan en claro
 * solo en la respuesta de la acción y viven en la memoria de esta pantalla: nunca en la URL ni en
 * el almacenamiento del navegador; al salir, se pierden (se pide otro desde «⋯»).
 */
export function HojaCodigos({
  personas,
  hospital,
  anfitrion,
  direccion,
  alTerminar,
}: {
  personas: PersonaDeLaHoja[];
  hospital: string | null;
  anfitrion: string | null;
  /** https://…/h/<código del hospital>, o null si el hospital aún no tiene dirección fija. */
  direccion: string | null;
  alTerminar: () => void;
}) {
  const [hoy] = useState(() => new Date().toISOString());
  const direccionCorta = direccion?.replace(/^https?:\/\//, "") ?? null;
  return (
    <div className="flex flex-col gap-5">
      <style>{`@media print {
  @page { size: letter; margin: 12mm; }
  body * { visibility: hidden !important; }
  dialog, dialog::backdrop { display: none !important; }
  [data-hoja-codigos], [data-hoja-codigos] * { visibility: visible !important; }
  [data-hoja-codigos] { position: absolute; inset: 0 auto auto 0; width: 100%; box-shadow: none !important;
    padding: 0 !important; border-radius: 0 !important; }
}`}</style>
      <div className="flex flex-col gap-3 print:hidden">
        <Aviso tono="atencion">
          Cada código se ve solo aquí. Imprime la hoja antes de salir; si se pierde, pide otro desde
          «⋯».
        </Aviso>
        {!direccion ? (
          <Aviso tono="info">
            Tu hospital aún no tiene dirección fija: las tiras salen sin QR. Pide al encargado de la
            app la dirección del hospital.
          </Aviso>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton tamano="grande" icono="imprimir" onClick={() => window.print()}>
            Imprimir esta hoja
          </Boton>
          <Boton variante="gris" tamano="grande" onClick={alTerminar}>
            Listo
          </Boton>
        </div>
      </div>

      <div
        data-hoja-codigos=""
        className="mx-auto w-full max-w-[816px] rounded-[4px] bg-white px-4 py-5 text-[13px] text-black shadow-[0_10px_40px_rgba(0,0,0,.18)] sm:px-10 sm:py-9"
      >
        <div className="flex flex-wrap justify-between gap-3 border-b border-black pb-2.5">
          <b className="text-[16px]">
            {[hospital, anfitrion].filter(Boolean).join(" · ") || "Colegiada"}
          </b>
          <span className="text-[#333]">
            Códigos para entrar · impresa el {diaCorto(hoy)} {new Date(hoy).getFullYear()}
          </span>
        </div>
        <p className="mt-1.5 mb-3.5 text-[#333]">
          Recorta por la línea punteada y entrega cada tira en persona. No las dejes en el
          escritorio.
        </p>
        {personas.map((p) => (
          <div
            key={p.personaId}
            data-tira=""
            className="relative grid break-inside-avoid grid-cols-[96px_minmax(0,1fr)] gap-3 border-t-[1.5px] border-dashed border-[#777] pt-5 pb-4.5 sm:grid-cols-[118px_minmax(0,1.1fr)_minmax(0,1fr)] sm:gap-4.5"
          >
            <span
              aria-hidden="true"
              className="absolute -top-3 left-0 bg-white pr-1 text-[15px] text-[#555]"
            >
              ✂
            </span>
            {direccion ? (
              <QR valor={`${direccion}?c=${normalizarCodigo(p.codigo)}`} nombre={p.nombre} />
            ) : (
              <span />
            )}
            <div>
              <div className="text-[18px] font-bold tracking-[-0.01em]">{p.nombre}</div>
              <div className="mb-2 text-[#333]">
                {NOMBRE_GRUPO_COLEGIADA[p.grupo]} · {etiquetaColegiada(p.servicioOrigen)}
              </div>
              <div>Tu código:</div>
              <div
                data-codigo=""
                className="my-0.5 font-mono text-[22px] font-bold tracking-[0.08em] sm:text-[26px]"
              >
                {p.codigo}
              </div>
              <div className="font-bold">
                Válido hasta el {diaCorto(p.venceEn)} · sirve una sola vez
              </div>
              {direccionCorta ? (
                <div className="mt-1.5 font-mono text-[13px] font-semibold break-all">
                  {direccionCorta}
                </div>
              ) : null}
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="mb-1 font-bold">3 pasos</div>
              <ol className="m-0 list-decimal pl-5 leading-[1.4]">
                <li className="mb-1">
                  Escanea el QR con la cámara de tu teléfono (o entra a la dirección y toca «Tengo
                  un código»).
                </li>
                <li className="mb-1">Crea tu PIN de 6 números.</li>
                <li className="mb-1">
                  Activa tu huella o cara. Listo: mañana entras con un toque.
                </li>
              </ol>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
