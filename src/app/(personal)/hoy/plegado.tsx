"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { clases, Icono } from "@/componentes/ui";
import {
  cambiarPreferencia,
  claveAlmacenPlegado,
  difiereDeFabrica,
  escribirPreferencia,
  estaAbierta,
  leerPreferencia,
  lineaDe,
  type ClaveSeccion,
  type PreferenciaPlegado,
  type ResumenSeccion,
} from "@/lib/dominio/hoy/secciones";

/**
 * Secciones plegadas del Resumen de piso (S1). Una sola pieza: título grande, cuenta y una línea;
 * en rojo cuando hay algo urgente; tocar el título abre o cierra; lo que cada quien deja abierto
 * se recuerda en ESTE aparato, por persona (localStorage; sin base de datos). Las reglas (qué abre
 * de fábrica, qué se guarda, qué dice cada línea) están en `lib/dominio/hoy/secciones.ts`.
 */

const EVENTO = "gd:hoy-secciones";

function leerCrudo(clave: string | null): string | null {
  if (!clave) return null;
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(EVENTO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(EVENTO, avisar);
  };
}

function guardar(clave: string | null, p: PreferenciaPlegado) {
  if (!clave) return;
  try {
    const valor = escribirPreferencia(p);
    if (valor) window.localStorage.setItem(clave, valor);
    else window.localStorage.removeItem(clave);
  } catch {
    // Navegación privada o almacenamiento lleno: se pliega igual, solo no se recuerda.
  }
  window.dispatchEvent(new Event(EVENTO));
}

export interface Plegado {
  abierta: (c: ClaveSeccion) => boolean;
  alternar: (c: ClaveSeccion) => void;
  /** Abre una sección (p. ej. «sin ayuno» lleva a «Preparar para mañana»). */
  abrir: (c: ClaveSeccion) => void;
  deFabrica: () => void;
  /** Lo abierto difiere de como viene de fábrica. */
  difiere: boolean;
  /** Solo se anima lo que la persona toca: al cargar, lo recordado aparece ya abierto. */
  animar: boolean;
}

/**
 * Estado de las secciones de quien mira. En el servidor (y al hidratar) es el de fábrica; después
 * se lee el aparato. `usuario` es «jefe:<id>» o «personal:<id>»: nunca viaja a ningún lado.
 */
export function usePlegado(usuario: string | null): Plegado {
  const clave = claveAlmacenPlegado(usuario);
  const crudo = useSyncExternalStore(
    suscribir,
    () => leerCrudo(clave),
    () => null,
  );
  // Lo tocado en esta visita (sirve aunque el aparato no deje guardar).
  const [local, setLocal] = useState<PreferenciaPlegado | null>(null);
  const [animar, setAnimar] = useState(false);
  const pref = useMemo(() => local ?? leerPreferencia(crudo), [local, crudo]);
  const poner = useCallback(
    (c: ClaveSeccion, abierta: boolean) => {
      const nueva = cambiarPreferencia(pref, c, abierta);
      setAnimar(true);
      setLocal(nueva);
      guardar(clave, nueva);
    },
    [pref, clave],
  );
  return {
    abierta: (c) => estaAbierta(pref, c),
    alternar: (c) => poner(c, !estaAbierta(pref, c)),
    abrir: (c) => {
      if (!estaAbierta(pref, c)) poner(c, true);
    },
    deFabrica: () => {
      setAnimar(true);
      setLocal({});
      guardar(clave, {});
    },
    difiere: difiereDeFabrica(pref),
    animar,
  };
}

const ContextoPlegado = createContext<Plegado | null>(null);
export const ProveedorPlegado = ContextoPlegado.Provider;

function usePlegadoDeLaPantalla(): Plegado {
  const p = useContext(ContextoPlegado);
  if (!p) throw new Error("SeccionPlegable va dentro de ProveedorPlegado");
  return p;
}

/**
 * Una sección del Resumen que se pliega. Envuelve el contenido de siempre sin tocarlo: arriba, el
 * título (botón con `aria-expanded`), la cuenta y la línea; abajo, el contenido, que crece en su
 * lugar con el resorte de la app (con movimiento reducido, sin desplazarse). Plegado, el contenido
 * sale del orden de tabulación y del árbol de accesibilidad.
 */
export function SeccionPlegable({
  clave,
  titulo,
  resumen,
  id,
  cuerpoClassName,
  children,
}: {
  clave: ClaveSeccion;
  titulo: string;
  resumen: ResumenSeccion;
  id?: string;
  /** Clases del cuerpo (relleno de mosaicos, etc.). */
  cuerpoClassName?: string;
  children: ReactNode;
}) {
  const plegado = usePlegadoDeLaPantalla();
  const abierta = plegado.abierta(clave);
  const { rojo, vacia, cuenta, partes } = resumen;
  const idCuerpo = `cuerpo-${clave}`;
  const transicion = plegado.animar
    ? abierta
      ? "[transition:grid-template-rows_var(--duracion-lenta)_var(--ease-resorte),visibility_0s_linear_0s]"
      : "[transition:grid-template-rows_var(--duracion-lenta)_var(--ease-resorte),visibility_0s_linear_var(--duracion-lenta)]"
    : null;
  return (
    <div
      id={id}
      data-seccion={clave}
      data-abierta={abierta ? "si" : "no"}
      data-rojo={rojo ? "si" : undefined}
      data-vacia={vacia ? "si" : undefined}
      className="esquina-continua min-w-0 scroll-mt-4 overflow-hidden rounded-grupo bg-superficie"
    >
      <h2>
        <button
          type="button"
          id={`titulo-${clave}`}
          aria-expanded={abierta}
          aria-controls={idCuerpo}
          onClick={() => plegado.alternar(clave)}
          className="grid min-h-[62px] w-full grid-cols-[minmax(0,1fr)_auto_14px] items-center gap-x-2.5 gap-y-0.5 px-3.5 py-3 text-left transition-colors duration-100 active:bg-relleno lg:min-h-0 lg:px-3 lg:py-2 [@media(hover:hover)]:hover:bg-relleno-suave"
        >
          <span
            className={clases(
              "col-start-1 row-start-1 flex min-w-0 items-center gap-[7px] text-titulo-3 font-bold lg:text-encabezado lg:font-bold",
              vacia ? "text-texto-terciario" : "text-texto",
            )}
          >
            {rojo ? (
              <i aria-hidden className="block size-[9px] shrink-0 rounded-full bg-rojo" />
            ) : null}
            <span className="truncate">{titulo}</span>
          </span>
          <span
            data-cuenta=""
            className={clases(
              "col-start-2 row-start-1 justify-self-end font-[family-name:var(--font-redondeada)] font-bold tabular-nums",
              rojo
                ? "rounded-full bg-rojo px-[9px] text-[15px] leading-[1.55] text-sobre-rojo"
                : "text-encabezado text-texto-secundario lg:text-subencabezado",
            )}
          >
            {cuenta ?? ""}
          </span>
          <Icono
            nombre="chevron-derecha"
            tamano={14}
            grosor={2.6}
            className={clases(
              "col-start-3 row-span-2 row-start-1 text-texto-cuaternario",
              plegado.animar &&
                "motion-safe:transition-transform motion-safe:duration-[var(--duracion-lenta)] motion-safe:ease-[var(--ease-resorte)]",
              abierta && "rotate-90",
            )}
          />
          {/* Una línea: las partes que no caben pasan al renglón oculto (se corta entre partes,
              nunca a media palabra); la primera, si sola no cabe, lleva puntos suspensivos. */}
          <span
            data-linea=""
            title={lineaDe(resumen)}
            className={clases(
              "col-span-2 col-start-1 row-start-2 flex h-[1lh] flex-wrap overflow-hidden text-pie",
              rojo
                ? "font-semibold text-rojo-texto"
                : vacia
                  ? "text-texto-terciario"
                  : "text-texto-secundario",
            )}
          >
            {partes.map((t, i) => (
              <span
                key={i}
                className={clases("whitespace-pre", i === 0 && "max-w-full min-w-0 truncate")}
              >
                {i === 0 ? t[0].toUpperCase() + t.slice(1) : ` · ${t}`}
              </span>
            ))}
          </span>
        </button>
      </h2>
      <div
        id={idCuerpo}
        className={clases(
          "grid",
          abierta ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
          transicion,
        )}
      >
        <section aria-label={titulo} className="min-h-0 overflow-hidden">
          <div
            className={clases(
              "flex flex-col border-t border-separador [&>*+*]:border-t [&>*+*]:border-separador",
              cuerpoClassName,
            )}
          >
            {children}
          </div>
        </section>
      </div>
    </div>
  );
}

/** «Volver a como viene de fábrica»: el riesgo de abrirlo todo una vez y quedarse así (§5.5). */
export function VolverDeFabrica() {
  const plegado = usePlegadoDeLaPantalla();
  return (
    <button
      type="button"
      data-volver-de-fabrica=""
      onClick={plegado.deFabrica}
      disabled={!plegado.difiere}
      className="self-center rounded-full px-3 py-2 text-pie font-semibold text-acento disabled:text-texto-terciario"
    >
      Volver a como viene de fábrica
    </button>
  );
}
