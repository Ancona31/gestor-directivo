import type { ReactNode } from "react";
import { ActivadorToque } from "./ActivadorToque";
import { BarraLateral } from "./BarraLateral";
import { BarraPestanas } from "./BarraPestanas";
import { clases } from "./clases";
import type { NombreIcono } from "./Icono";
import type { ColorSistema } from "./Lista";
import type { TipoTransicion } from "./navegacion-transicion";

export interface DestinoNavegacion {
  href: string;
  etiqueta: string;
  /** Nombre de una sola línea para la barra de pestañas del teléfono, si el largo no cabe. */
  etiquetaCorta?: string;
  icono: NombreIcono;
  /** Cómo se anima al ir ahí. Por omisión "pestana"; "presentar" para pantallas completas. */
  transicion?: TipoTransicion;
  /** Sección de la barra lateral de escritorio (p. ej. "Servicio", "Ajustes"). */
  seccion?: string;
  /** Color del recuadro del ícono en la barra lateral. Por omisión azul. */
  color?: ColorSistema;
  /** Número del atajo ⌘1…⌘9 (se asigna solo por orden si se omite). */
  atajo?: number;
}

export type Ambiente = "clinico" | "quirurgico" | "administrativo" | "neutro";

export interface PropsMarcoApp {
  /** Nombre de la app, arriba de la barra lateral. */
  nombre: string;
  destinos: DestinoNavegacion[];
  /** href del destino actual. */
  activo: string;
  /** Pie de la barra lateral (usuario, servicio). */
  pieLateral?: ReactNode;
  /**
   * Ambiente de la zona (fondo con profundidad sutil que el vidrio refracta):
   * clínico (censo), quirúrgico, administrativo o neutro. Por omisión neutro.
   */
  ambiente?: Ambiente;
  /**
   * Escritorio denso (estilo macOS): el contenido usa todo el ancho, sin
   * márgenes de lectura, para tablas, barra de herramientas e inspector.
   */
  denso?: boolean;
  children: ReactNode;
}

/**
 * Marco de la app, una sola pieza para todos los tamaños (mismo código de
 * pantallas, distinta composición):
 *  - teléfono: barra de pestañas como píldora de vidrio flotante (9A), con
 *    lente que se desliza y se estira; respeta el área segura.
 *  - tableta y escritorio (≥ 768 px): barra lateral de vidrio flotante estilo
 *    macOS, con secciones, íconos a color y atajos ⌘1…⌘9.
 * El contenido vive en [data-escena] sobre el lienzo del ambiente.
 */
export function MarcoApp({
  nombre,
  destinos,
  activo,
  pieLateral,
  ambiente = "neutro",
  denso = false,
  children,
}: PropsMarcoApp) {
  return (
    <div data-ambiente={ambiente} className="lienzo-ambiente flex min-h-dvh flex-col">
      <ActivadorToque />
      <a
        href="#contenido"
        className="sr-only z-50 rounded-full bg-acento-solido px-4 py-2 text-sobre-acento focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      {/* Franja de la hora del sistema (app instalada): lo que se desplaza pasa por debajo. */}
      <div aria-hidden="true" data-franja-sistema="" className="franja-sistema" />

      <BarraLateral nombre={nombre} destinos={destinos} activo={activo} pie={pieLateral} />

      <div
        data-escena
        id="contenido"
        className={clases(
          "flex flex-1 flex-col pb-[calc(env(safe-area-inset-bottom)+6.5rem)] md:pb-8",
          // El espacio de la barra lateral (abierta o plegada) sale de --reserva-barra-lateral.
          denso
            ? "md:pb-2 md:pl-(--reserva-barra-lateral)"
            : "md:pl-[calc(var(--reserva-barra-lateral)+0.25rem)] lg:pl-[calc(var(--reserva-barra-lateral)+2.75rem)]",
        )}
      >
        {children}
      </div>

      <BarraPestanas destinos={destinos} activo={activo} />
    </div>
  );
}

/**
 * Marco de escritorio denso: el mismo MarcoApp con el contenido a todo lo
 * ancho (barra de herramientas, tabla de datos e inspector). En el teléfono
 * se ve igual que MarcoApp.
 */
export function MarcoEscritorio(props: Omit<PropsMarcoApp, "denso">) {
  return <MarcoApp {...props} denso />;
}
