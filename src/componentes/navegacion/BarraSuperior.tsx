"use client";

import { useEffect, useState, type ReactNode } from "react";
import { clases, EnlaceTransicion, Icono, useMarcoCubierto } from "@/componentes/ui";
import { BLOQUES, BLOQUES_PRONTO, RUTA_INICIO_JEFE, vistaDeRuta } from "@/lib/navegacion/bloques";

/**
 * Barra superior del jefe en escritorio (como .tbar de navegacion-bloques.html): "Inicio" aparte a
 * la izquierda, el selector de bloques al centro y la fecha a la derecha. Es la única barra fija
 * del escritorio del jefe: al desplazar aparece el borde de desplazamiento detrás (la Pantalla deja
 * de fijar la suya). Ningún desenfoque se anima: solo la opacidad de esa capa.
 *
 * Hay una sola, en el layout, fija contra la ventana y fuera de lo que se anima al navegar (con
 * nombre propio en la transición): no se mueve ni desaparece al cambiar de pantalla. Mide 3.375rem
 * más la franja del sistema, lo que globals.css le reserva a cada pantalla (`[data-marco]`).
 * Su ancho sale de la ventana (100vw), no del hueco que deja la barra de desplazamiento del ratón: así
 * no brinca entre una pantalla larga y una corta.
 *
 * El selector dice en qué bloque está el jefe y lleva al primer destino de cada uno (Piso → Resumen
 * de piso; Quirófano → Mi servicio, desde 0850). Los bloques que aún no existen se ven a su lado,
 * atenuados y con «pronto», sin llevar a ningún lado (decisión 29 del 2 dic).
 */
export function BarraSuperior({ activo, fecha }: { activo: string; fecha: ReactNode }) {
  const vista = vistaDeRuta(activo);
  const cubierta = useMarcoCubierto();
  const [desplazado, setDesplazado] = useState(false);

  useEffect(() => {
    const alDesplazar = () => setDesplazado(window.scrollY > 2);
    alDesplazar();
    window.addEventListener("scroll", alDesplazar, { passive: true });
    return () => window.removeEventListener("scroll", alDesplazar);
  }, []);

  const enInicio = vista.tipo === "inicio";
  return (
    <div
      data-barra-superior=""
      inert={cubierta}
      style={{ viewTransitionName: "barra-modulos" }}
      className="@container fixed top-0 left-(--reserva-barra-lateral) z-20 w-[calc(100vw-var(--reserva-barra-lateral))] hidden pt-[var(--zona-superior)] md:block"
    >
      <div
        aria-hidden="true"
        className={clases(
          "borde-desplazamiento pointer-events-none absolute inset-x-0 top-0 -bottom-4 transition-opacity duration-(--duracion-media)",
          desplazado ? "opacity-100" : "opacity-0",
        )}
      />
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 pt-3 pr-4 pb-1.5 pl-2.5">
        <EnlaceTransicion
          href={RUTA_INICIO_JEFE}
          transicion="pestana"
          aria-current={enInicio ? "page" : undefined}
          className={clases(
            "vidrio vidrio-pestanas boton-resorte texto-sobre-vidrio inline-flex h-9 items-center gap-[7px] justify-self-start rounded-full pr-[13px] pl-2.5 text-[0.84375rem] font-semibold",
            enInicio ? "text-acento-seleccion" : "text-texto",
          )}
        >
          <Icono nombre="casa" tamano={15} />
          Inicio
        </EnlaceTransicion>

        <nav
          aria-label="Bloque"
          className="vidrio vidrio-pestanas grid auto-cols-auto grid-flow-col gap-0.5 rounded-full p-[3px]"
        >
          {BLOQUES.map((b) => {
            const actual = vista.tipo === "bloque" && vista.bloque.clave === b.clave;
            return (
              <EnlaceTransicion
                key={b.clave}
                href={b.destinos[0].href}
                transicion="pestana"
                aria-current={actual ? "true" : undefined}
                className={clases(
                  "boton-resorte texto-sobre-vidrio flex min-h-[30px] items-center gap-1.5 rounded-full px-[15px] text-[0.84375rem] font-semibold text-texto transition-[background-color,color] duration-(--duracion-media)",
                  actual &&
                    "bg-superficie [text-shadow:none] shadow-[0_2px_8px_var(--sombra-1),0_0_0_0.5px_rgb(0_0_0/0.04),inset_0_1px_0_rgb(255_255_255/0.95)] dark:bg-[#636366] dark:shadow-[0_2px_8px_var(--sombra-1),0_0_0_0.5px_rgb(255_255_255/0.06),inset_0_1px_0_rgb(255_255_255/0.3)]",
                )}
              >
                <Icono
                  nombre={b.icono}
                  tamano={15}
                  className={actual ? "text-sistema-azul" : undefined}
                />
                {b.etiqueta}
              </EnlaceTransicion>
            );
          })}
          {BLOQUES_PRONTO.map((b) => (
            <span
              key={b.clave}
              aria-disabled="true"
              data-bloque-pronto={b.clave}
              title={`${b.etiqueta}: en construcción`}
              className="texto-sobre-vidrio flex min-h-[30px] cursor-default items-center gap-1.5 rounded-full px-3 text-[0.84375rem] font-semibold text-texto-terciario select-none"
            >
              <Icono nombre={b.icono} tamano={15} />
              <span className="flex items-center gap-1.5 @max-[42rem]:sr-only">
                {b.etiqueta}
                <small className="text-[0.6875rem] font-semibold">pronto</small>
              </span>
            </span>
          ))}
        </nav>

        {/* Sin lugar (iPad vertical con la barra lateral abierta), la fecha se va y los bloques que
            aún no existen quedan en su ícono: nada se recorta ni se encima. */}
        <span className="texto-sobre-vidrio justify-self-end text-[0.78125rem] whitespace-nowrap text-texto-secundario tabular-nums @max-[56rem]:hidden">
          {fecha}
        </span>
      </div>
    </div>
  );
}
