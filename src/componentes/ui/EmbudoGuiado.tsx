"use client";

/**
 * Embudo guiado: el cromo y la presentación del embudo de la maqueta aprobada
 * (docs/maquetas/embudos-ingreso.html). Una pregunta por pantalla, un protagonista.
 *
 *  - Teléfono: entra de lado a pantalla completa (resorte 1 · 0.40 s).
 *  - Escritorio (≥ 1024 px): tarjeta centrada de 520 px que se materializa (0.8 · 0.40 s) sobre
 *    el velo del 22 % que desenfoca 7 px lo de atrás (decisión 2C/3B).
 *  - Cromo fijo: "‹ Atrás" (en el primer paso cierra y guarda), ✕ (cierra y guarda),
 *    "Pregunta N de M" + "Faltan K" (o "Faltan K · Ir al resumen ›"), barra de progreso con
 *    resorte y una línea de lo ya resuelto (13 px, discreta).
 *  - Cada paso nuevo entra deslizándose y el anterior se corre 30 % y se apaga (1 · 0.38 s).
 *    Con movimiento reducido no se desliza nada.
 *  - Fluidez (prueba 1 de Ángel): en el teléfono la entrada del panel y el cambio de paso corren
 *    en el compositor (resorte-compositor.ts, solo transform y opacidad); la pantalla que sale es
 *    el nodo que React quitó, no una copia hecha en cada render.
 *  - Accesible: <dialog> modal nativo (fondo inerte, foco atrapado), Escape cierra con borrador,
 *    Alt+← es Atrás, el foco va al campo del paso o a la pregunta (que el lector anuncia).
 *
 * Qué paso toca, qué se contesta y la navegación las decide quien lo usa (embudo-flujo.ts).
 * Las piezas para el contenido están en EmbudoPiezas.tsx. Muestra: /muestra/embudo.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { prefiereMenosMovimiento, Resorte, RESORTES } from "./resorte";
import { ResorteCompositor } from "./resorte-compositor";

const ESCRITORIO = "(min-width: 1024px)";
const esEscritorio = () =>
  typeof window !== "undefined" && window.matchMedia?.(ESCRITORIO).matches === true;

/** Dentro del embudo: las piezas saben si están en la pantalla actual. */
const ContextoEmbudo = createContext<{ dentro: boolean }>({ dentro: false });
export const useDentroDeEmbudo = () => useContext(ContextoEmbudo).dentro;

export interface PosicionEmbudo {
  /** "Pregunta 3 de 9" · "Revisión final" · "Corrigiendo un dato". */
  texto: string;
  /** "Faltan 6" · "Última pregunta" · "". */
  textoFaltan: string;
  /** 0 a 1; null conserva la anterior. */
  fraccion: number | null;
}

export interface PropsEmbudoGuiado {
  abierto: boolean;
  /** Nombre del diálogo para el lector de pantalla, p. ej. "Ingreso por Urgencias". */
  titulo: string;
  /** Clave del paso visible: al cambiar, la pantalla se desliza en `direccion`. */
  paso: string;
  direccion: 1 | -1 | 0;
  /** Renglón pequeño arriba de la pregunta ("Diagnóstico", "Laboratorios · 2 de 4"). */
  seccion?: ReactNode;
  /**
   * Ícono grande arriba de la sección: convierte el paso en "portada de sección" (entrega de
   * guardia: ícono, "Sección 2 de 5", título con el conteo, para qué sirve y la lista breve).
   */
  icono?: ReactNode;
  pregunta: ReactNode;
  ayuda?: ReactNode;
  children: ReactNode;
  /** Botones al pie (Después, Continuar, Listo…). Vacío en pantallas de un toque. */
  pie?: ReactNode;
  posicion: PosicionEmbudo;
  /** Si está, aparece "Ir al resumen ›" junto a "Faltan K". */
  alIrAlResumen?: () => void;
  /** Línea de lo ya resuelto (vía · hora · médico tratante). */
  resuelto?: ReactNode;
  iconoResuelto?: NombreIcono;
  alAtras: () => void;
  /** ✕, Escape y Atrás en el primer paso. Quien lo usa guarda el borrador. */
  alCerrar: () => void;
  /** Al terminar la animación de cierre (p. ej. para navegar). */
  alCerrado?: () => void;
  /** Capa encima de la pantalla actual (p. ej. "Leyendo cartilla…"). */
  superposicion?: ReactNode;
  /** Mientras se guarda: Atrás y ✕ se desactivan. */
  ocupado?: boolean;
}

export function EmbudoGuiado({
  abierto,
  titulo,
  paso,
  direccion,
  seccion,
  icono,
  pregunta,
  ayuda,
  children,
  pie,
  posicion,
  alIrAlResumen,
  resuelto,
  iconoResuelto = "cheque",
  alAtras,
  alCerrar,
  alCerrado,
  superposicion,
  ocupado = false,
}: PropsEmbudoGuiado) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const velo = useRef<HTMLDivElement>(null);
  const escenario = useRef<HTMLDivElement>(null);
  const pantalla = useRef<HTMLDivElement>(null);
  const barra = useRef<HTMLSpanElement>(null);
  /** La pantalla que React acaba de quitar al cambiar de paso: es la que sale (el nodo real). */
  const saliente = useRef<{ paso: string; nodo: HTMLDivElement } | null>(null);
  const resorte = useRef<Resorte | null>(null);
  const resorteTelefono = useRef<ResorteCompositor | null>(null);
  const resorteBarra = useRef<Resorte | null>(null);
  const resortePaso = useRef<ResorteCompositor | null>(null);
  const pasoEnMovimiento = useRef<{ nuevo: HTMLElement; dir: number; ancho: number } | null>(null);
  // La pantalla del paso: al quitarla React (cambio de paso), se guarda para animar su salida.
  // Antes se clonaba TODA la pantalla después de cada render (cada tecla): trabajo de sobra en
  // el hilo principal justo cuando hace falta para el movimiento.
  const refPantalla = useCallback(
    (n: HTMLDivElement | null) => {
      pantalla.current = n;
      if (!n) return;
      return () => {
        saliente.current = { paso, nodo: n };
      };
    },
    [paso],
  );
  const [montado, setMontado] = useState(abierto);
  if (abierto && !montado) setMontado(true);
  const abiertoRef = useRef(abierto);
  const alCerradoRef = useRef(alCerrado);
  const alAtrasRef = useRef({ alAtras, ocupado });
  useEffect(() => {
    abiertoRef.current = abierto;
    alCerradoRef.current = alCerrado;
    alAtrasRef.current = { alAtras, ocupado };
  });
  // Alt+← es Atrás. En el documento (no en el <dialog>): si el botón enfocado desaparece al
  // cambiar de paso, el foco cae un instante en <body> y la tecla no debe perderse.
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (!e.altKey || e.key !== "ArrowLeft" || alAtrasRef.current.ocupado) return;
      e.preventDefault();
      alAtrasRef.current.alAtras();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [abierto]);

  // ── Presentación (abrir / cerrar) ──
  const pintar = (q: number) => {
    const p = panel.current;
    const v = velo.current;
    if (!p) return;
    const c = Math.min(1, Math.max(0, q));
    p.style.visibility = q < 0.002 && !abiertoRef.current ? "hidden" : "visible";
    if (prefiereMenosMovimiento()) {
      p.style.transform = esEscritorio() ? "translate(-50%,-50%)" : "";
      p.style.opacity = String(c);
      p.style.filter = "";
    } else if (esEscritorio()) {
      p.style.transform = `translate(-50%,-50%) scale(${(0.84 + 0.16 * q).toFixed(4)})`;
      p.style.opacity = String(Math.min(1, Math.max(0, q * 1.6)));
      p.style.filter = c < 0.97 ? `blur(${((1 - c) * 10).toFixed(2)}px)` : "";
    } else {
      p.style.transform = `translate3d(${((1 - q) * 100).toFixed(3)}%,0,0)`;
      p.style.opacity = "1";
      p.style.filter = "";
    }
    if (v) v.style.opacity = String(c);
  };
  const obtener = () => {
    if (!resorte.current) resorte.current = new Resorte(0, RESORTES.modal, (x) => pintar(x));
    return resorte.current;
  };

  /**
   * Teléfono: entra de lado a pantalla completa con un resorte en el COMPOSITOR (solo
   * transform), así no se entrecorta aunque React esté pintando el primer paso al mismo tiempo.
   * Mientras se mueve, el panel lleva data-moviendo: sus botones de vidrio dejan el desenfoque
   * (debajo solo hay el fondo liso del panel, así que no cambia lo que se ve).
   */
  const obtenerTelefono = () =>
    (resorteTelefono.current ??= new ResorteCompositor(
      0,
      { amortiguacion: 1, respuesta: 0.4 },
      () =>
        panel.current
          ? [
              {
                el: panel.current,
                estilo: (q) => ({ transform: `translate3d(${((1 - q) * 100).toFixed(3)}%,0,0)` }),
              },
            ]
          : [],
      (q, moviendo) => {
        const p = panel.current;
        if (!p) return;
        p.style.visibility = q < 0.002 && !abiertoRef.current ? "hidden" : "visible";
        p.style.opacity = "1";
        p.style.filter = "";
        p.toggleAttribute("data-moviendo", moviendo);
      },
    ));
  const enTelefono = () => !esEscritorio() && !prefiereMenosMovimiento();

  useLayoutEffect(() => {
    const d = dialogo.current;
    if (!d || !montado) return;
    const alCerrarse = () => {
      if (d.open) d.close();
      setMontado(false);
      alCerradoRef.current?.();
    };
    if (enTelefono()) {
      const r = obtenerTelefono();
      if (abierto && !d.open) {
        d.showModal();
        r.fijar(0);
        r.ir(1);
      } else if (!abierto && d.open) {
        r.ir(0, { amortiguacion: 1, respuesta: 0.4, alReposo: alCerrarse });
      }
      return;
    }
    const r = obtener();
    if (abierto && !d.open) {
      d.showModal();
      r.fijar(0);
      r.ir(1, esEscritorio() ? RESORTES.modal : { amortiguacion: 1, respuesta: 0.4 });
    } else if (!abierto && d.open) {
      r.ir(0, {
        amortiguacion: 1,
        respuesta: esEscritorio() ? 0.3 : 0.4,
        alReposo: alCerrarse,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, montado]);

  // Next conserva la ruta anterior oculta (<Activity>): al ocultarse corren las limpiezas de los
  // efectos. Un <dialog> modal abierto dejaría inerte la página nueva, así que se cierra aquí; al
  // volver a mostrarse, el efecto de arriba lo abre otra vez.
  useLayoutEffect(
    () => () => {
      const d = dialogo.current;
      if (d?.open) d.close();
    },
    [],
  );

  useEffect(() => {
    const repintar = () => resorte.current && pintar(resorte.current.x);
    window.addEventListener("resize", repintar);
    return () => {
      window.removeEventListener("resize", repintar);
      resorte.current?.detener();
      resorteTelefono.current?.detener();
      resorteBarra.current?.detener();
      resortePaso.current?.detener();
    };
  }, []);

  // ── Cambio de paso: el nuevo entra de lado y el anterior (el nodo que React quitó, ya inerte)
  // se corre y se apaga. Resorte en el compositor (1 · 0.38 s): no espera al hilo principal. Si
  // llega otro paso a medio camino, el que entraba sale desde donde va (sin salto).
  useLayoutEffect(() => {
    const anterior = saliente.current;
    saliente.current = null;
    const nuevo = pantalla.current;
    const esc = escenario.current;
    if (!nuevo || !esc) return;
    // Dónde iba la pantalla que estaba entrando (si la interrumpe este paso).
    const enCurso = pasoEnMovimiento.current;
    const p0 = resortePaso.current?.moviendo ? resortePaso.current.x : 1;
    resortePaso.current?.detener();
    pasoEnMovimiento.current = null;
    esc.querySelectorAll("[data-saliente]").forEach((n) => n.remove());
    nuevo.style.transform = "";
    nuevo.scrollTop = 0;
    if (
      anterior &&
      anterior.paso !== paso &&
      anterior.nodo !== nuevo &&
      direccion !== 0 &&
      !prefiereMenosMovimiento()
    ) {
      const viejo = anterior.nodo;
      viejo.getAnimations().forEach((a) => a.cancel());
      viejo.setAttribute("data-saliente", "");
      viejo.setAttribute("aria-hidden", "true");
      viejo.inert = true;
      viejo.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
      esc.appendChild(viejo);
      const ancho = esc.clientWidth || 390;
      // La que sale arranca donde estaba: en su sitio, o a medio entrar si se interrumpió.
      const x0 = enCurso && enCurso.nuevo === viejo ? enCurso.dir * (1 - p0) * enCurso.ancho : 0;
      const r = new ResorteCompositor(0, { amortiguacion: 1, respuesta: 0.38 }, () => [
        {
          el: nuevo,
          estilo: (p) => ({
            transform: `translate3d(${(direccion * (1 - p) * ancho).toFixed(2)}px,0,0)`,
          }),
        },
        {
          el: viejo,
          estilo: (p) => ({
            transform: `translate3d(${(x0 + (-direccion * ancho * 0.3 - x0) * p).toFixed(2)}px,0,0)`,
            opacity: String(1 - p * 0.85),
          }),
        },
      ]);
      resortePaso.current = r;
      pasoEnMovimiento.current = { nuevo, dir: direccion, ancho };
      r.fijar(0);
      r.ir(1, {
        alReposo: () => {
          viejo.remove();
          nuevo.style.transform = "";
          if (pasoEnMovimiento.current?.nuevo === nuevo) pasoEnMovimiento.current = null;
        },
      });
    }
    // Foco: al campo del paso (abre el teclado) o a la pregunta (el lector la anuncia).
    const t = window.setTimeout(
      () => {
        if (!nuevo.isConnected) return;
        const campo = nuevo.querySelector<HTMLElement>("[data-autofocus]");
        (campo ?? nuevo.querySelector<HTMLElement>("[data-pregunta]"))?.focus({
          preventScroll: true,
        });
      },
      direccion ? 60 : 30,
    );
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso]);

  // ── Barra de progreso con resorte ──
  useLayoutEffect(() => {
    if (posicion.fraccion === null) return;
    if (!resorteBarra.current) {
      resorteBarra.current = new Resorte(0, { amortiguacion: 1, respuesta: 0.4 }, (x) => {
        if (barra.current)
          barra.current.style.transform = `scaleX(${Math.min(1, Math.max(0, x)).toFixed(4)})`;
      });
    }
    resorteBarra.current.ir(posicion.fraccion);
  }, [posicion.fraccion, montado]);

  if (!montado) return null;
  const idTitulo = `${id}-pregunta`;
  return (
    <ContextoEmbudo.Provider value={{ dentro: true }}>
      <dialog
        ref={dialogo}
        aria-labelledby={`${id}-titulo ${idTitulo}`}
        onCancel={(e) => {
          e.preventDefault();
          if (!ocupado) alCerrar();
        }}
        className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-texto backdrop:bg-transparent"
      >
        <div
          ref={velo}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="velo-desenfocado absolute inset-0 hidden lg:block"
        />
        <div
          ref={panel}
          style={{ visibility: "hidden" }}
          className={clases(
            "esquina-continua absolute inset-0 flex flex-col overflow-hidden will-change-transform",
            "bg-fondo [--fondo-embudo:var(--color-fondo)]",
            "lg:inset-auto lg:top-1/2 lg:left-1/2 lg:h-[min(800px,calc(100dvh-112px))] lg:w-[520px] lg:rounded-[34px]",
            "lg:bg-superficie-hundida lg:[--fondo-embudo:var(--color-superficie-hundida)]",
            "lg:shadow-[0_0_0_0.5px_var(--vidrio-canto),0_24px_60px_-16px_var(--sombra-3),0_8px_20px_-8px_var(--sombra-2)]",
          )}
        >
          <span id={`${id}-titulo`} className="sr-only">
            {titulo}.
          </span>
          {/* Barra: Atrás y ✕ */}
          <div className="relative mt-[env(safe-area-inset-top)] flex h-14 shrink-0 items-center justify-between gap-2.5 px-3 lg:mt-0 lg:h-16 lg:px-3.5 lg:pt-2.5">
            <button
              type="button"
              onClick={alAtras}
              disabled={ocupado}
              className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio inline-flex h-11 items-center gap-0.5 rounded-full pr-4 pl-2.5 text-cuerpo font-semibold text-acento disabled:opacity-40"
            >
              <Icono nombre="chevron-derecha" tamano={20} grosor={2.4} className="rotate-180" />
              Atrás
            </button>
            <button
              type="button"
              onClick={alCerrar}
              disabled={ocupado}
              aria-label="Cerrar y guardar borrador"
              className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio inline-flex size-11 items-center justify-center rounded-full text-texto disabled:opacity-40"
            >
              <Icono nombre="cruz" tamano={18} grosor={2.4} />
            </button>
          </div>

          {/* Progreso y lo ya resuelto */}
          <div className="shrink-0 px-5">
            <div className="flex min-h-[30px] items-center justify-between gap-2.5 text-pie font-semibold text-texto-secundario tabular-nums">
              <span aria-live="polite">{posicion.texto}</span>
              {alIrAlResumen ? (
                <button
                  type="button"
                  onClick={alIrAlResumen}
                  data-medir="ir-al-resumen"
                  className="boton-resorte -my-[7px] -mr-2.5 inline-flex min-h-toque items-center gap-0.5 rounded-full px-2.5 text-pie font-semibold text-acento"
                >
                  {posicion.textoFaltan ? `${posicion.textoFaltan} · ` : ""}Ir al resumen
                  <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} />
                </button>
              ) : (
                <span>{posicion.textoFaltan}</span>
              )}
            </div>
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-relleno">
              <span
                ref={barra}
                className="block h-full w-full origin-left rounded-full bg-acento-solido"
                style={{ transform: "scaleX(0)" }}
              />
            </div>
            {resuelto ? (
              <p className="mt-[9px] flex items-center gap-1.5 overflow-hidden text-pie whitespace-nowrap text-texto-secundario">
                <Icono
                  nombre={iconoResuelto}
                  tamano={14}
                  grosor={2.6}
                  className={iconoResuelto === "cheque" ? "text-verde" : undefined}
                />
                <span className="truncate">{resuelto}</span>
              </p>
            ) : null}
          </div>

          {/* Escenario: la pantalla del paso */}
          <div ref={escenario} className="relative min-h-0 flex-1 overflow-hidden">
            <div
              ref={refPantalla}
              key={paso}
              data-paso={paso}
              className="absolute inset-0 flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain will-change-transform"
            >
              <div className="flex-1 px-5 pt-4 pb-3">
                {icono ? <div className="mb-3">{icono}</div> : null}
                {seccion ? (
                  <p className="mb-1 text-pie font-semibold text-texto-secundario">{seccion}</p>
                ) : null}
                <h2
                  id={idTitulo}
                  data-pregunta
                  tabIndex={-1}
                  className="text-titulo-1 tracking-[-0.035em] text-texto outline-none"
                >
                  {pregunta}
                </h2>
                {ayuda ? (
                  <p className="mt-1.5 text-subencabezado text-texto-secundario">{ayuda}</p>
                ) : null}
                <div className="mt-[18px] flex flex-col gap-2.5">{children}</div>
              </div>
              {pie ? (
                <div className="sticky bottom-0 flex shrink-0 gap-2.5 bg-[linear-gradient(to_bottom,transparent,var(--fondo-embudo)_28%)] px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))]">
                  {pie}
                </div>
              ) : null}
            </div>
            {superposicion}
          </div>
        </div>
      </dialog>
    </ContextoEmbudo.Provider>
  );
}
