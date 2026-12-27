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
  elastico,
  masCercano,
  prefiereMenosMovimiento,
  proyectar,
  resorteDeTokens,
  resorteInerciaDeTokens,
  tokenNumero,
  velocidadDeMuestras,
} from "./resorte";
import { ResorteCompositor, type EstiloCompositor } from "./resorte-compositor";
import { cancelPropio } from "./cancelar-dialogo";
import { mostrarDialogo, olvidarTurno } from "./orden-de-dialogos";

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
  /** En el teléfono mide lo que su contenido, hasta el alto de la pantalla (con el detente «completa»). */
  justa?: boolean;
  /** Ancho de la ventana en tableta y escritorio («amplio»: vista previa de un documento). */
  tamano?: "chico" | "mediano" | "grande" | "amplio";
  /** Si es false, ni el velo ni arrastrar cierran (formularios con cambios). */
  cerrarConGesto?: boolean;
  /** Título centrado en la barra (iOS) o grande a la izquierda. */
  estiloTitulo?: "barra" | "grande";
  /**
   * Título de la barra que da vuelta en vez de recortarse (el nombre completo de una persona: a
   * 360 px un nombre largo no se corta; regla de colisiones de Acceso).
   */
  tituloLargo?: boolean;
}

const anchos = { chico: 400, mediano: 540, grande: 720, amplio: 1180 } as const;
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
  justa = false,
  tamano = "mediano",
  cerrarConGesto = true,
  estiloTitulo = "barra",
  tituloLargo = false,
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
  /** Resorte en el compositor (solo transform y opacidad); uno por modo (teléfono/ventana). */
  const anim = useRef<{ tel: boolean; r: ResorteCompositor } | null>(null);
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

  /**
   * Lo que se ve para una posición: estilos del compositor (panel, velo y, si se retrae, la
   * escena de atrás) y si la escena está retraída. Función pura del valor: la usan el dedo
   * (pintar, sin animar) y el resorte del compositor (fotogramas clave).
   */
  const estilos = useCallback(
    (valor: number) => {
      // 3B: sin retracción de fábrica (escalas = 1): la escena no se toca.
      const retrae =
        escalas.current.media < 0.999 ||
        escalas.current.completa < 0.999 ||
        escalas.current.ventana < 0.999;
      let panelE: EstiloCompositor;
      let veloE: EstiloCompositor;
      let escenaE: EstiloCompositor | null = null;
      let activa = false;
      if (modoTel.current) {
        const { cerrada, media } = posiciones();
        const y = valor < 0 ? elastico(valor, alto.current) : valor;
        panelE = { transform: `translate3d(0, ${y.toFixed(2)}px, 0)`, opacity: "1" };
        const visible = Math.max(
          0,
          Math.min(
            1,
            (cerrada - valor) / Math.max(1, cerrada - (detentes.includes("media") ? media : 0)),
          ),
        );
        veloE = { opacity: visible.toFixed(4) };
        // Atrás: se retrae un poco al aparecer la hoja y más al llegar a pantalla completa (como iOS).
        const haciaCompleta = detentes.includes("completa")
          ? Math.max(0, Math.min(1, detentes.includes("media") ? (media - valor) / media : visible))
          : 0;
        const k = Math.min(1, visible);
        activa = k > 0.001;
        if (retrae)
          escenaE = {
            transform: activa
              ? `translate3d(0, ${haciaCompleta * 10}px, 0) scale(${1 - (1 - escalas.current.media) * k - (escalas.current.media - escalas.current.completa) * haciaCompleta})`
              : "none",
          };
      } else {
        const t = Math.max(0, Math.min(1.2, valor));
        const k = Math.min(1, t);
        panelE = {
          transform: `translate3d(0, ${((1 - t) * 24).toFixed(2)}px, 0) scale(${(0.94 + 0.06 * k).toFixed(4)})`,
          opacity: Math.min(1, t * 1.6).toFixed(4),
        };
        veloE = { opacity: k.toFixed(4) };
        activa = k > 0.001;
        if (retrae)
          escenaE = {
            transform: activa ? `scale(${1 - (1 - escalas.current.ventana) * k})` : "none",
          };
      }
      return { panel: panelE, velo: veloE, escena: escenaE, activa };
    },
    [detentes, posiciones],
  );

  /** Lo que no es del compositor: origen y recorte fijos de la escena retraída. */
  const prepararEscena = useCallback((activa: boolean) => {
    const escena = document.querySelector<HTMLElement>("[data-escena]");
    if (!escena) return null;
    escena.style.transformOrigin = modoTel.current
      ? `50% ${window.scrollY + window.innerHeight * 0.3}px`
      : `50% ${window.scrollY + window.innerHeight / 2}px`;
    // Radio y recorte fijos (no se animan: solo transform cambia por cuadro).
    if (modoTel.current && activa !== (escena.dataset.retraida === "1")) {
      escena.dataset.retraida = activa ? "1" : "";
      escena.style.borderRadius = activa ? "14px" : "";
      escena.style.overflow = activa ? "clip" : "";
    }
    if (!modoTel.current) escena.style.borderRadius = "";
    return escena;
  }, []);

  const aplicar = (el: HTMLElement | null, e: EstiloCompositor | null) => {
    if (!el || !e) return;
    if (e.transform !== undefined) el.style.transform = e.transform === "none" ? "" : e.transform;
    if (e.opacity !== undefined) el.style.opacity = e.opacity;
  };

  /** Pinta sin animar (sigue al dedo, o el estado inicial). */
  const pintar = useCallback(
    (valor: number) => {
      pos.current = valor;
      const e = estilos(valor);
      aplicar(panel.current, e.panel);
      aplicar(velo.current, e.velo);
      if (e.escena) aplicar(prepararEscena(e.activa), e.escena);
    },
    [estilos, prepararEscena],
  );

  /** Resorte del compositor para el modo actual (las posiciones y estilos se leen al moverse). */
  const resorte = useCallback(() => {
    if (anim.current?.tel !== modoTel.current) {
      anim.current?.r.detener();
      const tel = modoTel.current;
      const r = new ResorteCompositor(
        pos.current,
        resorteDeTokens(),
        () => {
          const lista = [];
          if (panel.current)
            lista.push({ el: panel.current, estilo: (x: number) => estilos(x).panel });
          if (velo.current)
            lista.push({ el: velo.current, estilo: (x: number) => estilos(x).velo });
          const e = estilos(1);
          if (e.escena) {
            const escena = document.querySelector<HTMLElement>("[data-escena]");
            if (escena) lista.push({ el: escena, estilo: (x: number) => estilos(x).escena ?? {} });
          }
          return lista;
        },
        (x, moviendo) => {
          pos.current = x;
          if (estilos(x).escena) prepararEscena(moviendo || estilos(x).activa);
        },
        tel ? 0.5 : 0.002,
      );
      anim.current = { tel, r };
    }
    return anim.current.r;
  }, [estilos, prepararEscena]);

  const animarA = useCallback(
    (destino: number, velocidad = 0, alTerminar?: () => void) => {
      const r = resorte();
      // Tras seguir al dedo (o pintar a mano) el resorte arranca de donde quedó la hoja.
      if (!r.moviendo) r.fijar(pos.current);
      const fuerte = Math.abs(velocidad) > 300;
      r.ir(destino, {
        velocidad,
        ...(fuerte && modoTel.current ? resorteInerciaDeTokens() : resorteDeTokens()),
        alReposo: alTerminar,
      });
    },
    [resorte],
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
    if (!abierto) olvidarTurno(d);
    if (abierto && d.open && d.inert) {
      // Se pidió abrir otra vez A MEDIA SALIDA (⌘P o un toque justo al cerrar): la salida se
      // interrumpe y la hoja regresa desde donde va. Antes la salida terminaba y cerraba el
      // <dialog> con `abierto` en true: la hoja no aparecía hasta otro render (t2-impresion).
      d.inert = false;
      panel.current?.getAnimations?.().forEach((x) => x.cancel());
      velo.current?.getAnimations?.().forEach((x) => x.cancel());
      const destino = modoTel.current ? posiciones().abiertas[0] : 1;
      if (prefiereMenosMovimiento()) {
        anim.current?.r.detener();
        pintar(destino);
      } else animarA(destino);
      return;
    }
    if (abierto && !d.open) {
      modoTel.current = esTelefono();
      escalas.current = {
        media: tokenNumero("--escala-fondo-hoja-media", 0.98),
        completa: tokenNumero("--escala-fondo-hoja", 0.935),
        ventana: tokenNumero("--escala-fondo-ventana", 0.965),
      };
      alto.current = window.innerHeight;
      // Un fundido de salida anterior (movimiento reducido) no debe quedar aplicado.
      panel.current?.getAnimations?.().forEach((x) => x.cancel());
      velo.current?.getAnimations?.().forEach((x) => x.cancel());
      d.inert = false;
      mostrarDialogo(d);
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
    // Si ya va saliendo (`inert`), sigue: este efecto corre en cada repintado de quien la usa, y volver a
    // empezar la salida la alargaba con la pantalla de atrás sin responder (el dedo no levantaba nada).
    if (!abierto && d.open && !d.inert) {
      // Lo que sale ya no recibe foco ni toques desde el primer cuadro de la salida.
      d.inert = true;
      const terminar = () => {
        limpiarEscena();
        if (d.open) d.close();
      };
      if (prefiereMenosMovimiento()) {
        // Movimiento reducido o nivel Mínimo: sale con un fundido corto (antes desaparecía de golpe).
        anim.current?.r.detener();
        const f = [{ opacity: 1 }, { opacity: 0 }];
        const o = { duration: 160, easing: "ease-in", fill: "forwards" } as const;
        const a = panel.current?.animate?.(f, o);
        velo.current?.animate?.(f, o);
        if (a) a.onfinish = terminar;
        else terminar();
        return;
      }
      const v = velocidadSalida.current;
      velocidadSalida.current = 0;
      animarA(modoTel.current ? posiciones().cerrada : 0, v, terminar);
    }
  }, [abierto, animarA, pintar, posiciones]);

  useEffect(
    () => () => {
      anim.current?.r.detener();
      limpiarEscena();
    },
    [],
  );
  // Ruta oculta por Next (<Activity>) o desmontaje a media salida: la animación ya no cierra el
  // <dialog>, y uno modal abierto dejaría inerte la página nueva (ver TarjetaModal).
  useLayoutEffect(
    () => () => {
      const d = dialogo.current;
      if (d?.open) d.close();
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
    // Un área que se desplaza por dentro (la vista previa con varias hojas): ahí el dedo desplaza.
    const interior = objetivo.closest<HTMLElement>("[data-desplazable]");
    if (interior && interior.scrollHeight > interior.clientHeight + 1) return;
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
    // Algo de dentro ya se levantó con el dedo (pulsación larga): la hoja no compite por él.
    if (document.body.hasAttribute("data-ms-arrastrando")) {
      gesto.current = null;
      return;
    }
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
      const r = anim.current?.r;
      if (r?.moviendo) r.detener();
      g.p0 = pos.current;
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
    // La justa sale con arrastrar la mitad de lo que mide, no de la pantalla.
    const salida = justa ? (panel.current?.offsetHeight ?? cerrada) : cerrada;
    const candidatos = cerrarConGesto ? [...abiertas, salida] : abiertas;
    const destino = masCercano(proyectado, candidatos);
    if (destino === salida) pedirCierre(v);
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
        if (!cancelPropio(e)) return;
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
          "inset-x-0 bottom-0 rounded-t-hoja",
          justa
            ? "max-h-[calc(100%-max(var(--zona-superior),0.625rem))]"
            : "top-[max(var(--zona-superior),0.625rem)]",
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
            <header
              className={clases(
                "grid min-h-[3.25rem] shrink-0 touch-none select-none items-center gap-2 px-4 pt-1.5 sm:pt-3",
                tituloLargo
                  ? "grid-cols-[minmax(2.75rem,auto)_minmax(0,1fr)_minmax(2.75rem,auto)]"
                  : "grid-cols-[1fr_auto_1fr]",
              )}
            >
              <div className="flex justify-start">{accionIzquierda}</div>
              <div className="flex min-w-0 flex-col items-center text-center">
                <h2
                  id={idTitulo}
                  className={clases(
                    "text-encabezado text-texto",
                    tituloLargo ? "text-balance [overflow-wrap:break-word]" : "truncate",
                  )}
                >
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
