"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useLayoutEffect, type ComponentProps, type MouseEvent } from "react";
import { prefiereMenosMovimiento } from "./resorte";

/**
 * Transiciones de navegación con la View Transitions API del navegador
 * (Chromium 125+, Safari 18.2+). El tipo (pestana, avanzar, volver,
 * presentar, despedir) se pasa como "view transition type" y el CSS de
 * globals.css elige la animación con :active-view-transition-type().
 * Sin soporte, o con movimiento reducido, la navegación es directa.
 */
export type TipoTransicion = "pestana" | "avanzar" | "volver" | "presentar" | "despedir";

let resolverPendiente: (() => void) | null = null;

function terminarPendiente() {
  resolverPendiente?.();
  resolverPendiente = null;
}

interface TransicionDeVista {
  ready?: Promise<unknown>;
  finished?: Promise<unknown>;
  updateCallbackDone?: Promise<unknown>;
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

export function navegarConTransicion(navegar: () => void, tipo: TipoTransicion) {
  const doc = document as DocumentoConTipos;
  if (typeof doc.startViewTransition !== "function" || prefiereMenosMovimiento()) {
    navegar();
    return;
  }
  try {
    const t = doc.startViewTransition({
      types: [tipo],
      update: () =>
        new Promise<void>((resolver) => {
          terminarPendiente();
          resolverPendiente = resolver;
          // Si la ruta tarda, no se congela la pantalla: a los 1.2 s se suelta igual.
          window.setTimeout(() => {
            if (resolverPendiente === resolver) terminarPendiente();
          }, 1200);
          startTransition(navegar);
        }),
    });
    silenciarSaltos(t);
  } catch {
    // Navegadores con View Transitions sin "types": navegación directa.
    navegar();
  }
}

/** Va en el layout raíz: avisa a la transición en curso que la ruta ya cambió. */
export function RastreadorRuta() {
  const ruta = usePathname();
  useLayoutEffect(() => {
    terminarPendiente();
  }, [ruta]);
  return null;
}

/** Hook para navegar en código (router.push) con transición. */
export function useNavegar() {
  const router = useRouter();
  return (href: string, tipo: TipoTransicion) =>
    navegarConTransicion(() => router.push(href), tipo);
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
        navegarConTransicion(() => router.push(href), transicion);
      }}
    />
  );
}
