import type { ReactNode } from "react";
import { ActivadorToque } from "./ActivadorToque";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { EnlaceTransicion, type TipoTransicion } from "./navegacion-transicion";

export interface DestinoNavegacion {
  href: string;
  etiqueta: string;
  icono: NombreIcono;
  /** Cómo se anima al ir ahí. Por omisión "pestana"; "presentar" para pantallas completas. */
  transicion?: TipoTransicion;
}

export interface PropsMarcoApp {
  /** Nombre de la app, arriba de la barra lateral. */
  nombre: string;
  destinos: DestinoNavegacion[];
  /** href del destino actual. */
  activo: string;
  /** Pie de la barra lateral (usuario, servicio). */
  pieLateral?: ReactNode;
  children: ReactNode;
}

/**
 * Estructura de app de iOS/iPadOS 26:
 *  - teléfono: barra de pestañas flotante de vidrio abajo (respeta el área segura);
 *  - tableta y escritorio (≥ 768 px): barra lateral flotante de vidrio a la izquierda.
 * El contenido vive en [data-escena] para que una Hoja pueda encogerlo detrás.
 */
export function MarcoApp({ nombre, destinos, activo, pieLateral, children }: PropsMarcoApp) {
  return (
    <div className="flex min-h-dvh flex-col bg-fondo">
      <ActivadorToque />
      <a
        href="#contenido"
        className="sr-only z-50 rounded-full bg-acento-solido px-4 py-2 text-sobre-acento focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>

      {/* Barra lateral (tableta y escritorio) */}
      <nav
        aria-label="Secciones"
        style={{ viewTransitionName: "barra-lateral" }}
        className="vidrio esquina-continua fixed top-2 bottom-2 left-2 z-30 hidden w-[15rem] flex-col rounded-[1.75rem] p-3 md:flex lg:w-[17.5rem]"
      >
        <p className="px-3 pt-3 pb-4 text-titulo-3 font-bold text-texto">{nombre}</p>
        <ul role="list" className="flex list-none flex-col gap-0.5 pl-0">
          {destinos.map((d) => {
            const actual = d.href === activo;
            return (
              <li key={d.href}>
                <EnlaceTransicion
                  href={d.href}
                  transicion={d.transicion ?? "pestana"}
                  aria-current={actual ? "page" : undefined}
                  className={clases(
                    "flex min-h-toque items-center gap-3 rounded-xl px-3 text-cuerpo transition-colors duration-(--duracion-instante)",
                    actual
                      ? "bg-acento-solido font-semibold text-sobre-acento"
                      : "text-texto active:bg-relleno-fuerte [@media(hover:hover)]:hover:bg-relleno",
                  )}
                >
                  <Icono nombre={d.icono} tamano={21} className={actual ? "" : "text-acento"} />
                  {d.etiqueta}
                </EnlaceTransicion>
              </li>
            );
          })}
        </ul>
        {pieLateral ? <div className="mt-auto px-1">{pieLateral}</div> : null}
      </nav>

      <div
        data-escena
        id="contenido"
        className="flex flex-1 flex-col bg-fondo pb-[calc(env(safe-area-inset-bottom)+6.5rem)] md:pb-8 md:pl-[16rem] lg:pl-[18.5rem]"
      >
        {children}
      </div>

      {/* Barra de pestañas (teléfono) */}
      <nav
        aria-label="Secciones"
        className="borde-pestanas fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden"
      >
        {/* El nombre de transición va en el vidrio mismo: un ancestro con view-transition-name
            es "raíz de fondo" y dejaría al backdrop-filter sin nada que desenfocar. */}
        <ul
          role="list"
          style={{ viewTransitionName: "barra-pestanas" }}
          className="vidrio vidrio-pestanas mx-auto flex h-[3.875rem] max-w-md list-none items-stretch rounded-full p-1 pl-1"
        >
          {destinos.map((d) => {
            const actual = d.href === activo;
            return (
              <li key={d.href} className="flex flex-1">
                <EnlaceTransicion
                  href={d.href}
                  transicion={d.transicion ?? "pestana"}
                  aria-current={actual ? "page" : undefined}
                  className={clases(
                    "flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-leyenda-2 font-medium",
                    "transition-[background-color,transform] duration-(--duracion-instante) motion-safe:active:scale-95",
                    actual ? "bg-relleno-fuerte text-acento" : "text-texto",
                  )}
                >
                  <Icono nombre={d.icono} tamano={23} grosor={actual ? 2.3 : 1.9} />
                  {d.etiqueta}
                </EnlaceTransicion>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
