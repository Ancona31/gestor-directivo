"use client";

/**
 * Embudo guiado: el cromo y la presentación del embudo de la maqueta aprobada
 * (docs/maquetas/embudos-ingreso.html). Una pregunta por pantalla, un protagonista.
 *
 *  - Teléfono: entra de lado a pantalla completa (resorte 1 · 0.40 s).
 *  - Escritorio (≥ 1024 px): tarjeta centrada de 520 px que se materializa (0.8 · 0.40 s) sobre
 *    el velo del 22 % que desenfoca 7 px lo de atrás (decisión 2C/3B).
 *  - Cromo fijo: "‹ Atrás" (en el primer paso cierra y guarda), ✕ (cierra y guarda),
 *    la posición que dé quien lo usa ("Revisión final"; sin "Pregunta N de M": D4) e "Ir al
 *    resumen ›", barra de progreso con resorte que al avanzar no retrocede y una línea de lo ya
 *    resuelto (13 px, discreta).
 *  - Cambio de paso con la coreografía única de coreografia.ts (1 · 0.38 s): el paso anterior
 *    se apaga y se corre poco y termina ANTES de que el nuevo sea legible; el nuevo entra con el
 *    resorte. Nunca hay dos textos encimados (antes la saliente seguía opaca encima de la
 *    entrante: el "fantasma" del video de Ángel del 30-nov). Con movimiento reducido o nivel
 *    Mínimo, solo un fundido corto.
 *  - El pie (botón principal) es UNO para todos los pasos y no se mueve: ya no viaja dentro de
 *    cada pantalla (se duplicaba durante el cruce).
 *  - Fluidez: la presentación (teléfono y escritorio), el cambio de paso y la barra de progreso
 *    corren en el compositor (resorte-compositor.ts, solo transform y opacidad; sin filtros
 *    animados); la pantalla que sale es el nodo que React quitó, no una copia.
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
import {
  alfaEntrante,
  estiloEntrante,
  estiloSaliente,
  xEntrante,
  type OpcionesCruce,
} from "./coreografia";
import { prefiereMenosMovimiento, RESORTES } from "./resorte";
import { ResorteCompositor, type ObjetivoCompositor } from "./resorte-compositor";
import { cancelPropio } from "./cancelar-dialogo";
import { mostrarDialogo, olvidarTurno } from "./orden-de-dialogos";

const ESCRITORIO = "(min-width: 1024px)";
const esEscritorio = () =>
  typeof window !== "undefined" && window.matchMedia?.(ESCRITORIO).matches === true;

/** Dentro del embudo: las piezas saben si están en la pantalla actual. */
const ContextoEmbudo = createContext<{ dentro: boolean }>({ dentro: false });
export const useDentroDeEmbudo = () => useContext(ContextoEmbudo).dentro;

export interface PosicionEmbudo {
  /** "Revisión final" · "Corrigiendo un dato" · "" (D4: sin "Pregunta N de M"). */
  texto: string;
  /** Texto junto a "Ir al resumen" (los embudos del censo lo dejan vacío: D4). */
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
  /** Si está, aparece "Ir al resumen ›". */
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
  const resorte = useRef<ResorteCompositor | null>(null);
  const resorteBarra = useRef<ResorteCompositor | null>(null);
  const resortePaso = useRef<ResorteCompositor | null>(null);
  const pasoEnMovimiento = useRef<{ nuevo: HTMLElement; cruce: OpcionesCruce } | null>(null);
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

  // ── Presentación (abrir / cerrar), en el COMPOSITOR: no se entrecorta aunque React esté
  // pintando el primer paso al mismo tiempo. Solo transform y opacidad (antes, en escritorio, la
  // tarjeta llevaba además un blur() animado: caro a 2× y fuera del compositor).
  //  - Teléfono: entra de lado a pantalla completa (1 · 0.40 s). Mientras se mueve, el panel
  //    lleva data-moviendo: sus botones de vidrio dejan el desenfoque (debajo solo está el fondo
  //    liso del propio panel, así que no cambia lo que se ve).
  //  - Escritorio: la tarjeta se materializa (escala 0.84 → 1 y opacidad) sobre el velo.
  //  - Movimiento reducido o nivel Mínimo: solo funde.
  const estiloPanel = (q: number) => {
    const c = Math.min(1, Math.max(0, q));
    if (prefiereMenosMovimiento())
      return {
        transform: esEscritorio() ? "translate(-50%,-50%)" : "translate3d(0,0,0)",
        opacity: c.toFixed(4),
      };
    if (esEscritorio())
      return {
        transform: `translate(-50%,-50%) scale(${(0.84 + 0.16 * q).toFixed(4)})`,
        opacity: Math.min(1, Math.max(0, q * 1.6)).toFixed(4),
      };
    return { transform: `translate3d(${((1 - q) * 100).toFixed(3)}%,0,0)`, opacity: "1" };
  };
  const obtener = () =>
    (resorte.current ??= new ResorteCompositor(
      0,
      RESORTES.modal,
      () => {
        const lista: ObjetivoCompositor[] = [];
        if (panel.current) lista.push({ el: panel.current, estilo: estiloPanel });
        if (velo.current && esEscritorio())
          lista.push({
            el: velo.current,
            estilo: (q: number) => ({ opacity: Math.min(1, Math.max(0, q)).toFixed(4) }),
          });
        return lista;
      },
      (q, moviendo) => {
        const p = panel.current;
        if (!p) return;
        p.style.visibility = q < 0.002 && resorte.current?.destino === 0 ? "hidden" : "visible";
        p.toggleAttribute("data-moviendo", moviendo && !esEscritorio());
      },
    ));

  useLayoutEffect(() => {
    const d = dialogo.current;
    if (!d || !montado) return;
    if (!abierto) olvidarTurno(d);
    const alCerrarse = () => {
      if (d.open) d.close();
      setMontado(false);
      alCerradoRef.current?.();
    };
    const r = obtener();
    if (abierto && !d.open) {
      d.inert = false;
      mostrarDialogo(d);
      r.fijar(0);
      r.ir(1, esEscritorio() ? RESORTES.modal : { amortiguacion: 1, respuesta: 0.4 });
    } else if (!abierto && d.open) {
      // Lo que sale ya no recibe foco ni toques desde el primer cuadro de la salida.
      d.inert = true;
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
    // Al cruzar el ancho de escritorio cambia la forma de la presentación: se repinta quieta.
    const repintar = () => {
      const r = resorte.current;
      if (r && !r.moviendo) r.fijar(r.destino);
    };
    window.addEventListener("resize", repintar);
    return () => {
      window.removeEventListener("resize", repintar);
      resorte.current?.detener();
      resorteBarra.current?.detener();
      resortePaso.current?.detener();
    };
  }, []);

  // ── Cambio de paso (coreografia.ts): la saliente (el nodo que React quitó, ya inerte) va
  // DEBAJO de la entrante, se apaga en ~65 ms y se corre poco; la entrante aparece cuando la
  // saliente ya no se ve y llega con el resorte. Todo en el compositor (1 · 0.38 s). Si llega
  // otro paso a medio camino, la que entraba sale desde su posición y opacidad presentes.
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
    nuevo.style.opacity = "";
    nuevo.scrollTop = 0;
    if (anterior && anterior.paso !== paso && anterior.nodo !== nuevo && direccion !== 0) {
      const viejo = anterior.nodo;
      viejo.getAnimations().forEach((a) => a.cancel());
      viejo.setAttribute("data-saliente", "");
      viejo.setAttribute("aria-hidden", "true");
      viejo.inert = true;
      viejo.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
      // Debajo de la nueva: aunque algo se cruzara, lo que entra tapa a lo que sale.
      esc.insertBefore(viejo, nuevo);
      const interrumpida = enCurso && enCurso.nuevo === viejo ? enCurso.cruce : null;
      const cruce: OpcionesCruce = {
        direccion,
        ancho: esc.clientWidth || 390,
        soloFundido: prefiereMenosMovimiento(),
        xInicial: interrumpida ? xEntrante(p0, interrumpida) : 0,
        alfaInicial: interrumpida ? alfaEntrante(p0) : 1,
      };
      const r = new ResorteCompositor(0, { amortiguacion: 1, respuesta: 0.38 }, () => [
        { el: nuevo, estilo: (p) => estiloEntrante(p, cruce) },
        { el: viejo, estilo: (p) => estiloSaliente(p, cruce) },
      ]);
      resortePaso.current = r;
      pasoEnMovimiento.current = { nuevo, cruce };
      r.fijar(0);
      r.ir(1, {
        alReposo: () => {
          viejo.remove();
          nuevo.style.transform = "";
          nuevo.style.opacity = "";
          if (pasoEnMovimiento.current?.nuevo === nuevo) pasoEnMovimiento.current = null;
        },
      });
    }
    // Foco: al campo del paso (abre el teclado) o a la pregunta (el lector la anuncia), EN EL
    // MISMO cuadro del cambio, antes de pintar. Antes esperaba 30–60 ms: lo que se tecleaba en
    // ese hueco (quien escribe rápido al cambiar de paso) caía en <body> y se perdía. La
    // pantalla que sale ya es inert desde aquí: ni foco ni toques. La entrante es accionable
    // desde el primer cuadro (no se bloquea el puntero mientras entra).
    const enfocar = () => {
      if (!nuevo.isConnected || nuevo.contains(document.activeElement)) return true;
      const destino =
        nuevo.querySelector<HTMLElement>("[data-autofocus]") ??
        nuevo.querySelector<HTMLElement>("[data-pregunta]");
      destino?.focus({ preventScroll: true });
      return Boolean(destino);
    };
    if (enfocar()) return;
    // Un campo que aparece un instante después (montaje diferido): en el siguiente cuadro.
    const id = requestAnimationFrame(() => void enfocar());
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso]);

  // ── Barra de progreso con resorte ──
  // Al avanzar nunca retrocede (D4): una respuesta que agrega preguntas baja la fracción, y la
  // barra se queda donde iba hasta que el avance la alcanza. Con «Atrás» sí regresa.
  const fraccionMostrada = useRef(0);
  useLayoutEffect(() => {
    if (posicion.fraccion === null) return;
    const fraccion =
      direccion === 1 ? Math.max(fraccionMostrada.current, posicion.fraccion) : posicion.fraccion;
    fraccionMostrada.current = fraccion;
    resorteBarra.current ??= new ResorteCompositor(0, { amortiguacion: 1, respuesta: 0.4 }, () =>
      barra.current
        ? [
            {
              el: barra.current,
              estilo: (x) => ({ transform: `scaleX(${Math.min(1, Math.max(0, x)).toFixed(4)})` }),
            },
          ]
        : [],
    );
    resorteBarra.current.ir(fraccion);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la dirección acompaña al paso
  }, [posicion.fraccion, montado]);

  if (!montado) return null;
  const idTitulo = `${id}-pregunta`;
  return (
    <ContextoEmbudo.Provider value={{ dentro: true }}>
      <dialog
        ref={dialogo}
        aria-labelledby={`${id}-titulo ${idTitulo}`}
        onCancel={(e) => {
          if (!cancelPropio(e)) return;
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
          <div className="relative mt-[var(--zona-superior)] flex h-14 shrink-0 items-center justify-between gap-2.5 px-3 lg:mt-0 lg:h-16 lg:px-3.5 lg:pt-2.5">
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
              <span aria-live="polite" className="min-w-0">
                {posicion.texto}
              </span>
              {alIrAlResumen ? (
                // Botón secundario claro (entrevista del 2-dic, punto 6): antes era un enlace
                // pequeño que casi nadie veía. Misma función; el área de toque llega a 44 px.
                <button
                  type="button"
                  onClick={alIrAlResumen}
                  data-medir="ir-al-resumen"
                  className="boton-resorte relative -my-1.5 inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-acento-suave pr-2.5 pl-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']"
                >
                  {posicion.textoFaltan ? `${posicion.textoFaltan} · ` : ""}Ir al resumen
                  <Icono nombre="chevron-derecha" tamano={15} grosor={2.5} />
                </button>
              ) : (
                <span className="shrink-0 whitespace-nowrap">{posicion.textoFaltan}</span>
              )}
            </div>
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-relleno">
              <span
                ref={barra}
                data-barra-avance=""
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
            </div>
            {superposicion}
          </div>
          {/* Pie: uno para todos los pasos, fijo (no viaja con la pantalla ni se duplica en el
              cruce). Lleva data-paso del paso actual: es parte de la pantalla visible. El
              degradado de arriba funde el contenido que se desplaza por debajo. */}
          {pie ? (
            <div
              data-paso={paso}
              data-pie
              className="relative flex shrink-0 gap-2.5 bg-(--fondo-embudo) px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-5 before:bg-[linear-gradient(to_bottom,transparent,var(--fondo-embudo))] before:content-['']"
            >
              {pie}
            </div>
          ) : null}
        </div>
      </dialog>
    </ContextoEmbudo.Provider>
  );
}
