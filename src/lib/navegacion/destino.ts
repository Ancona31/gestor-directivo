/**
 * Forma de un destino de navegación (barra lateral, pestañas, «Más»), sin React, para que los
 * bloques y la configuración de src/lib/navegacion la usen sin importar de src/componentes. El
 * marco (src/componentes/ui/MarcoApp.tsx) y la transición (navegacion-transicion.tsx) la
 * reexportan.
 */
import type { ColorSistema, NombreIcono } from "@/lib/dominio/iconos";

/** Tipo de animación al navegar; cómo se aplica está en src/componentes/ui/navegacion-transicion.tsx. */
export type TipoTransicion = "pestana" | "avanzar" | "volver" | "presentar" | "despedir";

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
