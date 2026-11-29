"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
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
 * Filas de 36 px con puntero fino y de 44 px en pantallas táctiles.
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
      className="vidrio vidrio-herramientas esquina-continua fixed top-2 bottom-2 left-2 z-30 hidden w-[14.75rem] flex-col rounded-[1.375rem] px-2 pt-3 pb-2 md:flex lg:w-[15.5rem]"
    >
      <p className="texto-sobre-vidrio px-2.5 pt-1 pb-3 text-encabezado font-bold text-texto">
        {nombre}
      </p>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {secciones.map((s, k) => (
          <div key={s.titulo ?? `s${k}`} className="flex flex-col gap-px">
            {s.titulo ? (
              <p className="texto-sobre-vidrio px-2.5 pb-1 text-leyenda-2 font-semibold tracking-wide text-texto-secundario uppercase">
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
                      className={clases(
                        "group flex min-h-toque items-center gap-2.5 rounded-[0.625rem] pr-2 pl-1.5 text-subencabezado [@media(pointer:fine)]:min-h-9",
                        "transition-colors duration-(--duracion-instante)",
                        actual
                          ? "bg-acento-solido font-semibold text-sobre-acento"
                          : "texto-sobre-vidrio text-texto active:bg-relleno-fuerte [@media(hover:hover)]:hover:bg-relleno",
                      )}
                    >
                      <IconoRecuadro
                        icono={d.icono}
                        color={d.color ?? "azul"}
                        className={clases(
                          "size-6! rounded-[6px]! [&_svg]:size-[15px]",
                          actual && "shadow-[0_0_0_1px_rgb(255_255_255/0.5)]",
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">{d.etiqueta}</span>
                      {n <= 9 ? (
                        <kbd
                          aria-hidden="true"
                          className={clases(
                            "font-sans text-leyenda tabular-nums",
                            actual ? "text-sobre-acento/80" : "text-texto-secundario",
                          )}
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
      {pie ? <div className="mt-2 px-1">{pie}</div> : null}
    </nav>
  );
}
