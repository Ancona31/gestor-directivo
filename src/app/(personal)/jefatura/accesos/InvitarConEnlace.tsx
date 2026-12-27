"use client";

import { useMemo, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  Alerta,
  Aviso,
  Boton,
  EnlaceTransicion,
  FilaLista,
  Hoja,
  Insignia,
  Interruptor,
  Lista,
  clases,
} from "@/componentes/ui";
import { trazoQr } from "@/lib/acceso/qr";
import { RUTA_SOLICITUDES } from "@/lib/navegacion/configuracion";
import { cambiarEnlace, recibirSolicitudes } from "./acciones-registro";
import { guardarAccion } from "@/lib/navegacion/acciones";

/**
 * «Invitar con un enlace» de Jefatura › Accesos (maqueta acceso-registro.html, pantalla 1): el QR y
 * el enlace del servicio (/r/<código>), «Compartir» (el menú del teléfono; en computadora, copia),
 * «Copiar», «Imprimir cartel», el interruptor «Recibir solicitudes» y «Cambiar enlace…» (solo el
 * jefe titular). El enlace no deja entrar a nadie: manda una solicitud que Jefatura autoriza.
 */
export function InvitarConEnlace({
  codigo,
  recibe,
  esperan,
  origen,
  servicio,
  hospital,
  titular,
  alAviso,
  alError,
}: {
  codigo: string;
  recibe: boolean;
  esperan: number;
  /** Origen público de la app («https://entrar.ejemplo.mx»). */
  origen: string;
  servicio: string;
  hospital: string;
  titular: boolean;
  alAviso: (texto: string) => void;
  alError: (texto: string) => void;
}) {
  const [cartel, setCartel] = useState(false);
  const [cambiar, setCambiar] = useState(false);
  const [encendido, setEncendido] = useState(recibe);
  const [ocupado, iniciar] = useTransition();
  const url = `${origen}/r/${codigo}`;
  const host = origen.replace(/^https?:\/\//, "");
  // Si la página se vuelve a leer (otro equipo lo cambió), manda lo que diga la base.
  const [visto, setVisto] = useState(recibe);
  if (visto !== recibe) {
    setVisto(recibe);
    setEncendido(recibe);
  }

  const { copiar, compartir } = useEnlace(url, servicio, alAviso, alError);

  function alternar(valor: boolean) {
    setEncendido(valor);
    guardarAccion(
      iniciar,
      {
        nombre: "Recibir solicitudes",
        accion: recibirSolicitudes,
        args: () => [valor],
        repetible: false,
      },
      (r) => {
        if (!r.ok) {
          setEncendido(!valor);
          alError(r.error);
          return;
        }
        alAviso(
          valor ? "El enlace vuelve a recibir solicitudes." : "El enlace ya no recibe solicitudes.",
        );
      },
    );
  }

  return (
    <section aria-label="Invitar con un enlace" data-invitar="" className="flex flex-col gap-3">
      <Lista
        titulo="Invitar con un enlace"
        pie={
          encendido
            ? "Si se filtra fuera del hospital, cámbialo: el anterior deja de servir. Las solicitudes que ya llegaron se quedan. Con 30 esperando, el enlace deja de recibir hasta que revises."
            : "Apagarlo no afecta a nadie que ya entra ni a la dirección del hospital."
        }
      >
        <li className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-center">
          <Qr valor={url} apagado={!encendido} className="w-[200px] justify-self-center" />
          <div className="flex min-w-0 flex-col gap-1.5">
            <p
              className={clases(
                "text-[1.0625rem] leading-snug font-medium select-all",
                encendido ? "text-texto" : "text-texto-secundario",
              )}
              data-enlace-invitacion=""
            >
              <span className="[overflow-wrap:anywhere]">{host}/</span>
              <wbr />
              <span className="whitespace-nowrap">r/{codigo}</span>
            </p>
            {encendido ? (
              <>
                <p className="text-subencabezado text-pretty text-texto-secundario">
                  Quien lo abre escribe su nombre, elige su categoría y crea su PIN. Te llega aquí
                  para que lo autorices; nadie entra sin tu «Autorizar».
                </p>
                <div className="flex flex-wrap gap-2 pt-1.5">
                  <Boton tamano="compacto" icono="compartir" onClick={() => void compartir()}>
                    Compartir
                  </Boton>
                  <Boton
                    tamano="compacto"
                    variante="tintado"
                    icono="copiar"
                    onClick={() => void copiar()}
                  >
                    Copiar
                  </Boton>
                  <Boton
                    tamano="compacto"
                    variante="tintado"
                    icono="imprimir"
                    onClick={() => setCartel(true)}
                    data-imprimir-cartel=""
                  >
                    Imprimir cartel
                  </Boton>
                </div>
              </>
            ) : (
              <>
                <p>
                  <Insignia tono="gris">Apagado</Insignia>
                </p>
                <p className="text-subencabezado text-pretty text-texto-secundario">
                  Quien lo abra verá «Este enlace no está recibiendo solicitudes. Pídele a tu
                  jefatura uno nuevo». Al encenderlo vuelve a servir el mismo enlace y el mismo
                  cartel.
                </p>
              </>
            )}
          </div>
        </li>
        <FilaLista
          titulo="Recibir solicitudes"
          accesorio={
            <Interruptor
              etiquetaAccesible="Recibir solicitudes"
              checked={encendido}
              disabled={ocupado}
              onChange={(e) => alternar(e.target.checked)}
            />
          }
        />
        {titular ? (
          <FilaLista
            titulo="Cambiar enlace…"
            accion
            deshabilitada={ocupado}
            onClick={() => setCambiar(true)}
          />
        ) : null}
      </Lista>
      {esperan > 0 ? (
        <Aviso
          tono="info"
          titulo={
            esperan === 1
              ? "1 persona espera tu autorización"
              : `${esperan} personas esperan tu autorización`
          }
        >
          Están en «Esperan tu autorización», más abajo.
        </Aviso>
      ) : null}

      <Alerta
        abierto={cambiar}
        alCerrar={() => setCambiar(false)}
        icono="repetir"
        tonoIcono="naranja"
        titulo="¿Cambiar el enlace de invitación?"
        mensaje="El enlace y el cartel actuales dejan de servir; tendrás que compartir el nuevo. Las solicitudes que ya llegaron se quedan, y nadie que ya entra se ve afectado."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCambiar(false) },
          {
            etiqueta: "Cambiar",
            estilo: "destructiva",
            alElegir: () => {
              setCambiar(false);
              guardarAccion(
                iniciar,
                {
                  nombre: "Cambiar el enlace",
                  accion: cambiarEnlace,
                  args: () => [],
                  repetible: false,
                },
                (r) => {
                  if (!r.ok) return alError(r.error);
                  alAviso("Enlace cambiado. Compártelo de nuevo.");
                },
              );
            },
          },
        ]}
      />

      <ImprimirCartel
        abierto={cartel}
        alCerrar={() => setCartel(false)}
        url={url}
        host={host}
        codigo={codigo}
        servicio={servicio}
        hospital={hospital}
      />
    </section>
  );
}

/** Compartir el enlace (el menú del teléfono; en computadora, copia) y copiarlo. */
function useEnlace(
  url: string,
  servicio: string,
  alAviso: (texto: string) => void,
  alError: (texto: string) => void,
) {
  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      alAviso("Enlace copiado.");
    } catch {
      alError("No se pudo copiar. Mantén presionado el enlace para copiarlo.");
    }
  }

  async function compartir() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Pide tu acceso · ${servicio}`,
          text: "Pide tu acceso a Argus con este enlace:",
          url,
        });
      } catch {
        // Cancelado por la persona: nada.
      }
      return;
    }
    await copiar();
  }

  return { copiar, compartir };
}

/**
 * El enlace de registro en Residentes y Médicos de base (maqueta del pedido 120): nadie se agrega a
 * mano, quien falta se registra. El interruptor y «Cambiar enlace…» siguen en Solicitudes.
 */
export function EnlaceDeRegistro({
  codigo,
  recibe,
  origen,
  servicio,
  hospital,
  texto,
  alAviso,
  alError,
}: {
  codigo: string;
  recibe: boolean;
  origen: string;
  servicio: string;
  hospital: string;
  /** Para quién es y qué pasa después. */
  texto: string;
  alAviso: (texto: string) => void;
  alError: (texto: string) => void;
}) {
  const [cartel, setCartel] = useState(false);
  const url = `${origen}/r/${codigo}`;
  const host = origen.replace(/^https?:\/\//, "");
  const { copiar, compartir } = useEnlace(url, servicio, alAviso, alError);
  return (
    <section
      aria-label="Enlace de registro"
      data-enlace-de-registro=""
      className="esquina-continua grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 rounded-grupo bg-superficie px-4 py-3.5 sm:gap-x-4"
    >
      <Qr valor={url} apagado={!recibe} className="w-24 p-2 sm:row-span-2 sm:w-28" />
      <div className="flex min-w-0 flex-col gap-0.5 sm:self-end">
        <p className="text-cuerpo font-semibold text-texto select-all" data-enlace-invitacion="">
          <span className="[overflow-wrap:anywhere]">{host}/</span>
          <wbr />
          <span className="whitespace-nowrap">r/{codigo}</span>
        </p>
        <p className="text-subencabezado text-pretty text-texto-secundario">
          {recibe ? (
            texto
          ) : (
            <>
              El enlace está apagado: no recibe solicitudes. Enciéndelo en{" "}
              <EnlaceTransicion href={RUTA_SOLICITUDES} className="text-acento">
                Solicitudes
              </EnlaceTransicion>
              .
            </>
          )}
        </p>
      </div>
      {recibe ? (
        <div className="col-span-2 flex flex-wrap gap-2 *:flex-auto sm:col-span-1 sm:col-start-2 sm:self-start sm:*:flex-none">
          <Boton tamano="compacto" onClick={() => void compartir()}>
            Compartir
          </Boton>
          <Boton tamano="compacto" variante="tintado" onClick={() => void copiar()}>
            Copiar
          </Boton>
          <Boton
            tamano="compacto"
            variante="tintado"
            onClick={() => setCartel(true)}
            data-imprimir-cartel=""
          >
            Imprimir cartel
          </Boton>
        </div>
      ) : null}
      <ImprimirCartel
        abierto={cartel}
        alCerrar={() => setCartel(false)}
        url={url}
        host={host}
        codigo={codigo}
        servicio={servicio}
        hospital={hospital}
      />
    </section>
  );
}

/** QR de verdad (src/lib/acceso/qr.ts) sobre blanco, para que cualquier cámara lo lea. */
function Qr({
  valor,
  apagado = false,
  className,
}: {
  valor: string;
  apagado?: boolean;
  className?: string;
}) {
  const { lado, d } = useMemo(() => trazoQr(valor), [valor]);
  return (
    <span
      className={clases(
        "block aspect-square max-w-full rounded-2xl bg-white p-3 shadow-[0_0_0_0.5px_rgba(0,0,0,0.12)]",
        apagado && "opacity-30 grayscale",
        className,
      )}
    >
      <svg
        viewBox={`-1 -1 ${lado + 2} ${lado + 2}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label="Código QR del enlace de invitación"
        className="block size-full"
      >
        <path fill="#000" d={d} />
      </svg>
    </span>
  );
}

/** El cartel para pegar en la residencia (tamaño carta, blanco y negro). */
function Cartel({
  url,
  host,
  codigo,
  servicio,
  hospital,
}: {
  url: string;
  host: string;
  codigo: string;
  servicio: string;
  hospital: string;
}) {
  return (
    <div
      data-cartel=""
      className="mx-auto flex max-w-[430px] flex-col items-center rounded-md bg-white px-6 py-7 text-center text-black"
    >
      <div className="text-[0.8125rem] font-bold tracking-[0.06em] text-[#0066cc] uppercase">
        {[servicio, hospital].filter(Boolean).join(" · ")}
      </div>
      <h2 className="mt-1 mb-2 text-[1.625rem] leading-tight font-bold tracking-[-0.02em] text-balance">
        Pide tu acceso a Argus
      </h2>
      <Qr valor={url} className="my-3 w-[230px] p-0 shadow-none" />
      <div className="text-[1rem] font-semibold [overflow-wrap:anywhere]">
        {host}/r/{codigo}
      </div>
      <ol className="mt-2.5 max-w-[320px] list-decimal pl-5 text-left text-[0.9375rem]">
        <li>Escanea el QR con la cámara de tu teléfono.</li>
        <li>Escribe tu nombre completo y elige tu categoría.</li>
        <li>Crea tu PIN de 6 números. Jefatura autoriza tu acceso.</li>
      </ol>
      <small className="mt-3.5 block text-[0.75rem] text-[#555]">
        ¿Ya tienes acceso? Este mismo QR te lleva a «Entrar».
      </small>
    </div>
  );
}

function ImprimirCartel({
  abierto,
  alCerrar,
  ...datos
}: {
  abierto: boolean;
  alCerrar: () => void;
  url: string;
  host: string;
  codigo: string;
  servicio: string;
  hospital: string;
}) {
  return (
    <>
      <Hoja
        abierto={abierto}
        alCerrar={alCerrar}
        titulo="Cartel para imprimir"
        descripcion="Tamaño carta"
        tamano="mediano"
        accionDerecha={
          <Boton variante="plano" onClick={alCerrar}>
            Listo
          </Boton>
        }
        acciones={
          <Boton icono="imprimir" ancho="completo" onClick={() => window.print()}>
            Imprimir cartel
          </Boton>
        }
      >
        <div className="flex flex-col gap-4 pb-2">
          <div className="overflow-hidden rounded-grupo bg-superficie-hundida p-3 sm:p-4">
            <Cartel {...datos} />
          </div>
        </div>
      </Hoja>
      {abierto && typeof document !== "undefined"
        ? createPortal(
            <div data-cartel-impresion="" className="hidden print:block">
              <style>{`@media print {
  @page { size: letter; margin: 18mm; }
  body > *:not([data-cartel-impresion]) { display: none !important; }
  html, body { background: #fff !important; }
}`}</style>
              <Cartel {...datos} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
