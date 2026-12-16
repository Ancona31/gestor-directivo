"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { BotonPlegarBarra } from "./BotonPlegarBarra";
import { clases } from "./clases";
import { IconoRecuadro } from "./Lista";
import type { DestinoNavegacion } from "./MarcoApp";
import { EnlaceTransicion, useNavegar } from "./navegacion-transicion";

export interface PropsBarraLateral {
  nombre: string;
  destinos: DestinoNavegacion[];
  activo: string;
  pie?: ReactNode;
}

/** "⌘" en Apple, "Ctrl" en lo demás (lo que se muestra; ambas teclas funcionan). */
function teclaMando() {
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl ";
}
const sinSuscripcion = () => () => {};

/** Tecla de mando para mostrar en atajos; en el servidor, "⌘". */
export function useTeclaMando() {
  return useSyncExternalStore(sinSuscripcion, teclaMando, () => "⌘");
}

/**
 * Barra lateral de escritorio y tableta, estilo macOS con Liquid Glass: panel
 * de vidrio flotante separado del borde, secciones con rótulo pequeño, íconos
 * en recuadro de color y atajos de teclado visibles (⌘1…⌘9 o Ctrl+1…9).
 * Filas de 36 px con puntero fino y de 44 px en pantallas táctiles. Plegable a una tira de íconos
 * (BotonPlegarBarra; variante `plegada:` de globals.css).
 */
export function BarraLateral({ nombre, destinos, activo, pie }: PropsBarraLateral) {
  const navegar = useNavegar();

  // Atajos ⌘/Ctrl + número.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > 9) return;
      const d = destinos.find((x, i) => (x.atajo ?? i + 1) === n);
      if (!d || window.matchMedia("(max-width: 767px)").matches) return;
      e.preventDefault();
      if (d.href !== activo) navegar(d.href, d.transicion ?? "pestana");
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [destinos, activo, navegar]);

  // Agrupa por sección conservando el orden de aparición.
  const secciones: { titulo?: string; destinos: { d: DestinoNavegacion; n: number }[] }[] = [];
  destinos.forEach((d, i) => {
    const ultima = secciones[secciones.length - 1];
    if (ultima && ultima.titulo === d.seccion) ultima.destinos.push({ d, n: d.atajo ?? i + 1 });
    else secciones.push({ titulo: d.seccion, destinos: [{ d, n: d.atajo ?? i + 1 }] });
  });
  const mando = useTeclaMando();

  return (
    <nav
      aria-label="Secciones"
      style={{ viewTransitionName: "barra-lateral" }}
      data-barra-lateral=""
      className={clases(
        "vidrio esquina-continua fixed top-2.5 bottom-2.5 left-2.5 z-30 hidden w-(--ancho-barra-lateral) flex-col rounded-[1.5rem] px-2.5 pt-3.5 pb-2.5 md:flex",
        "plegada:px-1.5 plegada:pt-3",
        "transition-[width,padding] duration-(--duracion-media) ease-(--ease-salida)",
      )}
    >
      <div className="flex items-center gap-2 pl-1.5 plegada:justify-center plegada:pl-0">
        <p className="texto-sobre-vidrio min-w-0 flex-1 truncate pt-0.5 pb-1 text-[1.0625rem]/[1.375rem] font-bold tracking-[-0.02em] text-texto plegada:sr-only">
          {nombre}
        </p>
        <BotonPlegarBarra className="-my-1 plegada:m-0" />
      </div>
      <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pb-1.5 [scrollbar-width:none]">
        {secciones.map((s, k) => (
          <div
            key={s.titulo ?? `s${k}`}
            className="flex flex-col gap-px plegada:not-first:mt-2 plegada:not-first:pt-2 plegada:not-first:shadow-[inset_0_0.5px_0_var(--color-separador)]"
          >
            {s.titulo ? (
              <p className="plegada:sr-only texto-sobre-vidrio px-2 pt-3 pb-1 text-[0.6875rem]/[0.8125rem] font-bold tracking-[0.04em] text-texto-secundario uppercase">
                {s.titulo}
              </p>
            ) : null}
            <ul role="list" className="flex list-none flex-col gap-px pl-0">
              {s.destinos.map(({ d, n }) => {
                const actual = d.href === activo;
                return (
                  <li key={d.href}>
                    <EnlaceTransicion
                      href={d.href}
                      transicion={d.transicion ?? "pestana"}
                      aria-current={actual ? "page" : undefined}
                      aria-keyshortcuts={n <= 9 ? `Meta+${n} Control+${n}` : undefined}
                      title={n <= 9 ? `${d.etiqueta} (${mando}${n})` : d.etiqueta}
                      className={clases(
                        // Como .sb-item de las maquetas: 30 px con puntero fino, 44 px táctil.
                        "group flex min-h-toque items-center gap-[9px] rounded-[9px] px-2 py-[3px] text-subencabezado tracking-[-0.01em] [@media(pointer:fine)]:min-h-[30px] [@media(pointer:fine)]:text-[0.8125rem]",
                        "transition-colors duration-(--duracion-instante)",
                        "plegada:justify-center plegada:gap-0 plegada:px-0",
                        // Elegido: tinte suave del tema con su texto (no un bloque sólido); en el
                        // tema "Actual" y en oscuro, azul.
                        actual
                          ? "bg-seleccion font-semibold text-acento-seleccion"
                          : "texto-sobre-vidrio font-medium text-texto active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave",
                      )}
                    >
                      <IconoRecuadro
                        icono={d.icono}
                        color={d.color ?? "azul"}
                        className="size-6! rounded-[7px]! [@media(pointer:fine)]:size-5! [@media(pointer:fine)]:rounded-[6px]! [&_svg]:size-[15px] [@media(pointer:fine)]:[&_svg]:size-3"
                      />
                      <span className="min-w-0 flex-1 truncate plegada:sr-only">{d.etiqueta}</span>
                      {n <= 9 ? (
                        <kbd
                          aria-hidden="true"
                          className="font-sans text-leyenda font-normal text-texto-secundario tabular-nums plegada:hidden"
                        >
                          {mando}
                          {n}
                        </kbd>
                      ) : null}
                    </EnlaceTransicion>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {pie ? (
        // Plegado, el pie (persona, servicio) no cabe en 60 px: se quita hasta desplegar.
        <div className="mt-1 px-0.5 pt-2.5 shadow-[inset_0_0.5px_0_var(--color-separador)] plegada:hidden">
          {pie}
        </div>
      ) : null}
    </nav>
  );
}
