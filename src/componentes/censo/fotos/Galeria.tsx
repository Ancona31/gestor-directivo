"use client";

/**
 * El visor ÚNICO de las fotos de un pendiente (f1, 0660; maqueta aprobada
 * docs/especificacion/origen/maquetas/evolucion-de-fotos.html, pantallas 3–5). Ángel (6 dic):
 * «estas modificaciones también deberían aplicar a los pendientes que se les agregue foto, para ser
 * congruentes»: lo usan las series (evolución) y cualquier pendiente con una o varias fotos (ECG,
 * Rx, estudio, valoraciones, «otro», curación suelta).
 *
 *  - `TiraDeFotos`: las fotos en orden con «Día N · fecha» (o fecha y hora); los días sin foto, hueco.
 *  - `VisorFotos`: en grande, a pantalla completa. Se desliza a la anterior o la siguiente sin
 *    cerrar: la foto sigue al dedo 1:1, resiste en los extremos, al soltar se proyecta la inercia y
 *    un resorte termina el viaje con la velocidad del dedo; se puede volver a tomar a medio camino.
 *    Zoom de 100 a 400 % con la pieza única (`componentes/fotos/zoom`, pedido 91): pellizcar, doble
 *    toque, rueda, teclas + − 0 y botones; sin ampliar, bajar el dedo cierra solo la foto.
 *    Flechas y teclado (← →, Esc) en escritorio. Con movimiento reducido no se desliza: funde.
 *    Puntos de posición con los huecos. Compartir, descargar y anular (el jefe) como en el visor
 *    de documentos.
 *  - `CompararFotos`: dos lado a lado; por omisión, la primera contra la última; cada lado se elige.
 *  - `FotoGrande`: la foto en grande dentro de una hoja; tocarla abre el visor.
 * Cada foto abierta queda registrada (URL firmada de 60 s); las que se ven en la misma hoja se
 * abren una sola vez (ProveedorImagenes). Las vecinas del visor solo se pintan si ya estaban
 * abiertas: deslizar no abre fotos de más.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { clases, Icono } from "@/componentes/ui";
import { cancelPropio } from "@/componentes/ui/cancelar-dialogo";
import { useDialogo } from "@/componentes/ui/useDialogo";
import {
  elastico,
  prefiereMenosMovimiento,
  proyectar,
  Resorte,
  RESORTES,
} from "@/componentes/ui/resorte";
import { toqueDirecto } from "@/componentes/ui/toque-directo";
import { ControlesZoom } from "@/componentes/fotos/zoom/ControlesZoom";
import type { ControlZoom } from "@/componentes/fotos/zoom/control";
import { SIN_SUBIR, teclaDeZoom } from "@/componentes/fotos/zoom/eventos";
import { CLASE_CON_BOTONES } from "@/componentes/fotos/zoom/bajar";
import { CapaQueBaja, LienzoZoom, VistaZoom } from "@/componentes/fotos/zoom/Capas";
import { useBajar, useZoom } from "@/componentes/fotos/zoom/useZoom";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { textoAdjunto, type Adjunto } from "@/lib/dominio/censo";
import { parInicial, soloFotos, type Cuadro, type CuadroFoto } from "@/lib/dominio/evolucion-fotos";
import { useAccionesDeArchivo } from "./acciones-de-archivo";
import { useBlobDe, useImagen, useVisible, useYaAbierto } from "./imagenes";
import { useMiniatura } from "./useMiniatura";

/** Resolución de la foto en grande (las fotos de pendiente son PDF de una hoja). */
export const PPP_GRANDE = 160;
const PPP_MINIATURA = 96;

// ── Miniatura ───────────────────────────────────────────────────────────────────
/**
 * Miniatura cuadrada; se pide solo cuando se ve (queda registrada). La de un PDF, o de una foto que aún no
 * tiene la suya, se dibuja abriendo el archivo.
 */
export function Miniatura({
  adjunto,
  className,
}: {
  adjunto: Pick<Adjunto, "archivo_id" | "mime" | "tipo">;
  className?: string;
}) {
  const [ref, visible] = useVisible<HTMLSpanElement>();
  const mini = useMiniatura(adjunto, visible);
  const carga = useImagen(adjunto, visible && mini.falta, PPP_MINIATURA);
  const src = mini.src ?? carga?.url;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-miniatura={src ? "lista" : "cargando"}
      className={clases(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-relleno text-texto-terciario",
        className ?? "size-10 rounded-[9px]",
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (data: o blob:)
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <Icono nombre={adjunto.tipo === "estudio" ? "radiografia" : "camara"} tamano={16} />
      )}
    </span>
  );
}

// ── Tira ────────────────────────────────────────────────────────────────────────
export function TiraDeFotos({
  cuadros,
  elegido,
  alElegir,
  etiqueta = "Fotos en orden",
}: {
  cuadros: readonly Cuadro[];
  elegido: string | null;
  alElegir: (c: Cuadro) => void;
  etiqueta?: string;
}) {
  const lista = useRef<HTMLOListElement>(null);
  // Al abrir, lo elegido a la vista (sin mover la hoja: solo el desplazamiento horizontal).
  useLayoutEffect(() => {
    const ol = lista.current;
    const el = ol?.querySelector<HTMLElement>("[data-elegido]");
    if (!ol || !el) return;
    const izq = el.offsetLeft - ol.offsetLeft;
    if (izq < ol.scrollLeft || izq + el.offsetWidth > ol.scrollLeft + ol.clientWidth)
      ol.scrollLeft = Math.max(0, izq - ol.clientWidth + el.offsetWidth + 8);
  }, [elegido]);
  return (
    <ol
      ref={lista}
      aria-label={etiqueta}
      data-tira-fotos=""
      className="-mx-1 flex snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain px-1 pt-1 pb-2 [scrollbar-width:thin]"
    >
      {cuadros.map((c) => {
        const activo = c.clave === elegido;
        return (
          <li key={c.clave} className="w-[4.75rem] shrink-0 snap-start">
            <button
              type="button"
              onClick={() => alElegir(c)}
              aria-pressed={activo}
              aria-label={
                c.clase === "foto" ? `${c.titulo}: ver la foto` : `${c.titulo}: ${c.etiqueta}`
              }
              data-elegido={activo ? "" : undefined}
              data-cuadro={c.clase}
              className="boton-resorte flex w-full flex-col items-center text-center"
            >
              {c.clase === "foto" ? (
                <Miniatura
                  adjunto={c.adjunto}
                  className={clases(
                    "size-[4.75rem] rounded-xl",
                    activo && "outline-3 outline-offset-1 outline-acento",
                  )}
                />
              ) : (
                <span
                  data-hueco={c.vigente ? "falta" : "sin_foto"}
                  className={clases(
                    "grid size-[4.75rem] place-items-center rounded-xl border-[1.5px] border-dashed px-1 text-leyenda leading-tight font-semibold",
                    c.vigente
                      ? "border-acento-borde bg-acento-suave text-acento"
                      : "border-naranja-borde bg-naranja-suave text-naranja-texto",
                    activo && "outline-3 outline-offset-1 outline-acento",
                  )}
                >
                  {c.etiqueta}
                </span>
              )}
              <span className="mt-1.5 block text-leyenda font-semibold text-texto tabular-nums">
                {c.arriba}
              </span>
              <span className="block text-leyenda-2 text-texto-secundario tabular-nums">
                {c.abajo}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ── Foto en grande dentro de una hoja ───────────────────────────────────────────
export function FotoGrande({ adjunto, alAbrir }: { adjunto: Adjunto; alAbrir: () => void }) {
  const carga = useImagen(adjunto, true, PPP_GRANDE);
  return (
    <button
      type="button"
      onClick={alAbrir}
      aria-label="Ver la foto en grande"
      data-foto-grande={carga?.url ? "lista" : "cargando"}
      className="boton-resorte esquina-continua flex max-h-[46dvh] min-h-40 w-full items-center justify-center overflow-hidden rounded-grupo bg-black/90"
    >
      {carga?.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:)
        <img
          src={carga.url}
          alt="Foto del pendiente"
          className="max-h-[46dvh] w-full object-contain"
        />
      ) : carga?.error ? (
        <span className="text-pie text-white/80">
          {carga.error} · toca para reintentar en el visor
        </span>
      ) : (
        <span className="text-pie text-white/70">Abriendo la foto…</span>
      )}
    </button>
  );
}

// ── Capa a pantalla completa (visor y comparar) ─────────────────────────────────
export function CapaNegra({
  abierta,
  alCerrar,
  etiqueta,
  alTecla,
  children,
  datos,
}: {
  abierta: boolean;
  alCerrar: () => void;
  etiqueta: string;
  alTecla?: (e: React.KeyboardEvent<HTMLDialogElement>) => void;
  children: React.ReactNode;
  datos?: Record<string, string>;
}) {
  const { ref, alTeclear } = useDialogo(abierta);
  // Bajar la foto para cerrarla deja el negro transparente: al volver a abrir, entero.
  useLayoutEffect(() => {
    if (!abierta) return;
    ref.current?.style.removeProperty("--capa-velo");
    ref.current?.style.removeProperty("--capa-botones");
  }, [abierta, ref]);
  return (
    <dialog
      ref={ref}
      aria-label={etiqueta}
      {...SIN_SUBIR}
      onCancel={(e) => {
        if (!cancelPropio(e)) return;
        e.preventDefault();
        alCerrar();
      }}
      onKeyDown={(e) => {
        alTeclear(e);
        alTecla?.(e);
      }}
      {...datos}
      className="capa-fotos fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden p-0 text-white"
    >
      {abierta ? children : null}
    </dialog>
  );
}

export function BotonRedondo({
  etiqueta,
  onClick,
  disabled,
  children,
  datos,
}: {
  etiqueta: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  datos?: Record<string, string>;
}) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      title={etiqueta}
      // aria-disabled y no disabled: al llegar a la primera o la última el foco se queda en el
      // botón (con disabled se iría al documento y las flechas del teclado dejarían de servir).
      {...toqueDirecto(disabled ? undefined : onClick)}
      aria-disabled={disabled || undefined}
      {...datos}
      className="boton-resorte relative inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/16 text-white after:absolute after:-inset-1 after:content-[''] aria-disabled:opacity-30"
    >
      {children}
    </button>
  );
}

/** Puntos de posición: la foto actual llena, los días sin foto punteados. */
function Puntos({ cuadros, actual }: { cuadros: readonly Cuadro[]; actual: string }) {
  if (cuadros.length < 2 || cuadros.length > 31) return null;
  return (
    <div className="flex flex-wrap justify-center gap-[5px] pt-2" aria-hidden="true" data-puntos="">
      {cuadros.map((c) => (
        <i
          key={c.clave}
          data-punto={c.clase === "hueco" ? "hueco" : c.clave === actual ? "actual" : "foto"}
          className={clases(
            "size-1.5 rounded-full",
            c.clase === "hueco"
              ? "border border-dashed border-sistema-naranja"
              : c.clave === actual
                ? "bg-white"
                : "bg-white/30",
          )}
        />
      ))}
    </div>
  );
}

// ── Visor ───────────────────────────────────────────────────────────────────────
export interface PropsVisorFotos {
  /** La tira completa (con los huecos, para los puntos). Se navega solo entre fotos. */
  cuadros: readonly Cuadro[];
  /** Clave de la foto que se ve; null = cerrado. */
  abierto: string | null;
  alCerrar: () => void;
  alCambiar: (clave: string) => void;
  esJefe?: boolean;
  /** Tras anular una foto (el jefe): recargar. */
  alAnular?: (a: Adjunto) => void;
  /** Nombre del pendiente (para lectores de pantalla). */
  nombre?: string;
  /**
   * Botones de más para la foto que se ve (n2: «Ver evolución» desde el pase, cuando la foto es de
   * una serie). Van junto a compartir y descargar, con el mismo aspecto.
   */
  accionesExtra?: (actual: CuadroFoto) => ReactNode;
}

/** Clase de los botones de la barra de abajo del visor (para `accionesExtra`). */
export const CLASE_BOTON_VISOR =
  "h-11 rounded-full bg-white/16 px-4 text-subencabezado font-semibold text-white";

export function VisorFotos({
  cuadros,
  abierto,
  alCerrar,
  alCambiar,
  esJefe = false,
  alAnular,
  nombre = "Fotos del pendiente",
  accionesExtra,
}: PropsVisorFotos) {
  const fotos = soloFotos(cuadros);
  const i = abierto ? fotos.findIndex((c) => c.clave === abierto) : -1;
  const actual = i >= 0 ? fotos[i] : null;
  const anterior = i > 0 ? fotos[i - 1] : null;
  const siguiente = i >= 0 && i < fotos.length - 1 ? fotos[i + 1] : null;
  const [documento, setDocumento] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const yaAbierto = useYaAbierto();
  // La que llegó deslizando ya está a la vista: no se funde (parpadearía).
  const [deslizada, setDeslizada] = useState<string | null>(null);

  const pista = useRef<HTMLDivElement>(null);
  const resorte = useRef<Resorte | null>(null);
  // Lo vigente para los manejadores (el resorte termina después de varios cuadros).
  const vivo = useRef({ anterior, siguiente, alCambiar });
  useEffect(() => {
    vivo.current = { anterior, siguiente, alCambiar };
  });
  const base = useRef(0);

  const obtener = () =>
    (resorte.current ??= new Resorte(
      0,
      RESORTES.empuje,
      (x) => {
        if (pista.current) pista.current.style.transform = `translate3d(${x}px,0,0)`;
      },
      // Medio píxel ya no se ve: la foto cambia en cuanto llega, sin esperar a que se asiente.
      0.5,
    ));

  // Al cambiar de foto por fuera del gesto (tira, flechas con movimiento reducido), al centro.
  useLayoutEffect(() => {
    const r = resorte.current;
    if (r && !r.moviendo) r.fijar(0);
  }, [abierto]);
  useEffect(() => () => resorte.current?.detener(), []);

  const ancho = () => pista.current?.clientWidth || 360;

  /** Viaja a la vecina (dir 1 = siguiente) con la velocidad del dedo y luego cambia. */
  function ir(dir: 1 | -1, velocidad = 0) {
    const destino = dir === 1 ? vivo.current.siguiente : vivo.current.anterior;
    const r = obtener();
    if (!destino) {
      r.ir(0, { velocidad, ...RESORTES.empuje });
      return;
    }
    if (prefiereMenosMovimiento() || zoom.ampliada) {
      // Sin deslizar (tampoco ampliada: no hay de dónde seguir): cambia y funde (la clase de entrada del panel).
      r.fijar(0);
      vivo.current.alCambiar(destino.clave);
      return;
    }
    r.ir(-dir * ancho(), {
      velocidad,
      // Rebote leve solo si un lanzamiento lo trajo (apple-design §4).
      ...(Math.abs(velocidad) > 600 ? { amortiguacion: 0.86, respuesta: 0.36 } : RESORTES.empuje),
      alReposo: () => {
        flushSync(() => {
          setDeslizada(destino.clave);
          vivo.current.alCambiar(destino.clave);
        });
        r.fijar(0);
      },
    });
  }

  // Con un dedo y sin ampliar: de lado pasa de foto; hacia abajo cierra.
  const bajar = useBajar(alCerrar);
  const zoom = useZoom(abierto, {
    alTomar() {
      bajar.tomar();
      // Interrumpible: se toma desde donde va, sin esperar a que termine.
      const r = obtener();
      r.detener();
      base.current = r.x;
    },
    sigue: () => (base.current !== 0 ? "lado" : bajar.aMedias ? "abajo" : null),
    alLado(dx) {
      const x = base.current + dx;
      const resiste = (x > 0 && !anterior) || (x < 0 && !siguiente);
      obtener().fijar(resiste ? elastico(x, ancho()) : x);
    },
    alSoltarLado(v, cancelado) {
      const r = obtener();
      const final = r.x + proyectar(v, 0.99);
      if (!cancelado && final < -ancho() / 2 && siguiente) ir(1, v);
      else if (!cancelado && final > ancho() / 2 && anterior) ir(-1, v);
      else r.ir(0, { velocidad: v, ...RESORTES.empuje });
    },
    alBajar: (dy, dx) => bajar.mover(dy, dx),
    alSoltarBajar: (v, cancelado) => bajar.soltar(v, cancelado),
    alSoltarQuieto() {
      bajar.regresar();
      // Un toque a media animación la retoma hacia el centro.
      if (obtener().x !== 0) obtener().ir(0, RESORTES.empuje);
    },
  });

  const blob = useBlobDe(actual?.adjunto.archivo_id ?? null, actual !== null);
  const acciones = useAccionesDeArchivo({
    adjunto: actual?.adjunto ?? null,
    blob,
    esJefe,
    oscuro: true,
    alAnulado: (a) => {
      alAnular?.(a);
      alCerrar();
    },
  });

  return (
    <>
      <CapaNegra
        abierta={actual !== null && !acciones.anulando && documento === null}
        alCerrar={alCerrar}
        etiqueta={`${nombre}: ${actual?.titulo ?? ""}`}
        datos={{ "data-visor-fotos": "" }}
        alTecla={(e) => {
          if (teclaDeZoom(e, zoom)) return;
          if (e.key === "ArrowRight") {
            e.preventDefault();
            ir(1);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            ir(-1);
          }
        }}
      >
        {actual ? (
          <div className="flex h-full flex-col pt-[max(0.75rem,var(--zona-superior))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]">
            <div
              className={clases(
                "flex items-center justify-between gap-3 pb-2.5",
                CLASE_CON_BOTONES,
              )}
            >
              <BotonRedondo etiqueta="Cerrar" onClick={alCerrar}>
                <Icono nombre="cruz" tamano={18} grosor={2.3} />
              </BotonRedondo>
              <span className="min-w-0 flex-1 text-center">
                <b className="block truncate text-encabezado" data-visor-titulo="">
                  {actual.titulo}
                </b>
                <span className="block truncate text-pie text-white/80" data-visor-quien="">
                  {actual.quien}
                </span>
                {actual.nota ? (
                  <span className="block truncate text-pie text-white/60">«{actual.nota}»</span>
                ) : null}
              </span>
              <span
                className="min-w-10 shrink-0 text-right whitespace-nowrap text-subencabezado text-white/75 tabular-nums"
                data-visor-posicion=""
              >
                {i + 1} de {fotos.length}
              </span>
            </div>
            <VistaZoom
              zoom={zoom}
              className="min-h-0 flex-1 rounded-[0.875rem]"
              data-visor-vista=""
            >
              <CapaQueBaja bajar={bajar} className="absolute inset-0">
                <div ref={pista} className="absolute inset-0 will-change-transform">
                  {anterior ? (
                    <Panel
                      key={anterior.clave}
                      cuadro={anterior}
                      lugar={-1}
                      activo={yaAbierto(anterior.adjunto.archivo_id)}
                    />
                  ) : null}
                  <Panel
                    key={actual.clave}
                    cuadro={actual}
                    lugar={0}
                    activo
                    zoom={zoom}
                    fundir={actual.clave !== deslizada}
                    intento={intento}
                    alReintentar={() => setIntento((n) => n + 1)}
                  />
                  {siguiente ? (
                    <Panel
                      key={siguiente.clave}
                      cuadro={siguiente}
                      lugar={1}
                      activo={yaAbierto(siguiente.adjunto.archivo_id)}
                    />
                  ) : null}
                </div>
              </CapaQueBaja>
            </VistaZoom>
            <div className={CLASE_CON_BOTONES}>
              <div className="flex items-center justify-between gap-3 pt-2.5">
                <BotonRedondo
                  etiqueta="Anterior"
                  onClick={() => ir(-1)}
                  disabled={!anterior}
                  datos={{ "data-visor-anterior": "" }}
                >
                  <Icono nombre="chevron-derecha" tamano={18} grosor={2.5} className="rotate-180" />
                </BotonRedondo>
                <ControlesZoom zoom={zoom} oscuro />
                <BotonRedondo
                  etiqueta="Siguiente"
                  onClick={() => ir(1)}
                  disabled={!siguiente}
                  datos={{ "data-visor-siguiente": "" }}
                >
                  <Icono nombre="chevron-derecha" tamano={18} grosor={2.5} />
                </BotonRedondo>
              </div>
              <Puntos cuadros={cuadros} actual={actual.clave} />
              <div className="mx-auto flex w-full max-w-md items-center justify-center gap-2 pt-3 [&>*]:flex-1">
                {(actual.adjunto.paginas ?? 1) > 1 ? (
                  <button
                    type="button"
                    onClick={() => setDocumento(actual.adjunto.id)}
                    className="h-11 rounded-full bg-white/16 px-4 text-subencabezado font-semibold text-white"
                  >
                    Ver las {actual.adjunto.paginas} hojas
                  </button>
                ) : null}
                {accionesExtra?.(actual)}
                {acciones.botones}
              </div>
            </div>
          </div>
        ) : null}
      </CapaNegra>
      {acciones.capas}
      {/* Un documento de varias hojas se lee completo en el visor de documentos. */}
      <VisorAdjuntos
        adjuntos={actual && documento === actual.adjunto.id ? [actual.adjunto] : []}
        abierto={documento}
        alCerrar={() => setDocumento(null)}
        esJefe={esJefe}
      />
    </>
  );
}

function Panel({
  cuadro,
  lugar,
  activo,
  zoom,
  fundir = false,
  intento = 0,
  alReintentar,
}: {
  cuadro: CuadroFoto;
  lugar: -1 | 0 | 1;
  activo: boolean;
  /** Solo la foto que se ve: lo que la pieza de zoom amplía. */
  zoom?: ControlZoom;
  /** Aparece fundiéndose en su lugar (cambió sin deslizar). */
  fundir?: boolean;
  intento?: number;
  alReintentar?: () => void;
}) {
  const carga = useImagen(cuadro.adjunto, activo, PPP_GRANDE, intento);
  return (
    <div
      className={clases(
        "absolute inset-0 flex items-center justify-center",
        fundir && "panel-foto-entra",
      )}
      style={{ transform: `translate3d(${lugar * 100}%,0,0)` }}
      aria-hidden={lugar !== 0}
      data-panel={lugar === 0 ? "actual" : lugar < 0 ? "anterior" : "siguiente"}
    >
      {carga?.url ? (
        <LienzoZoom zoom={zoom} className="absolute inset-0 flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:) */}
          <img
            src={carga.url}
            alt={lugar === 0 ? `${cuadro.titulo} · ${textoAdjunto(cuadro.adjunto)}` : ""}
            draggable={false}
            data-foto-visor={lugar === 0 ? "lista" : undefined}
            className="pointer-events-none max-h-full max-w-full object-contain"
          />
        </LienzoZoom>
      ) : carga?.error && lugar === 0 ? (
        <button
          type="button"
          onClick={alReintentar}
          className="rounded-full bg-white/16 px-4 py-2 text-subencabezado text-white"
        >
          {carga.error} · Reintentar
        </button>
      ) : (
        <span className="text-pie text-white/60">
          {lugar === 0 ? "Abriendo la foto…" : cuadro.titulo}
        </span>
      )}
    </div>
  );
}

// ── Comparar ────────────────────────────────────────────────────────────────────
export function CompararFotos({
  cuadros,
  abierto,
  alCerrar,
  nombre = "Fotos del pendiente",
}: {
  cuadros: readonly Cuadro[];
  abierto: boolean;
  alCerrar: () => void;
  nombre?: string;
}) {
  const fotos = soloFotos(cuadros);
  const par = parInicial(cuadros);
  const [lados, setLados] = useState<[string, string] | null>(null);
  // Cada vez que se abre: primera contra la última (lo que sirve en el pase de visita).
  const [antes, setAntes] = useState(abierto);
  if (antes !== abierto) {
    setAntes(abierto);
    if (abierto) setLados(par ? [par[0].clave, par[1].clave] : null);
  }
  const a = fotos.find((c) => c.clave === lados?.[0]) ?? par?.[0] ?? null;
  const b = fotos.find((c) => c.clave === lados?.[1]) ?? par?.[1] ?? null;
  const unidad = cuadros.some((c) => c.arriba.startsWith("Día"))
    ? `${new Set(fotos.map((c) => c.arriba)).size} días`
    : `${fotos.length} fotos`;
  // Las dos fotos se amplían y se mueven juntas: se ve el mismo punto en las dos.
  const zoom = useZoom(abierto ? `${a?.clave}|${b?.clave}` : null);
  return (
    <CapaNegra
      abierta={abierto && a !== null && b !== null}
      alCerrar={alCerrar}
      etiqueta={`Comparar: ${nombre}`}
      datos={{ "data-comparar-fotos": "" }}
      alTecla={(e) => teclaDeZoom(e, zoom)}
    >
      {a && b ? (
        <div className="mx-auto flex h-full max-w-5xl flex-col pt-[max(0.75rem,var(--zona-superior))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]">
          <div className="flex items-center justify-between gap-3 pb-2.5">
            <BotonRedondo etiqueta="Cerrar" onClick={alCerrar}>
              <Icono nombre="cruz" tamano={18} grosor={2.3} />
            </BotonRedondo>
            <b className="text-encabezado">Comparar</b>
            <span className="min-w-10 shrink-0 text-right whitespace-nowrap text-subencabezado text-white/75">
              {unidad}
            </span>
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5">
            <Lado cuadro={a} lado="izquierda" zoom={zoom} />
            <Lado cuadro={b} lado="derecha" zoom={zoom} />
          </div>
          <div className="flex gap-1.5 pt-2.5">
            {(["izquierda", "derecha"] as const).map((lado, n) => (
              <select
                key={lado}
                aria-label={`Foto de la ${lado}`}
                data-comparar-lado={lado}
                value={(n === 0 ? a : b).clave}
                onChange={(e) =>
                  setLados((l) => {
                    const base: [string, string] = l ?? [a.clave, b.clave];
                    return n === 0 ? [e.target.value, base[1]] : [base[0], e.target.value];
                  })
                }
                className="h-11 min-w-0 flex-1 rounded-[10px] bg-white/14 px-2 text-subencabezado text-white"
              >
                {fotos.map((c) => (
                  <option key={c.clave} value={c.clave} className="text-black">
                    {c.opcion}
                  </option>
                ))}
              </select>
            ))}
          </div>
          <div className="flex justify-center pt-2.5">
            <ControlesZoom zoom={zoom} oscuro />
          </div>
        </div>
      ) : null}
    </CapaNegra>
  );
}

function Lado({ cuadro, lado, zoom }: { cuadro: CuadroFoto; lado: string; zoom: ControlZoom }) {
  const carga = useImagen(cuadro.adjunto, true, PPP_GRANDE);
  return (
    <figure className="m-0 flex min-h-0 flex-col" data-comparar-figura={lado}>
      <VistaZoom
        zoom={zoom}
        className="flex min-h-0 flex-1 items-center justify-center rounded-xl bg-white/6"
      >
        {carga?.url ? (
          <LienzoZoom zoom={zoom} className="absolute inset-0 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:) */}
            <img
              src={carga.url}
              alt={cuadro.titulo}
              data-foto-comparar=""
              draggable={false}
              className="pointer-events-none max-h-full max-w-full object-contain"
            />
          </LienzoZoom>
        ) : (
          <span className="text-pie text-white/60">{carga?.error ?? "Abriendo…"}</span>
        )}
      </VistaZoom>
      <figcaption className="px-0.5 pt-1.5 text-pie text-white/75">
        <b className="block text-subencabezado text-white">{cuadro.titulo}</b>
        {cuadro.relativo === "hoy" || cuadro.relativo === "ayer"
          ? `${cuadro.relativo.charAt(0).toUpperCase()}${cuadro.relativo.slice(1)} · ${cuadro.quien}`
          : cuadro.quien}
      </figcaption>
    </figure>
  );
}
