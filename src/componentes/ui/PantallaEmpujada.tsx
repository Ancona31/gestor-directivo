"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as EventoPuntero,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { clases } from "./clases";
import { Icono } from "./Icono";
import { elastico, prefiereMenosMovimiento, proyectar, RESORTES } from "./resorte";
import { ResorteCompositor } from "./resorte-compositor";

/**
 * La escena de la pantalla actual. Con Cache Components, Next conserva ocultas (Activity,
 * display: none) hasta tres rutas visitadas, cada una con su [data-escena]: se toma la visible.
 */
function escenaVisible(): HTMLElement | null {
  const escenas = document.querySelectorAll<HTMLElement>("[data-escena]");
  for (const e of escenas) if (e.getClientRects().length > 0) return e;
  return escenas[0] ?? null;
}

/** Las barras del layout quedan debajo del detalle: fuera de alcance mientras está abierto. */
function marcoInerte(si: boolean) {
  for (const b of document.querySelectorAll("[data-marco-fijo]")) b.toggleAttribute("inert", si);
}

export interface PropsPantallaEmpujada {
  /** Hay detalle abierto. */
  abierto: boolean;
  /** Botón "‹ Censo", deslizar a la derecha o Escape. */
  alVolver: () => void;
  /** Título de la barra (aparece al desplazar, como iOS). */
  titulo: string;
  /** Texto del botón de regreso (nombre de la pantalla anterior). */
  volverEtiqueta: string;
  /** Botones a la derecha de la barra. */
  acciones?: ReactNode;
  children: ReactNode;
  /** A partir de qué ancho deja de existir (el escritorio usa Inspector). Por omisión 1024 px. */
  ocultaDesde?: "lg" | "md";
}

/**
 * 7A · Lista → detalle "empujar de lado": la ficha entra por la derecha con un
 * resorte crítico de 0.40 s mientras la lista se corre 28 % a la izquierda y se
 * atenúa 12 %; se regresa con el botón de vidrio "‹ Lista" o deslizando a la
 * derecha desde cualquier punto (sigue al dedo, proyecta la inercia y se puede
 * volver a tomar). Es `buildNav` de la maqueta en modo "push".
 *
 * La lista es la pantalla normal (lo que está en [data-escena]); este
 * componente pinta la ficha encima con su propia barra de vidrio y scroll.
 * Accesibilidad: región con nombre, foco al botón de regreso al abrir y de
 * vuelta al elemento que la abrió al cerrar; Escape regresa.
 */
const sinSuscripcion = () => () => {};

export function PantallaEmpujada({
  abierto,
  alVolver,
  titulo,
  volverEtiqueta,
  acciones,
  children,
  ocultaDesde = "lg",
}: PropsPantallaEmpujada) {
  const capa = useRef<HTMLDivElement>(null);
  const atenuado = useRef<HTMLDivElement>(null);
  const desplazable = useRef<HTMLDivElement>(null);
  const tituloBarra = useRef<HTMLParagraphElement>(null);
  const fondoBarra = useRef<HTMLDivElement>(null);
  const volver = useRef<HTMLButtonElement>(null);
  const origenFoco = useRef<HTMLElement | null>(null);
  const resorte = useRef<ResorteCompositor | null>(null);
  const [montada, setMontada] = useState(abierto);
  const enCliente = useSyncExternalStore(
    sinSuscripcion,
    () => true,
    () => false,
  );
  const idTitulo = useId();
  if (abierto && !montada) setMontada(true);

  const ancho = () => capa.current?.offsetWidth || window.innerWidth;
  /** En el ancho donde no existe (escritorio usa Inspector) no toca la escena. */
  const activaAqui = () =>
    !window.matchMedia(ocultaDesde === "lg" ? "(min-width: 1024px)" : "(min-width: 768px)").matches;

  /**
   * El empuje corre en el COMPOSITOR (resorte-compositor.ts): ficha, velo y escena se mueven solo
   * con transform y opacidad aunque el hilo principal esté pintando la ficha (prueba 1 de Ángel:
   * se sentía entrecortado). Seguir al dedo es `fijar()` (sin animar). Mientras se mueve, la ficha
   * y la escena llevan data-moviendo (su vidrio deja el desenfoque solo durante el movimiento).
   */
  const obtener = () =>
    (resorte.current ??= new ResorteCompositor(
      0,
      RESORTES.empuje,
      () => {
        const c = capa.current;
        const a = atenuado.current;
        if (!c || !a) return [];
        const reducido = prefiereMenosMovimiento();
        const W = ancho();
        const escena = activaAqui() ? escenaVisible() : null;
        const pc = (p: number) => Math.min(1, Math.max(0, p));
        return [
          {
            el: c,
            estilo: (p: number) =>
              // Con movimiento reducido (o nivel Mínimo) solo funde, y rápido: la ficha es opaca
              // del todo en el primer 40 % (no se leen dos pantallas a la vez).
              reducido
                ? { transform: "none", opacity: String(Math.min(1, pc(p) * 2.5)) }
                : { transform: `translate3d(${((1 - p) * W).toFixed(2)}px, 0, 0)`, opacity: "1" },
          },
          { el: a, estilo: (p: number) => ({ opacity: String(0.12 * pc(p)) }) },
          ...(escena && !reducido
            ? [
                {
                  el: escena,
                  estilo: (p: number) => ({
                    transform:
                      pc(p) > 0.001 ? `translate3d(${(-p * W * 0.28).toFixed(2)}px, 0, 0)` : "none",
                  }),
                },
              ]
            : []),
        ];
      },
      (p, moviendo) => {
        const c = capa.current;
        const a = atenuado.current;
        if (!c || !a) return;
        const oculto = p < 0.002 && resorte.current?.destino === 0;
        c.style.visibility = oculto ? "hidden" : "visible";
        a.style.visibility = oculto ? "hidden" : "visible";
        c.toggleAttribute("data-moviendo", moviendo);
        const escena = activaAqui() ? escenaVisible() : null;
        escena?.toggleAttribute("data-moviendo", moviendo);
        if (escena && p < 0.002) escena.style.transform = "";
      },
    ));

  useLayoutEffect(() => {
    if (!montada || !enCliente) return;
    const r = obtener();
    const escena = activaAqui() ? escenaVisible() : null;
    if (abierto) {
      origenFoco.current = document.activeElement as HTMLElement | null;
      if (desplazable.current) desplazable.current.scrollTop = 0;
      escena?.setAttribute("inert", "");
      if (escena) marcoInerte(true);
      r.ir(1, RESORTES.empuje);
      if (escena) volver.current?.focus({ preventScroll: true });
    } else {
      escena?.removeAttribute("inert");
      marcoInerte(false);
      r.ir(0, {
        ...RESORTES.empuje,
        alReposo: () => {
          if (escena) escena.style.transform = "";
          setMontada(false);
          if (escena) origenFoco.current?.focus({ preventScroll: true });
        },
      });
    }
    // obtener es estable a efectos de la animación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, montada, enCliente]);

  useEffect(
    () => () => {
      resorte.current?.detener();
      const escena = escenaVisible();
      escena?.removeAttribute("inert");
      marcoInerte(false);
      if (escena) escena.style.transform = "";
    },
    [],
  );

  // Barra: el título aparece y el vidrio se materializa al desplazar.
  function alDesplazar() {
    const y = desplazable.current?.scrollTop ?? 0;
    const t = Math.min(1, Math.max(0, (y - 20) / 30));
    // El material llega en los primeros pixeles (como la barra de Pantalla, f1-cierre-piso).
    if (fondoBarra.current) fondoBarra.current.style.opacity = String(Math.min(1, y / 8));
    if (tituloBarra.current) {
      tituloBarra.current.style.opacity = String(t);
      tituloBarra.current.style.transform = `translate3d(0, ${((1 - t) * 6).toFixed(2)}px, 0)`;
    }
  }

  // Deslizar a la derecha para volver (umbral 8 px, solo hacia la derecha).
  const gesto = useRef<{
    id: number;
    x0: number;
    y0: number;
    p0: number;
    tomado: boolean;
    muestras: { x: number; t: number }[];
  } | null>(null);
  function alPresionar(e: EventoPuntero<HTMLDivElement>) {
    if (e.button > 0) return;
    if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable='true']"))
      return;
    gesto.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      p0: obtener().x,
      tomado: false,
      muestras: [],
    };
  }
  function alMover(e: EventoPuntero<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.tomado) {
      if (Math.abs(dy) > 8 * 1.6 && Math.abs(dy) > Math.abs(dx)) {
        gesto.current = null;
        return;
      }
      if (dx < 8 || dx < Math.abs(dy)) return;
      g.tomado = true;
      g.x0 = e.clientX;
      const r = obtener();
      r.detener();
      g.p0 = r.x;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    g.muestras.push({ x: e.clientX, t: performance.now() });
    if (g.muestras.length > 8) g.muestras.shift();
    let p = g.p0 - (e.clientX - g.x0) / ancho();
    if (p > 1) p = 1 + elastico(p - 1, 1, 0.1);
    obtener().fijar(p);
  }
  function alSoltar(e: EventoPuntero<HTMLDivElement>) {
    const g = gesto.current;
    gesto.current = null;
    if (!g?.tomado || g.id !== e.pointerId) return;
    const tragar = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    document.addEventListener("click", tragar, { capture: true, once: true });
    window.setTimeout(() => document.removeEventListener("click", tragar, { capture: true }), 60);
    const m = g.muestras;
    const dt = m.length > 1 ? (m[m.length - 1].t - m[0].t) / 1000 : 0;
    const vx = dt > 0 ? (m[m.length - 1].x - m[0].x) / dt : 0;
    const W = ancho();
    const r = obtener();
    const proyectado = (1 - r.x) * W + proyectar(vx, 0.995);
    if (proyectado > W * 0.5 || vx > 700) {
      // La inercia del dedo pasa al resorte de salida (sin costura entre gesto y animación).
      r.impulsar(-vx / W);
      alVolver();
    } else r.ir(1, { ...RESORTES.empuje, velocidad: -vx / W });
  }

  // En el servidor no hay document.body: si la ficha llega abierta (p. ej. /censo?paciente=…),
  // el portal se pinta al hidratar (antes, el render en servidor lanzaba "document is not defined").
  if (!montada || !enCliente) return null;
  // Fuera de [data-escena]: la escena se desplaza y queda inerte mientras la ficha está encima.
  return createPortal(
    <>
      <div
        ref={atenuado}
        aria-hidden="true"
        style={{ opacity: 0, visibility: "hidden" }}
        className={clases(
          "pointer-events-none fixed inset-0 z-[21] bg-black",
          ocultaDesde === "lg" ? "lg:hidden" : "md:hidden",
        )}
      />
      <div
        ref={capa}
        role="region"
        aria-labelledby={idTitulo}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            alVolver();
          }
        }}
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        style={{ visibility: "hidden", transform: "translate3d(100%,0,0)" }}
        className={clases(
          "fixed inset-0 z-[22] touch-pan-y bg-fondo shadow-[-10px_0_30px_-6px_var(--sombra-2)] will-change-transform",
          "md:left-(--reserva-barra-lateral)",
          ocultaDesde === "lg" ? "lg:hidden" : "md:hidden",
        )}
      >
        <div
          ref={desplazable}
          onScroll={alDesplazar}
          className="absolute inset-0 overflow-y-auto overscroll-contain pt-[calc(var(--zona-superior)+3.75rem)] pb-[calc(env(safe-area-inset-bottom)+7rem)]"
        >
          {children}
        </div>
        {/* Barra de vidrio: aparece al desplazar; botón de regreso siempre visible. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[calc(var(--zona-superior)+3.75rem)]">
          {/* El material cubre toda la barra y se desvanece DEBAJO de ella: lo que pasa por
              detrás (las pestañas de la ficha) no se lee encimado con el título ni con «‹ Censo»
              (f1-cierre-piso; antes se desvanecía desde el 70 % de la barra). */}
          <div
            ref={fondoBarra}
            style={{ opacity: 0 }}
            className="vidrio vidrio-barra absolute inset-x-0 top-0 -bottom-4 rounded-none! shadow-none! [mask-image:linear-gradient(#000_calc(100%-1rem),transparent)] before:hidden"
          />
          {/* Regreso · título · acciones en tres columnas: el título se acorta entre los dos
              botones y nunca queda debajo de «‹ Censo» (D5); sigue centrado si caben. */}
          <div className="absolute inset-x-0 top-[calc(var(--zona-superior)+0.625rem)] grid grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-2 pr-3 pl-2.5">
            <button
              ref={volver}
              type="button"
              onClick={alVolver}
              className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio pointer-events-auto inline-flex h-10 items-center gap-0.5 justify-self-start rounded-full pr-3.5 pl-2 text-cuerpo text-acento"
            >
              <Icono nombre="chevron-derecha" tamano={20} grosor={2.4} className="rotate-180" />
              {volverEtiqueta}
            </button>
            <p
              ref={tituloBarra}
              id={idTitulo}
              style={{ opacity: 0 }}
              className="texto-sobre-vidrio min-w-0 truncate text-center text-encabezado text-texto"
            >
              {titulo}
            </p>
            <div className="pointer-events-auto flex gap-2 justify-self-end">{acciones}</div>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
