"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clases } from "@/componentes/ui";
import type { GrupoDeVista, VistaPendientes } from "@/lib/dominio/pendientes-vista";
import { CabeceraGrupo, CuerpoGrupo } from "./GrupoPendientes";

/**
 * Escritorio: un tablero de tarjetas de la MISMA altura en filas parejas. Lo de cada tarjeta se
 * desplaza por dentro (con degradado si hay más); plegar una tarjeta la deja en su celda sin mover
 * las demás; con todo plegado queda una lista compacta. Las camas completas se ven discretas en
 * verde. Con una búsqueda, todo se ve desplegado.
 *
 * Teclado (con la leyenda arriba): ↑/↓ se mueve entre renglones, Espacio hace lo del círculo, Intro
 * abre o cierra la tarjeta, F toma una foto, / busca y Esc suelta.
 */
export function Tablero({
  grupos,
  vista,
  plegadas,
  alPlegar,
  buscando,
}: {
  grupos: GrupoDeVista[];
  vista: VistaPendientes;
  plegadas: ReadonlySet<string>;
  alPlegar: (clave: string) => void;
  buscando: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [activo, setActivo] = useState<string | null>(null);
  const abierta = (clave: string) => buscando || !plegadas.has(clave);
  const compacto = !buscando && grupos.every((g) => plegadas.has(g.clave));

  const filas = useCallback(
    () =>
      Array.from(ref.current?.querySelectorAll<HTMLElement>("[data-pedido-hoy]") ?? []).filter(
        (el) => el.offsetParent !== null,
      ),
    [],
  );
  const marcar = useCallback((el: HTMLElement | null, enfocar: boolean) => {
    if (!el) {
      setActivo(null);
      return;
    }
    setActivo(el.dataset.vigente ?? null);
    if (!enfocar) return;
    el.focus({ preventScroll: true });
    const d = el.closest<HTMLElement>("[data-deslizable]");
    if (d) {
      const arriba = el.offsetTop;
      const abajo = arriba + el.offsetHeight;
      if (arriba < d.scrollTop + 4) d.scrollTop = arriba - 4;
      else if (abajo > d.scrollTop + d.clientHeight - 26) d.scrollTop = abajo - d.clientHeight + 26;
      el.closest("section")?.scrollIntoView({ block: "nearest" });
    } else el.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector("dialog[open], [popover]:popover-open:not([role='status'])"))
        return;
      const t = e.target as HTMLElement | null;
      const buscador = document.querySelector<HTMLInputElement>("[data-buscador] input");
      const actual = activo
        ? (ref.current?.querySelector<HTMLElement>(`[data-vigente="${CSS.escape(activo)}"]`) ??
          null)
        : null;
      if (e.key === "Escape") {
        if (t === buscador) return;
        if (activo) setActivo(null);
        return;
      }
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
        if (t === buscador && (e.key === "ArrowDown" || e.key === "Enter")) {
          e.preventDefault();
          buscador.blur();
          marcar(filas()[0] ?? null, true);
        }
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        buscador?.focus();
        buscador?.select();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const xs = filas();
        if (!xs.length) return;
        e.preventDefault();
        const paso = e.key === "ArrowDown" ? 1 : -1;
        const i = actual ? xs.indexOf(actual) : -1;
        // Lo recién hecho sigue ahí un momento, pero ya no se elige.
        let n = i < 0 ? 0 : i + paso;
        while (xs[n]?.hasAttribute("data-quieto")) n += i < 0 ? 1 : paso;
        if (!xs[n]) return;
        marcar(xs[n], true);
        return;
      }
      // Dejarla apretada no completa uno tras otro.
      if (e.repeat) {
        if (e.key === " ") e.preventDefault();
        return;
      }
      // Con el foco en un botón, Espacio e Intro son suyos.
      const enBoton = t?.tagName === "BUTTON" || t?.tagName === "A";
      if (!actual || (enBoton && (e.key === " " || e.key === "Enter"))) return;
      const tocar = (...sels: string[]) => {
        const el = sels.map((s) => actual.querySelector<HTMLElement>(s)).find(Boolean);
        el?.click();
        return !!el;
      };
      if (e.key === " ") {
        e.preventDefault();
        tocar("[data-circulo]");
      } else if (e.key === "Enter") {
        e.preventDefault();
        tocar("[data-abrir-pendiente]", "[data-accion-hoy]");
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        // «Foto» vive en la tarjeta abierta: se abre y se toca.
        if (!tocar("[data-foto]") && tocar("[data-abrir-pendiente]"))
          requestAnimationFrame(() => tocar("[data-foto]"));
      }
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [activo, filas, marcar]);

  return (
    <div
      ref={ref}
      // El renglón donde está el foco del teclado es el elegido (también cuando pasa solo al que sigue).
      onFocusCapture={(e) => {
        const r = e.target.closest<HTMLElement>("[data-vigente]");
        if (r && e.target.matches(":focus-visible")) setActivo(r.dataset.vigente ?? null);
      }}
      data-tablero={vista}
      data-compacto={compacto ? "" : undefined}
      className={clases(
        "grid gap-3.5",
        compacto
          ? "auto-rows-auto grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-2"
          : clases(
              "grid-cols-[repeat(auto-fill,minmax(min(100%,18.75rem),1fr))]",
              vista === "tipo" ? "auto-rows-[23.25rem]" : "auto-rows-[19.875rem]",
            ),
      )}
    >
      {grupos.map((g) => {
        const ab = abierta(g.clave);
        return (
          <section
            key={g.clave}
            aria-label={g.titulo}
            data-grupo-hoy={g.paciente?.estanciaId ?? g.clave}
            className={clases(
              "esquina-continua flex min-h-0 min-w-0 flex-col rounded-[1rem]",
              ab || compacto
                ? "overflow-hidden bg-superficie shadow-[0_0_0_0.5px_var(--color-separador)]"
                : "outline-[1.5px] -outline-offset-[1.5px] outline-separador outline-dashed",
            )}
          >
            <div
              className={clases(
                "shrink-0 overflow-hidden rounded-[1rem]",
                !ab && !compacto && "bg-superficie shadow-[0_0_0_0.5px_var(--color-separador)]",
                ab && "rounded-b-none",
              )}
            >
              <CabeceraGrupo
                g={g}
                chica
                abierto={ab}
                alPlegar={buscando ? undefined : () => alPlegar(g.clave)}
              />
            </div>
            {ab ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <CuerpoGrupo
                  g={g}
                  conPaciente={vista === "tipo"}
                  deslizable
                  activo={activo}
                  alElegir={(id) => {
                    const el = ref.current?.querySelector<HTMLElement>(
                      `[data-vigente="${CSS.escape(id)}"]`,
                    );
                    marcar(el ?? null, false);
                  }}
                />
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
