/**
 * Cómo se anima un cambio de pantalla (reglas puras de navegacion-transicion.tsx; ver
 * docs/estado/reportes/f1-navegacion-webkit.md).
 *
 * - "vista": View Transition con tipo. Solo donde la captura de la pantalla vieja no detiene la
 *   página: Chromium la toma del compositor (~5 ms medidos, también con la CPU ocupada).
 * - "fundido": navegación directa y fundido de la pantalla nueva. WebKit pinta la captura de cada
 *   elemento con nombre propio (las barras) en el hilo principal antes de llamar a `update`, que
 *   es donde se navega: medido en WebKit de escritorio, 100 ms por navegación en caliente y
 *   ~2 s la primera vez (compila sombreadores), 5 s o más con la CPU del CI. Tampoco hay vista
 *   donde una captura ya tardó de más en este dispositivo, ni sin la API.
 * - "directa": movimiento reducido o nivel Mínimo (como antes: sin animación).
 */
export type ModoNavegacion = "vista" | "fundido" | "directa";

export interface CondicionesNavegacion {
  /** document.startViewTransition existe. */
  conVistas: boolean;
  /** Movimiento reducido del sistema o nivel de efectos Mínimo. */
  menosMovimiento: boolean;
  /** Motor WebKit (Safari, cualquier navegador del iPhone, WebKit de Linux). */
  motorWebKit: boolean;
  /** Una captura ya tardó más de CAPTURA_LENTA_MS en este dispositivo. */
  capturaLenta: boolean;
}

export function modoNavegacion(c: CondicionesNavegacion): ModoNavegacion {
  if (c.menosMovimiento) return "directa";
  if (!c.conVistas || c.motorWebKit || c.capturaLenta) return "fundido";
  return "vista";
}

/** Si una captura tarda más que esto, el dispositivo deja de usar View Transitions al navegar. */
export const CAPTURA_LENTA_MS = 250;
/** Lo más que una View Transition retiene la pantalla vieja esperando la ruta nueva. */
export const ESPERA_COMMIT_MS = 150;
/** localStorage: este dispositivo captura lento (se queda en "fundido"). */
export const CLAVE_CAPTURA_LENTA = "gd_vt_captura_lenta";

/**
 * Entrada de la pantalla nueva sin View Transition: el mismo fundido que la pestaña
 * (vt-fundir-entra en globals.css, 200 ms con --ease-salida) pero solo con opacidad, para no
 * volver a #contenido bloque contenedor de lo fijo mientras dura.
 */
export const FUNDIDO_ENTRADA = {
  cuadros: [{ opacity: 0 }, { opacity: 1 }] as Keyframe[],
  duracion: 200,
  curva: "cubic-bezier(0.22, 1, 0.36, 1)",
};
