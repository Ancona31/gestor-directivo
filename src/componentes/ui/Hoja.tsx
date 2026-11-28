"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type PointerEvent as EventoPuntero,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";
import {
  animarResorte,
  elastico,
  masCercano,
  prefiereMenosMovimiento,
  proyectar,
  resorteDeTokens,
  resorteInerciaDeTokens,
  tokenNumero,
  velocidadDeMuestras,
  type AnimacionResorte,
} from "./resorte";

export type Detente = "media" | "completa";

export interface PropsHoja {
  abierto: boolean;
  /** Se llama al arrastrar hacia abajo, tocar el velo, pulsar Escape o "Cerrar". */
  alCerrar: () => void;
  titulo: ReactNode;
  /** Subtítulo bajo el título. */
  descripcion?: ReactNode;
  children?: ReactNode;
  /** Pie fijo (botones). En móvil van apilados a todo lo ancho. */
  acciones?: ReactNode;
  /** Botón a la izquierda de la barra (p. ej. "Cancelar"). Si se omite, hay una × a la derecha. */
  accionIzquierda?: ReactNode;
  /** Botón a la derecha de la barra (p. ej. "Listo"). Reemplaza la ×. */
  accionDerecha?: ReactNode;
  /** Detentes en el teléfono. El primero es donde abre. Por omisión, solo "completa". */
  detentes?: Detente[];
  /** Ancho de la ventana en tableta y escritorio. */
  tamano?: "chico" | "mediano" | "grande";
  /** Si es false, ni el velo ni arrastrar cierran (formularios con cambios). */
  cerrarConGesto?: boolean;
  /** Título centrado en la barra (iOS) o grande a la izquierda. */
  estiloTitulo?: "barra" | "grande";
}

const anchos = { chico: 400, mediano: 540, grande: 720 } as const;
const MEDIA = 0.52; // fracción de la pantalla del detente medio

const enfocables =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function esTelefono() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
}

/**
 * Hoja de iOS. En el teléfono sube desde abajo con asa, detentes (media y
 * completa), se arrastra 1:1 con el dedo, proyecta la inercia al soltar y la
 * entrega a un resorte; se puede agarrar a media animación. El fondo se atenúa
 * y la pantalla de atrás se encoge un poco (elemento con [data-escena]).
 * En tableta y escritorio es una ventana centrada que aparece con un resorte.
 *
 * Accesibilidad: <dialog> modal nativo (fondo inerte), foco atrapado, Escape
 * cierra y el foco vuelve a quien abrió. Con movimiento reducido solo funde.
 */
export function Hoja({
  abierto,
  alCerrar,
  titulo,
  descripcion,
  children,
  acciones,
  accionIzquierda,
  accionDerecha,
  detentes = ["completa"],
  tamano = "mediano",
  cerrarConGesto = true,
  estiloTitulo = "barra",
}: PropsHoja) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const velo = useRef<HTMLDivElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  const idDescripcion = useId();

  // Posición: en teléfono, y en px desde arriba del panel (0 = completa, alto = cerrada).
  // En escritorio, progreso 0..1.
  const pos = useRef(0);
  const anim = useRef<AnimacionResorte | null>(null);
  const modoTel = useRef(true);
  const alto = useRef(800);
  const gesto = useRef<{
    y0: number;
    p0: number;
    tomado: boolean;
    muestras: { valor: number; t: number }[];
  } | null>(null);
  const velocidadSalida = useRef(0);
  const escalas = useRef({ media: 0.98, completa: 0.935, ventana: 0.965 });

  const posiciones = useCallback(() => {
    const h = alto.current;
    const lista = detentes.map((d) => (d === "completa" ? 0 : Math.round(h * (1 - MEDIA))));
    return { abiertas: lista, cerrada: h, media: Math.round(h * (1 - MEDIA)) };
  }, [detentes]);

  const pintar = useCallback(
    (valor: number) => {
      pos.current = valor;
      const p = panel.current;
      const v = velo.current;
      if (!p || !v) return;
      // 3B: sin retracción de fábrica (escalas = 1): la escena no se toca.
      const retrae =
        escalas.current.media < 0.999 ||
        escalas.current.completa < 0.999 ||
        escalas.current.ventana < 0.999;
      const escena = retrae ? document.querySelector<HTMLElement>("[data-escena]") : null;
      if (modoTel.current) {
        const { cerrada, media } = posiciones();
        const y = valor < 0 ? elastico(valor, alto.current) : valor;
        p.style.transform = `translate3d(0, ${y}px, 0)`;
        const visible = Math.max(
          0,
          Math.min(
            1,
            (cerrada - valor) / Math.max(1, cerrada - (detentes.includes("media") ? media : 0)),
          ),
        );
        v.style.opacity = String(visible);
        // Atrás: se retrae un poco al aparecer la hoja y más al llegar a pantalla completa (como iOS).
        const haciaCompleta = detentes.includes("completa")
          ? Math.max(0, Math.min(1, detentes.includes("media") ? (media - valor) / media : visible))
          : 0;
        const k = Math.min(1, visible);
        if (escena) {
          const activo = k > 0.001;
          escena.style.transformOrigin = `50% ${window.scrollY + window.innerHeight * 0.3}px`;
          escena.style.transform = activo
            ? `translate3d(0, ${haciaCompleta * 10}px, 0) scale(${1 - (1 - escalas.current.media) * k - (escalas.current.media - escalas.current.completa) * haciaCompleta})`
            : "";
          // Radio y recorte fijos (no se animan: solo transform cambia por cuadro).
          if (activo !== (escena.dataset.retraida === "1")) {
            escena.dataset.retraida = activo ? "1" : "";
            escena.style.borderRadius = activo ? "14px" : "";
            escena.style.overflow = activo ? "clip" : "";
          }
        }
      } else {
        const t = Math.max(0, Math.min(1.2, valor));
        const k = Math.min(1, t);
        p.style.transform = `translate3d(0, ${(1 - t) * 24}px, 0) scale(${0.94 + 0.06 * k})`;
        p.style.opacity = String(Math.min(1, t * 1.6));
        v.style.opacity = String(k);
        if (escena) {
          escena.style.transformOrigin = `50% ${window.scrollY + window.innerHeight / 2}px`;
          escena.style.transform =
            k > 0.001 ? `scale(${1 - (1 - escalas.current.ventana) * k})` : "";
          escena.style.borderRadius = "";
        }
      }
    },
    [detentes, posiciones],
  );

  const animarA = useCallback(
    (destino: number, velocidad = 0, alTerminar?: () => void) => {
      const desde = anim.current ? anim.current.detener().valor : pos.current;
      const fuerte = Math.abs(velocidad) > 300;
      anim.current = animarResorte({
        desde,
        hasta: destino,
        velocidad,
        parametros: fuerte && modoTel.current ? resorteInerciaDeTokens() : resorteDeTokens(),
        alCuadro: pintar,
        alTerminar,
        umbral: modoTel.current ? 0.5 : 0.002,
      });
    },
    [pintar],
  );

  const limpiarEscena = () => {
    const escena = document.querySelector<HTMLElement>("[data-escena]");
    if (escena) {
      escena.style.transform = "";
      escena.style.borderRadius = "";
      escena.style.overflow = "";
      escena.dataset.retraida = "";
    }
    document.documentElement.style.removeProperty("background");
  };

  // Abrir y cerrar.
  useLayoutEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (abierto && !d.open) {
      modoTel.current = esTelefono();
      escalas.current = {
        media: tokenNumero("--escala-fondo-hoja-media", 0.98),
        completa: tokenNumero("--escala-fondo-hoja", 0.935),
        ventana: tokenNumero("--escala-fondo-ventana", 0.965),
      };
      alto.current = window.innerHeight;
      d.showModal();
      if (modoTel.current && escalas.current.completa < 0.999)
        document.documentElement.style.background = "#000";
      const reducido = prefiereMenosMovimiento();
      if (modoTel.current) {
        const inicial = posiciones().abiertas[0];
        if (reducido) {
          pintar(inicial);
          panel.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
        } else {
          pintar(posiciones().cerrada);
          animarA(inicial);
        }
      } else if (reducido) {
        pintar(1);
      } else {
        pintar(0);
        animarA(1);
      }
      return;
    }
    if (!abierto && d.open) {
      const terminar = () => {
        anim.current = null;
        limpiarEscena();
        if (d.open) d.close();
      };
      if (prefiereMenosMovimiento()) {
        terminar();
        return;
      }
      const v = velocidadSalida.current;
      velocidadSalida.current = 0;
      animarA(modoTel.current ? posiciones().cerrada : 0, v, terminar);
    }
  }, [abierto, animarA, pintar, posiciones]);

  useEffect(
    () => () => {
      anim.current?.detener();
      limpiarEscena();
    },
    [],
  );

  function pedirCierre(velocidad = 0) {
    velocidadSalida.current = velocidad;
    alCerrar();
    // Si quien abrió no cierra (p. ej. pide confirmar), la hoja vuelve a su sitio.
    window.setTimeout(() => {
      if (dialogo.current?.open && abiertoRef.current)
        animarA(modoTel.current ? posiciones().abiertas[0] : 1);
    }, 80);
  }
  const abiertoRef = useRef(abierto);
  useEffect(() => {
    abiertoRef.current = abierto;
  }, [abierto]);

  // ── Gesto de arrastre (solo teléfono) ──
  // Se escucha en el documento: así el dedo puede salir del panel sin perder el gesto
  // y los botones de dentro siguen recibiendo su clic normal.
  function alPresionar(e: EventoPuntero<HTMLDivElement>) {
    if (!modoTel.current || e.button !== 0) return;
    const objetivo = e.target as HTMLElement;
    if (objetivo.closest("input, textarea, select, [contenteditable='true']")) return;
    const desplazable = cuerpo.current;
    if (desplazable && desplazable.contains(objetivo) && desplazable.scrollTop > 0) return;
    gesto.current = { y0: e.clientY, p0: pos.current, tomado: false, muestras: [] };
    const mover = (ev: PointerEvent) => alMover(ev);
    const soltar = () => {
      document.removeEventListener("pointermove", mover);
      document.removeEventListener("pointerup", soltar);
      document.removeEventListener("pointercancel", soltar);
      alSoltar();
    };
    document.addEventListener("pointermove", mover);
    document.addEventListener("pointerup", soltar);
    document.addEventListener("pointercancel", soltar);
  }
  function alMover(e: PointerEvent) {
    const g = gesto.current;
    if (!g) return;
    const dy = e.clientY - g.y0;
    if (!g.tomado) {
      if (Math.abs(dy) < 10) return;
      // Hacia arriba dentro de contenido desplazable a pantalla completa: es scroll.
      if (dy < 0 && pos.current <= 0 && cuerpo.current?.contains(e.target as Node)) {
        gesto.current = null;
        return;
      }
      g.tomado = true;
      g.y0 = e.clientY;
      document.getSelection()?.removeAllRanges();
      document.body.style.userSelect = "none";
      // Agarrar a media animación: se detiene donde va y sigue al dedo.
      if (anim.current) {
        g.p0 = anim.current.detener().valor;
        anim.current = null;
      } else g.p0 = pos.current;
    }
    const valor = g.p0 + (e.clientY - g.y0);
    g.muestras.push({ valor, t: performance.now() });
    if (g.muestras.length > 10) g.muestras.shift();
    pintar(valor);
  }
  function alSoltar() {
    const g = gesto.current;
    gesto.current = null;
    if (!g?.tomado) return;
    document.body.style.userSelect = "";
    // Evita que el clic que sigue al arrastre active un botón.
    const tragar = (ev: MouseEvent) => ev.stopPropagation();
    document.addEventListener("click", tragar, { capture: true, once: true });
    window.setTimeout(() => document.removeEventListener("click", tragar, { capture: true }), 60);
    const v = velocidadDeMuestras(g.muestras, performance.now());
    const { abiertas, cerrada } = posiciones();
    const proyectado = pos.current + proyectar(v);
    const candidatos = cerrarConGesto ? [...abiertas, cerrada] : abiertas;
    const destino = masCercano(proyectado, candidatos);
    if (destino === cerrada) pedirCierre(v);
    else animarA(destino, v);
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

  const botonCerrar = (
    <button
      type="button"
      onClick={() => pedirCierre()}
      aria-label="Cerrar"
      className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1 after:content-['']"
    >
      <Icono nombre="cruz" tamano={17} grosor={2.4} />
    </button>
  );

  return (
    <dialog
      ref={dialogo}
      aria-labelledby={idTitulo}
      aria-describedby={descripcion ? idDescripcion : undefined}
      onCancel={(e) => {
        e.preventDefault();
        pedirCierre();
      }}
      onKeyDown={alTeclear}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-texto backdrop:bg-transparent"
    >
      <div
        ref={velo}
        aria-hidden="true"
        onClick={() => cerrarConGesto && pedirCierre()}
        className="velo-desenfocado absolute inset-0 opacity-0 will-change-[opacity]"
      />
      <div
        ref={panel}
        data-elevado
        onPointerDown={alPresionar}
        style={{ ["--ancho-hoja" as string]: `${anchos[tamano]}px` }}
        className={clases(
          "material-hoja absolute flex flex-col shadow-modal will-change-transform",
          // Teléfono: hoja desde abajo, esquinas superiores grandes.
          "inset-x-0 bottom-0 top-[max(env(safe-area-inset-top),0.625rem)] rounded-t-hoja",
          // Tableta y escritorio: ventana centrada.
          "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[min(86dvh,52rem)] sm:w-[min(calc(100vw-3rem),var(--ancho-hoja))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-hoja",
          "esquina-continua",
        )}
      >
        {/* Contenedor que absorbe el translate de JS en escritorio sin romper el centrado. */}
        <div className="flex min-h-0 flex-1 flex-col sm:max-h-[min(86dvh,52rem)]">
          <div
            aria-hidden="true"
            className="mx-auto mt-[5px] h-[5px] w-9 shrink-0 rounded-full bg-texto-cuaternario sm:hidden"
          />
          {estiloTitulo === "barra" ? (
            <header className="grid min-h-[3.25rem] shrink-0 touch-none select-none grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-1.5 sm:pt-3">
              <div className="flex justify-start">{accionIzquierda}</div>
              <div className="flex min-w-0 flex-col items-center text-center">
                <h2 id={idTitulo} className="truncate text-encabezado text-texto">
                  {titulo}
                </h2>
                {descripcion ? (
                  <p id={idDescripcion} className="text-pie text-texto-secundario">
                    {descripcion}
                  </p>
                ) : null}
              </div>
              <div className="flex justify-end">
                {accionDerecha ?? (accionIzquierda ? null : botonCerrar)}
              </div>
            </header>
          ) : (
            <header className="flex shrink-0 touch-none items-start select-none gap-3 px-5 pt-3 pb-1 sm:pt-5">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h2 id={idTitulo} className="text-titulo-2 text-texto">
                  {titulo}
                </h2>
                {descripcion ? (
                  <p id={idDescripcion} className="text-subencabezado text-texto-secundario">
                    {descripcion}
                  </p>
                ) : null}
              </div>
              {accionDerecha ?? botonCerrar}
            </header>
          )}
          <div
            ref={cuerpo}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-4 sm:px-5"
          >
            {children}
          </div>
          {acciones ? (
            <footer className="flex shrink-0 flex-col-reverse gap-2.5 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-5 sm:pb-5">
              {acciones}
            </footer>
          ) : (
            <div className="shrink-0 pb-[env(safe-area-inset-bottom)]" />
          )}
        </div>
      </div>
    </dialog>
  );
}
