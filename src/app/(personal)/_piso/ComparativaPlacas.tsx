"use client";

/**
 * Antes y después (tarjeta del paciente, Ángel 18 dic; maqueta aprobada): la radiografía de la
 * lesión contra el control posquirúrgico, en tres formas: deslizador (una encima de otra, se corre
 * la línea), lado a lado y alternar (un toque cambia). Arriba se elige la vista o la foto y, si hay
 * varios controles, contra cuál (por omisión, el más reciente). Es la capa negra del visor único
 * (f1): las fotos que ya se abrieron en la tarjeta no se vuelven a abrir (ProveedorImagenes).
 * En las tres formas, las dos fotos se amplían y se mueven juntas con la pieza única de zoom (pedido
 * 91). Por eso el deslizador se corre de su manija y no de toda la foto, y «Alternar» espera a saber
 * que el toque no era doble.
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { clases, Icono } from "@/componentes/ui";
import { BotonRedondo, CapaNegra, PPP_GRANDE } from "@/componentes/censo/fotos/Galeria";
import { useImagen } from "@/componentes/censo/fotos/imagenes";
import type { ControlZoom } from "@/componentes/fotos/zoom/control";
import { ControlesZoom } from "@/componentes/fotos/zoom/ControlesZoom";
import { teclaDeZoom } from "@/componentes/fotos/zoom/eventos";
import { LienzoZoom, VistaZoom } from "@/componentes/fotos/zoom/Capas";
import { useZoom } from "@/componentes/fotos/zoom/useZoom";
import type { Adjunto } from "@/lib/dominio/censo";
import {
  NOMBRE_MOMENTO,
  type EstudioDeImagen,
  type OpcionPlaca,
} from "@/lib/dominio/censo/estudios-de-imagen";
import type { ModoComparar } from "@/lib/dominio/tarjeta-paciente";
import { fechaCorta, hora } from "./piezas";

const MODOS: { valor: ModoComparar; etiqueta: string }[] = [
  { valor: "deslizador", etiqueta: "Antes / después" },
  { valor: "lado", etiqueta: "Lado a lado" },
  { valor: "alternar", etiqueta: "Alternar" },
];

const cuando = (a: Adjunto) => {
  const t = a.subido_en ?? a.creado_en;
  return `${fechaCorta(t)}, ${hora(t)}`;
};

/** «Resultado 15 dic» o «Control 17 dic» (y «· más reciente» en el último). */
export function etiquetaControl(c: EstudioDeImagen, i: number, total: number): string {
  return `${NOMBRE_MOMENTO[c.momento].corto} ${fechaCorta(c.fecha)}${i === total - 1 && total > 1 ? " · más reciente" : ""}`;
}

/** Segmentado sobre negro (o sobre la tarjeta): botones con aria-pressed, como la maqueta. */
export function Segmentos<T extends string>({
  etiqueta,
  opciones,
  valor,
  alCambiar,
  oscuro = false,
  datos,
}: {
  etiqueta: string;
  opciones: { valor: T; etiqueta: string }[];
  valor: T | null;
  alCambiar: (v: T) => void;
  oscuro?: boolean;
  datos?: Record<string, string>;
}) {
  return (
    <div
      role="group"
      aria-label={etiqueta}
      {...datos}
      className={clases(
        "flex max-w-full min-w-0 gap-0.5 overflow-x-auto rounded-[0.6875rem] p-0.5 [scrollbar-width:none]",
        oscuro ? "bg-white/14" : "bg-relleno",
      )}
    >
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={activo}
            data-segmento={o.valor}
            onClick={() => alCambiar(o.valor)}
            className={clases(
              "boton-resorte min-h-8 shrink-0 rounded-[0.5625rem] px-2.5 text-pie font-semibold whitespace-nowrap",
              activo
                ? oscuro
                  ? "bg-white text-black"
                  : "bg-superficie text-texto shadow-[0_1px_3px_var(--sombra-1)]"
                : oscuro
                  ? "text-white/80"
                  : "text-texto-secundario",
            )}
          >
            {o.etiqueta}
          </button>
        );
      })}
    </div>
  );
}

function Imagen({ foto, alt, zoom }: { foto: Adjunto | null; alt: string; zoom: ControlZoom }) {
  const carga = useImagen(foto, foto !== null, PPP_GRANDE);
  if (!foto) return null;
  return carga?.url ? (
    <LienzoZoom zoom={zoom} className="absolute inset-0">
      {/* eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:) */}
      <img
        src={carga.url}
        alt={alt}
        draggable={false}
        data-foto-comparativa=""
        className="pointer-events-none size-full object-contain select-none"
      />
    </LienzoZoom>
  ) : (
    <span className="grid size-full place-items-center text-pie text-white/60">
      {carga?.error ?? "Abriendo la foto…"}
    </span>
  );
}

function Pie({ que, foto, lesion }: { que: string; foto: Adjunto; lesion: boolean }) {
  return (
    <p className="truncate px-0.5 pb-1.5 text-pie text-white/75">
      <b className={lesion ? "text-sistema-naranja" : "text-sistema-verde"}>{que}</b> ·{" "}
      {cuando(foto)}
      {foto.creado_por?.nombre ? ` · subió ${foto.creado_por.nombre}` : ""}
    </p>
  );
}

/** La línea que separa el antes del después: se corre de la manija (dedo, ratón o ← →). */
function Manija({ x, alMover }: { x: number; alMover: (x: number) => void }) {
  // Cuánto se tomó a un lado del centro: la línea no salta al tomarla.
  const toma = useRef<number | null>(null);
  const caja = (e: PointerEvent<HTMLDivElement>) =>
    e.currentTarget.parentElement!.getBoundingClientRect();
  const acotado = (v: number) => alMover(Math.max(0, Math.min(100, v)));
  const teclear = (e: KeyboardEvent<HTMLDivElement>) => {
    const paso = { ArrowLeft: -4, ArrowDown: -4, ArrowRight: 4, ArrowUp: 4 }[e.key];
    const extremo = { Home: 0, End: 100 }[e.key];
    if (paso === undefined && extremo === undefined) return;
    e.preventDefault();
    acotado(extremo ?? x + paso!);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Deslizador antes y después: a la izquierda la lesión, a la derecha el control"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(x)}
      data-sin-zoom=""
      data-manija-comparativa=""
      onPointerDown={(e) => {
        if (e.button > 0) return;
        const c = caja(e);
        toma.current = e.clientX - (c.left + (c.width * x) / 100);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (toma.current === null) return;
        const c = caja(e);
        acotado(((e.clientX - toma.current - c.left) / c.width) * 100);
      }}
      onPointerUp={() => (toma.current = null)}
      onPointerCancel={() => (toma.current = null)}
      onKeyDown={teclear}
      className="absolute inset-y-0 w-11 -translate-x-1/2 cursor-ew-resize touch-none"
      style={{ left: `${x}%` }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white"
      />
      <span
        aria-hidden="true"
        className="absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full bg-white text-black shadow-lg"
      >
        <span className="flex items-center">
          <Icono nombre="chevron-derecha" tamano={13} grosor={2.8} className="rotate-180" />
          <Icono nombre="chevron-derecha" tamano={13} grosor={2.8} />
        </span>
      </span>
    </div>
  );
}

export function ComparativaPlacas({
  abierta,
  alCerrar,
  titulo,
  opciones,
  opcion,
  alCambiarOpcion,
  controles,
  control,
  alElegirControl,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** «Nombre · cama · diagnóstico». */
  titulo: string;
  opciones: readonly OpcionPlaca[];
  opcion: OpcionPlaca | null;
  alCambiarOpcion: (clave: string) => void;
  controles: readonly EstudioDeImagen[];
  control: EstudioDeImagen | null;
  alElegirControl: (pendienteId: string) => void;
}) {
  const [modo, setModo] = useState<ModoComparar>("deslizador");
  const [x, setX] = useState(50);
  const [verDespues, setVerDespues] = useState(false);
  const L = opcion?.lesion ?? null;
  const C = opcion?.control ?? null;
  // «Resultado» (el del cierre de la cirugía) o «Control»: el después, con su nombre.
  const despues = NOMBRE_MOMENTO[control?.momento ?? "control"].corto;
  const hayAmbas = L !== null && C !== null;
  const forma: ModoComparar = hayAmbas ? modo : "lado";
  const zoom = useZoom(
    abierta && opcion ? `${forma}|${opcion.clave}|${control?.pendienteId ?? ""}` : null,
    forma === "alternar" ? { alTocar: () => setVerDespues((v) => !v) } : {},
  );

  return (
    <CapaNegra
      abierta={abierta && opcion !== null}
      alCerrar={alCerrar}
      etiqueta="Antes y después"
      datos={{ "data-comparativa-placas": "" }}
      alTecla={(e) => teclaDeZoom(e, zoom)}
    >
      {opcion ? (
        <div className="mx-auto flex h-full max-w-6xl flex-col gap-2.5 pt-[max(0.75rem,var(--zona-superior))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]">
          <div className="flex items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col">
              <b className="truncate text-encabezado">Antes y después</b>
              <span className="truncate text-pie text-white/70">{titulo}</span>
            </div>
            <BotonRedondo etiqueta="Cerrar (Escape)" onClick={alCerrar}>
              <Icono nombre="cruz" tamano={18} grosor={2.3} />
            </BotonRedondo>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmentos
              etiqueta="Cómo comparar"
              oscuro
              opciones={hayAmbas ? MODOS : MODOS.filter((m) => m.valor === "lado")}
              valor={forma}
              alCambiar={setModo}
              datos={{ "data-modo-comparar": "" }}
            />
            {opciones.length > 1 ? (
              <Segmentos
                etiqueta="Vista o foto"
                oscuro
                opciones={opciones.map((o) => ({ valor: o.clave, etiqueta: o.etiqueta }))}
                valor={opcion.clave}
                alCambiar={alCambiarOpcion}
              />
            ) : null}
            {controles.length > 1 ? (
              <Segmentos
                etiqueta="Contra cuál control"
                oscuro
                opciones={controles.map((c, i) => ({
                  valor: c.pendienteId,
                  etiqueta: etiquetaControl(c, i, controles.length),
                }))}
                valor={control?.pendienteId ?? null}
                alCambiar={alElegirControl}
              />
            ) : null}
          </div>

          {forma === "lado" ? (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { foto: L, que: "Lesión", lesion: true },
                { foto: C, que: despues, lesion: false },
              ].map((lado) => (
                <figure
                  key={lado.que}
                  className="m-0 flex min-h-0 flex-col"
                  data-lado-comparativa={lado.lesion ? "lesion" : "control"}
                >
                  {lado.foto ? (
                    <Pie que={lado.que} foto={lado.foto} lesion={lado.lesion} />
                  ) : (
                    <p className="px-0.5 pb-1.5 text-pie font-semibold text-sistema-verde">
                      Después de la cirugía
                    </p>
                  )}
                  <VistaZoom
                    zoom={lado.foto ? zoom : undefined}
                    className="flex min-h-0 flex-1 items-center justify-center rounded-xl bg-white/6"
                  >
                    {lado.foto ? (
                      <Imagen
                        zoom={zoom}
                        foto={lado.foto}
                        alt={`${lado.que} · ${opcion.etiqueta} · ${cuando(lado.foto)}`}
                      />
                    ) : (
                      <span className="flex max-w-xs flex-col items-center gap-1.5 p-6 text-center text-pie text-white/70">
                        <Icono nombre="radiografia" tamano={24} />
                        <b className="text-subencabezado text-white">
                          Todavía no hay resultado posquirúrgico
                        </b>
                        Cuando se suba la radiografía de control, aparece aquí junto a la lesión.
                      </span>
                    )}
                  </VistaZoom>
                </figure>
              ))}
            </div>
          ) : forma === "deslizador" && L && C ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <p className="flex justify-between gap-3 px-0.5 pb-1.5 text-pie text-white/75">
                <span className="truncate">
                  <b className="text-sistema-naranja">Lesión</b> · {cuando(L)}
                </span>
                <span className="truncate text-right">
                  <b className="text-sistema-verde">{despues}</b> · {cuando(C)}
                </span>
              </p>
              <VistaZoom
                zoom={zoom}
                className="min-h-0 flex-1 rounded-xl bg-white/6"
                data-deslizador-comparativa=""
              >
                <div className="absolute inset-0">
                  <Imagen zoom={zoom} foto={L} alt={`Lesión · ${opcion.etiqueta} · ${cuando(L)}`} />
                </div>
                <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${x}%)` }}>
                  <Imagen
                    zoom={zoom}
                    foto={C}
                    alt={`${despues} · ${opcion.etiqueta} · ${cuando(C)}`}
                  />
                </div>
                <span className="pointer-events-none absolute top-2 left-3 text-pie font-semibold text-sistema-naranja">
                  Antes
                </span>
                <span className="pointer-events-none absolute top-2 right-3 text-pie font-semibold text-sistema-verde">
                  Después
                </span>
                <Manija x={x} alMover={setX} />
              </VistaZoom>
            </div>
          ) : L && C ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <Pie
                que={verDespues ? despues : "Lesión"}
                foto={verDespues ? C : L}
                lesion={!verDespues}
              />
              <VistaZoom
                zoom={zoom}
                data-alternar-comparativa={verDespues ? "despues" : "antes"}
                className="min-h-0 flex-1 rounded-xl bg-white/6"
              >
                {/* Las dos montadas: el cambio es instantáneo, sin volver a abrir. */}
                <div className={clases("absolute inset-0", verDespues && "invisible")}>
                  <Imagen zoom={zoom} foto={L} alt={`Lesión · ${opcion.etiqueta}`} />
                </div>
                <div className={clases("absolute inset-0", !verDespues && "invisible")}>
                  <Imagen zoom={zoom} foto={C} alt={`${despues} · ${opcion.etiqueta}`} />
                </div>
                {/* Con teclado o lector de pantalla se alterna desde aquí; con el dedo, en la foto. */}
                <button
                  type="button"
                  onClick={() => setVerDespues((v) => !v)}
                  aria-label={`Alternar entre antes y después: se ve ${verDespues ? "después" : "antes"}`}
                  className={clases(
                    "absolute top-0 left-0 min-h-11 px-3 text-pie font-semibold",
                    verDespues ? "text-sistema-verde" : "text-sistema-naranja",
                  )}
                >
                  {verDespues ? "Después" : "Antes"} · toca para cambiar
                </button>
              </VistaZoom>
            </div>
          ) : null}
          <div className="flex justify-center">
            <ControlesZoom zoom={zoom} oscuro />
          </div>
        </div>
      ) : null}
    </CapaNegra>
  );
}
