"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  startTransition,
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentProps,
  type MouseEvent,
} from "react";
import { prefiereMenosMovimiento } from "./resorte";
import {
  CLAVE_CAPTURA_LENTA,
  CAPTURA_LENTA_MS,
  ESPERA_COMMIT_MS,
  FUNDIDO_ENTRADA,
  modoNavegacion,
  type ModoNavegacion,
} from "./navegacion-modo";
import type { TipoTransicion } from "@/lib/navegacion/destino";

/**
 * Transiciones de navegación. Regla (docs/estado/reportes/f1-navegacion-webkit.md): NADA en el
 * camino de la navegación espera una animación ni al servidor. El clic pide la ruta en el acto;
 * la animación, si la hay, solo decora el cambio.
 *
 * - "vista": View Transitions API (Chromium 125+) con su tipo (pestana, avanzar, volver,
 *   presentar, despedir) para que globals.css elija la animación con
 *   :active-view-transition-type(). Ahí la captura de la pantalla vieja la hace el compositor
 *   (~5 ms) y `update` llega al cuadro siguiente. `update` nunca espera al servidor: si la ruta no
 *   cambia en ESPERA_COMMIT_MS (la pantalla destino no estaba precargada), la transición se salta
 *   y la ruta sigue cargando a la vista, sin congelar la pantalla ni animar la vieja sobre sí misma.
 * - "fundido": navegación directa y la pantalla nueva aparece con un fundido corto en el
 *   compositor (solo opacidad). En WebKit (Safari, iPhone, y WebKit en Linux) la captura de las
 *   barras con nombre propio se pinta en el hilo principal ANTES de que se pueda navegar (medido:
 *   100 ms en caliente, 2 s la primera vez con la caché de sombreadores vacía, más con la CPU
 *   ocupada; nada responde mientras tanto). También donde una captura ya tardó de más
 *   (CAPTURA_LENTA_MS, se recuerda por dispositivo) y en navegadores sin "types".
 * - "directa": movimiento reducido o nivel Mínimo: sin animación, como antes.
 */
export type { TipoTransicion };

/** Transición en curso esperando a que la ruta cambie (el `update` de la View Transition). */
let resolverPendiente: (() => void) | null = null;
/** La pantalla nueva entra con un fundido al cambiar la ruta. */
let fundidoPendiente = false;

/**
 * Destino pedido que aún no llega (la ruta no estaba precargada y hay que ir al servidor). La
 * barra lateral lo marca en el acto: el clic siempre tiene respuesta visible aunque la pantalla
 * tarde. Se borra al cambiar la ruta (o, si la navegación nunca llega, a los 15 s).
 */
let destinoPendiente: string | null = null;
let olvidarDestino: ReturnType<typeof setTimeout> | null = null;
const oyentesDestino = new Set<() => void>();

function fijarDestino(destino: string | null) {
  if (olvidarDestino) clearTimeout(olvidarDestino);
  olvidarDestino = destino ? setTimeout(() => fijarDestino(null), 15_000) : null;
  if (destino === destinoPendiente) return;
  destinoPendiente = destino;
  for (const o of oyentesDestino) o();
}

/** Ruta a la que se está yendo (null si ninguna): para marcar el destino antes de que llegue. */
export function useDestinoPendiente(): string | null {
  return useSyncExternalStore(
    (o) => {
      oyentesDestino.add(o);
      return () => oyentesDestino.delete(o);
    },
    () => destinoPendiente,
    () => null,
  );
}

function terminarPendiente() {
  resolverPendiente?.();
  resolverPendiente = null;
}

interface TransicionDeVista {
  ready?: Promise<unknown>;
  finished?: Promise<unknown>;
  updateCallbackDone?: Promise<unknown>;
  skipTransition?: () => void;
}
type DocumentoConTipos = Document & {
  startViewTransition?: (opciones: {
    update: () => Promise<void>;
    types: string[];
  }) => TransicionDeVista | undefined;
};

/**
 * Una transición que otra interrumpe (dos toques seguidos, atrás a media animación) rechaza sus
 * promesas con AbortError: es lo esperado, no un fallo. Se atienden para que no queden como
 * rechazos sin manejar en la consola ni en el registro de errores.
 */
function silenciarSaltos(t: TransicionDeVista | undefined) {
  const nada = () => {};
  t?.ready?.catch(nada);
  t?.finished?.catch(nada);
  t?.updateCallbackDone?.catch(nada);
}

function leerCapturaLenta(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_CAPTURA_LENTA) === "1";
  } catch {
    return false;
  }
}

function recordarCapturaLenta() {
  try {
    window.localStorage.setItem(CLAVE_CAPTURA_LENTA, "1");
  } catch {
    // Sin almacenamiento (ventana privada): se decide de nuevo en cada carga.
  }
}

function modoActual(): ModoNavegacion {
  const doc = document as DocumentoConTipos;
  return modoNavegacion({
    conVistas: typeof doc.startViewTransition === "function",
    menosMovimiento: prefiereMenosMovimiento(),
    motorWebKit: typeof navigator !== "undefined" && navigator.vendor === "Apple Computer, Inc.",
    capturaLenta: leerCapturaLenta(),
  });
}

/** Navega en el acto; la pantalla nueva entra con un fundido en cuanto la ruta cambia. */
function navegarConFundido(navegar: () => void) {
  fundidoPendiente = true;
  navegar();
}

/** Fundido de la pantalla que acaba de entrar (solo opacidad: no cambia el bloque contenedor). */
function fundirEntrada() {
  if (!fundidoPendiente) return;
  fundidoPendiente = false;
  // La pantalla visible: las de rutas anteriores siguen montadas pero ocultas (Activity).
  const contenido = [...document.querySelectorAll<HTMLElement>("[id=contenido]")].find(
    (el) => el.getClientRects().length > 0,
  );
  if (!contenido || typeof contenido.animate !== "function") return;
  contenido.animate(FUNDIDO_ENTRADA.cuadros, {
    duration: FUNDIDO_ENTRADA.duracion,
    easing: FUNDIDO_ENTRADA.curva,
    fill: "backwards",
  });
}

function navegarConVista(navegar: () => void, tipo: TipoTransicion) {
  const doc = document as DocumentoConTipos;
  const inicio = performance.now();
  let t: TransicionDeVista | undefined;
  try {
    t = doc.startViewTransition!({
      types: [tipo],
      update: () =>
        new Promise<void>((resolver) => {
          if (performance.now() - inicio > CAPTURA_LENTA_MS) recordarCapturaLenta();
          terminarPendiente();
          let cambio = false;
          resolverPendiente = () => {
            cambio = true;
            resolver();
          };
          // La ruta precargada cambia en uno o dos cuadros. Si no (hay que ir al servidor), no se
          // congela la pantalla esperándolo: se suelta la transición, la ruta sigue cargando a la
          // vista y la pantalla nueva entra con su fundido al llegar.
          window.setTimeout(() => {
            if (cambio) return;
            if (resolverPendiente) {
              resolverPendiente = null;
              fundidoPendiente = true;
              t?.skipTransition?.();
              resolver();
            }
          }, ESPERA_COMMIT_MS);
          startTransition(navegar);
        }),
    });
    silenciarSaltos(t);
  } catch {
    // Navegadores con View Transitions sin "types": navegación directa con fundido.
    navegarConFundido(navegar);
  }
}

export function navegarConTransicion(navegar: () => void, tipo: TipoTransicion, destino?: string) {
  if (destino && destino.split(/[?#]/)[0] !== window.location.pathname) fijarDestino(destino);
  const modo = modoActual();
  if (modo === "vista") navegarConVista(navegar, tipo);
  else if (modo === "fundido") navegarConFundido(navegar);
  else navegar();
}

/** Va en el layout raíz: avisa a la transición en curso que la ruta ya cambió. */
export function RastreadorRuta() {
  const ruta = usePathname();
  useLayoutEffect(() => {
    terminarPendiente();
    fundirEntrada();
    fijarDestino(null);
  }, [ruta]);
  return null;
}

/** Hook para navegar en código (router.push) con transición. */
export function useNavegar() {
  const router = useRouter();
  return (href: string, tipo: TipoTransicion) =>
    navegarConTransicion(() => router.push(href), tipo, href);
}

export interface PropsEnlaceTransicion extends ComponentProps<typeof Link> {
  href: string;
  transicion?: TipoTransicion;
}

/** <Link> que anima la navegación. Clic con modificadores (nueva pestaña) sigue normal. */
export function EnlaceTransicion({
  transicion = "avanzar",
  onClick,
  href,
  ...resto
}: PropsEnlaceTransicion) {
  const router = useRouter();
  return (
    <Link
      {...resto}
      href={href}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey
        )
          return;
        e.preventDefault();
        navegarConTransicion(() => router.push(href), transicion, href);
      }}
    />
  );
}
