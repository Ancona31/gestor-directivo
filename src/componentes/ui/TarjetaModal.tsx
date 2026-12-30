"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as EventoPuntero,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import {
  elastico,
  prefiereMenosMovimiento,
  proyectar,
  RESORTES,
  velocidadDeMuestras,
} from "./resorte";
import { ResorteCompositor } from "./resorte-compositor";
import { cancelPropio } from "./cancelar-dialogo";
import { mostrarDialogo, olvidarTurno } from "./orden-de-dialogos";

const enfocables =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Recorrido vertical de la tarjeta entre cerrada (0) y abierta (1), como la maqueta. */
const RECORRIDO = 140;

export interface PropsTarjetaModal {
  abierto: boolean;
  /** Escape, tocar el velo o arrastrar hacia abajo. */
  alCerrar: () => void;
  /** Se pasan tal cual al <dialog>. */
  role?: "dialog" | "alertdialog";
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  /** Si es false, el velo y el arrastre no cierran (formularios con cambios). */
  cerrarConGesto?: boolean;
  /** Ancho máximo en px (siempre deja 16 px a cada lado). */
  ancho?: number;
  /** Clases extra de la tarjeta (radio, padding). */
  className?: string;
  /** Material de la tarjeta. Por omisión, el gris agrupado de la maqueta. */
  fondo?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * 2C + 3B · Modal como tarjeta centrada que crece y se materializa (resorte
 * 0.8 · 0.40 s al abrir, crítico al cerrar) sobre un velo del 22 % que desenfoca
 * 7 px la pantalla de atrás, sin retraerla. Se arrastra: hacia abajo la cierra
 * (con inercia proyectada) y se puede volver a tomar a media animación. Es el
 * `buildModal` de la maqueta con forma "card".
 *
 * Accesibilidad: <dialog> modal nativo (fondo inerte), foco atrapado con Tab,
 * Escape cierra y el foco vuelve a quien abrió. Con movimiento reducido solo funde.
 */
export function TarjetaModal({
  abierto,
  alCerrar,
  role = "dialog",
  cerrarConGesto = true,
  ancho = 540,
  className,
  fondo = "bg-superficie-hundida",
  style,
  children,
  ...aria
}: PropsTarjetaModal) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const tarjeta = useRef<HTMLDivElement>(null);
  const velo = useRef<HTMLDivElement>(null);
  const resorte = useRef<ResorteCompositor | null>(null);
  const abiertoRef = useRef(abierto);
  const [montado, setMontado] = useState(abierto);
  if (abierto && !montado) setMontado(true);

  // Un solo resorte por tarjeta, en el COMPOSITOR (solo transform y opacidad): mueve tarjeta y
  // velo aunque el hilo principal esté ocupado; el arrastre lo sigue con fijar().
  const obtener = () =>
    (resorte.current ??= new ResorteCompositor(
      0,
      RESORTES.modal,
      () => {
        const t = tarjeta.current;
        const v = velo.current;
        if (!t || !v) return [];
        return [
          {
            el: t,
            estilo: (p: number) => {
              const pc = Math.min(1, Math.max(0, p));
              if (prefiereMenosMovimiento())
                return { transform: "translate3d(0,0,0)", opacity: pc.toFixed(4) };
              const s = 0.86 + 0.14 * Math.min(1.15, Math.max(0, p));
              return {
                transform: `translate3d(0, ${((1 - p) * RECORRIDO).toFixed(2)}px, 0) scale(${s.toFixed(4)})`,
                opacity: Math.min(1, Math.max(0, p * 2.4)).toFixed(4),
              };
            },
          },
          {
            el: v,
            estilo: (p: number) => ({ opacity: Math.min(1, Math.max(0, p)).toFixed(4) }),
          },
        ];
      },
      (p) => {
        const t = tarjeta.current;
        if (t)
          t.style.visibility = p <= 0.001 && resorte.current?.destino === 0 ? "hidden" : "visible";
      },
    ));

  useLayoutEffect(() => {
    const d = dialogo.current;
    // Al día desde aquí (no en el efecto de abajo): el alReposo de la salida lo consulta y puede
    // llegar antes de que corran los efectos.
    abiertoRef.current = abierto;
    if (!d || !montado) return;
    if (!abierto) olvidarTurno(d);
    const r = obtener();
    if (abierto && d.open && d.inert) {
      // Se pidió abrir otra vez A MEDIA SALIDA (p. ej. al volver del recorte de una foto justo
      // después de cerrarse): la salida se interrumpe y la tarjeta regresa desde donde va. Antes
      // la salida terminaba y cerraba el <dialog> con `abierto` en true (como en Hoja, t2).
      d.inert = false;
      r.ir(1, RESORTES.modal);
    } else if (abierto && !d.open) {
      d.inert = false;
      mostrarDialogo(d);
      r.fijar(0);
      r.ir(1, RESORTES.modal);
    } else if (!abierto && d.open) {
      // Lo que sale ya no recibe foco ni toques desde el primer cuadro de la salida.
      d.inert = true;
      // Con la velocidad presente (o la del dedo al soltar: impulsar).
      r.ir(0, {
        ...RESORTES.modalCierre,
        alReposo: () => {
          if (abiertoRef.current) return;
          if (d.open) d.close();
          setMontado(false);
        },
      });
    } else if (!abierto) {
      // La pantalla se ocultó a media salida y su <dialog> ya se cerró: al volver no queda nada.
      r.fijar(0);
      r.ir(0, { alReposo: () => setMontado(false) });
    }
  }, [abierto, montado]);

  useEffect(() => {
    abiertoRef.current = abierto;
  }, [abierto]);
  useEffect(() => () => resorte.current?.detener(), []);
  // Next conserva la ruta anterior oculta (<Activity>) y al ocultarla corre estas limpiezas: el
  // resorte de salida se detiene y su alReposo (que cerraba el <dialog>) ya no llega. Un <dialog>
  // modal que se queda abierto deja inerte TODA la página nueva: la app "se traba" (punto 32 del
  // 2-dic: elegir a quién registrar la ausencia en Guardias cierra la tarjeta y navega a la vez).
  // Se cierra aquí; si la ruta vuelve a mostrarse abierta, el efecto de arriba lo abre otra vez.
  useLayoutEffect(
    () => () => {
      const d = dialogo.current;
      if (d?.open) d.close();
    },
    [],
  );

  /** Pide cerrar; si quien abrió no cierra (p. ej. pide confirmar), la tarjeta vuelve a su sitio. */
  function pedirCierre() {
    alCerrar();
    window.setTimeout(() => {
      if (abiertoRef.current && dialogo.current?.open) obtener().ir(1, RESORTES.modal);
    }, 80);
  }

  // ── Arrastre (cualquier puntero): umbral 6 px en vertical, como la maqueta ──
  const gesto = useRef<{
    id: number;
    y0: number;
    x0: number;
    p0: number;
    tomado: boolean;
    muestras: { valor: number; t: number }[];
  } | null>(null);

  function alPresionar(e: EventoPuntero<HTMLDivElement>) {
    if (e.button > 0) return;
    const objetivo = e.target as HTMLElement;
    if (
      objetivo.closest(
        "input, textarea, select, button, a, [contenteditable='true'], [data-sin-arrastre]",
      )
    )
      return;
    const r = obtener();
    gesto.current = {
      id: e.pointerId,
      y0: e.clientY,
      x0: e.clientX,
      p0: r.x,
      tomado: false,
      muestras: [],
    };
  }
  function alMover(e: EventoPuntero<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || e.pointerId !== g.id) return;
    const dy = e.clientY - g.y0;
    if (!g.tomado) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(e.clientX - g.x0)) return;
      // Contenido desplazable que aún puede subir: es scroll, no arrastre.
      const desplazable = (e.target as HTMLElement).closest<HTMLElement>("[data-desplazable]");
      if (desplazable && desplazable.scrollTop > 0) {
        gesto.current = null;
        return;
      }
      g.tomado = true;
      g.y0 = e.clientY;
      const r = obtener();
      r.detener();
      g.p0 = r.x;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* sin captura: el gesto sigue mientras el puntero esté encima */
      }
    }
    let p = g.p0 - (e.clientY - g.y0) / RECORRIDO;
    if (p > 1) p = 1 + elastico((p - 1) * RECORRIDO, RECORRIDO, 0.35) / RECORRIDO;
    g.muestras.push({ valor: e.clientY, t: performance.now() });
    if (g.muestras.length > 10) g.muestras.shift();
    obtener().fijar(p);
  }
  function alSoltar(e: EventoPuntero<HTMLDivElement>) {
    const g = gesto.current;
    gesto.current = null;
    if (!g?.tomado || e.pointerId !== g.id) return;
    const r = obtener();
    const vy = velocidadDeMuestras(g.muestras, performance.now());
    const proyectado = r.x - proyectar(vy, 0.995) / RECORRIDO;
    if (cerrarConGesto && (proyectado < 0.55 || vy > 900)) {
      r.impulsar(-vy / RECORRIDO);
      pedirCierre();
    } else r.ir(1, { ...RESORTES.modal, velocidad: -vy / RECORRIDO });
  }

  function alTeclear(evento: KeyboardEvent<HTMLDialogElement>) {
    if (evento.key !== "Tab" || !dialogo.current) return;
    const elementos = Array.from(dialogo.current.querySelectorAll<HTMLElement>(enfocables)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (elementos.length === 0) return;
    const primero = elementos[0];
    const ultimo = elementos[elementos.length - 1];
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  if (!montado) return null;
  return (
    <dialog
      ref={dialogo}
      role={role === "alertdialog" ? "alertdialog" : undefined}
      aria-labelledby={aria["aria-labelledby"]}
      aria-describedby={aria["aria-describedby"]}
      onCancel={(e) => {
        if (!cancelPropio(e)) return;
        e.preventDefault();
        pedirCierre();
      }}
      onKeyDown={alTeclear}
      className="fixed inset-0 m-0 grid h-full max-h-none w-full max-w-none place-items-center overflow-hidden bg-transparent p-4 text-texto backdrop:bg-transparent"
    >
      <div
        ref={velo}
        aria-hidden="true"
        onClick={() => cerrarConGesto && pedirCierre()}
        style={{ opacity: 0 }}
        className="velo-desenfocado absolute inset-0 will-change-[opacity]"
      />
      <div
        ref={tarjeta}
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        style={{ visibility: "hidden", width: `min(100%, ${ancho}px)`, ...style }}
        className={clases(
          "esquina-continua relative flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden",
          fondo,
          className ?? "rounded-[2.125rem]",
          "shadow-[0_0_0_0.5px_var(--vidrio-canto),0_24px_60px_-16px_var(--sombra-3),0_8px_20px_-8px_var(--sombra-2)]",
          "will-change-[transform,opacity]",
        )}
      >
        {children}
      </div>
    </dialog>
  );
}
