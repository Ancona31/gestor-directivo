"use client";

import { useMemo } from "react";
import { createPortal } from "react-dom";
import { Aviso, Boton, Hoja, useZona } from "@/componentes/ui";
import { diaYMes } from "@/lib/acceso/cuando";
import { fragmentoDelQr } from "@/lib/acceso/codigos";
import { fechaEn } from "@/lib/dominio/fechas";
import { trazoQr } from "@/lib/acceso/qr";

/**
 * Hoja imprimible de códigos (maqueta K; docs/especificacion/acceso.md §3.3): tamaño carta, una
 * tira recortable por persona con su nombre, su código de un solo uso (4 números, «0000»), el
 * QR que abre la dirección del hospital directo en «Hola, …» y 3 pasos. El QR (0816) lleva a la
 * persona y su código en el fragmento (`/h/<hospital>#p=…&c=…`): nunca llega al servidor ni queda
 * en sus registros; la página de /entrada lo lee y lo borra de la barra. Reutilizable: la usan «Agregar personas»
 * y el «⋯» de Jefatura › Accesos, y la pantalla del moderador de la colegiada (/colegiada; plan
 * técnico §8).
 *
 * Los códigos en claro solo existen aquí, en memoria, mientras la hoja está abierta: nunca van a la
 * URL ni al almacenamiento del navegador. Al imprimir solo sale la hoja (el resto de la página se
 * esconde con @media print).
 */

export interface TiraCodigo {
  /** La persona (su id): va en el QR para abrir directo en «Hola, …». */
  persona: string;
  nombre: string;
  /** «Residente», «Médico de base»… */
  grupo: string;
  /** «0000». */
  codigo: string;
  /** Instante en que vence (7 días). */
  venceEn: string;
  /** Fin de rotación (AAAA-MM-DD), si es rotante. */
  fin?: string | null;
  /** Primer día que entra (AAAA-MM-DD), si aún no llega: el suplente de fuera. */
  desde?: string | null;
  /**
   * El renglón bajo el nombre, si no es «grupo · servicio». La colegiada lleva su servicio de origen
   * («Médico · Colegiada · Urología»), no el anfitrión.
   */
  linea?: string;
}

export interface DatosHoja {
  hospital: string;
  servicio: string;
  /** Código de la dirección fija del hospital (/h/<código>); null: la hoja sale sin QR. */
  codigoHospital: string | null;
  /** Origen público de la app («https://gestor.ejemplo.mx»). */
  origen: string;
}

const PASOS = [
  "Escanea el QR con la cámara de tu teléfono (o entra a la dirección, toca «Tengo un código», escribe tu nombre y el código).",
  "Crea tu PIN de 6 números.",
  "Activa tu huella o cara. Listo: mañana entras con un toque.",
];

function Qr({ valor, nombre }: { valor: string; nombre: string }) {
  const { lado, d } = useMemo(() => trazoQr(valor), [valor]);
  const margen = 2;
  const total = lado + margen * 2;
  return (
    <svg
      viewBox={`${-margen} ${-margen} ${total} ${total}`}
      role="img"
      aria-label={`QR del código de ${nombre}`}
      shapeRendering="crispEdges"
      className="block size-[96px] shrink-0 sm:size-[118px]"
    >
      <rect x={-margen} y={-margen} width={total} height={total} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/** La hoja misma (papel blanco también en tema oscuro: es lo que se imprime). */
export function HojaCodigos({ tiras, datos }: { tiras: TiraCodigo[]; datos: DatosHoja }) {
  const zona = useZona();
  const ahora = new Date();
  const anio = fechaEn(ahora, zona).slice(0, 4);
  const direccion = datos.codigoHospital ? `${datos.origen}/h/${datos.codigoHospital}` : null;
  const direccionVisible = direccion?.replace(/^https?:\/\//, "") ?? null;
  return (
    <div
      data-hoja-codigos=""
      className="mx-auto w-full max-w-[816px] rounded-[4px] bg-white px-4 py-5 text-[13px] text-black shadow-[0_10px_40px_rgba(0,0,0,.18)] sm:px-10 sm:py-9 print:max-w-none print:rounded-none print:p-0 print:shadow-none"
    >
      <div className="mb-1 flex flex-wrap justify-between gap-3 border-b border-black pb-2.5">
        <b className="text-[16px]">
          {datos.hospital} · {datos.servicio}
        </b>
        <span className="text-[#333]">
          Códigos para entrar · impresa el {diaYMes(ahora.toISOString(), zona)} {anio}
        </span>
      </div>
      <p className="mt-1.5 mb-3.5 text-[#333]">
        Recorta por la línea punteada y entrega cada tira en persona. No las dejes en el escritorio.
      </p>
      {tiras.map((t) => (
        <div
          key={`${t.persona}-${t.codigo}`}
          data-tira=""
          className="relative grid grid-cols-[96px_minmax(0,1fr)] gap-3 border-t-[1.5px] border-dashed border-[#777] pt-5 pb-4.5 break-inside-avoid sm:grid-cols-[118px_minmax(0,1.1fr)_minmax(0,1fr)] sm:gap-[18px]"
        >
          <span
            aria-hidden="true"
            className="absolute -top-3 left-0 bg-white pr-1 text-[15px] text-[#555]"
          >
            ✂
          </span>
          {direccion ? (
            <Qr valor={`${direccion}${fragmentoDelQr(t.persona, t.codigo)}`} nombre={t.nombre} />
          ) : (
            <span className="size-[96px] sm:size-[118px]" />
          )}
          <div className="min-w-0">
            <div className="text-[18px] font-bold tracking-[-0.01em]">{t.nombre}</div>
            <div className="mb-2 text-[#333]">
              {t.linea ?? `${t.grupo} · ${datos.servicio}`}
              {t.desde ? ` · desde el ${diaYMes(`${t.desde}T12:00:00Z`, zona)}` : ""}
              {t.fin
                ? `${t.desde ? "" : " ·"} hasta el ${diaYMes(`${t.fin}T12:00:00Z`, zona)}`
                : ""}
            </div>
            <div>Tu código:</div>
            <div
              data-codigo-hoja=""
              className="my-0.5 font-mono text-[22px] font-bold tracking-[0.08em] sm:text-[26px]"
            >
              {t.codigo}
            </div>
            <div className="font-bold">
              Válido hasta el {diaYMes(t.venceEn, zona)} · sirve una sola vez
            </div>
            {direccionVisible ? (
              <div className="mt-1.5 font-mono text-[13px] font-semibold [overflow-wrap:anywhere]">
                {/* Da vuelta después de cada «/», no a media palabra (360 px). */}
                {direccionVisible.split("/").map((parte, i, partes) => (
                  <span key={i}>
                    {parte}
                    {i < partes.length - 1 ? "/" : null}
                    <wbr />
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <div className="col-span-full sm:col-span-1">
            <div className="mb-1 font-bold">3 pasos</div>
            <ol className="m-0 list-decimal pl-5 leading-[1.4]">
              {PASOS.map((p) => (
                <li key={p} className="mb-1">
                  {p}
                </li>
              ))}
            </ol>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Vista previa de la hoja en una ventana con «Imprimir esta hoja». Al imprimir solo sale la hoja.
 * «Listo» la cierra y olvida los códigos (ya impresos); cerrar con el gesto la oculta y los
 * conserva mientras la pantalla siga abierta.
 */
export function ImprimirHojaCodigos({
  abierta,
  tiras,
  datos,
  alCerrar,
  alTerminar,
}: {
  abierta: boolean;
  tiras: TiraCodigo[];
  datos: DatosHoja;
  alCerrar: () => void;
  /** «Listo»: ya se imprimió; la pantalla olvida los códigos. */
  alTerminar: () => void;
}) {
  return (
    <>
      <Hoja
        abierto={abierta}
        alCerrar={alCerrar}
        titulo="Hoja de códigos"
        descripcion={`${tiras.length} ${tiras.length === 1 ? "código" : "códigos"} · tamaño carta`}
        tamano="amplio"
        accionDerecha={
          <Boton variante="plano" onClick={alTerminar}>
            Listo
          </Boton>
        }
        acciones={
          <Boton icono="imprimir" ancho="completo" onClick={() => window.print()}>
            Imprimir esta hoja
          </Boton>
        }
      >
        <div className="flex flex-col gap-4 pb-2">
          {!datos.codigoHospital ? (
            <Aviso tono="atencion">
              Tu hospital aún no tiene dirección fija: la hoja sale sin QR ni dirección.
            </Aviso>
          ) : null}
          <p className="px-1 text-pie text-texto-secundario">
            Los códigos solo se ven ahora. Si pierdes la hoja, imprime códigos nuevos: los de esta
            dejan de servir.
          </p>
          <div className="overflow-hidden rounded-grupo bg-superficie-hundida p-2 sm:p-4">
            <HojaCodigos tiras={tiras} datos={datos} />
          </div>
        </div>
      </Hoja>
      {abierta && typeof document !== "undefined"
        ? createPortal(
            <div data-hoja-codigos-impresion="" className="hidden print:block">
              <style>{`@media print {
  @page { size: letter; margin: 12mm; }
  body > *:not([data-hoja-codigos-impresion]) { display: none !important; }
  html, body { background: #fff !important; }
}`}</style>
              <HojaCodigos tiras={tiras} datos={datos} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
